/* Headless tests for purchase.js pure logic (validation, captcha, orders).
 * Run: node tests/test_purchase.js */
"use strict";
const assert = require("assert");
const P = require("../purchase.js");

let passed = 0;
function ok(name, fn) { fn(); passed++; console.log("  pass:", name); }

const VALID = {
  orgName: "Sharma & Associates",
  gstin: "27ABCDE1234F1Z5",
  gstinNA: false,
  houseNo: "12, MG Road",
  street: "Camp",
  pincode: "411001",
  state: "Maharashtra",
  city: "Pune",
  country: "India",
  phone: "9822011223",
  altMobile: "",
  contactPerson: "A. Sharma",
  mobile: "9822011223",
  email: "office@example.com",
  altEmail: "",
  software: ["income-tax", "gst"],
  payment: "gateway-a",
  userType: "professional",
};

ok("catalogue has exactly 21 products with unique ids", () => {
  assert.strictEqual(P.PRODUCTS.length, 21);
  assert.strictEqual(new Set(P.PRODUCTS.map((p) => p.id)).size, 21);
});

ok("valid order passes with zero errors", () => {
  assert.deepStrictEqual(P.validateOrder(VALID), {});
});

ok("empty order flags every required field", () => {
  const e = P.validateOrder({});
  for (const k of ["orgName", "houseNo", "pincode", "state", "city", "country",
    "phone", "contactPerson", "mobile", "email", "software", "payment", "userType"]) {
    assert.ok(e[k], "missing error for " + k);
  }
});

ok("GSTIN: bad format rejected, NA tick waives even a bad value", () => {
  assert.ok(P.validateOrder({ ...VALID, gstin: "123" }).gstin);
  assert.ok(!P.validateOrder({ ...VALID, gstin: "", gstinNA: false }).gstin);
  assert.ok(!P.validateOrder({ ...VALID, gstin: "junk", gstinNA: true }).gstin);
});

ok("pincode must be 6 digits not starting with 0", () => {
  assert.ok(P.validateOrder({ ...VALID, pincode: "41101" }).pincode);
  assert.ok(P.validateOrder({ ...VALID, pincode: "011001" }).pincode);
  assert.ok(!P.validateOrder({ ...VALID, pincode: "560001" }).pincode);
});

ok("phone/mobile must be 10-digit Indian numbers", () => {
  assert.ok(P.validateOrder({ ...VALID, mobile: "12345" }).mobile);
  assert.ok(P.validateOrder({ ...VALID, mobile: "1234567890" }).mobile); // starts 1
  assert.ok(!P.validateOrder({ ...VALID, mobile: "98 220 11223".replace(/\s/g, "") }).mobile);
  assert.ok(P.validateOrder({ ...VALID, altMobile: "999" }).altMobile);
  assert.ok(!P.validateOrder({ ...VALID, altMobile: "" }).altMobile);
});

ok("email format enforced for primary, optional-but-checked for alternative", () => {
  assert.ok(P.validateOrder({ ...VALID, email: "not-an-email" }).email);
  assert.ok(P.validateOrder({ ...VALID, altEmail: "x@y" }).altEmail);
  assert.ok(!P.validateOrder({ ...VALID, altEmail: "second@example.in" }).altEmail);
});

ok("no software selected is an error; unknown payment/userType rejected", () => {
  assert.ok(P.validateOrder({ ...VALID, software: [] }).software);
  assert.ok(P.validateOrder({ ...VALID, payment: "cod" }).payment);
  assert.ok(P.validateOrder({ ...VALID, userType: "" }).userType);
});

ok("captcha: 6 chars from the unambiguous set, case-insensitive check", () => {
  let i = 0;
  const seq = [0, 0.1, 0.2, 0.3, 0.4, 0.5];
  const code = P.makeCaptcha(() => seq[i++ % seq.length]);
  assert.strictEqual(code.length, 6);
  assert.ok(/^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$/.test(code), code);
  assert.ok(P.checkCaptcha(code.toLowerCase(), code));
  assert.ok(P.checkCaptcha("  " + code + " ", code));
  assert.ok(!P.checkCaptcha("ZZZZZZ" === code ? "AAAAAA" : "ZZZZZZ", code));
  assert.ok(!P.checkCaptcha("", code));
});

ok("order refs are sequential TC-2026-#### from 1001", () => {
  assert.strictEqual(P.nextOrderRef([]), "TC-2026-1001");
  assert.strictEqual(P.nextOrderRef([{}, {}]), "TC-2026-1003");
});

ok("buildOrder maps ids to names, labels, and honours GSTIN NA", () => {
  const o = P.buildOrder(VALID, [], "2026-12-10T00:00:00.000Z");
  assert.strictEqual(o.ref, "TC-2026-1001");
  assert.deepStrictEqual(o.software, ["Income Tax", "GST"]);
  assert.strictEqual(o.userTypeLabel, "Professional (CA, advocates, tax preparers)");
  assert.ok(o.paymentLabel.includes("Gateway A"));
  const o2 = P.buildOrder({ ...VALID, gstinNA: true, gstin: "junk" }, [o], "2026-12-10T00:00:00.000Z");
  assert.strictEqual(o2.gstin, "");
  assert.strictEqual(o2.ref, "TC-2026-1002");
});

ok("summary text carries ref, buyer, software and the demo disclaimer", () => {
  const t = P.orderSummaryText(P.buildOrder(VALID, [], "2026-12-10T00:00:00.000Z"));
  for (const s of ["TC-2026-1001", "Sharma & Associates", "Income Tax", "GST",
    "Demo order", "No payment was taken"]) {
    assert.ok(t.includes(s), "summary missing: " + s);
  }
});

console.log(`\n${passed} test groups passed.`);
