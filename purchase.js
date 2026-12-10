/* Taxcalculate — PUBLIC DEMO purchase / order form.
 *
 * Clean-room replica of a legacy tax-software order form's structure
 * (see replica/recon.md). All logic runs in the browser: orders are
 * saved only to localStorage, no payment is taken, nothing is sent to
 * a server.
 *
 * The pure functions (validation, captcha, order building) are kept
 * free of DOM access so they can be exercised headlessly in Node —
 * see tests/test_purchase.js. The DOM wiring at the bottom is guarded
 * and only runs in a browser.
 */
"use strict";

/* ------------------------------------------------------------------ data */

const PRODUCTS = [
  { id: "income-tax",        name: "Income Tax",                          tag: "now" },
  { id: "tds",               name: "TDS",                                 tag: "planned" },
  { id: "balance-sheet",     name: "Balance Sheet & Audit",               tag: "soon" },
  { id: "cma",               name: "CMA / Financial Statements",          tag: "soon" },
  { id: "assessment-check",  name: "Assessment Order Check",              tag: "soon" },
  { id: "roc",               name: "ROC / MCA",                           tag: "soon" },
  { id: "dms",               name: "Document Management",                 tag: "soon" },
  { id: "payroll",           name: "Payroll — Standard",                  tag: "soon" },
  { id: "xbrl",              name: "XBRL",                                tag: "soon" },
  { id: "practice-watch",    name: "Practice Watch",                      tag: "soon" },
  { id: "gst",               name: "GST",                                 tag: "planned" },
  { id: "eway-bill",         name: "E-Way Bill (Tally add-on)",           tag: "planned" },
  { id: "cloud-backup",      name: "Cloud Backup",                        tag: "soon" },
  { id: "cloud-backup-ai",   name: "Cloud Backup AI",                     tag: "soon" },
  { id: "brs",               name: "Bank Reconciliation",                 tag: "soon" },
  { id: "e-invoice",         name: "E-Invoice (Tally add-on)",            tag: "planned" },
  { id: "website",           name: "Website",                             tag: "soon" },
  { id: "tds-tally",         name: "TDS (Tally add-on)",                  tag: "planned" },
  { id: "gst-invoice",       name: "GST Invoice",                         tag: "planned" },
  { id: "import-26as",       name: "26AS Import",                         tag: "now" },
  { id: "swdesc",            name: "Software Description File (Common)",  tag: "soon" },
];

const TAG_LABELS = { now: "Available now", planned: "Planned", soon: "Coming soon" };

const PAYMENT_OPTIONS = {
  "gateway-a": "Gateway A — Card / Net Banking (2% convenience charge)",
  "gateway-b": "Gateway B — Card (2.5% convenience charge)",
  "upi": "UPI — scan the QR code on this page",
};

const USER_TYPES = {
  professional: "Professional (CA, advocates, tax preparers)",
  corporate: "Corporate (Pvt. Ltd., Ltd., banks)",
  other: "Other",
};

const ORDERS_KEY = "taxcalculate-demo-orders-v1";
const ORDER_REF_PREFIX = "TC-2026-";

/* ------------------------------------------------------------- validation */

const GSTIN_RE = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function isTenDigitNumber(v) {
  /* Indian mobile pattern: exactly 10 digits, first digit 6–9. */
  return /^[6-9][0-9]{9}$/.test(v);
}

function isEmail(v) {
  return EMAIL_RE.test(v);
}

/* validateOrder(values) -> { fieldKey: message } (empty object = valid).
 * values keys mirror the Order entity in replica/recon.md. Captcha is
 * checked separately (checkCaptcha) because its code lives outside the
 * order values. */
function validateOrder(values) {
  const errors = {};
  const req = (key, label) => {
    if (!values[key] || !String(values[key]).trim()) {
      errors[key] = `Enter ${label}.`;
    }
  };

  req("orgName", "the organisation / firm name");
  if (!values.gstinNA && values.gstin && !GSTIN_RE.test(values.gstin.trim().toUpperCase())) {
    errors.gstin = "GSTIN must look like 22ABCDE1234F1Z5 — 15 characters. Fix it, or tick Not applicable.";
  }
  req("houseNo", "the house / flat number");
  if (!values.pincode || !String(values.pincode).trim()) {
    errors.pincode = "Enter the pincode.";
  } else if (!/^[1-9][0-9]{5}$/.test(String(values.pincode).trim())) {
    errors.pincode = "Pincode must be 6 digits.";
  }
  req("state", "the state");
  req("city", "the city");
  req("country", "the country");

  const phoneCheck = (key, label, required) => {
    const v = values[key] ? String(values[key]).trim() : "";
    if (!v) {
      if (required) errors[key] = `Enter ${label}.`;
    } else if (!isTenDigitNumber(v.replace(/[\s-]/g, ""))) {
      errors[key] = `${label[0].toUpperCase() + label.slice(1)} must be a 10-digit number.`;
    }
  };
  phoneCheck("phone", "the phone number", true);
  phoneCheck("altMobile", "the alternative mobile number", false);
  phoneCheck("mobile", "the mobile number", true);

  req("contactPerson", "the contact person name");
  if (!values.email || !String(values.email).trim()) {
    errors.email = "Enter the email ID.";
  } else if (!isEmail(String(values.email).trim())) {
    errors.email = "Email ID must look like name@example.com.";
  }
  if (values.altEmail && !isEmail(String(values.altEmail).trim())) {
    errors.altEmail = "Alternative email must look like name@example.com.";
  }

  if (!Array.isArray(values.software) || values.software.length === 0) {
    errors.software = "Tick at least one software item to order.";
  }
  if (!values.payment || !PAYMENT_OPTIONS[values.payment]) {
    errors.payment = "Choose how you will pay.";
  }
  if (!values.userType || !USER_TYPES[values.userType]) {
    errors.userType = "Choose the user type that fits you.";
  }
  return errors;
}

/* ---------------------------------------------------------------- captcha */

const CAPTCHA_CHARS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // no 0/O/1/I/L

function makeCaptcha(rng) {
  const rand = rng || Math.random;
  let code = "";
  for (let i = 0; i < 6; i++) {
    code += CAPTCHA_CHARS[Math.floor(rand() * CAPTCHA_CHARS.length)];
  }
  return code;
}

function checkCaptcha(input, code) {
  if (!input || !code) return false;
  return String(input).trim().toUpperCase() === String(code).toUpperCase();
}

/* ----------------------------------------------------------------- orders */

function nextOrderRef(existingOrders) {
  const n = 1001 + (Array.isArray(existingOrders) ? existingOrders.length : 0);
  return ORDER_REF_PREFIX + String(n);
}

function buildOrder(values, existingOrders, nowIso) {
  const byId = Object.fromEntries(PRODUCTS.map((p) => [p.id, p.name]));
  return {
    ref: nextOrderRef(existingOrders),
    placedAt: nowIso || new Date().toISOString(),
    orgName: String(values.orgName || "").trim(),
    gstin: values.gstinNA ? "" : String(values.gstin || "").trim().toUpperCase(),
    gstinNA: !!values.gstinNA,
    houseNo: String(values.houseNo || "").trim(),
    street: String(values.street || "").trim(),
    pincode: String(values.pincode || "").trim(),
    state: values.state,
    city: String(values.city || "").trim(),
    country: values.country,
    phone: String(values.phone || "").trim(),
    altMobile: String(values.altMobile || "").trim(),
    contactPerson: String(values.contactPerson || "").trim(),
    mobile: String(values.mobile || "").trim(),
    email: String(values.email || "").trim(),
    altEmail: String(values.altEmail || "").trim(),
    software: values.software.map((id) => byId[id] || id),
    softwareIds: values.software.slice(),
    payment: values.payment,
    paymentLabel: PAYMENT_OPTIONS[values.payment] || values.payment,
    userType: values.userType,
    userTypeLabel: USER_TYPES[values.userType] || values.userType,
  };
}

function orderSummaryText(order) {
  const lines = [
    "Taxcalculate — Order summary (DEMO)",
    "=".repeat(44),
    `Order reference: ${order.ref}`,
    `Placed: ${order.placedAt}`,
    "",
    `Organisation / Firm: ${order.orgName}`,
    `GSTIN: ${order.gstinNA ? "Not applicable" : order.gstin || "—"}`,
    `Address: ${order.houseNo}${order.street ? ", " + order.street : ""}, ${order.city}, ${order.state} — ${order.pincode}, ${order.country}`,
    `Contact person: ${order.contactPerson}`,
    `Phone: ${order.phone} · Mobile: ${order.mobile}`,
    `Email: ${order.email}`,
    "",
    "Software ordered:",
    ...order.software.map((name) => `  - ${name}`),
    "",
    `User type: ${order.userTypeLabel}`,
    `Payment option: ${order.paymentLabel}`,
    "",
    "Demo order — saved only in your browser. No payment was taken",
    "and nothing was sent to a server.",
  ];
  return lines.join("\n");
}

/* --------------------------------------------------------- node test hook */

if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    PRODUCTS, PAYMENT_OPTIONS, USER_TYPES, ORDERS_KEY,
    validateOrder, makeCaptcha, checkCaptcha,
    nextOrderRef, buildOrder, orderSummaryText,
    isTenDigitNumber, isEmail, GSTIN_RE,
  };
}

/* ============================================================== DOM wiring */

if (typeof document !== "undefined") {
  const $ = (id) => document.getElementById(id);

  /* theme — same key + behaviour as the workspace app */
  function applyTheme(t) {
    document.documentElement.dataset.theme = t;
    document.documentElement.classList.toggle("sl-theme-dark", t === "dark");
    try { localStorage.setItem("tc-theme", t); } catch (e) { /* private mode */ }
  }
  let savedTheme = "light";
  try {
    savedTheme = localStorage.getItem("tc-theme") ||
      (window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
  } catch (e) { /* keep light */ }
  applyTheme(savedTheme);
  document.addEventListener("DOMContentLoaded", () => {
    const toggle = $("theme-toggle");
    if (toggle) {
      toggle.addEventListener("click", () => {
        applyTheme(document.documentElement.dataset.theme === "dark" ? "light" : "dark");
        drawCaptcha();
      });
    }
  });

  /* product list — rendered from PRODUCTS so the page and the tests
   * can never disagree about the catalogue */
  function renderProducts() {
    const host = $("product-list");
    if (!host) return;
    host.textContent = "";
    for (const p of PRODUCTS) {
      const label = document.createElement("label");
      label.className = "product-item";
      const box = document.createElement("input");
      box.type = "checkbox";
      box.name = "software";
      box.value = p.id;
      const name = document.createElement("span");
      name.className = "product-name";
      name.textContent = p.name;
      const tag = document.createElement("span");
      tag.className = "tag tag-" + p.tag;
      tag.textContent = TAG_LABELS[p.tag];
      label.append(box, name, tag);
      host.appendChild(label);
    }
  }

  /* captcha drawing — colours come from the app's own CSS tokens */
  let captchaCode = "";
  function drawCaptcha() {
    const canvas = $("captcha-canvas");
    if (!canvas || !canvas.getContext) return;
    captchaCode = makeCaptcha();
    const ctx = canvas.getContext("2d");
    const css = getComputedStyle(document.documentElement);
    const ink = css.getPropertyValue("--n9").trim() || "#222";
    const brand = css.getPropertyValue("--brand").trim() || "#0f766e";
    const faint = css.getPropertyValue("--n4").trim() || "#bbb";
    const paper = css.getPropertyValue("--surface-2").trim() || "#f4f4f4";
    ctx.fillStyle = paper;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    for (let i = 0; i < 5; i++) {
      ctx.strokeStyle = faint;
      ctx.beginPath();
      ctx.moveTo(Math.random() * canvas.width, Math.random() * canvas.height);
      ctx.lineTo(Math.random() * canvas.width, Math.random() * canvas.height);
      ctx.stroke();
    }
    ctx.font = "700 26px Archivo, Inter, sans-serif";
    ctx.textBaseline = "middle";
    [...captchaCode].forEach((ch, i) => {
      ctx.save();
      ctx.translate(18 + i * 22, canvas.height / 2);
      ctx.rotate((Math.random() - 0.5) * 0.5);
      ctx.fillStyle = i % 2 ? ink : brand;
      ctx.fillText(ch, 0, 0);
      ctx.restore();
    });
    for (let i = 0; i < 24; i++) {
      ctx.fillStyle = faint;
      ctx.fillRect(Math.random() * canvas.width, Math.random() * canvas.height, 2, 2);
    }
    const input = $("f-captcha");
    if (input) input.value = "";
  }

  /* form values + errors */
  const TEXT_FIELDS = [
    "orgName", "gstin", "houseNo", "street", "pincode", "city",
    "phone", "altMobile", "contactPerson", "mobile", "email", "altEmail",
  ];

  function readValues() {
    const values = { software: [] };
    for (const key of TEXT_FIELDS) {
      const el = $("f-" + key);
      values[key] = el ? el.value : "";
    }
    values.gstinNA = $("f-gstinNA") ? $("f-gstinNA").checked : false;
    values.state = $("f-state") ? $("f-state").value : "";
    values.country = $("f-country") ? $("f-country").value : "";
    document.querySelectorAll('input[name="software"]:checked')
      .forEach((el) => values.software.push(el.value));
    const pay = document.querySelector('input[name="payment"]:checked');
    values.payment = pay ? pay.value : "";
    const ut = document.querySelector('input[name="userType"]:checked');
    values.userType = ut ? ut.value : "";
    return values;
  }

  function showError(key, message) {
    const field = document.querySelector(`[data-field="${key}"]`);
    const msg = document.querySelector(`[data-error-for="${key}"]`);
    if (field) field.classList.toggle("invalid", !!message);
    if (msg) {
      msg.textContent = message || "";
      msg.classList.toggle("hidden", !message);
    }
    const control = $("f-" + key) ||
      document.querySelector(`input[name="${key}"]`);
    if (message && control) control.setAttribute("aria-invalid", "true");
    else if (control) control.removeAttribute("aria-invalid");
    return control;
  }

  function loadOrders() {
    try {
      const raw = JSON.parse(localStorage.getItem(ORDERS_KEY) || "[]");
      return Array.isArray(raw) ? raw : [];
    } catch (e) { return []; }
  }

  function saveOrder(order) {
    const orders = loadOrders();
    orders.push(order);
    try { localStorage.setItem(ORDERS_KEY, JSON.stringify(orders)); } catch (e) { /* still confirm */ }
    return orders;
  }

  function onSubmit(event) {
    event.preventDefault();
    const values = readValues();
    const errors = validateOrder(values);

    const captchaInput = $("f-captcha") ? $("f-captcha").value : "";
    const captchaOk = checkCaptcha(captchaInput, captchaCode);
    if (!captchaOk) {
      errors.captcha = captchaInput.trim()
        ? "That text does not match the image. A new image is shown — copy it exactly."
        : "Enter the text shown in the image.";
    }

    let firstBad = null;
    const orderedKeys = [
      "orgName", "gstin", "houseNo", "pincode", "state", "city", "country",
      "phone", "altMobile", "contactPerson", "mobile", "email", "altEmail",
      "software", "payment", "userType", "captcha",
    ];
    for (const key of orderedKeys) {
      const control = showError(key, errors[key]);
      if (errors[key] && !firstBad) firstBad = control;
    }
    if (Object.keys(errors).length > 0) {
      if (!captchaOk) drawCaptcha();
      const banner = $("form-error-banner");
      if (banner) {
        banner.textContent = "The order was not placed — fix the fields marked below, then place the order again.";
        banner.classList.remove("hidden");
      }
      if (firstBad) {
        firstBad.focus();
        firstBad.scrollIntoView({ block: "center" });
      }
      return;
    }
    const banner = $("form-error-banner");
    if (banner) banner.classList.add("hidden");

    const submitBtn = $("place-order");
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = "Placing order…";
    }
    const order = buildOrder(values, loadOrders());
    saveOrder(order);
    showConfirmation(order);
    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.textContent = "Place order";
    }
  }

  function showConfirmation(order) {
    const form = $("order-form");
    const panel = $("confirmation");
    if (form) form.classList.add("hidden");
    if (!panel) return;
    $("conf-ref").textContent = order.ref;
    const dl = $("conf-summary");
    dl.textContent = "";
    const rows = [
      ["Organisation / Firm", order.orgName],
      ["Contact", `${order.contactPerson} · ${order.mobile} · ${order.email}`],
      ["Software", order.software.join(", ")],
      ["User type", order.userTypeLabel],
      ["Payment option", order.paymentLabel],
    ];
    for (const [k, v] of rows) {
      const dt = document.createElement("dt");
      dt.textContent = k;
      const dd = document.createElement("dd");
      dd.textContent = v;
      dl.append(dt, dd);
    }
    const dlBtn = $("download-summary");
    if (dlBtn) {
      dlBtn.onclick = () => {
        const blob = new Blob([orderSummaryText(order)], { type: "text/plain" });
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = `order-${order.ref}.txt`;
        a.click();
        URL.revokeObjectURL(a.href);
      };
    }
    panel.classList.remove("hidden");
    panel.scrollIntoView({ block: "start" });
    const heading = $("conf-heading");
    if (heading) heading.focus();
  }

  document.addEventListener("DOMContentLoaded", () => {
    renderProducts();
    drawCaptcha();
    const canvas = $("captcha-canvas");
    if (canvas) canvas.addEventListener("click", drawCaptcha);
    const refresh = $("captcha-refresh");
    if (refresh) refresh.addEventListener("click", drawCaptcha);
    const na = $("f-gstinNA");
    const gstin = $("f-gstin");
    if (na && gstin) {
      na.addEventListener("change", () => {
        gstin.disabled = na.checked;
        if (na.checked) {
          gstin.value = "";
          showError("gstin", "");
        }
      });
    }
    const form = $("order-form");
    if (form) form.addEventListener("submit", onSubmit);
    const again = $("place-another");
    if (again) {
      again.addEventListener("click", () => {
        if (form) {
          form.reset();
          form.classList.remove("hidden");
        }
        const panel = $("confirmation");
        if (panel) panel.classList.add("hidden");
        if (gstin) gstin.disabled = false;
        drawCaptcha();
        const first = $("f-orgName");
        if (first) first.focus();
      });
    }
    /* QR placeholder — a deterministic pattern drawn by us, not a real
     * payment code. Finder squares in three corners like a QR, modules
     * from a seeded pattern. */
    const qr = $("qr-canvas");
    if (qr && qr.getContext) {
      const ctx = qr.getContext("2d");
      const css = getComputedStyle(document.documentElement);
      const ink = css.getPropertyValue("--n10").trim() || "#111";
      const paper = css.getPropertyValue("--n1").trim() || "#fff";
      const N = 25, cell = qr.width / N;
      ctx.fillStyle = paper;
      ctx.fillRect(0, 0, qr.width, qr.height);
      ctx.fillStyle = ink;
      let seed = 42;
      const rand = () => {
        seed = (seed * 1103515245 + 12345) % 2147483648;
        return seed / 2147483648;
      };
      const inFinder = (x, y) =>
        (x < 8 && y < 8) || (x >= N - 8 && y < 8) || (x < 8 && y >= N - 8);
      for (let y = 0; y < N; y++) {
        for (let x = 0; x < N; x++) {
          if (inFinder(x, y)) continue;
          if (rand() > 0.52) ctx.fillRect(x * cell, y * cell, cell, cell);
        }
      }
      const finder = (fx, fy) => {
        ctx.fillStyle = ink;
        ctx.fillRect(fx * cell, fy * cell, 7 * cell, 7 * cell);
        ctx.fillStyle = paper;
        ctx.fillRect((fx + 1) * cell, (fy + 1) * cell, 5 * cell, 5 * cell);
        ctx.fillStyle = ink;
        ctx.fillRect((fx + 2) * cell, (fy + 2) * cell, 3 * cell, 3 * cell);
      };
      finder(0, 0); finder(N - 7, 0); finder(0, N - 7);
    }
  });
}
