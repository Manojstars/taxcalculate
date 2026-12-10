# Taxcalculate — public demo

A browser-only demo of **Taxcalculate**, the tax-practice workspace for
Indian CAs and tax professionals (a clean-room Computax-class build):
one shared client master, a five-stage filing pipeline, per-client
Form 16 / AIS / 26AS intake, a deterministic AY 2026-27 old-vs-new
regime computation, and a cross-client mismatch centre.

## This demo

- Runs **100% in your browser** — there is no backend and no server.
  `demo-shim.js` implements the app's `/api/*` surface in JavaScript,
  including a faithful port of the deterministic tax engine,
  reconciliation and summary code.
- **Sample data only.** The practice is seeded with three clearly
  labelled sample clients. Anything you add or change is stored only
  in your own browser (`localStorage`, key `taxcalculate-demo-v1`) —
  nothing is uploaded anywhere. Do not enter real client data here.
- Document upload returns the built-in sample figures (demo mode),
  exactly as the full version does when no extraction key is
  configured. Uploaded files are never read or retained by this demo.
- Income Tax is the active module; TDS, Notices and GST are honestly
  labelled planned stubs.
- **`purchase.html`** is a clean-room replica of a legacy tax-software
  order form (recon notes in `replica/`): buyer + contact sections, a
  21-item software list with honest Available now / Planned / Coming
  soon tags, two generic payment-gateway options plus a placeholder
  UPI QR, a local canvas captcha, and a demo checkout that saves the
  order only to `localStorage` (`taxcalculate-demo-orders-v1`). No
  prices are shown (none are published yet), no payment is taken.

## The full version

The real Taxcalculate runs on a server (FastAPI + SQLite client
master, live document extraction and OCR) — this static demo exists so
anyone can try the complete flow first. Legal model, unchanged:
Taxcalculate **prepares**; the taxpayer or their authorised
representative **submits** on the income-tax portal themselves. No
portal passwords are stored, in either version.

## Run locally

Serve this folder with any static file server, e.g.
`python3 -m http.server 8899`, and open `http://127.0.0.1:8899/`.
