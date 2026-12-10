/* Taxcalculate — PUBLIC DEMO shim.
   Implements the /api/* surface of the FastAPI backend entirely in the
   browser: in-memory store persisted to localStorage, the deterministic
   AY 2026-27 tax engine / reconciliation / summary ported faithfully
   from app/tax_engine.py, app/reconcile.py, app/summary.py and the
   store rules from app/store.py. Sample data only — no server. */
(function () {
"use strict";

/* ============================================================ tax engine
   Port of app/tax_engine.py (bankers rounding matched to Python round()). */
const ASSESSMENT_YEAR = "2026-27";
const NEW_SLABS = [[400000,0],[800000,0.05],[1200000,0.10],[1600000,0.15],[2000000,0.20],[2400000,0.25],[null,0.30]];
const OLD_SLABS = [[250000,0],[500000,0.05],[1000000,0.20],[null,0.30]];
const NEW_STD = 75000, OLD_STD = 50000;
const NEW_REBATE_LIMIT = 1200000, NEW_REBATE_MAX = 60000;
const OLD_REBATE_LIMIT = 500000, OLD_REBATE_MAX = 12500;
const CESS_RATE = 0.04, CAP_80C = 150000, CAP_80TTA = 10000;

function pyRound(x) {
  const f = Math.floor(x), d = x - f;
  if (d > 0.5) return f + 1;
  if (d < 0.5) return f;
  return (f % 2 === 0) ? f : f + 1;
}
function round10(x) { return pyRound(x / 10.0) * 10; }
function slabTax(totalIncome, slabs) {
  let tax = 0, lower = 0;
  for (const [upper, rate] of slabs) {
    if (totalIncome <= lower) break;
    const top = upper === null ? totalIncome : Math.min(totalIncome, upper);
    tax += (top - lower) * rate;
    if (upper === null) break;
    lower = upper;
  }
  return pyRound(tax);
}
function hraExemption(h) {
  if (h.hra_received <= 0 || h.rent_paid_annual <= 0 || h.basic_plus_da <= 0) {
    return { a_actual_hra: Math.trunc(h.hra_received), b_rent_minus_10pct: 0, c_pct_of_salary: 0,
      metro: h.metro, months: h.months, exemption: 0, limited_by: "no HRA / rent / basic data",
      taxable_hra: Math.trunc(h.hra_received) };
  }
  const a = h.hra_received;
  const b = Math.max(0, h.rent_paid_annual - 0.10 * h.basic_plus_da);
  const c = (h.metro ? 0.50 : 0.40) * h.basic_plus_da;
  const ex = Math.min(a, b, c);
  const limitedBy = ex === a ? "actual HRA received"
    : ex === b ? "rent paid - 10% of basic+DA"
    : (h.metro ? "50% of basic+DA (metro)" : "40% of basic+DA (non-metro)");
  return { a_actual_hra: Math.trunc(a), b_rent_minus_10pct: Math.trunc(b), c_pct_of_salary: Math.trunc(c),
    metro: h.metro, months: h.months, exemption: Math.trunc(ex), limited_by: limitedBy,
    taxable_hra: Math.trunc(h.hra_received - ex) };
}
function defaultProfile() {
  return { employer_name: "", gross_salary: 0, professional_tax: 0,
    hra: { hra_received: 0, basic_plus_da: 0, rent_paid_annual: 0, metro: true, months: 12 },
    house_property_income: 0, savings_interest: 0, deposit_interest: 0, dividends: 0, other_income: 0,
    deduction_80c: 0, deduction_80d: 0, tds_salary: 0, tds_other: 0, advance_tax: 0, self_assessment_tax: 0 };
}
function otherSources(p) { return p.savings_interest + p.deposit_interest + p.dividends + p.other_income; }
function taxesPaid(p) { return p.tds_salary + p.tds_other + p.advance_tax + p.self_assessment_tax; }

function computeRegime(p, regime) {
  const lines = [];
  const grossSalary = Math.trunc(p.gross_salary);
  lines.push(["Gross salary (17(1)+17(2)+17(3))", grossSalary]);
  let hra = null, exemptions, std, profTax;
  if (regime === "old") {
    hra = hraExemption(p.hra); exemptions = hra.exemption;
    std = grossSalary > 0 ? OLD_STD : 0; profTax = Math.trunc(p.professional_tax);
  } else {
    exemptions = 0; std = grossSalary > 0 ? NEW_STD : 0; profTax = 0;
  }
  lines.push(["Less: s.10 exemptions (HRA)", -exemptions]);
  lines.push(["Less: standard deduction", -std]);
  lines.push(["Less: professional tax", -profTax]);
  const salaryIncome = grossSalary - exemptions - std - profTax;
  lines.push(["Income from salary", salaryIncome]);
  lines.push(["Income from house property", Math.trunc(p.house_property_income)]);
  lines.push(["Income from other sources", Math.trunc(otherSources(p))]);
  const grossTotal = salaryIncome + Math.trunc(p.house_property_income) + Math.trunc(otherSources(p));
  lines.push(["Gross total income", grossTotal]);
  const deductions = {};
  if (regime === "old") {
    const d80c = Math.trunc(Math.min(p.deduction_80c, CAP_80C));
    const d80d = Math.trunc(p.deduction_80d);
    const d80tta = Math.trunc(Math.min(p.savings_interest, CAP_80TTA));
    if (d80c) { deductions["80C"] = d80c; lines.push(["Deduction 80C", -d80c]); }
    if (d80d) { deductions["80D"] = d80d; lines.push(["Deduction 80D", -d80d]); }
    if (d80tta) { deductions["80TTA"] = d80tta; lines.push(["Deduction 80TTA", -d80tta]); }
  }
  const totalDeductions = Object.values(deductions).reduce((s, v) => s + v, 0);
  const totalIncome = round10(Math.max(0, grossTotal - totalDeductions));
  lines.push(["Total income (rounded)", totalIncome]);
  const tax = slabTax(totalIncome, regime === "new" ? NEW_SLABS : OLD_SLABS);
  let rebate = 0;
  if (regime === "new") {
    if (totalIncome <= NEW_REBATE_LIMIT) rebate = Math.min(tax, NEW_REBATE_MAX);
    else { const excess = totalIncome - NEW_REBATE_LIMIT; if (tax > excess) rebate = tax - excess; }
  } else if (totalIncome <= OLD_REBATE_LIMIT) rebate = Math.min(tax, OLD_REBATE_MAX);
  const taxAfter = tax - rebate;
  const cess = pyRound(taxAfter * CESS_RATE);
  const liability = taxAfter + cess;
  const paid = Math.trunc(taxesPaid(p));
  const result = { regime, gross_total_income: grossTotal, deductions, total_deductions: totalDeductions,
    total_income: totalIncome, tax_on_normal_income: tax, tax_on_special_rate_income: 0, rebate_87a: rebate,
    surcharge: 0, cess, total_tax_liability: liability, taxes_paid: paid, late_fee_234f: 0,
    interest_234a_estimate: 0, net_payable: Math.max(0, liability - paid), net_refund: Math.max(0, paid - liability),
    lines };
  if (hra !== null && p.hra.hra_received > 0) result.hra_calculation = [hra];
  return result;
}
function compareRegimes(p) {
  const oldR = computeRegime(p, "old"), newR = computeRegime(p, "new");
  let recommended, saving;
  if (newR.total_tax_liability <= oldR.total_tax_liability) { recommended = "new"; saving = oldR.total_tax_liability - newR.total_tax_liability; }
  else { recommended = "old"; saving = newR.total_tax_liability - oldR.total_tax_liability; }
  return { assessment_year: ASSESSMENT_YEAR, recommended_regime: recommended,
    results: { old: oldR, new: newR }, saving_vs_other_regime: saving };
}

/* Port of app/extractor.py build_profile (generic merge path — identical
   inputs to demo_profile() for the demo documents). */
function buildProfile(docs) {
  const f16 = docs.form16 || {}, ud = docs.user_docs || {}, ans = docs.answers || {};
  const p = defaultProfile();
  p.employer_name = f16.employer_name || "";
  p.gross_salary = f16.gross_salary || 0;
  p.professional_tax = f16.professional_tax || 0;
  p.hra = { hra_received: f16.hra_received || 0, basic_plus_da: f16.basic_plus_da || 0,
    rent_paid_annual: ans.rent_paid_annual || 0, metro: ans.metro === undefined ? true : !!ans.metro, months: 12 };
  p.savings_interest = ud.savings_interest || 0;
  p.deposit_interest = ud.deposit_interest || 0;
  p.dividends = ud.dividends || 0;
  p.deduction_80c = f16.deduction_80c || 0;
  p.deduction_80d = f16.deduction_80d || 0;
  p.tds_salary = f16.tds_salary || 0;
  p.tds_other = ud.tds_other || 0;
  return p;
}

/* ============================================================ reconcile
   Port of app/reconcile.py. */
const TOLERANCE = 100;
const ADVICE = {
  salary_gross: "Salary differs between sources. Use the Form 16 figure and ask the employer to correct whichever return (TDS return / AIS) is wrong before you file.",
  tds_salary: "Salary TDS differs between sources. Claim only what Form 26AS shows; excess claimed TDS is the most common reason for a demand notice.",
  savings_interest: "Savings interest differs. Report the AIS figure — banks report it directly to the department.",
  deposit_interest: "FD/RD interest is taxable every year as it accrues, even if not paid out. Use the higher of AIS and the bank certificate, or give AIS feedback.",
  dividends: "Dividend income differs. Report the AIS figure; dividends are taxable in the year they are paid/credited.",
  tds_other: "Claim only what 26AS shows. If the bank deducted more, ask it to fix its TDS return (26Q).",
};
const ROW_LABELS = { salary_gross: "Gross salary", tds_salary: "TDS on salary",
  savings_interest: "Savings account interest", deposit_interest: "FD / deposit interest",
  dividends: "Dividends", tds_other: "TDS other than salary" };
function fmtComma(n) { return Math.trunc(n).toLocaleString("en-US"); }
function reconRow(item, values) {
  const vals = {};
  for (const [k, v] of Object.entries(values)) if (v !== null && v !== undefined) vals[k] = Number(v);
  let status = "OK", diff = 0;
  const nums = Object.values(vals);
  if (nums.length >= 2) {
    diff = Math.max(...nums) - Math.min(...nums);
    status = diff <= TOLERANCE ? "OK" : `MISMATCH ₹${fmtComma(diff)}`;
  }
  return { item, label: ROW_LABELS[item] || item, values: vals, status,
    difference: Math.trunc(diff), advice: status !== "OK" ? (ADVICE[item] || "") : "" };
}
function reconcile(docs) {
  const f16 = docs.form16 || {}, ais = docs.ais || {}, as26 = docs.form26as || {}, ud = docs.user_docs || {};
  const pick = (...pairs) => { const o = {}; for (const [src, d, key] of pairs) if (d[key] !== null && d[key] !== undefined) o[src] = d[key]; return o; };
  const rows = [
    reconRow("salary_gross", pick(["form16", f16, "gross_salary"], ["ais", ais, "salary_gross"], ["26as", as26, "salary_gross"])),
    reconRow("tds_salary", pick(["form16", f16, "tds_salary"], ["ais", ais, "tds_salary"], ["26as", as26, "tds_salary"])),
    reconRow("savings_interest", pick(["user_docs", ud, "savings_interest"], ["ais", ais, "savings_interest"])),
    reconRow("deposit_interest", pick(["user_docs", ud, "deposit_interest"], ["ais", ais, "deposit_interest"])),
    reconRow("dividends", pick(["user_docs", ud, "dividends"], ["ais", ais, "dividends"])),
    reconRow("tds_other", pick(["user_docs", ud, "tds_other"], ["ais", ais, "tds_other"], ["26as", as26, "tds_other"])),
  ];
  return { tolerance: TOLERANCE, mismatches: rows.filter((r) => r.status !== "OK").length,
    red_flag: rows.some((r) => r.difference > 10000), rows };
}

/* ============================================================ summary
   Port of app/summary.py. */
const PORTAL_URL = "https://eportal.incometax.gov.in";
function inr(n) {
  n = pyRound(Number(n)); const sign = n < 0 ? "-" : ""; let s = String(Math.abs(n));
  if (s.length > 3) {
    const head = s.slice(0, -3), tail = s.slice(-3); const parts = []; let h = head;
    while (h.length > 2) { parts.unshift(h.slice(-2)); h = h.slice(0, -2); }
    if (h) parts.unshift(h);
    s = parts.join(",") + "," + tail;
  }
  return `${sign}₹${s}`;
}
function buildSummary(profile, tax, recon, modeUsed) {
  const rec = tax.recommended_regime;
  const chosen = tax.results[rec];
  const other = tax.results[rec === "new" ? "old" : "new"];
  let outcome;
  if (chosen.net_refund > 0) outcome = `Refund of ${inr(chosen.net_refund)}`;
  else if (chosen.net_payable > 0) outcome = `Tax payable of ${inr(chosen.net_payable)}`;
  else outcome = "No tax payable, no refund";
  const summary = {
    product: "Taxcalculate — ITR preparation", assessment_year: ASSESSMENT_YEAR, itr_form: "ITR-1", mode: modeUsed,
    taxpayer_profile: { employer: profile.employer_name, gross_salary: Math.trunc(profile.gross_salary),
      other_sources: Math.trunc(otherSources(profile)), taxes_paid: Math.trunc(taxesPaid(profile)) },
    recommended_regime: rec,
    headline: `${outcome} under the ${rec} regime — saves ${inr(tax.saving_vs_other_regime)} vs the ${rec === "new" ? "old" : "new"} regime.`,
    chosen_regime_result: chosen, other_regime_result: other, mismatch_report: recon,
    portal_checklist: [
      "Log in at eportal.incometax.gov.in yourself — Taxcalculate never asks for your password, PAN OTP or bank details.",
      `e-File → Income Tax Returns → File Income Tax Return → AY ${ASSESSMENT_YEAR} → ITR-1 → Let's Get Started.`,
      `Opt out of the new regime? Choose ${rec === "new" ? "No (= new regime)" : "Yes (= old regime)"} — the portal wording is inverted, check carefully.`,
      "Match every pre-filled figure against this summary; correct anything that differs before proceeding.",
      `Check the final tax on the portal equals ${inr(chosen.total_tax_liability)} (₹10 tolerance).`,
      "Tick the declaration, submit, and e-verify with Aadhaar OTP. Taxcalculate stops here — submission is legally yours.",
    ],
    disclaimer: "Prepared by Taxcalculate from the client's documents. Preparation assistance only — every figure must be reviewed by the taxpayer or their authorised representative before the return is submitted on the portal.",
  };
  summary.human_readable = renderText(summary);
  return summary;
}
function renderText(s) {
  const c = s.chosen_regime_result;
  const lines = [
    `Taxcalculate — YOUR PREPARED RETURN (AY ${s.assessment_year}, ITR-1)`,
    "=".repeat(62), s.headline, "", "YOUR NUMBERS",
    `  Employer:          ${s.taxpayer_profile.employer || "—"}`,
    `  Gross salary:      ${inr(s.taxpayer_profile.gross_salary)}`,
    `  Other income:      ${inr(s.taxpayer_profile.other_sources)}`,
    `  Total income:      ${inr(c.total_income)}`,
    `  Total tax (${s.recommended_regime} regime): ${inr(c.total_tax_liability)}`,
    `  Taxes already paid (TDS): ${inr(c.taxes_paid)}`,
  ];
  if (c.net_refund) lines.push(`  REFUND DUE:        ${inr(c.net_refund)}`);
  if (c.net_payable) lines.push(`  TAX TO PAY:        ${inr(c.net_payable)}`);
  lines.push("", "MISMATCH CHECK (Form 16 vs AIS vs 26AS)");
  const recon = s.mismatch_report;
  if (recon.mismatches === 0) lines.push("  All figures agree across your documents. ✓");
  else for (const row of recon.rows) if (row.status !== "OK") {
    lines.push(`  ⚠ ${row.label}: ${row.status}`); lines.push(`    ${row.advice}`);
  }
  lines.push("", "ON THE PORTAL — YOUR CHECKLIST");
  s.portal_checklist.forEach((step, i) => lines.push(`  ${i + 1}. ${step}`));
  lines.push("", s.disclaimer);
  return lines.join("\n");
}

/* ============================================================ demo data
   Port of app/demo_data.py DEMO_DOCS (exact demo case). */
const DEMO_DOCS = {
  form16: { employer_name: "Sample Tech Pvt Ltd", gross_salary: 1500000, hra_received: 240000,
    basic_plus_da: 600000, professional_tax: 2400, tds_salary: 110000, deduction_80c: 150000, deduction_80d: 25000 },
  ais: { salary_gross: 1500000, tds_salary: 110000, savings_interest: 8000, deposit_interest: 21500, dividends: 3000, tds_other: 2150 },
  form26as: { salary_gross: 1500000, tds_salary: 110000, tds_other: 2150 },
  user_docs: { savings_interest: 8000, deposit_interest: 20000, dividends: 3000, tds_other: 2000 },
  answers: { rent_paid_annual: 300000, metro: true, city: "Mumbai" },
};
const MODULES = [
  { id: "income-tax", name: "Income Tax", state: "active", note: "Client master, document intake, computation, mismatches." },
  { id: "tds", name: "TDS", state: "planned", note: "Deductee and challan masters, 24Q/26Q preparation, Form 16/16A generation. First module of Phase 3." },
  { id: "notices", name: "Notices", state: "planned", note: "Intimation intake, AI classification, demand re-check against our own engine, draft replies for CA approval." },
  { id: "gst", name: "GST", state: "planned", note: "GSTR-1 / 3B preparation and 2A/2B reconciliation. Waits on the GSP-partner decision." },
];

/* ============================================================ store
   Port of app/store.py rules, persisted to localStorage. */
const LS_KEY = "taxcalculate-demo-v1";
const PIPELINE = ["documents_pending", "in_preparation", "computed", "ready_to_file", "filed"];
const STATUS_LABELS = { documents_pending: "Documents pending", in_preparation: "In preparation",
  computed: "Computed", ready_to_file: "Ready to file", filed: "Filed" };
const NEEDS_COMPUTATION = new Set(["computed", "ready_to_file", "filed"]);
const FILING_TYPES = ["ITR-1", "ITR-2", "ITR-3", "ITR-4", "ITR-5", "ITR-6", "ITR-7"];
const PAN_RE = /^[A-Z]{5}[0-9]{4}[A-Z]$/;
class StoreError extends Error { constructor(msg, status = 400) { super(msg); this.status = status; } }
function nowIso() { return new Date().toISOString().slice(0, 19) + "+00:00"; }
function clone(o) { return JSON.parse(JSON.stringify(o)); }

let state = null;
function save() { try { localStorage.setItem(LS_KEY, JSON.stringify(state)); } catch { /* storage full/blocked: in-memory still works */ } }
function load() {
  try { const raw = localStorage.getItem(LS_KEY); if (raw) { state = JSON.parse(raw); return; } } catch { /* seed below */ }
  state = seed();
  save();
}
function findClient(id) { return state.clients.find((c) => c.id === Number(id)) || null; }
function logEvent(c, kind, detail) { c.events.push({ kind, detail, ts: nowIso() }); }
function clientRow(c) {
  const row = { id: c.id, name: c.name, pan: c.pan, dob: c.dob, email: c.email, phone: c.phone,
    filing_type: c.filing_type, status: c.status, archived: !!c.archived,
    created_at: c.created_at, updated_at: c.updated_at,
    status_label: STATUS_LABELS[c.status], has_documents: !!c.docsStored,
    has_computation: !!c.computation, computed_at: c.computation ? c.computed_at : null,
    last_refund: 0, last_payable: 0 };
  if (c.computation) {
    const tax = c.computation.tax || {};
    const chosen = (tax.results || {})[tax.recommended_regime] || {};
    row.last_refund = chosen.net_refund || 0;
    row.last_payable = chosen.net_payable || 0;
  }
  return row;
}
function validateClient(data, partial = false) {
  const out = {};
  if (!partial || "name" in data) {
    const name = String(data.name ?? "").trim();
    if (!name) throw new StoreError("Client name is required.", 422);
    out.name = name;
  }
  if (!partial || "pan" in data) {
    const pan = String(data.pan ?? "").trim().toUpperCase();
    if (!PAN_RE.test(pan)) throw new StoreError("PAN must look like ABCDE1234F — five letters, four digits, one letter.", 422);
    out.pan = pan;
  }
  if (!partial || "filing_type" in data) {
    const ft = String(data.filing_type ?? "ITR-1").trim() || "ITR-1";
    if (!FILING_TYPES.includes(ft)) throw new StoreError(`Filing type must be one of ${FILING_TYPES.join(", ")}.`, 422);
    out.filing_type = ft;
  }
  for (const key of ["dob", "email", "phone"]) if (!partial || key in data) out[key] = String(data[key] ?? "").trim();
  return out;
}
function createClient(data) {
  const f = validateClient(data);
  const existing = state.clients.find((c) => c.pan === f.pan);
  if (existing) throw new StoreError(`PAN ${f.pan} already belongs to ${existing.name} (client #${existing.id}). Open that client instead of adding a duplicate.`, 409);
  const ts = nowIso();
  const c = { id: state.nextId++, name: f.name, pan: f.pan, dob: f.dob || "", email: f.email || "",
    phone: f.phone || "", filing_type: f.filing_type, status: "documents_pending", archived: false,
    created_at: ts, updated_at: ts, docsStored: null, computation: null, computed_at: null, events: [] };
  state.clients.push(c);
  logEvent(c, "created", `Client added · ${f.filing_type}`);
  save();
  return clientRow(c);
}
function getClientRec(id) {
  const c = findClient(id);
  if (!c) throw new StoreError("Client not found.", 404);
  return c;
}
function listClients(q = "", status = "", includeArchived = false) {
  if (status && !PIPELINE.includes(status)) throw new StoreError(`Unknown status '${status}'.`, 422);
  let out = state.clients.filter((c) => includeArchived || !c.archived);
  if (status) out = out.filter((c) => c.status === status);
  if (q) { const ql = q.toLowerCase(), qu = q.toUpperCase(); out = out.filter((c) => c.name.toLowerCase().includes(ql) || c.pan.includes(qu)); }
  out = [...out].sort((a, b) => (a.updated_at < b.updated_at ? 1 : a.updated_at > b.updated_at ? -1 : 0));
  return out.map(clientRow);
}
function updateClient(id, data) {
  const fields = validateClient(data, true);
  const c = getClientRec(id);
  if (c.archived) throw new StoreError("This client is archived. Restore the client before editing.", 409);
  if ("pan" in fields && fields.pan !== c.pan) {
    const clash = state.clients.find((x) => x.pan === fields.pan && x.id !== c.id);
    if (clash) throw new StoreError(`PAN ${fields.pan} already belongs to ${clash.name} (client #${clash.id}).`, 409);
  }
  if (Object.keys(fields).length) { Object.assign(c, fields); c.updated_at = nowIso(); logEvent(c, "edited", "Client details updated"); }
  save();
  return clientRow(c);
}
function setArchived(id, archived) {
  const c = getClientRec(id);
  c.archived = archived; c.updated_at = nowIso();
  logEvent(c, archived ? "archived" : "restored", archived ? "Client archived" : "Client restored");
  save();
  return clientRow(c);
}
function setStatus(id, status) {
  if (!PIPELINE.includes(status)) throw new StoreError(`Unknown status '${status}'.`, 422);
  const c = getClientRec(id);
  if (c.archived) throw new StoreError("This client is archived. Restore the client before changing status.", 409);
  if (NEEDS_COMPUTATION.has(status) && !c.computation)
    throw new StoreError(`Cannot move to '${STATUS_LABELS[status]}' yet — this client has no computation. Add documents or figures and run the computation first.`, 409);
  const old = c.status;
  c.status = status; c.updated_at = nowIso();
  logEvent(c, "status", `${STATUS_LABELS[old]} → ${STATUS_LABELS[status]}`);
  save();
  return clientRow(c);
}
function saveDocs(id, docs, modeUsed, docNames) {
  const c = getClientRec(id);
  if (c.archived) throw new StoreError("This client is archived. Restore the client before adding documents.", 409);
  c.docsStored = { docs: clone(docs), mode: modeUsed };
  logEvent(c, "intake", `Documents read (${modeUsed} mode): ${docNames.join(", ")}`);
  if (c.status === "documents_pending") {
    c.status = "in_preparation"; c.updated_at = nowIso();
    logEvent(c, "status", "Documents pending → In preparation");
  }
  save();
}
function saveComputation(id, result) {
  const c = getClientRec(id);
  c.computation = clone(result); c.computed_at = nowIso();
  logEvent(c, "computation", "Computation run");
  if (c.status === "documents_pending" || c.status === "in_preparation") {
    const old = c.status;
    c.status = "computed"; c.updated_at = nowIso();
    logEvent(c, "status", `${STATUS_LABELS[old]} → Computed`);
  }
  save();
}
function dashboard() {
  const counts = {}; for (const s of PIPELINE) counts[s] = 0;
  for (const c of state.clients) if (!c.archived) counts[c.status]++;
  const total = Object.values(counts).reduce((s, v) => s + v, 0);
  const recent = [...state.clients].filter((c) => !c.archived)
    .sort((a, b) => (a.updated_at < b.updated_at ? 1 : -1)).slice(0, 5).map(clientRow);
  return { total_clients: total, archived_clients: state.clients.filter((c) => c.archived).length,
    counts_by_status: counts, status_labels: STATUS_LABELS, pipeline: PIPELINE,
    clients_with_computation: state.clients.filter((c) => c.computation).length, recent };
}
function runPipeline(docs, modeUsed) {
  const profile = buildProfile(docs);
  const recon = reconcile(docs);
  const tax = compareRegimes(profile);
  const summary = buildSummary(profile, tax, recon, modeUsed);
  return { mode: modeUsed, assessment_year: ASSESSMENT_YEAR, extracted: clone(docs),
    profile: clone(profile), reconciliation: recon, tax, summary };
}
function clientMismatches(c) {
  if (!c.docsStored) return { client_id: c.id, client_name: c.name, pan: c.pan, state: "no_documents", mismatches: 0, red_flag: false, rows: [] };
  const recon = reconcile(c.docsStored.docs);
  return { client_id: c.id, client_name: c.name, pan: c.pan, state: "ok", mismatches: recon.mismatches,
    red_flag: recon.red_flag, rows: recon.rows.filter((r) => r.status !== "OK"), all_rows: recon.rows };
}
function csvText() {
  const escCsv = (v) => { v = String(v ?? ""); return /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v; };
  const lines = [["id", "name", "pan", "dob", "email", "phone", "filing_type", "status", "archived"].join(",")];
  for (const c of listClients("", "", true)) lines.push([c.id, c.name, c.pan, c.dob, c.email, c.phone, c.filing_type, c.status, c.archived ? "yes" : "no"].map(escCsv).join(","));
  return lines.join("\r\n") + "\r\n";
}

/* ============================================================ seed */
function seed() {
  const s = { nextId: 1, clients: [] };
  const savedState = state; state = s; // createClient/saveDocs operate on `state`
  const c1 = createClient({ name: "Aarav Mehta (Sample)", pan: "BQXPM4821K", dob: "1990-04-12",
    email: "aarav.sample@example.invalid", phone: "9000000001", filing_type: "ITR-1" });
  saveDocs(c1.id, DEMO_DOCS, "demo", ["Form 16", "AIS", "26AS"]);
  saveComputation(c1.id, runPipeline(clone(DEMO_DOCS), "demo"));
  const c2 = createClient({ name: "Priya Nair (Sample)", pan: "ALWPN5932R", dob: "1993-09-03",
    email: "priya.sample@example.invalid", phone: "9000000002", filing_type: "ITR-1" });
  saveDocs(c2.id, {
    form16: { employer_name: "Northwind Traders (Sample)", gross_salary: 900000, hra_received: 120000,
      basic_plus_da: 450000, professional_tax: 2400, tds_salary: 25000, deduction_80c: 100000, deduction_80d: 15000 },
    ais: {}, form26as: {},
    user_docs: { savings_interest: 5000, deposit_interest: 12000, dividends: 0, tds_other: 1200 },
    answers: { rent_paid_annual: 180000, metro: false },
  }, "manual", ["Manual figures"]);
  createClient({ name: "Rohan Iyer (Sample)", pan: "DPSPI7714C", dob: "1988-01-27",
    email: "rohan.sample@example.invalid", phone: "9000000003", filing_type: "ITR-2" });
  state = s;
  if (savedState && savedState !== s) { /* first seed only */ }
  return s;
}
load();

/* ============================================================ API shim */
function jsonResp(obj, status = 200) {
  return new Response(JSON.stringify(obj), { status, headers: { "Content-Type": "application/json" } });
}
function errResp(e) {
  if (e instanceof StoreError) return jsonResp({ error: e.message }, e.status);
  return jsonResp({ error: String(e && e.message || e) }, 500);
}
async function handleApi(u, opts) {
  const method = (opts.method || "GET").toUpperCase();
  const path = u.pathname.slice(u.pathname.indexOf("/api/"));
  const seg = path.split("/").filter(Boolean); // ["api", ...]
  let body = null;
  if (opts.body && typeof opts.body === "string") { try { body = JSON.parse(opts.body); } catch { body = null; } }
  try {
    if (path === "/api/health" && method === "GET")
      return jsonResp({ status: "ok", service: "taxcalculate", version: "1.0.0", mode: "demo", provider: "demo", ocr: "parse-replica", assessment_year: ASSESSMENT_YEAR });
    if (path === "/api/mode" && method === "GET")
      return jsonResp({ mode: "demo", provider: "demo", note: "Public demo — sample data only, stored only in your browser. No real client data, no server." });
    if (path === "/api/modules" && method === "GET") return jsonResp({ modules: MODULES });
    if (path === "/api/dashboard" && method === "GET") return jsonResp(dashboard());
    if (path === "/api/clients/export.csv" && method === "GET")
      return new Response(csvText(), { status: 200, headers: { "Content-Type": "text/csv", "Content-Disposition": "attachment; filename=clients.csv" } });
    if (path === "/api/clients" && method === "GET")
      return jsonResp({ clients: listClients(u.searchParams.get("q") || "", u.searchParams.get("status") || "", u.searchParams.get("include_archived") === "true") });
    if (path === "/api/clients" && method === "POST") return jsonResp(createClient(body || {}), 201);
    if (path === "/api/clients/bulk" && method === "POST") {
      const results = [];
      for (const cid of (body && body.client_ids) || []) {
        try {
          if (body.archive) { setArchived(cid, true); results.push({ client_id: cid, ok: true }); }
          else if (body.status) { setStatus(cid, body.status); results.push({ client_id: cid, ok: true }); }
          else results.push({ client_id: cid, ok: false, error: "Nothing to do — pass a status or archive=true." });
        } catch (e) { results.push({ client_id: cid, ok: false, error: e.message }); }
      }
      return jsonResp({ results });
    }
    if (path === "/api/mismatches" && method === "GET") {
      const entries = listClients().map((row) => clientMismatches(getClientRec(row.id)));
      entries.sort((a, b) => (-a.mismatches + b.mismatches) || 0 ||
        (-(Math.max(...a.rows.map((r) => r.difference), 0)) + (Math.max(...b.rows.map((r) => r.difference), 0))));
      return jsonResp({ clients_flagged: entries.filter((e) => e.mismatches > 0).length,
        total_mismatches: entries.reduce((s, e) => s + e.mismatches, 0),
        red_flags: entries.filter((e) => e.red_flag).length, entries });
    }
    if (seg[1] === "clients" && seg[2]) {
      const id = Number(seg[2]);
      if (seg.length === 3 && method === "GET") {
        const c = getClientRec(id); const row = clientRow(c);
        row.events = [...c.events].reverse().slice(0, 50).map((e) => ({ kind: e.kind, detail: e.detail, ts: e.ts }));
        return jsonResp(row);
      }
      if (seg.length === 3 && method === "PATCH") {
        const data = {}; for (const [k, v] of Object.entries(body || {})) if (v !== null && v !== undefined) data[k] = v;
        return jsonResp(updateClient(id, data));
      }
      if (seg[3] === "archive" && method === "POST") return jsonResp(setArchived(id, true));
      if (seg[3] === "restore" && method === "POST") return jsonResp(setArchived(id, false));
      if (seg[3] === "status" && method === "POST") return jsonResp(setStatus(id, (body || {}).status));
      if (seg[3] === "documents" && method === "POST") {
        getClientRec(id); // 404 early
        const fd = opts.body;
        const names = []; const labels = { form16: "Form 16", ais: "AIS", form26as: "26AS" };
        if (fd && typeof fd.get === "function") for (const k of ["form16", "ais", "form26as"]) if (fd.get(k)) names.push(labels[k]);
        if (!names.length) return jsonResp({ error: "No documents received. Drop at least one PDF — Form 16, AIS or 26AS." }, 422);
        saveDocs(id, DEMO_DOCS, "demo", names);
        return jsonResp({ client_id: id, documents_received: names, mode: "demo", extracted: clone(DEMO_DOCS),
          note: "Demo mode: figures are the built-in sample set, not read from the uploaded files. Uploads were validated as PDFs and discarded — nothing is retained." });
      }
      if (seg[3] === "prepare" && method === "POST") {
        getClientRec(id);
        const p = Object.assign({ employer_name: "", gross_salary: 0, professional_tax: 0, hra_received: 0,
          basic_plus_da: 0, rent_paid_annual: 0, metro: true, savings_interest: 0, deposit_interest: 0,
          dividends: 0, other_income: 0, deduction_80c: 0, deduction_80d: 0, tds_salary: 0, tds_other: 0 }, body || {});
        for (const field of ["gross_salary", "professional_tax", "hra_received", "basic_plus_da", "rent_paid_annual", "savings_interest", "deposit_interest", "dividends", "other_income", "deduction_80c", "deduction_80d", "tds_salary", "tds_other"])
          if (p[field] < 0) return jsonResp({ error: `${field} cannot be negative. Enter the figure as a positive amount in rupees.` }, 422);
        const docs = {
          form16: { employer_name: p.employer_name, gross_salary: p.gross_salary, hra_received: p.hra_received,
            basic_plus_da: p.basic_plus_da, professional_tax: p.professional_tax, tds_salary: p.tds_salary,
            deduction_80c: p.deduction_80c, deduction_80d: p.deduction_80d },
          ais: {}, form26as: {},
          user_docs: { savings_interest: p.savings_interest, deposit_interest: p.deposit_interest, dividends: p.dividends, tds_other: p.tds_other },
          answers: { rent_paid_annual: p.rent_paid_annual, metro: p.metro },
        };
        saveDocs(id, docs, "manual", ["Manual figures"]);
        return jsonResp({ client_id: id, mode: "manual", documents_received: ["Manual figures"] });
      }
      if (seg[3] === "compute" && method === "POST") {
        const c = getClientRec(id);
        if (!c.docsStored) return jsonResp({ error: "Nothing to compute yet. Drop the client's Form 16, AIS or 26AS in the Documents tab, or enter figures manually, then run the computation." }, 409);
        const result = runPipeline(c.docsStored.docs, c.docsStored.mode);
        saveComputation(id, result);
        return jsonResp(result);
      }
      if (seg[3] === "computation" && method === "GET") {
        const c = getClientRec(id);
        if (!c.computation) return jsonResp({ error: "No computation yet. Run it from the Computation tab." }, 404);
        const result = clone(c.computation); result.computed_at = c.computed_at;
        return jsonResp(result);
      }
      if (seg[3] === "summary.txt" && method === "GET") {
        const c = getClientRec(id);
        if (!c.computation) return jsonResp({ error: "No computation yet — there is no summary to export." }, 404);
        return new Response(c.computation.summary.human_readable, { status: 200,
          headers: { "Content-Type": "text/plain; charset=utf-8", "Content-Disposition": `attachment; filename=summary-${c.pan}.txt` } });
      }
      if (seg[3] === "mismatches" && method === "GET") return jsonResp(clientMismatches(getClientRec(id)));
    }
    return jsonResp({ error: "Not found." }, 404);
  } catch (e) { return errResp(e); }
}

const origFetch = window.fetch.bind(window);
let lastClientId = null;
window.fetch = function (input, opts = {}) {
  const url = typeof input === "string" ? input : input.url;
  const u = new URL(url, window.location.href);
  if (u.pathname.includes("/api/")) {
    const m = u.pathname.match(/\/clients\/(\d+)(?:\b|\/)/);
    if (m) lastClientId = Number(m[1]);
    return handleApi(u, opts);
  }
  return origFetch(input, opts);
};

/* Downloads: app.js navigates window.location to /api/... export URLs,
   which a fetch shim cannot intercept — generate Blob downloads here in
   the capture phase, before app.js's own click dispatch runs. */
function downloadBlob(text, filename, type) {
  const blob = new Blob([text], { type });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
document.addEventListener("click", (e) => {
  const el = e.target && e.target.closest ? e.target.closest("[data-action]") : null;
  if (!el) return;
  const action = el.dataset.action;
  if (action === "export-csv") {
    e.preventDefault(); e.stopPropagation();
    downloadBlob(csvText(), "clients.csv", "text/csv");
  } else if (action === "dl-summary" || action === "export-summary") {
    const c = lastClientId ? findClient(lastClientId) : null;
    if (c && c.computation) {
      e.preventDefault(); e.stopPropagation();
      downloadBlob(c.computation.summary.human_readable, `summary-${c.pan}.txt`, "text/plain");
    }
  }
}, true);

/* Exposed for the headless golden-case test. */
window.__taxDemo = { compareRegimes, buildProfile, reconcile, buildSummary, runPipeline, DEMO_DOCS,
  getState: () => state };
})();
