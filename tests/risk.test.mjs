import test from "node:test"; import assert from "node:assert/strict";
import { evaluate, normalizeConfig, defaultConfig, RULES, tokenSplit } from "../lib/risk.js";
import { codPinAnswer } from "../lib/codPin.js";

const clean = { line1: "12B Tower 3", line2: "Near City Mall", area: "Connaught Place", addressSource: "google", googleConfigured: true, total: 2000, maxUnitsOfOne: 1, duplicateCount: 0, ipOtherIdentities: 0, codPinAvailable: true };
const ev = (over = {}, cfg = null, method = "cod") => evaluate({ ...clean, ...over }, cfg, method);
const ids = (r) => r.hits.map((h) => h.id);

test("a clean order is OK with no token", () => { const r = ev(); assert.equal(r.risky, false); assert.equal(r.tokenRequired, false); assert.equal(r.hits.length, 0); });
test("defaults: all rules risky except 13, 14, 16; token only duplicate + high value", () => {
  const d = defaultConfig().rules;
  for (const r of RULES) assert.equal(d[r.id].risky, !["fast_add", "fast_form", "area_not_in_pin"].includes(r.id), r.id);
  assert.deepEqual(RULES.filter((r) => d[r.id].token).map((r) => r.id), ["duplicate", "high_value"]);
  assert.equal(defaultConfig().tokenAmount, 99);
});
test("1 last order not delivered", () => assert.deepEqual(ids(ev({ lastOrderBad: true })), ["last_undelivered"]));
test("2 same IP new identity", () => { assert.deepEqual(ids(ev({ ipOtherIdentities: 1 })), ["same_ip_new_identity"]); assert.equal(ev({ ipOtherIdentities: 0 }).risky, false); });
test("3 reached checkout too fast: 30 s boundary", () => { assert.ok(ids(ev({ secsToCheckout: 29 })).includes("fast_to_checkout")); assert.ok(!ids(ev({ secsToCheckout: 30 })).includes("fast_to_checkout")); assert.ok(!ids(ev({ secsToCheckout: null })).includes("fast_to_checkout")); });
test("4 GPS far: 20 km boundary, only for gps source", () => { assert.ok(ids(ev({ addressSource: "gps", gpsKm: 20.1 })).includes("gps_far")); assert.ok(!ids(ev({ addressSource: "gps", gpsKm: 20 })).includes("gps_far")); assert.ok(!ids(ev({ addressSource: "google", gpsKm: 90 })).includes("gps_far")); });
test("5 typed address; skipped when Google is down or has no key", () => {
  assert.ok(ids(ev({ addressSource: "typed" })).includes("address_typed"));
  assert.ok(!ids(ev({ addressSource: "typed", googleDown: true })).includes("address_typed"));
  assert.ok(!ids(ev({ addressSource: "typed", googleConfigured: false })).includes("address_typed"));
});
test("6 house number needs a digit", () => { assert.ok(ids(ev({ line1: "Sharma house" })).includes("house_incomplete")); assert.ok(!ids(ev({ line1: "7" })).includes("house_incomplete")); });
test("7 landmark junk / 8 area junk", () => { assert.ok(ids(ev({ line2: "asdf" })).includes("landmark_junk")); assert.ok(ids(ev({ line2: "12345" })).includes("landmark_junk")); assert.ok(ids(ev({ area: "xxxx" })).includes("area_junk")); });
test("9 duplicate asks a token", () => { const r = ev({ duplicateCount: 1 }); assert.ok(r.risky && r.tokenRequired); });
test("10 high value: above 5000 only", () => { assert.ok(ev({ total: 5001 }).tokenRequired); assert.equal(ev({ total: 5000 }).tokenRequired, false); assert.equal(ev({ total: 5000 }).risky, false); });
test("11 several units: 2 is the default limit", () => { assert.ok(ids(ev({ maxUnitsOfOne: 2 })).includes("many_units")); assert.ok(!ids(ev({ maxUnitsOfOne: 1 })).includes("many_units")); });
test("12 no COD answer only when the answer is null (not 'unchecked')", () => { assert.ok(ids(ev({ codPinAvailable: null })).includes("no_cod_answer")); assert.ok(!ids(ev({ codPinAvailable: undefined })).includes("no_cod_answer")); assert.ok(!ids(ev({ codPinAvailable: true })).includes("no_cod_answer")); });
test("13 and 14 are off by default and work when switched on", () => {
  assert.equal(ev({ secsToAdd: 1, secsOnForm: 3 }).hits.length, 0);
  const cfg = { rules: { fast_add: { risky: true }, fast_form: { risky: true } } };
  assert.ok(ids(ev({ secsToAdd: 4 }, cfg)).includes("fast_add")); assert.ok(!ids(ev({ secsToAdd: 5 }, cfg)).includes("fast_add"));
  assert.ok(ids(ev({ secsOnForm: 19 }, cfg)).includes("fast_form")); assert.ok(!ids(ev({ secsOnForm: 20 }, cfg)).includes("fast_form"));
});
test("15 PIN/state mismatch", () => { assert.ok(ids(ev({ pinState: "Delhi", googleState: "Haryana" })).includes("pin_state_mismatch")); assert.ok(!ids(ev({ pinState: "Delhi", googleState: "delhi" })).includes("pin_state_mismatch")); });
test("16 area not in PIN list (off by default)", () => {
  const f = { areaList: ["Connaught Place", "Janpath"], area: "Rohini" };
  assert.equal(ev(f).hits.length, 0);
  assert.ok(ids(ev(f, { rules: { area_not_in_pin: { risky: true } } })).includes("area_not_in_pin"));
  assert.ok(!ids(ev({ areaList: ["Connaught Place"], area: "connaught" }, { rules: { area_not_in_pin: { risky: true } } })).includes("area_not_in_pin"));
});
test("token only for COD, only in mode On", () => {
  assert.equal(ev({ total: 9000 }, null, "online").tokenRequired, false);
  assert.equal(ev({ total: 9000 }, { mode: "record" }).tokenRequired, false);
  assert.equal(ev({ total: 9000 }, { mode: "record" }).risky, true);
  const off = ev({ total: 9000 }, { mode: "off" }); assert.equal(off.applies, false); assert.equal(off.risky, false);
});
test("Mark Risky and Ask token boxes are independent", () => {
  const cfg = { rules: { high_value: { risky: false, token: true } } }; const r = ev({ total: 9000 }, cfg); assert.equal(r.risky, false); assert.equal(r.tokenRequired, true);
  const cfg2 = { rules: { high_value: { risky: true, token: false } } }; const r2 = ev({ total: 9000 }, cfg2); assert.equal(r2.risky, true); assert.equal(r2.tokenRequired, false);
});
test("trusted skips everything; always-risky forces risky", () => {
  const t = ev({ total: 9000, duplicateCount: 2, phoneMark: "trusted" }); assert.equal(t.risky, false); assert.equal(t.tokenRequired, false);
  const a = ev({ phoneMark: "always_risky" }); assert.equal(a.risky, true);
});
test("config normalizing rejects junk", () => { const c = normalizeConfig({ mode: "x", tokenAmount: -5, rules: { high_value: { limit: "abc", risky: "yes" } } }); assert.equal(c.mode, "on"); assert.equal(c.tokenAmount, 99); assert.equal(c.rules.high_value.limit, 5000); assert.equal(c.rules.high_value.risky, true); });
test("token split keeps the total", () => { assert.deepEqual(tokenSplit(2000, 99), { advance: 99, due: 1901 }); assert.deepEqual(tokenSplit(50, 99), { advance: 50, due: 0 }); });
test("COD by PIN order of checks", () => {
  assert.deepEqual(codPinAnswer("110001", { codOff: "110001", codOn: "110001" }), { available: false, source: "admin_off" });
  assert.equal(codPinAnswer("110001", { codOn: "110001" }).available, true);
  assert.equal(codPinAnswer("110002", { codOn: "110001", cached: { available: false } }).available, false);
  assert.equal(codPinAnswer("110002", { codOn: "110001" }).available, null);
  assert.equal(codPinAnswer("110002", {}).available, undefined);
  assert.equal(codPinAnswer("110002", { courierConfigured: true }).available, null);
});
test("delivered earlier order clears the same-IP rule", () => { assert.ok(ids(ev({ ipOtherIdentities: 2 })).includes("same_ip_new_identity")); assert.ok(!ids(ev({ ipOtherIdentities: 2, lastDelivered: true })).includes("same_ip_new_identity")); });
test("high value 0 turns the amount check off; order value (not total) is used", () => {
  assert.equal(ev({ total: 9000 }, { rules: { high_value: { limit: 0 } } }).tokenRequired, false);
  assert.equal(ev({ total: 5600, orderValue: 4900 }).tokenRequired, false);
  assert.equal(ev({ total: 5600, orderValue: 5100 }).tokenRequired, true);
});
test("checkout-too-fast skips visits that began on checkout (default), unless switched off", () => {
  assert.ok(!ids(ev({ secsToCheckout: 3, directCheckout: true })).includes("fast_to_checkout"));
  assert.ok(ids(ev({ secsToCheckout: 3, directCheckout: true }, { rules: { fast_to_checkout: { skipDirect: false } } })).includes("fast_to_checkout"));
});
test("PIN changed after a Google pick counts as typed", () => { assert.ok(ids(ev({ addressSource: "google", googlePinChanged: true })).includes("address_typed")); assert.ok(!ids(ev({ addressSource: "google", googlePinChanged: true, googleDown: true })).includes("address_typed")); });
test("duplicate look-back days and IP window are configurable", () => { const c = normalizeConfig({ rules: { duplicate: { limit: 10 }, same_ip_new_identity: { limit: 3 } } }); assert.equal(c.rules.duplicate.limit, 10); assert.equal(c.rules.same_ip_new_identity.limit, 3); assert.equal(c.codCacheHours, 24); });
