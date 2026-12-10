# Recon — Purchase order form page (screen S-P01)

Source mapped: the order-form page of a legacy Indian tax-software vendor
(desktop suite, sold since 1989). Mapped 2026-12-10 by reading the live
page's text. This file records **structure and behaviour only** — our own
notes, in our own words. No copy, branding, product names, prices or
assets were taken from the source.

## What the page is

A single long order form — not a pricing page. The vendor publishes **no
official price list** (see `~/workspace/computax-study/` §3: every price
in circulation is reseller/channel data), so the form takes an order
without showing amounts; payment is collected afterwards via gateway
links or a UPI QR shown on the page.

## Screen inventory — S-P01 sections, in source order

1. **Personal Information** — organisation/firm name (required), GSTIN
   (optional, with a "not applicable" tick that exempts it), house/flat
   number (required), street/area, pincode (required), state (required),
   city (required), country (required).
2. **Contact Information** — phone (required), alternative mobile,
   contact person name (required), mobile (required), email (required),
   alternative email.
3. **Software For Purchase** — a checkbox list of 21 products; the buyer
   ticks any combination. No prices shown against items.
4. **Payment Gateway Options** — two gateway choices, each described by
   the instruments it accepts and its convenience-charge percentage
   (2% and 2.5% respectively).
5. **User Information** — a three-way radio group classifying the buyer:
   Professional (restricted to CAs / advocates / tax preparers),
   Corporate (private/public limited companies, banks), Other.
6. **Captcha** — an image captcha with a "refresh image" link and a
   text entry field.
7. **UPI QR block** — a heading, one line explaining that the QR can be
   scanned from common UPI apps (BHIM, PhonePe, Paytm, Google Pay), and
   the QR image itself.
8. **Seller footer** — the selling company's legal name.

Field count: 14 text/select inputs, 21 product checkboxes, 2 gateway
options, 3 user-type radios, 1 captcha = **41 form controls**.

## Flow

```
open form → fill sections → tick ≥1 product → pick gateway
→ pick user type → solve captcha → submit
→ (source: handed off to the chosen payment gateway)
→ order confirmation
```

Our demo version ends one step earlier by design: submit validates,
then shows an in-page confirmation with an order reference. No payment
is collected and nothing leaves the browser.

## Data model — Order entity (ours)

| Field | Type | Required | Rule |
|---|---|---|---|
| orgName | string | yes | non-empty |
| gstin | string | no | GSTIN pattern when present; waived when gstinNA |
| gstinNA | boolean | — | ticking clears + disables gstin |
| houseNo | string | yes | non-empty |
| street | string | no | — |
| pincode | string | yes | 6 digits, first digit 1–9 |
| state | enum | yes | Indian states / UTs list |
| city | string | yes | non-empty |
| country | enum | yes | country list, India default |
| phone | string | yes | 10-digit Indian number |
| altMobile | string | no | 10-digit when present |
| contactPerson | string | yes | non-empty |
| mobile | string | yes | 10-digit Indian number |
| email | string | yes | email pattern |
| altEmail | string | no | email pattern when present |
| software | string[] | yes | ≥ 1 item from the 21-item catalogue |
| payment | enum | yes | gateway-a / gateway-b |
| userType | enum | yes | professional / corporate / other |
| orderRef | string | generated | `TC-2026-####` |
| placedAt | ISO datetime | generated | at submit |

## What cannot be cloned (and what we do instead)

- **Their payment-gateway accounts** (two named Indian gateways) →
  generic "Gateway A / Gateway B" radios keeping the same instrument +
  convenience-charge structure. No real payment anywhere in the demo.
- **Their UPI QR code** (points at the seller's real account) → a
  placeholder pattern drawn by us, labelled as a demo QR.
- **Their product licences / activation** → our confirmation is an
  expression of interest only; orders persist to `localStorage`
  (`taxcalculate-demo-orders-v1`), never to a server.
- **Their brand, product names and seller identity** → our seller is
  Taxcalculate; the 21 products are renamed by function (see
  features.csv). Their captcha image service → a locally generated
  canvas captcha.

## Design brief (Master Prompt §1)

- **Product in one sentence:** a demo order form where a tax practice
  orders Taxcalculate modules and add-ons by function, in the same
  section order as the legacy form it replicates.
- **Single primary action:** "Place order".
- **Emotional tone:** precise, ledger-calm, official — the workspace's
  own tone; an order form is a document, not a landing page.
- **Palette direction:** no new palette. The purchase page is a page of
  the Taxcalculate demo, so it inherits the app's token family verbatim
  from `style.css` (ink-and-ledger OKLCH, deep teal-ink brand hue 178,
  sharp 2px radius, Archivo display + Inter text, light + dark). A
  page-specific palette would break the one-product read.
- **References for craft:** the Taxcalculate workspace itself (same
  shell, field and error patterns — consistency is the craft here);
  classic Indian paper order forms (sectioned, ruled, every required
  field starred); GOV.UK form pages (one thing per section, errors that
  say what to fix, focus moved to the first error).
- **Must NOT look like:** an e-commerce checkout with carts and prices
  (the source has neither, and we have no prices to show); a marketing
  landing page; the source vendor's site (no copied layout dressing,
  copy, names or assets — structure only).
- **Audience / devices:** Indian CAs and tax professionals; desktop at
  the office (1280px) and phone (390px) both first-class; keyboard-only
  completion must be possible end to end.
- **States designed:** empty (fresh form), partial, filled, per-field
  error + summary focus, captcha error, no-software error, submitting
  (button busy), success (confirmation with order reference, summary,
  download, place-another-order). Motion: none beyond the app's own
  180ms control transitions; `prefers-reduced-motion` inherits from
  `style.css`.

## Feature parity decisions

- All 21 source products map 1-to-1 by function to generic names
  (features.csv). **Income Tax** is the only module live in
  Taxcalculate today → tagged "Available now". The TDS and GST product
  families map to modules the app itself marks Planned → tagged
  "Planned". The remaining add-ons are not modules of the app at all →
  tagged "Coming soon". Everything stays selectable: selecting a
  not-yet-live item records an expression of interest, and a helper
  line under the section says exactly that.
- No prices are shown anywhere: the source form shows none, the vendor
  publishes no official list, and inventing prices "from" the source
  would be fabrication.
