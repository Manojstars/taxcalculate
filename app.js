/* Taxcalculate — practice workspace UI.
   Views: dashboard · clients · client workspace · mismatch centre ·
   module stubs. All data from the FastAPI backend; documents are never
   kept by the browser either — uploads go straight to the API. */
"use strict";

const $view = document.getElementById("view");
const $crumb = document.getElementById("crumb");
const PIPELINE = ["documents_pending", "in_preparation", "computed", "ready_to_file", "filed"];
const LABELS = {
  documents_pending: "Documents pending",
  in_preparation: "In preparation",
  computed: "Computed",
  ready_to_file: "Ready to file",
  filed: "Filed",
  archived: "Archived",
};

let route = { view: "dashboard", clientId: null, tab: "overview" };
let modulesCache = [];

/* ------------------------------------------------------------ helpers */

function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[c]));
}

/* TEMPLATE-HELPER-BEGIN — the ONE view-construction idiom (Round 4).
   Views are built ONLY with the html`` tagged template: every
   interpolation is auto-escaped by esc() unless it is explicitly
   wrapped in raw() (trusted markup: the SVG icon set, or a fragment
   already built by html`` / a primitive helper) or is itself an
   html`` result / primitive result (RawHtml). Rendering into the DOM
   goes ONLY through setHTML(), which accepts RawHtml (or a plain
   string, treated as TEXT and escaped — never as markup). The gate
   test extracts this block and executes it in Node against a
   malicious string, and asserts no other DOM-assignment idiom exists
   in this file. */
class RawHtml {
  constructor(s) { this.s = String(s ?? ""); }
  toString() { return this.s; }
}
function raw(s) { return s instanceof RawHtml ? s : new RawHtml(s); }
function _interp(v) {
  if (v === null || v === undefined || v === false) return "";
  if (v instanceof RawHtml) return v.s;
  if (Array.isArray(v)) return v.map(_interp).join("");
  return esc(v);
}
function html(strings, ...vals) {
  let out = strings[0];
  vals.forEach((v, i) => { out += _interp(v) + strings[i + 1]; });
  return new RawHtml(out);
}
function setHTML(el, content) {
  if (!el) return;
  if (Array.isArray(content)) content = raw(content.map(_interp).join(""));
  el.innerHTML = content instanceof RawHtml ? content.s : esc(content);
}
/* TEMPLATE-HELPER-END */

function inr(n) {
  n = Math.round(Number(n) || 0);
  const sign = n < 0 ? "-" : "";
  let s = String(Math.abs(n));
  if (s.length > 3) {
    const head = s.slice(0, -3), tail = s.slice(-3);
    const parts = [];
    let h = head;
    while (h.length > 2) { parts.unshift(h.slice(-2)); h = h.slice(0, -2); }
    if (h) parts.unshift(h);
    s = parts.join(",") + "," + tail;
  }
  return sign + "₹" + s;
}

async function api(path, opts = {}) {
  const res = await fetch(path, opts);
  let body = null;
  try { body = await res.json(); } catch { body = null; }
  if (!res.ok) {
    throw new Error((body && body.error) || `Request failed (${res.status})`);
  }
  return body;
}

/* ---- primitives: Toast (sl-alert), Dialog (sl-dialog), Banner, Skeleton,
   StatusBadge (sl-badge) — see PRIMITIVES.md. Screens compose only these. */
const retryHandlers = new Map();
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-retry]");
  if (b && retryHandlers.has(b.dataset.retry)) retryHandlers.get(b.dataset.retry)();
});
function debounce(fn, ms) {
  let t = null;
  return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); };
}

/* EVENT DELEGATION (Round 5) — the ONE wiring model. Views NEVER bind
   listeners per render. Every interactive element carries a data-*
   hook and the root listeners below dispatch to the ACTIONS registry:
     click          → [data-action]          (ACTIONS.click)
     change         → [data-change]          (ACTIONS.change)
     sl-change      → [data-change]          (ACTIONS.change)
     sl-input/clear → [data-input]           (ACTIONS.input)
     submit         → [data-submit] on form  (ACTIONS.submit)
     sl-tab-show    → #client-tabs           (workspace tab handler)
     drag/drop      → [data-dz] dropzones    (documents tab handler)
     row activation → tr[data-client] click / Enter / Space
   Handlers read CURRENT module state (route, listState, activeClient,
   formClient, uploadState) at event time, so a re-render can never
   leave a stale closure bound to a dead node. The only addEventListener
   calls left in this file are: these root listeners, the one-time
   shell wiring at the bottom (theme/nav/search — bound once at boot,
   never re-rendered), the Dialog primitive's own lifecycle, and
   listeners on elements the Toast primitive creates. The gate counts
   them and fails if per-render binding creeps back. */
const ACTIONS = { click: {}, change: {}, input: {}, submit: {} };
function _dispatch(map, e) {
  const el = e.target && e.target.closest ? e.target.closest("[data-action],[data-change],[data-input],[data-submit]") : null;
  if (!el) return false;
  const name = el.dataset.action || el.dataset.change || el.dataset.input || el.dataset.submit;
  const fn = name && map[name];
  if (!fn) return false;
  fn(el, e);
  return true;
}
document.addEventListener("click", (e) => {
  if (_dispatch(ACTIONS.click, e)) return;
  const nav = e.target.closest ? e.target.closest("[data-nav]") : null;
  if (nav) { navigate(nav.dataset.nav); return; }
  const tr = e.target.closest ? e.target.closest("tr[data-client]") : null;
  if (tr && !e.target.closest("input, select, textarea")) {
    navigate("client", Number(tr.dataset.client));
  }
});
document.addEventListener("change", (e) => { _dispatch(ACTIONS.change, e); });
document.addEventListener("sl-change", (e) => { _dispatch(ACTIONS.change, e); });
document.addEventListener("sl-input", (e) => { _dispatch(ACTIONS.input, e); });
document.addEventListener("sl-clear", (e) => {
  /* sl-clear: the value is emptied by the component; handlers get
     cleared=true so they do not depend on reading a stale value. */
  const el = e.target.closest ? e.target.closest("[data-input]") : null;
  const fn = el && ACTIONS.input[el.dataset.input];
  if (fn) fn(el, e, true);
});
document.addEventListener("submit", (e) => { _dispatch(ACTIONS.submit, e); });
document.addEventListener("keydown", (e) => {
  const tr = e.target && e.target.matches ? e.target.closest("tr[data-client]") : null;
  if (tr && e.target === tr && (e.key === "Enter" || e.key === " ")) {
    e.preventDefault();
    navigate("client", Number(tr.dataset.client));
  }
});
document.addEventListener("sl-tab-show", (e) => {
  if (e.target.id === "client-tabs" && activeClient && route.tab !== e.detail.name) {
    route.tab = e.detail.name;
    renderTab(activeClient);
  }
});
for (const ev of ["dragover", "dragenter"]) {
  document.addEventListener(ev, (e) => {
    const dz = e.target.closest ? e.target.closest("[data-dz]") : null;
    if (dz) { e.preventDefault(); dz.classList.add("drag"); }
  });
}
for (const ev of ["dragleave", "drop"]) {
  document.addEventListener(ev, (e) => {
    const dz = e.target.closest ? e.target.closest("[data-dz]") : null;
    if (dz) {
      e.preventDefault();
      dz.classList.remove("drag");
      if (ev === "drop" && e.dataTransfer) setChosenFile(dz.dataset.dz, e.dataTransfer.files[0]);
    }
  });
}

function toast(message, opts = {}) {
  /* Error semantics are inferred by the primitive, not remembered by
     callers (Round 3): {error:true}, {variant:"danger"|"error"} or
     {type:"error"} all route to the assertive live region. Failure
     paths should call toastError() below. */
  const isError = !!(opts.error || opts.variant === "danger" ||
    opts.variant === "error" || opts.type === "error");
  const root = document.getElementById(isError ? "toasts-assertive" : "toasts");
  if (window.customElements && customElements.get("sl-alert")) {
    const el = document.createElement("sl-alert");
    el.variant = isError ? "danger" : "primary";
    el.closable = true;
    el.duration = opts.sticky ? 60000 : 6000;
    el.textContent = message;
    if (opts.actionLabel && opts.onAction) {
      const b = document.createElement("button");
      b.textContent = opts.actionLabel;
      b.addEventListener("click", () => { opts.onAction(); el.hide(); });
      el.appendChild(b);
    }
    root.appendChild(el);
    el.toast();
    return;
  }
  const el = document.createElement("div");
  el.className = "toast" + (isError ? " err" : "");
  const span = document.createElement("span");
  span.textContent = message;
  el.appendChild(span);
  if (opts.actionLabel && opts.onAction) {
    const b = document.createElement("button");
    b.textContent = opts.actionLabel;
    b.addEventListener("click", () => { opts.onAction(); dismiss(); });
    el.appendChild(b);
  }
  const x = document.createElement("button");
  x.textContent = "Dismiss";
  x.setAttribute("aria-label", "Dismiss notification");
  x.addEventListener("click", dismiss);
  el.appendChild(x);
  function dismiss() { el.remove(); }
  root.appendChild(el);
  setTimeout(dismiss, opts.sticky ? 60000 : 6000);
}

/* The failure-path toast: assertive live region, danger variant.
   Every error/failure announcement goes through here (Round 3). */
function toastError(message, opts = {}) {
  toast(message, { ...opts, error: true });
}

/* Dialog primitive: sl-dialog provides the focus trap; we additionally save
   the previously focused element and restore focus on close (focus-restore). */
let lastFocusedElement = null;
let currentModalClose = null;
function openModal(title, bodyHTML, footHTML) {
  /* Mechanical escaping contract (Round 5): body/foot MUST be RawHtml
     produced by the html`` helper (chip()/badge()/banner() results are
     RawHtml too). A plain string is REJECTED — it is never wrapped in
     raw() here, so no caller can bypass the helper's auto-escaping by
     forgetting. The gate executes this guard in Node. */
  for (const part of [bodyHTML, footHTML]) {
    if (part !== undefined && part !== null && !(part instanceof RawHtml)) {
      throw new Error("openModal: body and foot must be RawHtml from the html`` helper, not plain strings");
    }
  }
  lastFocusedElement = document.activeElement;
  const root = document.getElementById("modal-root");
  const restoreFocus = () => {
    if (lastFocusedElement && document.contains(lastFocusedElement)) lastFocusedElement.focus();
    lastFocusedElement = null;
  };
  if (window.customElements && customElements.get("sl-dialog")) {
    setHTML(root, html`<sl-dialog label="${title}" id="app-dialog">
      ${bodyHTML}
      ${footHTML ? html`<div slot="footer">${footHTML}</div>` : ""}
    </sl-dialog>`);
    const dialog = document.getElementById("app-dialog");
    const close = () => { try { dialog.hide(); } catch { cleanup(); } };
    function cleanup() { setHTML(root, html``); currentModalClose = null; restoreFocus(); }
    dialog.addEventListener("sl-after-hide", cleanup, { once: true });
    customElements.whenDefined("sl-dialog").then(() => dialog.show());
    currentModalClose = close;
    return close;
  }
  setHTML(root, html`
    <div class="overlay" id="overlay">
      <div class="modal" role="dialog" aria-modal="true" aria-label="${title}">
        <div class="modal-head"><h3>${title}</h3>
          <button class="icon-btn" id="modal-close" aria-label="Close dialog"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="square"><path d="M5 5l14 14M19 5L5 19"/></svg></button>
        </div>
        <div class="modal-body">${bodyHTML}</div>
        ${footHTML ? html`<div class="modal-foot">${footHTML}</div>` : ""}
      </div>
    </div>`);
  const overlay = document.getElementById("overlay");
  const modalEl = overlay.querySelector(".modal");
  const close = () => { setHTML(root, html``); currentModalClose = null; document.removeEventListener("keydown", onKey); restoreFocus(); };
  currentModalClose = close;
  /* Focus trap for the fallback dialog (Round 3): Tab/Shift+Tab cycle
     inside the modal, focus that escapes is pulled back to the first
     control, Escape closes. Same contract as sl-dialog's trap. */
  const focusables = () => [...modalEl.querySelectorAll(
    "button, sl-button, [href], input, select, textarea, [tabindex]:not([tabindex=\"-1\"])")]
    .filter((el) => !el.disabled);
  function onKey(e) {
    if (e.key === "Escape") { close(); return; }
    if (e.key !== "Tab") return;
    const f = focusables();
    if (!f.length) { e.preventDefault(); return; }
    const first = f[0], last = f[f.length - 1];
    if (!modalEl.contains(document.activeElement)) { e.preventDefault(); first.focus(); }
    else if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }
  document.addEventListener("keydown", onKey);
  overlay.addEventListener("mousedown", (e) => { if (e.target === overlay) close(); });
  document.getElementById("modal-close").addEventListener("click", close);
  const first = overlay.querySelector("input, select, textarea, button, sl-button");
  if (first) first.focus();
  return close;
}

function banner(kind, title, body, retryFn) {
  let retryId = null;
  if (retryFn) {
    retryId = "r" + Math.random().toString(36).slice(2, 8);
    retryHandlers.set(retryId, retryFn);
  }
  return html`<div class="banner ${kind}" role="alert">
    <div class="grow"><strong>${title}</strong><br>${body}</div>
    ${retryFn ? html`<button class="btn small" data-retry="${retryId}">Retry</button>` : ""}
  </div>`;
}

function skeletonRows(n) {
  const row = (window.customElements && customElements.get("sl-skeleton"))
    ? raw(`<sl-skeleton class="skeleton-row" effect="sheen"></sl-skeleton>`)
    : raw(`<div class="skeleton skeleton-row"></div>`);
  return html`<div class="skeleton-stack">${Array.from({ length: n }, () => row)}</div>`;
}

const STATUS_ICONS = {
  documents_pending: raw(`<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="square"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>`),
  in_preparation: raw(`<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="square"><path d="M4 20l4-1L20 7l-3-3L5 16l-1 4z"/></svg>`),
  computed: raw(`<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="square"><rect x="5" y="2" width="14" height="20"/><path d="M8 6h8"/></svg>`),
  ready_to_file: raw(`<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="square"><path d="M22 2 11 13M22 2l-7 20-4-9-9-4 20-7z"/></svg>`),
  filed: raw(`<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="square"><path d="M4 12l5 5L20 6"/></svg>`),
  archived: raw(`<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="square"><rect x="3" y="4" width="18" height="5"/><path d="M5 9v11h14V9M10 13h4"/></svg>`),
};
function chip(status, labelOverride) {
  const icon = STATUS_ICONS[status] || "";
  const label = labelOverride !== undefined ? labelOverride : (LABELS[status] || status);
  if (window.customElements && customElements.get("sl-badge")) {
    return html`<sl-badge class="status-badge st-${status}" pill><span class="sb-icon">${icon}</span>${label}</sl-badge>`;
  }
  return html`<span class="chip st-${status}"><span class="sb-icon">${icon}</span>${label}</span>`;
}

/* Generic badge primitive (StatusBadge family): the ONLY path by which a
   chip/badge may be rendered. Variants: ok / err / warn / neutral, styled
   by the .bv-* token rules in style.css (fallback: .chip.<variant>). */
function badge(variant, label) {
  if (window.customElements && customElements.get("sl-badge")) {
    return html`<sl-badge class="status-badge bv-${variant}" pill>${label}</sl-badge>`;
  }
  return html`<span class="chip ${variant}">${label}</span>`;
}

function emptyState(icon, title, body, actionHTML = "") {
  return html`<div class="empty">
    <div class="empty-icon">${icon}</div>
    <h3>${title}</h3>
    <p class="muted u-empty-body">${body}</p>
    ${actionHTML}
  </div>`;
}

const ICONS = {
  users: raw(`<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="square"><circle cx="9" cy="8" r="3.5"/><path d="M3 20c0-3.3 2.7-5.5 6-5.5s6 2.2 6 5.5"/></svg>`),
  file: raw(`<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="square"><path d="M6 2h8l4 4v16H6z"/><path d="M14 2v4h4"/></svg>`),
  alert: raw(`<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="square"><path d="M12 3 2.5 20h19L12 3z"/><path d="M12 10v4M12 17.5v.5"/></svg>`),
  calc: raw(`<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="square"><rect x="5" y="2" width="14" height="20"/><path d="M8 6h8M8 12h.5M12 12h.5M16 12h.5M8 16h.5M12 16h.5M16 16h.5"/></svg>`),
};

/* ------------------------------------------------------------ routing */

function navigate(view, clientId = null, tab = "overview") {
  route = { view, clientId, tab };
  document.querySelectorAll("[data-nav]").forEach((b) =>
    b.classList.toggle("active", b.dataset.nav === view));
  render();
}

function render() {
  if (route.view === "dashboard") return renderDashboard();
  if (route.view === "clients") return renderClients();
  if (route.view === "client") return renderClient();
  if (route.view === "mismatches") return renderMismatches();
  if (route.view === "module") return renderModule();
}

/* ------------------------------------------------------------ dashboard */

async function renderDashboard() {
  $crumb.textContent = "Dashboard";
  setHTML($view, html`<h1>Practice dashboard</h1>
    <p class="muted u-page-sub">Loading the practice…</p>${skeletonRows(3)}`);
  let d;
  try {
    d = await api("/api/dashboard");
  } catch (e) {
    setHTML($view, html`<div class="page-head"><div class="grow"><h1>Practice dashboard</h1></div></div>
      ${banner("err", "Dashboard did not load.", e.message + " Check the server is running, then retry.", renderDashboard)}`);
    return;
  }
  const counts = d.counts_by_status;
  const dashSort = (key) => html`<button class="th-sort" data-action="dashboard-sort" data-sort="${key}" aria-label="Sort by ${key}">${{ name: "Client", pan: "PAN", status: "Status" }[key]}${dashState.sortKey === key ? (dashState.sortDir === 1 ? " ↑" : " ↓") : ""}</button>`;
  const dashTh = (key, label) => html`<th scope="col" aria-sort="${dashState.sortKey === key ? (dashState.sortDir === 1 ? "ascending" : "descending") : "none"}">${dashSort(key)}</th>`;
  const dashVal = (c) => dashState.sortKey === "status" ? PIPELINE.indexOf(c.status)
    : String(c[dashState.sortKey] || "").toLowerCase();
  const recentSorted = [...d.recent].sort((a, b) =>
    (dashVal(a) < dashVal(b) ? -1 : dashVal(a) > dashVal(b) ? 1 : 0) * dashState.sortDir);
  /* Day book (Round 5): the dashboard's hero surface is the practice
     ledger itself — the recently updated folios as ruled ledger rows
     with folio references, closed by a double-ruled totals row that
     balances Refund against Payable across the folios shown. It is
     the same Table primitive as the other surfaces, stack class
     included, so it stacks at 390px like the rest. */
  const totalRefund = recentSorted.reduce((sum, c) => sum + (c.last_refund || 0), 0);
  const totalPayable = recentSorted.reduce((sum, c) => sum + (c.last_payable || 0), 0);
  const dayBook = html`
    <section class="ledger-book" aria-label="Day book — recently updated folios">
      <div class="ledger-head">
        <span class="folio">Day book · Recently updated</span>
        <button class="btn small" data-action="goto-clients">All clients</button>
      </div>
      <div class="table-wrap"><table class="stack">
        <thead><tr><th scope="col">Folio</th>${dashTh("name")}${dashTh("pan")}${dashTh("status")}<th scope="col">Computation</th><th scope="col">Refund</th><th scope="col">Payable</th></tr></thead>
        <tbody>${recentSorted.map((c) => html`
          <tr class="clickable" data-client="${c.id}" tabindex="0">
            <td data-th="Folio"><span class="folio">C-${c.id}</span></td>
            <td data-th="Client"><button class="row-open" data-action="open-client" data-id="${c.id}">${c.name}</button></td>
            <td data-th="PAN"><span class="pan">${c.pan}</span></td>
            <td data-th="Status">${chip(c.status)}</td>
            <td data-th="Computation">${c.has_computation ? badge("ok", "Computed") : html`<span class="muted">Not yet</span>`}</td>
            <td data-th="Refund" class="num">${c.last_refund ? inr(c.last_refund) : "—"}</td>
            <td data-th="Payable" class="num">${c.last_payable ? inr(c.last_payable) : "—"}</td>
          </tr>`)}
          <tr class="ledger-totals">
            <td data-th="Totals" colspan="5">Totals — folios above</td>
            <td data-th="Refund" class="num">${inr(totalRefund)}</td>
            <td data-th="Payable" class="num">${inr(totalPayable)}</td>
          </tr>
        </tbody>
      </table></div>
    </section>`;
  /* Ledger index (Round 5): the filing pipeline as the index page of
     the ledger — one ruled entry per stage with its folio count and
     the running balance of folios up to that stage. Opening an entry
     works that stage's clients. This replaces the stat-card row and
     the segmented pipeline bar as the dashboard's skeleton. */
  let running = 0;
  const ledgerIndex = html`
    <section class="ledger-book u-mt16" aria-label="Ledger index — filing pipeline">
      <div class="ledger-head">
        <span class="folio">Ledger index · Filing pipeline</span>
        <span class="small muted">Open a stage to work its folios</span>
      </div>
      ${PIPELINE.map((s) => {
        running += counts[s];
        return html`<button class="ledger-idx" data-action="goto-status" data-status="${s}">
          <span class="ledger-idx-stage">${chip(s)}</span>
          <span class="ledger-idx-count num">${counts[s]}</span>
          <span class="small muted">folio${counts[s] === 1 ? "" : "s"}</span>
          <span class="grow"></span>
          <span class="ledger-idx-balance">Running total <span class="num">${running}</span></span>
        </button>`;
      })}
    </section>`;
  setHTML($view, html`
    <div class="page-head">
      <div class="grow"><h1>Practice dashboard</h1>
      <p>${d.total_clients} active client${d.total_clients === 1 ? "" : "s"} · ${d.clients_with_computation} with a computation · AY 2026-27</p></div>
      <button class="btn primary" data-action="add-client">Add client</button>
      <button class="btn" data-action="goto-mismatches">Open mismatch centre</button>
    </div>
    ${d.total_clients === 0 ? html`<div class="card">${emptyState(ICONS.users,
      "No clients yet",
      "Add your first client to the master. Every module — income tax today, TDS and notices next — reads from this one list.",
      html`<button class="btn primary" data-action="add-client">Add your first client</button>`)}</div>` : html`${dayBook}${ledgerIndex}`}
  `);
}

/* Dashboard table sort state, persisted like the client-list state. */
let dashState = { sortKey: "name", sortDir: 1 };
try { Object.assign(dashState, JSON.parse(localStorage.getItem("tc-dashboard") || "{}")); } catch { /* defaults */ }

/* ------------------------------------------------------------ client form */

let formClient = null;
function clientForm(client = null) {
  const isEdit = !!client;
  formClient = client;
  const c = client || { name: "", pan: "", dob: "", email: "", phone: "", filing_type: "ITR-1" };
  openModal(isEdit ? "Edit client" : "Add client", html`
    <form id="client-form" novalidate>
      <div class="field" data-f="name"><label for="f-name">Full name</label>
        <input class="input" id="f-name" value="${c.name}" autocomplete="off" required>
        <span class="err-msg hidden"></span></div>
      <div class="field" data-f="pan"><label for="f-pan">PAN</label>
        <input class="input u-pan-input" id="f-pan" value="${c.pan}" autocomplete="off" maxlength="10">
        <span class="help">Five letters, four digits, one letter — for example ABCDE1234F.</span>
        <span class="err-msg hidden"></span></div>
      <div class="grid two">
        <div class="field"><label for="f-dob">Date of birth</label>
          <input class="input" id="f-dob" type="date" value="${c.dob}"></div>
        <div class="field"><label for="f-type">Filing type</label>
          <select class="input" id="f-type">${["ITR-1","ITR-2","ITR-3","ITR-4","ITR-5","ITR-6","ITR-7"]
            .map((t) => html`<option ${t === c.filing_type ? raw("selected") : ""}>${t}</option>`)}</select></div>
      </div>
      <div class="grid two">
        <div class="field"><label for="f-email">Email</label>
          <input class="input" id="f-email" type="email" value="${c.email}" autocomplete="off"></div>
        <div class="field"><label for="f-phone">Phone</label>
          <input class="input" id="f-phone" value="${c.phone}" autocomplete="off"></div>
      </div>
      <div id="form-error"></div>
    </form>`,
    html`<sl-button data-action="modal-close">Cancel</sl-button>
     <sl-button variant="primary" data-action="client-save">${isEdit ? "Save changes" : "Add client"}</sl-button>`);
}

async function submitClientForm() {
  const client = formClient;
  const isEdit = !!client;
  {
    const data = {
      name: document.getElementById("f-name").value.trim(),
      pan: document.getElementById("f-pan").value.trim().toUpperCase(),
      dob: document.getElementById("f-dob").value,
      email: document.getElementById("f-email").value.trim(),
      phone: document.getElementById("f-phone").value.trim(),
      filing_type: document.getElementById("f-type").value,
    };
    let valid = true;
    const nameF = document.querySelector('[data-f="name"]');
    const panF = document.querySelector('[data-f="pan"]');
    for (const [f, bad, msg] of [
      [nameF, !data.name, "Enter the client's name."],
      [panF, !/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(data.pan), "PAN must look like ABCDE1234F."],
    ]) {
      f.classList.toggle("invalid", bad);
      const e = f.querySelector(".err-msg");
      e.textContent = bad ? msg : "";
      e.classList.toggle("hidden", !bad);
      if (bad) valid = false;
    }
    if (!valid) return;
    try {
      if (isEdit) {
        await api(`/api/clients/${client.id}`, {
          method: "PATCH", headers: { "Content-Type": "application/json" },
          body: JSON.stringify(data),
        });
        toast("Client updated.");
        if (currentModalClose) currentModalClose();
        render();
      } else {
        const created = await api("/api/clients", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify(data),
        });
        toast(`Client added: ${created.name}`, {
          actionLabel: "Undo",
          onAction: async () => { await api(`/api/clients/${created.id}/archive`, { method: "POST" }); render(); },
        });
        if (currentModalClose) currentModalClose();
        navigate("client", created.id);
      }
    } catch (e) {
      setHTML(document.getElementById("form-error"),
        banner("err", "Not saved.", e.message));
    }
  }
}

/* ------------------------------------------------------------ clients list */

let listState = { q: "", status: "", archived: false, selected: new Set(), sortKey: "name", sortDir: 1, page: 1, pageSize: 25, seq: 0 };
let mismatchByClient = {};
/* Mismatch counts change only when documents/computations change, so
   loadList() reuses this cache (Round 3) instead of refetching
   /api/mismatches on every list load; mutations invalidate it. */
let mismatchCache = null;
let mismatchDataCache = null;
function invalidateMismatches() { mismatchCache = null; mismatchDataCache = null; }
/* The full /api/mismatches payload is cached ONCE and shared by every
   consumer — loadList() (via fetchMismatchMap), renderMismatches() and
   loadMode() (Round 4 defect 9: they previously fetched directly,
   bypassing the Round 3 cache). invalidateMismatches() is the single
   invalidation point, called at every mutation that can change counts
   (document intake, computation, archive/restore, bulk actions). */
async function fetchMismatchData() {
  if (mismatchDataCache) return mismatchDataCache;
  mismatchDataCache = await api("/api/mismatches");
  return mismatchDataCache;
}
async function fetchMismatchMap() {
  if (mismatchCache) return mismatchCache;
  const mm = await fetchMismatchData();
  mismatchCache = Object.fromEntries(mm.entries.map((e) => [e.client_id, e.mismatches]));
  return mismatchCache;
}
/* Single writer for persisted list state: filters AND sort AND page
   size (Round 3 — sort state is persisted like the other list state). */
function saveListState() {
  localStorage.setItem("tc-list", JSON.stringify({
    q: listState.q, status: listState.status, archived: listState.archived,
    sortKey: listState.sortKey, sortDir: listState.sortDir, pageSize: listState.pageSize,
  }));
}

/* Set by the top-bar global search Enter handler. An explicit search is
   newer user intent than the persisted filter, so it wins over saved.q
   in renderClients() (Round 2 defect 5 — previously the saved filter
   silently overwrote the just-typed query). */
let explicitSearchQ = null;

async function renderClients() {
  $crumb.textContent = "Clients";
  const saved = JSON.parse(localStorage.getItem("tc-list") || "{}");
  listState = { ...listState, ...saved, selected: new Set() };
  if (explicitSearchQ !== null) {
    listState.q = explicitSearchQ;
    explicitSearchQ = null;
    /* Persist the override (Round 3): without this, leaving and
       returning to Clients restored the stale saved q. */
    localStorage.setItem("tc-list", JSON.stringify({ ...saved, q: listState.q }));
  }
  setHTML($view, html`
    <div class="page-head">
      <div class="grow"><h1>Clients</h1><p>The one client master every module reads from.</p></div>
      <button class="btn" data-action="export-csv">Export CSV</button>
      <button class="btn primary" data-action="add-client">Add client</button>
    </div>
    <div class="card">
      <div class="card-head u-card-wrap">
        <div class="toolbar u-toolbar-grow">
          <sl-input class="search-input u-search-input" id="list-q" data-input="list-q" clearable placeholder="Filter by name or PAN" value="${listState.q}" aria-label="Filter clients"></sl-input>
          <sl-select class="filter-select u-field-narrow" id="list-status" data-change="list-status" value="${listState.status}" aria-label="Filter by status">
            <sl-option value="">All statuses</sl-option>
            ${PIPELINE.map((s) => html`<sl-option value="${s}">${LABELS[s]}</sl-option>`)}
          </sl-select>
          <label class="small u-check-label">
            <input type="checkbox" id="list-archived" data-change="list-archived" ${listState.archived ? "checked" : ""}> Show archived</label>
        </div>
        <span class="small muted" id="list-count"></span>
      </div>
      <div id="bulk-bar"></div>
      <div id="list-body">${skeletonRows(4)}</div>
    </div>`);
  loadList();
}

/* SearchInput primitive: built-in 250ms debounce + sequence guard in
   loadList. The delegated sl-input/sl-clear handler (ACTIONS.input)
   drives this — exactly one event path (Round 2 defect 9). */
const debouncedListLoad = debounce(() => { listState.page = 1; saveListState(); loadList(); }, 250);

const SORTABLE = { name: "Client", pan: "PAN", status: "Status", money: "Refund / Payable" };
/* Table pager pattern (Round 3): Previous/Next plus a windowed run of
   page-number buttons (all pages when <= 7, else first/last/current±1
   with the gaps collapsed into the window edges) and a page-size
   select — applied consistently wherever the Table primitive paginates. */
function pageNumbers(page, totalPages) {
  let pages;
  if (totalPages <= 7) pages = Array.from({ length: totalPages }, (_, i) => i + 1);
  else {
    const keep = new Set([1, totalPages, page - 1, page, page + 1]);
    pages = [...keep].filter((n) => n >= 1 && n <= totalPages).sort((a, b) => a - b);
  }
  return pages.map((n) => html`<button class="btn small ${n === page ? "primary" : ""}" data-action="list-page-num" data-page-num="${n}" ${n === page ? raw('aria-current="page"') : ""}>${n}</button>`);
}
function sortClients(clients) {
  const k = listState.sortKey, d = listState.sortDir;
  const val = (c) => k === "money" ? (c.last_refund || 0) - (c.last_payable || 0)
    : k === "status" ? PIPELINE.indexOf(c.status)
    : String(c[k] || "").toLowerCase();
  return [...clients].sort((a, b) => (val(a) < val(b) ? -1 : val(a) > val(b) ? 1 : 0) * d);
}

async function loadList() {
  const body = document.getElementById("list-body");
  if (!body) return;
  const mySeq = ++listState.seq;
  const params = new URLSearchParams();
  if (listState.q) params.set("q", listState.q);
  if (listState.status) params.set("status", listState.status);
  if (listState.archived) params.set("include_archived", "true");
  let data;
  try {
    data = await api("/api/clients?" + params.toString());
    try {
      mismatchByClient = await fetchMismatchMap();
    } catch { mismatchByClient = mismatchCache || {}; }
  } catch (e) {
    if (mySeq !== listState.seq) return;
    setHTML(body, banner("err", "Client list did not load.", e.message + " Retry once the server responds.", loadList));
    return;
  }
  if (mySeq !== listState.seq) return; /* out-of-order response guard */
  const all = sortClients(data.clients);
  const totalPages = Math.max(1, Math.ceil(all.length / listState.pageSize));
  if (listState.page > totalPages) listState.page = totalPages;
  const clients = all.slice((listState.page - 1) * listState.pageSize, listState.page * listState.pageSize);
  document.getElementById("list-count").textContent =
    `${all.length} client${all.length === 1 ? "" : "s"}`;
  if (!all.length) {
    setHTML(body, emptyState(ICONS.users,
      listState.q || listState.status ? "No clients match" : "No clients yet",
      listState.q || listState.status
        ? "Nothing matches this filter. Clear it to see the full master."
        : "Add a client to start a filing pipeline.",
      (listState.q || listState.status)
        ? html`<button class="btn" data-action="clear-filters">Clear filters</button>`
        : html`<button class="btn primary" data-action="add-client">Add client</button>`));
    renderBulkBar();
    return;
  }
  const thSort = (key) => html`<button class="th-sort" data-action="list-sort" data-sort="${key}" aria-label="Sort by ${SORTABLE[key]}">${SORTABLE[key]}${listState.sortKey === key ? (listState.sortDir === 1 ? " ↑" : " ↓") : ""}</button>`;
  const ariaSort = (key) => listState.sortKey === key ? (listState.sortDir === 1 ? "ascending" : "descending") : "none";
  const thSortable = (key) => html`<th scope="col" aria-sort="${ariaSort(key)}">${thSort(key)}</th>`;
  setHTML(body, html`<div class="table-wrap"><table class="stack">
    <thead><tr>
      <th scope="col"><input type="checkbox" id="sel-all" data-change="sel-all" aria-label="Select all clients"></th>
      ${thSortable("name")}${thSortable("pan")}<th scope="col">Form</th>${thSortable("status")}<th scope="col">Documents</th><th scope="col">Computation</th>${thSortable("money")}<th scope="col">Mismatches</th>
    </tr></thead>
    <tbody>${clients.map((c) => html`
      <tr class="clickable" data-client="${c.id}" tabindex="0" aria-label="Open ${c.name}">
        <td data-th="Select"><input type="checkbox" class="row-sel" data-change="row-sel" data-id="${c.id}" ${listState.selected.has(c.id) ? "checked" : ""} aria-label="Select ${c.name}"></td>
        <td data-th="Client"><button class="row-open" data-action="open-client" data-id="${c.id}">${c.name}</button></td>
        <td data-th="PAN"><span class="pan">${c.pan}</span></td>
        <td data-th="Form">${c.filing_type}</td>
        <td data-th="Status">${c.archived ? chip("archived") : chip(c.status)}</td>
        <td data-th="Documents">${c.has_documents ? "Received" : html`<span class="muted">Pending</span>`}</td>
        <td data-th="Computation">${c.has_computation ? badge("ok", "Done") : html`<span class="muted">—</span>`}</td>
        <td data-th="Refund / Payable" class="num">${c.has_computation ? (c.last_refund ? inr(c.last_refund) + " refund" : c.last_payable ? inr(c.last_payable) + " payable" : "Nil") : html`<span class="muted">—</span>`}</td>
        <td data-th="Mismatches" class="num">${mismatchByClient[c.id] ? html`<span class="ledger-red">${mismatchByClient[c.id]}</span>` : "0"}</td>
      </tr>`)}</tbody></table></div>
    <div class="pager"><span class="small muted">Page ${listState.page} of ${totalPages}</span>
      <label class="small muted pager-rows">Rows <select class="input pager-size" id="page-size" data-change="page-size" aria-label="Rows per page">${[10, 25, 50].map((n) => html`<option value="${n}" ${n === listState.pageSize ? "selected" : ""}>${n}</option>`)}</select></label>
      <span class="grow"></span>
      ${pageNumbers(listState.page, totalPages)}
      <button class="btn small" data-action="list-page" data-page="prev" ${listState.page <= 1 ? "disabled" : ""}>Previous</button>
      <button class="btn small" data-action="list-page" data-page="next" ${listState.page >= totalPages ? "disabled" : ""}>Next</button></div>`);
  /* No listeners are bound here (Round 5 delegation): rows, sort,
     pager and selection all dispatch through the root handlers to
     ACTIONS, which read listState / listPageClients at event time. */
  listPageClients = clients;
  const allBox = document.getElementById("sel-all");
  const selOnPage = clients.filter((c) => listState.selected.has(c.id)).length;
  allBox.indeterminate = selOnPage > 0 && selOnPage < clients.length;
  allBox.checked = clients.length > 0 && selOnPage === clients.length;
  renderBulkBar();
}

/* Clients on the currently rendered list page — read by the delegated
   select-all handler. */
let listPageClients = [];

function renderBulkBar() {
  const bar = document.getElementById("bulk-bar");
  if (!bar) return;
  const n = listState.selected.size;
  if (!n) { setHTML(bar, html``); return; }
  setHTML(bar, html`<div class="toolbar bulk-bar">
    <strong class="small">${n} selected</strong>
    <button class="btn small" data-action="bulk-advance">Advance one stage</button>
    <button class="btn small" data-action="bulk-archive">Archive</button>
    <span class="small muted" id="bulk-status" aria-live="polite">Clients that cannot advance are reported, not silently skipped.</span>
  </div>`);
}

function setBulkBusy(busy, label) {
  const bar = document.getElementById("bulk-bar");
  if (bar) bar.querySelectorAll("button").forEach((b) => { b.disabled = busy; });
  const st = document.getElementById("bulk-status");
  if (st && label) st.textContent = label;
}

async function bulkArchive() {
  const n = listState.selected.size;
  const setBusy = setBulkBusy;
  {
    setBusy(true, `Archiving ${n} client${n === 1 ? "" : "s"}…`);
    try {
      await api("/api/clients/bulk", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ client_ids: [...listState.selected], archive: true }),
      });
      toast(`${n} client${n === 1 ? "" : "s"} archived.`);
      listState.selected.clear();
      invalidateMismatches();
      loadList();
    } catch (e) {
      toastError(`Archive failed. ${e.message} Archived 0 of ${n} in this attempt — check the server and try again.`, { sticky: true });
    } finally {
      setBusy(false, "Clients that cannot advance are reported, not silently skipped.");
    }
  }
}

async function bulkAdvance() {
  const n = listState.selected.size;
  const setBusy = setBulkBusy;
  {
    setBusy(true, `Advancing ${n} client${n === 1 ? "" : "s"}…`);
    /* Count-accurate result messaging (Round 4 defect 10): moved/blocked
       live OUTSIDE the try, so the outer catch can report what the
       attempt actually did — per-client successes are kept by design,
       and a later failure (e.g. the list reload throwing) must not be
       reported as "nothing changed" when some statuses did change. */
    let moved = 0; const blocked = [];
    try {
    const clients = await api("/api/clients?include_archived=true");
    const byId = Object.fromEntries(clients.clients.map((c) => [c.id, c]));
    for (const id of listState.selected) {
      const c = byId[id];
      if (!c) { blocked.push(`Client ${id}: no longer in the list`); continue; }
      const idx = PIPELINE.indexOf(c.status);
      if (idx === PIPELINE.length - 1) { blocked.push(`${c.name}: already Filed`); continue; }
      try {
        await api(`/api/clients/${id}/status`, {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status: PIPELINE[idx + 1] }),
        });
        moved++;
      } catch (e) { blocked.push(`${c.name}: ${e.message}`); }
    }
    if (blocked.length) toastError(`Advanced ${moved} of ${n}. Blocked — ${blocked.join(" · ")}`, { sticky: true });
    else toast(`Advanced ${moved} client${moved === 1 ? "" : "s"}.`);
    listState.selected.clear();
    invalidateMismatches();
    loadList();
    } catch (e) {
      if (moved || blocked.length) {
        toastError(`Advance stopped early. ${e.message} So far: advanced ${moved} of ${n}${blocked.length ? `; blocked — ${blocked.join(" · ")}` : ""}. Statuses already changed stay changed — re-select the rest and try again.`, { sticky: true });
      } else {
        toastError(`Advance failed. ${e.message} Advanced 0 of ${n} — no statuses were changed by this attempt. Try again.`, { sticky: true });
      }
    } finally {
      setBusy(false, "Clients that cannot advance are reported, not silently skipped.");
    }
  }
}

/* ------------------------------------------------------------ client workspace */

async function renderClient() {
  const id = route.clientId;
  $crumb.textContent = "Client workspace";
  setHTML($view, skeletonRows(4));
  let c;
  try {
    c = await api(`/api/clients/${id}`);
  } catch (e) {
    setHTML($view, banner("err", "Client did not load.", e.message, renderClient));
    return;
  }
  const idx = PIPELINE.indexOf(c.status);
  activeClient = c;
  setHTML($view, html`
    <div class="page-head">
      <div class="grow">
        <button class="btn ghost small u-pad-left0" data-action="goto-clients"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="square"><path d="M19 12H5M11 6l-6 6 6 6"/></svg> All clients</button>
        <h1>${c.name}</h1>
        <p><span class="pan">${c.pan}</span> · ${c.filing_type} · AY 2026-27
        ${c.dob ? ` · DOB ${c.dob}` : ""}${c.email ? ` · ${c.email}` : ""}${c.phone ? ` · ${c.phone}` : ""}</p>
      </div>
      ${c.archived ? chip("archived") : chip(c.status)}
    </div>
    ${c.archived ? html`<div class="banner warn u-mb16"><div class="grow">
      <strong>This client is archived.</strong><br>Documents, edits and status changes are locked until the client is restored.</div>
      <button class="btn small" data-action="restore-client">Restore client</button></div>` : ""}
    <div class="card card-pad u-mb16">
      <div class="toolbar pipeline-toolbar">
        <div class="grow">
          <div class="micro">Filing pipeline</div>
          <div class="pipeline-bar" aria-hidden="true">${PIPELINE.map((s, i) => html`<span class="${i <= idx ? "on" : ""}"></span>`)}</div>
          <div class="small muted u-mt8">Computed, Ready to file and Filed need a stored computation — run it in the Computation tab.</div>
        </div>
        <select class="input u-field-mid" id="status-select" ${c.archived ? "disabled" : ""} aria-label="Set filing status">
          ${PIPELINE.map((s) => html`<option value="${s}" ${s === c.status ? "selected" : ""}>${LABELS[s]}</option>`)}
        </select>
        <button class="btn" data-action="status-set" ${c.archived ? "disabled" : ""}>Set status</button>
        ${idx < PIPELINE.length - 1 ? html`<button class="btn primary" data-action="status-next" ${c.archived ? "disabled" : ""}>Advance to ${LABELS[PIPELINE[idx + 1]]}</button>` : ""}
      </div>
      <div id="status-error" class="u-mt12"></div>
      <div class="toolbar u-mt12">
        <button class="btn small" data-action="edit-client" ${c.archived ? "disabled" : ""}>Edit details</button>
        ${c.archived ? "" : html`<button class="btn small danger" data-action="archive-client">Archive client</button>`}
        <button class="btn small" data-action="export-summary" ${c.has_computation ? "" : raw("disabled title='Run a computation first'")}>Download summary (.txt)</button>
      </div>
    </div>
    <div class="folio">Folio C-${c.id} · Client workspace</div>
    <sl-tab-group id="client-tabs">
      ${TAB_LABELS.map(([t, long, short]) =>
        html`<sl-tab slot="nav" panel="${t}" ${route.tab === t ? "active" : ""}><span class="tab-long">${long}</span><span class="tab-short">${short}</span></sl-tab>`)}
      ${TAB_LABELS.map(([t]) =>
        html`<sl-tab-panel name="${t}" ${route.tab === t ? "active" : ""}><div class="tab-body-slot" data-tab-body="${t}"></div></sl-tab-panel>`)}
    </sl-tab-group>`);
  renderTab(c);
}

/* Workspace tabs: full labels, with compact labels at ≤480px (the
   Tabs primitive's responsive rule — style.css swaps .tab-long /
   .tab-short) so no label ever truncates mid-word at 390px. */
const TAB_LABELS = [
  ["overview", "Overview", "Overview"],
  ["documents", "Documents", "Docs"],
  ["computation", "Computation", "Compute"],
  ["mismatches", "Mismatches", "Mismatch"],
];

async function setClientStatus(status) {
  const id = route.clientId;
  try {
    await api(`/api/clients/${id}/status`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
    toast(`Status: ${LABELS[status]}`);
    renderClient();
  } catch (e) {
    setHTML(document.getElementById("status-error"),
      banner("err", "Status not changed.", e.message));
  }
}

async function doArchive(c) {
  try {
    await api(`/api/clients/${c.id}/archive`, { method: "POST" });
    invalidateMismatches();
    toast("Client archived.", {
      actionLabel: "Undo",
      onAction: async () => {
        try {
          await api(`/api/clients/${c.id}/restore`, { method: "POST" });
          invalidateMismatches();
          renderClient();
        } catch (e) { toastError(`Restore failed. ${e.message}`, { sticky: true }); }
      },
    });
    renderClient();
  } catch (e) {
    toastError(`Client was not archived. ${e.message} Try again once the server responds.`, { sticky: true });
  }
}

async function archiveClientFlow() {
  const c = activeClient;
  if (!c) return;
  if (c.status !== "filed") { await doArchive(c); return; }
  /* Filed clients get a Dialog-primitive confirmation (Round 2 defect 7 —
     native confirm() bypassed sl-dialog's focus trap + focus restore). */
  openModal("Archive filed client?", html`
    <p class="u-m0">Archive ${c.name}? This client is marked Filed.
    Archiving hides the client from the dashboard; nothing is deleted.</p>`,
    html`<sl-button data-action="modal-close">Cancel</sl-button>
     <sl-button variant="danger" data-action="archive-confirm">Archive client</sl-button>`);
}

async function restoreClientFlow() {
  const c = activeClient;
  if (!c) return;
  try {
    await api(`/api/clients/${c.id}/restore`, { method: "POST" });
    invalidateMismatches();
    toast("Client restored.");
    renderClient();
  } catch (e) {
    toastError(`Client was not restored. ${e.message}`, { sticky: true });
  }
}

let activeClient = null;
async function renderTab(c) {
  activeClient = c;
  const body = document.querySelector(`[data-tab-body="${route.tab}"]`) || document.getElementById("tab-body");
  if (route.tab === "overview") return tabOverview(body, c);
  if (route.tab === "documents") return tabDocuments(body, c);
  if (route.tab === "computation") return tabComputation(body, c);
  if (route.tab === "mismatches") return tabMismatches(body, c);
}

function tabOverview(body, c) {
  const events = (c.events || []).map((e) => html`
    <tr><td class="muted u-nowrap">${new Date(e.ts).toLocaleString("en-IN")}</td>
    <td>${e.detail || e.kind}</td></tr>`);
  setHTML(body, html`<div class="grid two">
    <div class="card card-pad">
      <h3 class="u-mb8">Client record</h3>
      <div class="kv"><span class="k">Name</span><span class="v">${c.name}</span></div>
      <div class="kv"><span class="k">PAN</span><span class="v">${c.pan}</span></div>
      <div class="kv"><span class="k">Filing type</span><span class="v">${c.filing_type}</span></div>
      <div class="kv"><span class="k">Date of birth</span><span class="v">${c.dob || "—"}</span></div>
      <div class="kv"><span class="k">Email</span><span class="v">${c.email || "—"}</span></div>
      <div class="kv"><span class="k">Phone</span><span class="v">${c.phone || "—"}</span></div>
      <div class="kv"><span class="k">Documents</span><span class="v">${c.has_documents ? "Received" : "Not received"}</span></div>
      <div class="kv"><span class="k">Computation</span><span class="v">${c.has_computation ? "Done" : "Not run"}</span></div>
    </div>
    <div class="card">
      <div class="card-head"><h3>Activity</h3></div>
      ${events.length ? html`<div class="table-wrap"><table><tbody>${events}</tbody></table></div>`
        : html`<div class="card-pad muted">No activity recorded yet.</div>`}
    </div>
  </div>`);
}

function tabDocuments(body, c) {
  setHTML(body, html`
    <div class="grid two">
      <div class="card card-pad">
        <h3>Drop the client's documents</h3>
        <p class="muted small">PDFs are read in memory and discarded — only the extracted figures are kept. Scanned PDFs route to OCR automatically.</p>
        <form id="upload-form" data-submit="upload-docs">
          ${[["form16", "Form 16", "Employer TDS certificate"],
             ["ais", "AIS", "Annual Information Statement"],
             ["form26as", "Form 26AS", "Tax credit statement"]].map(([k, label, sub]) => html`
            <div class="field u-mb12">
              <label for="up-${k}">${label} <span class="faint">· ${sub}</span></label>
              <div class="dropzone" data-dz="${k}">
                <div class="dz-title">Drop the ${label} PDF here</div>
                <div class="small muted">or</div>
                <button type="button" class="btn small" data-action="browse-file" data-key="${k}">Browse files</button>
                <div class="small u-mt8" data-chosen="${k}"></div>
                <input type="file" id="up-${k}" data-change="doc-file" data-key="${k}" accept="application/pdf,.pdf" class="hidden">
              </div>
            </div>`)}
          <div id="upload-error"></div>
          <div id="upload-steps"></div>
          <button class="btn primary" id="upload-go" disabled>Read documents</button>
          <span class="small muted u-ml8">Choose at least one PDF to continue.</span>
        </form>
      </div>
      <div>
        <div class="card card-pad u-mb16">
          <h3>No PDFs? Enter figures</h3>
          <p class="muted small">Type the client's figures directly. They are stored as the client's document set, so the computation and mismatch check work the same way.</p>
          <button class="btn" data-action="manual-open" ${c.archived ? "disabled" : ""}>Enter figures manually</button>
        </div>
        <div class="card card-pad">
          <h3>Current document set</h3>
          <div id="doc-state">${c.has_documents
            ? html`<p class="small">A document set is on file for this client. Reading new documents replaces it.</p>`
            : emptyState(ICONS.file, "Nothing on file", "No documents or figures yet. Drop the PDFs, or enter figures manually.")}</div>
        </div>
      </div>
    </div>`);
  /* Upload state lives at module level; the delegated change / drop /
     submit handlers read it at event time (Round 5). */
  uploadState = { client: c, chosen: { form16: null, ais: null, form26as: null } };
  refreshUploadGo();
}

let uploadState = null;
function refreshUploadGo() {
  const go = document.getElementById("upload-go");
  if (!go || !uploadState) return;
  go.disabled = !Object.values(uploadState.chosen).some(Boolean) || uploadState.client.archived;
}
function setChosenFile(key, file) {
  if (!uploadState) return;
  uploadState.chosen[key] = file || null;
  const label = document.querySelector(`[data-chosen="${key}"]`);
  if (label) setHTML(label, file
    ? (file.name.toLowerCase().endsWith(".pdf")
        ? badge("ok", file.name)
        : badge("err", `${file.name} — not a PDF. Choose the digital PDF.`))
    : html``);
  refreshUploadGo();
}
async function submitUpload() {
  const c = uploadState.client;
  const go = document.getElementById("upload-go");
  const fd = new FormData();
  for (const [k, f] of Object.entries(uploadState.chosen)) if (f) fd.append(k, f);
  const steps = document.getElementById("upload-steps");
  setHTML(steps, html`<div class="progress-steps u-my12">
    <div class="step now">Reading documents…</div>
    <div class="step">Extracting figures</div>
    <div class="step">Saving the document set</div></div>`);
  go.disabled = true;
  try {
    const r = await api(`/api/clients/${c.id}/documents`, { method: "POST", body: fd });
    setHTML(steps, html`<div class="banner ok u-my12"><div class="grow">
      <strong>Documents read.</strong><br>${r.note}</div></div>`);
    invalidateMismatches();
    toast("Documents read. Status moved to In preparation.");
    setTimeout(() => navigate("client", c.id, "computation"), 900);
  } catch (err) {
    setHTML(steps, html``);
    setHTML(document.getElementById("upload-error"),
      banner("err", "Documents were not read.", err.message + " Fix the file and try again — nothing was saved."));
    go.disabled = false;
  }
}

const MANUAL_FIELDS = [
  ["employer_name", "Employer name", "text"],
  ["gross_salary", "Gross salary (₹)", "number"],
  ["hra_received", "HRA received (₹)", "number"],
  ["basic_plus_da", "Basic + DA (₹)", "number"],
  ["rent_paid_annual", "Rent paid per year (₹)", "number"],
  ["professional_tax", "Professional tax (₹)", "number"],
  ["savings_interest", "Savings interest (₹)", "number"],
  ["deposit_interest", "FD / deposit interest (₹)", "number"],
  ["dividends", "Dividends (₹)", "number"],
  ["deduction_80c", "80C deductions (₹)", "number"],
  ["deduction_80d", "80D deductions (₹)", "number"],
  ["tds_salary", "TDS on salary (₹)", "number"],
  ["tds_other", "TDS other (₹)", "number"],
];
let manualClient = null;
function manualFigures(c) {
  manualClient = c;
  openModal(`Enter figures — ${c.name}`, html`
    <form id="manual-form">
      <div class="grid two">
      ${MANUAL_FIELDS.map(([k, label, type]) => html`
        <div class="field"><label for="m-${k}">${label}</label>
          <input class="input" id="m-${k}" type="${type}" ${type === "number" ? raw('min="0" step="1"') : ""} value=""></div>`)}
      </div>
      <div class="field"><label for="m-metro">City type for HRA</label>
        <select class="input" id="m-metro"><option value="true">Metro (50% of basic + DA)</option><option value="false">Non-metro (40%)</option></select></div>
      <div id="manual-error"></div>
    </form>`,
    html`<sl-button data-action="modal-close">Cancel</sl-button>
     <sl-button variant="primary" data-action="manual-save">Save figures</sl-button>`);
}

async function saveManualFigures() {
  const c = manualClient;
  const data = { metro: document.getElementById("m-metro").value === "true" };
  for (const [k, , type] of MANUAL_FIELDS) {
    const v = document.getElementById("m-" + k).value;
    data[k] = type === "number" ? Number(v || 0) : v;
  }
  try {
    await api(`/api/clients/${c.id}/prepare`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    });
    toast("Figures saved. Run the computation when ready.");
    if (currentModalClose) currentModalClose();
    navigate("client", c.id, "computation");
  } catch (e) {
    setHTML(document.getElementById("manual-error"),
      banner("err", "Figures not saved.", e.message));
  }
}

async function tabComputation(body, c) {
  setHTML(body, skeletonRows(2));
  let result = null;
  try {
    result = await api(`/api/clients/${c.id}/computation`);
  } catch { result = null; }
  if (!result) {
    setHTML(body, html`<div class="card">${emptyState(ICONS.calc,
      "No computation yet",
      c.has_documents
        ? "Documents are on file. Run the computation to compare the old and new regimes."
        : "Add documents or enter figures first — the computation needs the client's numbers.",
      c.has_documents
        ? html`<button class="btn primary" data-action="run-compute">Run computation</button>`
        : html`<button class="btn primary" data-action="goto-tab" data-tab="documents">Go to documents</button>`)}</div>
      <div id="compute-error" class="u-mt12"></div>`);
  } else {
    const t = result.tax;
    const card = (key, title) => {
      const r = t.results[key];
      const rec = t.recommended_regime === key;
      return html`<div class="card regime-card ${rec ? "recommended" : ""}">
        <div class="toolbar"><h3>${title}</h3><span class="grow"></span>
        ${rec ? chip("ready_to_file", "Recommended") : ""}</div>
        <div class="kv"><span class="k">Total income</span><span class="v">${inr(r.total_income)}</span></div>
        <div class="kv"><span class="k">Tax before cess</span><span class="v">${inr(r.tax_on_normal_income)}</span></div>
        <div class="kv"><span class="k">Cess (4%)</span><span class="v">${inr(r.cess)}</span></div>
        <div class="kv total"><span class="k">Total tax</span><span class="v">${inr(r.total_tax_liability)}</span></div>
        <div class="kv"><span class="k">TDS paid</span><span class="v">${inr(r.taxes_paid)}</span></div>
        <div class="kv total"><span class="k">${r.net_refund > 0 ? "Refund due" : "Tax to pay"}</span>
          <span class="v">${inr(r.net_refund > 0 ? r.net_refund : r.net_payable)}</span></div>
      </div>`;
    };
    setHTML(body, html`
      <div class="banner ${result.reconciliation.red_flag ? "err" : result.reconciliation.mismatches ? "warn" : "ok"}" >
        <div class="grow"><strong>${result.summary.headline}</strong><br>
        ${result.reconciliation.mismatches
          ? `${result.reconciliation.mismatches} mismatch${result.reconciliation.mismatches === 1 ? "" : "es"} against AIS / 26AS — review them in the Mismatches tab before filing.`
          : "All figures agree across Form 16, AIS and 26AS."}
        ${result.mode === "demo" ? raw("<br>Demo mode: figures are the built-in sample set.") : ""}</div>
      </div>
      <div class="regime-grid u-mb16">
        ${card("new", "New regime")}${card("old", "Old regime")}
      </div>
      <div class="grid two">
        <div class="card card-pad">
          <h3 class="u-mb8">Portal hand-off</h3>
          <p class="small muted">Taxcalculate prepares; ${c.name.split(" ")[0]} or the authorised representative submits on the portal. No portal password is stored here.</p>
          <ol class="small u-list-steps">
            ${result.summary.portal_checklist.map((s) => html`<li>${s}</li>`)}
          </ol>
        </div>
        <div class="card card-pad">
          <h3 class="u-mb8">Next steps</h3>
          <div class="toolbar u-stack-col">
            <button class="btn" data-action="run-compute">Re-run computation</button>
            <button class="btn" data-action="dl-summary">Download prepared summary (.txt)</button>
            <button class="btn" data-action="goto-tab" data-tab="mismatches">Review mismatches</button>
          </div>
          <p class="small muted u-mt12">Computed ${new Date(result.computed_at).toLocaleString("en-IN")} · AY ${result.assessment_year} · ${result.mode} mode</p>
          <div id="compute-error"></div>
        </div>
      </div>`);
  }
}

async function runCompute(btn) {
  const c = activeClient;
  btn.disabled = true;
  btn.textContent = "Computing…";
  try {
    await api(`/api/clients/${c.id}/compute`, { method: "POST" });
    invalidateMismatches();
    toast("Computation complete.");
    renderClient();
  } catch (e) {
    const slot = document.getElementById("compute-error");
    if (slot) setHTML(slot, banner("err", "Computation did not run.", e.message));
    btn.disabled = false;
    btn.textContent = "Run computation";
  }
}

async function tabMismatches(body, c) {
  setHTML(body, skeletonRows(2));
  let data;
  try {
    data = await api(`/api/clients/${c.id}/mismatches`);
  } catch (e) {
    setHTML(body, banner("err", "Mismatch check did not load.", e.message, () => tabMismatches(body, c)));
    return;
  }
  if (data.state === "no_documents") {
    setHTML(body, html`<div class="card">${emptyState(ICONS.alert,
      "Nothing to compare yet",
      "The mismatch check compares Form 16 against AIS and 26AS. Add this client's documents first.",
      html`<button class="btn primary" data-action="goto-tab" data-tab="documents">Go to documents</button>`)}</div>`);
    return;
  }
  const rows = data.all_rows.map((r) => html`
    <tr>
      <td><strong>${r.label}</strong>${r.advice ? html`<div class="small muted u-advice">${r.advice}</div>` : ""}</td>
      ${["form16", "ais", "26as", "user_docs"].map((src) =>
        html`<td class="num">${r.values[src] !== undefined ? inr(r.values[src]) : "—"}</td>`)}
      <td>${r.status === "OK" ? badge("ok", "Agrees") : badge("err", r.status)}</td>
    </tr>`);
  setHTML(body, html`
    ${data.mismatches === 0
      ? html`<div class="banner ok u-mb16"><div class="grow"><strong>All figures agree</strong> across Form 16, AIS and 26AS (₹100 tolerance).</div></div>`
      : html`<div class="banner ${data.red_flag ? "err" : "warn"} u-mb16"><div class="grow">
          <strong>${data.mismatches} mismatch${data.mismatches === 1 ? "" : "es"} found.</strong>
          Mismatches are the most common cause of income-tax notices — resolve each one before this return is filed.</div></div>`}
    <div class="card"><div class="table-wrap"><table class="stack">
      <thead><tr><th>Item</th><th>Form 16</th><th>AIS</th><th>26AS</th><th>Client docs</th><th>Status</th></tr></thead>
      <tbody>${rows}</tbody></table></div></div>`);
}

/* Mismatch-centre table sort state, persisted like the other list state.
   Default: largest difference first — the centre's ranking promise. */
let mmState = { sortKey: "difference", sortDir: -1 };
try { Object.assign(mmState, JSON.parse(localStorage.getItem("tc-mismatches") || "{}")); } catch { /* defaults */ }

/* ------------------------------------------------------------ mismatch centre */

async function renderMismatches() {
  $crumb.textContent = "Mismatch centre";
  setHTML($view, html`<h1>Mismatch centre</h1><p class="muted u-page-sub">Checking every client…</p>${skeletonRows(3)}`);
  let data;
  try {
    /* Through the shared cache (Round 4 defect 9) — not a direct fetch. */
    data = await fetchMismatchData();
  } catch (e) {
    setHTML($view, html`<div class="page-head"><div class="grow"><h1>Mismatch centre</h1></div></div>
      ${banner("err", "Mismatch centre did not load.", e.message, renderMismatches)}`);
    return;
  }
  const flagged = data.entries.filter((e) => e.state === "ok" && e.mismatches > 0)
    .map((e) => ({ ...e, max_diff: e.rows.reduce((m, r) => Math.max(m, Math.abs(r.difference || 0)), 0) }));
  const pending = data.entries.filter((e) => e.state !== "ok");
  const clean = data.entries.filter((e) => e.state === "ok" && e.mismatches === 0);
  const mmVal = (e) => mmState.sortKey === "mismatches" ? e.mismatches
    : mmState.sortKey === "difference" ? e.max_diff
    : String(e.client_name || "").toLowerCase();
  const flaggedSorted = [...flagged].sort((a, b) =>
    (mmVal(a) < mmVal(b) ? -1 : mmVal(a) > mmVal(b) ? 1 : 0) * mmState.sortDir);
  const mmSortBtn = (key, label) => html`<button class="th-sort" data-action="mm-sort" data-sort="${key}" aria-label="Sort by ${label}">${label}${mmState.sortKey === key ? (mmState.sortDir === 1 ? " ↑" : " ↓") : ""}</button>`;
  const mmTh = (key, label) => html`<th scope="col" aria-sort="${mmState.sortKey === key ? (mmState.sortDir === 1 ? "ascending" : "descending") : "none"}">${mmSortBtn(key, label)}</th>`;
  const flaggedTable = html`
    <div class="card u-mb12"><div class="table-wrap"><table class="stack">
      <thead><tr>${mmTh("name", "Client")}<th scope="col">PAN</th>${mmTh("mismatches", "Mismatches")}${mmTh("difference", "Largest difference")}<th scope="col">Flag</th><th scope="col"></th></tr></thead>
      <tbody>${flaggedSorted.map((e) => html`
        <tr class="clickable" data-client="${e.client_id}" tabindex="0">
          <td data-th="Client"><button class="row-open" data-action="open-client" data-id="${e.client_id}" data-tab="mismatches">${e.client_name}</button></td>
          <td data-th="PAN"><span class="pan">${e.pan}</span></td>
          <td data-th="Mismatches" class="num"><span class="ledger-red">${e.mismatches}</span></td>
          <td data-th="Largest difference" class="num ledger-red">${inr(e.max_diff)}</td>
          <td data-th="Flag">${e.red_flag ? badge("err", "Red flag") : html`<span class="muted">—</span>`}</td>
          <td><button class="btn small" data-action="open-client" data-id="${e.client_id}" data-tab="mismatches">Open client</button></td>
        </tr>`)}</tbody></table></div></div>`;
  const redFlagged = flagged.filter((e) => e.red_flag);
  /* Folio references as an array of RawHtml fragments interleaved with
     separator text — the html`` helper composes arrays; a .join() would
     flatten them to a plain string and get escaped. */
  const folioRefs = (list) => list.flatMap((e, i) => i === 0
    ? [html`<span class="folio">C-${e.client_id}</span>`]
    : [", ", html`<span class="folio">C-${e.client_id}</span>`]);
  /* Triage ledger (Round 6): the mismatch summary in the same ledger
     idiom as the dashboard — a folio-headed ledger book whose ruled
     entries carry the flagged and red-flag folios by reference, and
     whose double-ruled totals row carries the total mismatch count in
     red ink. Same three facts the stat cards showed (clients flagged /
     red flags / total mismatches); the generic .card.stat row is
     retired from this surface. */
  setHTML($view, html`
    <div class="page-head"><div class="grow"><h1>Mismatch centre</h1>
      <p>Form 16 vs AIS vs 26AS across the whole practice, biggest differences first.</p></div></div>
    <section class="ledger-book u-mb16" aria-label="Mismatch summary — triage ledger">
      <div class="ledger-head">
        <span class="folio">Mismatch summary · Triage ledger</span>
        <span class="small muted">Whole practice</span>
      </div>
      <div class="table-wrap"><table>
        <thead><tr><th scope="col">Entry</th><th scope="col">Folios</th><th scope="col">Count</th></tr></thead>
        <tbody>
          <tr>
            <td>Clients flagged</td>
            <td>${flagged.length ? folioRefs(flagged) : "—"}</td>
            <td class="num">${data.clients_flagged}</td>
          </tr>
          <tr>
            <td>Red flags (&gt; ₹10,000)</td>
            <td>${redFlagged.length ? folioRefs(redFlagged) : "—"}</td>
            <td class="num"><span class="ledger-red">${data.red_flags}</span></td>
          </tr>
          <tr class="ledger-totals">
            <td colspan="2">Total mismatches</td>
            <td class="num"><span class="ledger-red">${data.total_mismatches}</span></td>
          </tr>
        </tbody>
      </table></div>
    </section>
    ${flagged.length ? flaggedTable : ""}
    ${!flagged.length ? html`<div class="card u-mb12">${emptyState(ICONS.alert,
      "No mismatches open",
      clean.length ? "Every client with documents agrees across Form 16, AIS and 26AS."
        : "No client has documents yet. Mismatches appear here as soon as documents are read.",
      "")}</div>` : ""}
    ${pending.length ? html`<div class="card"><div class="card-head"><h3>Not checked yet</h3></div>
      <div class="table-wrap"><table><thead><tr><th scope="col">Client</th><th scope="col">PAN</th><th scope="col"></th></tr></thead>
      <tbody>${pending.map((e) => html`<tr><td><strong>${e.client_name}</strong></td>
        <td><span class="pan">${e.pan}</span></td>
        <td><button class="btn small" data-action="open-client" data-id="${e.client_id}" data-tab="documents">Add documents</button></td></tr>`)}</tbody></table></div></div>` : ""}
  `);
  updateMismatchBadge(data.clients_flagged);
}

function updateMismatchBadge(n) {
  const el = document.getElementById("nav-mismatch-count");
  if (!el) return;
  el.textContent = n || "";
  el.classList.toggle("hidden", !n);
}

/* ------------------------------------------------------------ modules */

async function renderModule() {
  const m = modulesCache.find((x) => x.id === route.moduleId) || modulesCache[0];
  if (!m) { navigate("dashboard"); return; }
  if (m.state === "active") { navigate("dashboard"); return; }
  $crumb.textContent = m.name;
  setHTML($view, html`
    <div class="page-head"><div class="grow"><h1>${m.name}</h1>
      <p>Planned module — not built yet, and not pretending to be.</p></div>
      ${badge("neutral", "Planned")}</div>
    <div class="card">${emptyState(ICONS.file, `${m.name} is on the Phase 3 plan`,
      m.note + " The client master it will read from already exists — clients you add today carry into this module when it ships.",
      html`<button class="btn primary" data-action="goto-clients">Work in Income Tax meanwhile</button>`)}</div>`);
}

/* ------------------------------------------------------------ actions
   The ACTIONS registry (Round 5 delegation): every data-action /
   data-change / data-input / data-submit hook in every view resolves
   here. Handlers read current module state at event time. */

Object.assign(ACTIONS.click, {
  "add-client": () => clientForm(),
  "goto-clients": () => navigate("clients"),
  "goto-mismatches": () => navigate("mismatches"),
  "goto-status": (el) => {
    const saved = JSON.parse(localStorage.getItem("tc-list") || "{}");
    localStorage.setItem("tc-list", JSON.stringify({ ...saved, status: el.dataset.status }));
    listState.status = el.dataset.status;
    navigate("clients");
  },
  "open-client": (el) => navigate("client", Number(el.dataset.id), el.dataset.tab || "overview"),
  "dashboard-sort": (el) => {
    if (dashState.sortKey === el.dataset.sort) dashState.sortDir *= -1;
    else { dashState.sortKey = el.dataset.sort; dashState.sortDir = 1; }
    localStorage.setItem("tc-dashboard", JSON.stringify(dashState));
    renderDashboard();
  },
  "list-sort": (el) => {
    if (listState.sortKey === el.dataset.sort) listState.sortDir *= -1;
    else { listState.sortKey = el.dataset.sort; listState.sortDir = 1; }
    saveListState();
    loadList();
  },
  "list-page": (el) => { listState.page += el.dataset.page === "next" ? 1 : -1; loadList(); },
  "list-page-num": (el) => { listState.page = Number(el.dataset.pageNum); loadList(); },
  "clear-filters": () => {
    listState.q = ""; listState.status = "";
    localStorage.setItem("tc-list", JSON.stringify({ q: "", status: "", archived: listState.archived }));
    renderClients();
  },
  "export-csv": () => { window.location = "/api/clients/export.csv"; },
  "bulk-archive": () => bulkArchive(),
  "bulk-advance": () => bulkAdvance(),
  "modal-close": () => { if (currentModalClose) currentModalClose(); },
  "client-save": () => submitClientForm(),
  "manual-save": () => saveManualFigures(),
  "manual-open": () => { if (activeClient) manualFigures(activeClient); },
  "browse-file": (el) => { const input = document.getElementById("up-" + el.dataset.key); if (input) input.click(); },
  "status-set": () => setClientStatus(document.getElementById("status-select").value),
  "status-next": () => {
    const idx = PIPELINE.indexOf(activeClient.status);
    if (idx < PIPELINE.length - 1) setClientStatus(PIPELINE[idx + 1]);
  },
  "edit-client": () => { if (activeClient) clientForm(activeClient); },
  "archive-client": () => archiveClientFlow(),
  "archive-confirm": async () => { if (currentModalClose) currentModalClose(); await doArchive(activeClient); },
  "restore-client": () => restoreClientFlow(),
  "export-summary": () => {
    if (activeClient && activeClient.has_computation) {
      window.location = `/api/clients/${activeClient.id}/summary.txt`;
    }
  },
  "run-compute": (el) => runCompute(el),
  "dl-summary": () => { window.location = `/api/clients/${activeClient.id}/summary.txt`; },
  "goto-tab": (el) => { route.tab = el.dataset.tab; renderClient(); },
  "mm-sort": (el) => {
    if (mmState.sortKey === el.dataset.sort) mmState.sortDir *= -1;
    else { mmState.sortKey = el.dataset.sort; mmState.sortDir = el.dataset.sort === "name" ? 1 : -1; }
    localStorage.setItem("tc-mismatches", JSON.stringify(mmState));
    renderMismatches();
  },
  "module": (el) => {
    const m = modulesCache.find((x) => x.id === el.dataset.id);
    if (!m) return;
    if (m.state === "active") navigate("dashboard");
    else { route = { view: "module", moduleId: m.id }; renderModule(); }
  },
});

Object.assign(ACTIONS.change, {
  "list-status": (el) => { listState.status = el.value; listState.page = 1; saveListState(); loadList(); },
  "list-archived": (el) => { listState.archived = el.checked; listState.page = 1; saveListState(); loadList(); },
  "page-size": (el) => {
    listState.pageSize = Number(el.value);
    listState.page = 1;
    saveListState();
    loadList();
  },
  "row-sel": (el) => {
    const id = Number(el.dataset.id);
    el.checked ? listState.selected.add(id) : listState.selected.delete(id);
    renderBulkBar();
  },
  "sel-all": (el) => {
    listPageClients.forEach((c) => el.checked ? listState.selected.add(c.id) : listState.selected.delete(c.id));
    loadList();
  },
  "doc-file": (el) => setChosenFile(el.dataset.key, el.files[0]),
});

Object.assign(ACTIONS.input, {
  /* sl-input and sl-clear both land here; sl-clear passes cleared. */
  "list-q": (el, e, cleared) => { listState.q = cleared ? "" : el.value; debouncedListLoad(); },
});

Object.assign(ACTIONS.submit, {
  "upload-docs": (el, e) => { e.preventDefault(); submitUpload(); },
});

/* ------------------------------------------------------------ shell wiring */

async function loadModules() {
  try {
    const data = await api("/api/modules");
    modulesCache = data.modules;
    const list = document.getElementById("module-list");
    setHTML(list, modulesCache.map((m) => html`
      <button class="rail-item" data-action="module" data-id="${m.id}">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="square"><rect x="3" y="3" width="18" height="18"/><path d="M3 9h18M9 9v12"/></svg>
        ${m.name}
        ${m.state === "planned" ? html`<span class="tag">Planned</span>` : ""}
      </button>`));
  } catch { /* rail still works without the module list */ }
}

async function loadMode() {
  try {
    const m = await api("/api/mode");
    const badge = document.getElementById("mode-badge");
    badge.textContent = m.provider === "demo" ? "Demo mode — sample figures" : `Live · ${m.provider}`;
    badge.classList.toggle("live", m.provider !== "demo");
    badge.title = m.note;
    document.getElementById("rail-mode").textContent =
      m.provider === "demo" ? "Demo mode" : `Live extraction · ${m.provider}`;
  } catch {
    document.getElementById("rail-mode").textContent = "Server unreachable";
  }
  try {
    /* Through the shared cache (Round 4 defect 9) — not a direct fetch. */
    const mm = await fetchMismatchData();
    updateMismatchBadge(mm.clients_flagged);
  } catch { /* badge stays empty */ }
}

/* theme */
function applyTheme(t) {
  document.documentElement.dataset.theme = t;
  /* Shoelace follows the app theme: sl-theme-dark activates the vendored
     themes/dark.css token layer; the --sl-* mappings in style.css then
     re-point those tokens at the app's dark OKLCH tokens. */
  document.documentElement.classList.toggle("sl-theme-dark", t === "dark");
  localStorage.setItem("tc-theme", t);
}
applyTheme(localStorage.getItem("tc-theme") ||
  (window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"));
document.getElementById("theme-toggle").addEventListener("click", () => {
  applyTheme(document.documentElement.dataset.theme === "dark" ? "light" : "dark");
});

/* Keyboard modality (Round 4): Tab keydown marks keyboard navigation
   on <html>; any mouse press clears it. style.css keys the focus ring
   off .kbd-nav as well as :focus-visible (see the CSS note — some
   Chromium builds withhold :focus-visible from real key-driven focus
   moved by assisted input, leaving keyboard users ringless). */
document.addEventListener("keydown", (e) => {
  if (e.key === "Tab") document.documentElement.classList.add("kbd-nav");
});
document.addEventListener("mousedown", () => {
  document.documentElement.classList.remove("kbd-nav");
});

/* nav clicks are handled by the delegated root click listener
   ([data-nav] branch) — no per-button binding here. */

/* global search + shortcuts */
const $search = document.getElementById("global-search");
$search.addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    explicitSearchQ = $search.value;
    listState.q = $search.value;
    navigate("clients");
  }
});
document.addEventListener("keydown", (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
    e.preventDefault();
    $search.focus();
  }
  if (e.key === "/" && !e.target.closest("input, textarea, select, sl-input, sl-select")
      && !e.target.isContentEditable) {
    e.preventDefault();
    $search.focus();
  }
});

/* boot */
loadModules();
loadMode();
navigate("dashboard");
