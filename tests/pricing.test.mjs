import test from "node:test"; import assert from "node:assert/strict";
import { priceOrder, shippingCfg, codPartOptions } from "../lib/pricing.js";
const cfg = (over = {}) => shippingCfg({ free_shipping_min: 1499, shipping_fee: 99, cod_fee: 99, cod_p1_pct: 10, cod_p1_save: 100, cod_p1_free_ship: true, cod_p2_pct: 5, cod_p2_save: 200, ...over });
const inv = (p) => assert.equal(p.subtotal - p.discount + p.shipping, p.total, "invariant");
test("online: free above min, paid below; always-free and always-paid modes", () => {
  assert.equal(priceOrder({ subtotal: 2000, cfg: cfg() }).shipping, 0); assert.equal(priceOrder({ subtotal: 1000, cfg: cfg() }).shipping, 99);
  assert.equal(priceOrder({ subtotal: 500, cfg: cfg({ online_ship_mode: "free" }) }).shipping, 0); assert.equal(priceOrder({ subtotal: 5000, cfg: cfg({ online_ship_mode: "paid" }) }).shipping, 99);
});
test("online discount percent with a cap, flat, and none", () => {
  const p = priceOrder({ subtotal: 4000, cfg: cfg({ online_disc_type: "percent", online_disc_value: 10, online_disc_max: 300 }) }); assert.equal(p.discount, 300); assert.equal(p.total, 3700); inv(p);
  assert.equal(priceOrder({ subtotal: 1000, cfg: cfg({ online_disc_type: "percent", online_disc_value: 10, online_disc_max: 300 }) }).discount, 100);
  const f = priceOrder({ subtotal: 2000, cfg: cfg({ online_disc_type: "flat", online_disc_value: 150 }) }); assert.equal(f.total, 1850); assert.equal(f.payNow, 1850); inv(f);
  assert.equal(priceOrder({ subtotal: 2000, cfg: cfg() }).discount, 0);
});
test("online discount counts before the free-shipping check; coupon stacks first", () => {
  const p = priceOrder({ subtotal: 1500, cfg: cfg({ online_disc_type: "flat", online_disc_value: 100 }) }); assert.equal(p.shipping, 99); inv(p);
  const c = priceOrder({ subtotal: 2000, cfg: cfg({ online_disc_type: "percent", online_disc_value: 10 }), discount: { type: "flat", value: 200, min_order: 0 } }); assert.equal(c.discount, 200 + 180); inv(c);
});
test("COD part-pay: pays pct now, saves rupees, free delivery, no COD charge", () => {
  const p = priceOrder({ subtotal: 1000, method: "cod", plan: "p1", cfg: cfg() });
  assert.equal(p.total, 900); assert.equal(p.shipping, 0); assert.equal(p.codCharge, 0); assert.equal(p.payNow, 90); assert.equal(p.due, 810); inv(p);
  const q = priceOrder({ subtotal: 3000, method: "cod", plan: "p2", cfg: cfg() }); assert.equal(q.total, 2800); assert.equal(q.payNow, 140); assert.equal(q.due, 2660); inv(q);
});
test("part-pay without free delivery uses the normal shipping rule", () => { const p = priceOrder({ subtotal: 1000, method: "cod", plan: "p1", cfg: cfg({ cod_p1_free_ship: false }) }); assert.equal(p.shipping, 99); inv(p); });
test("COD full: COD charge, optional shipping, nothing paid now", () => {
  const a = priceOrder({ subtotal: 1000, method: "cod", plan: "full", cfg: cfg() }); assert.equal(a.total, 1099); assert.equal(a.payNow, 0); assert.equal(a.due, 1099); inv(a);
  const b = priceOrder({ subtotal: 1000, method: "cod", plan: "full", cfg: cfg({ cod_full_ship: true }) }); assert.equal(b.total, 1000 + 99 + 99); inv(b);
  const t = priceOrder({ subtotal: 1000, method: "cod", plan: "full", cfg: cfg(), advance: 99 }); assert.equal(t.payNow, 99); assert.equal(t.due, 1000);
});
test("a part-pay plan that is switched off falls back to full COD; token raises the part payment", () => {
  assert.equal(priceOrder({ subtotal: 1000, method: "cod", plan: "p2", cfg: cfg({ cod_p2_pct: 0 }) }).plan, "full");
  assert.equal(priceOrder({ subtotal: 3000, method: "cod", plan: "p2", cfg: cfg(), advance: 500 }).payNow, 500);
  assert.deepEqual(codPartOptions(cfg({ cod_p2_pct: 0 })).map((p) => p.key), ["p1"]);
});
test("saving can never exceed the order; old settings still work", () => {
  const p = priceOrder({ subtotal: 80, method: "cod", plan: "p1", cfg: cfg() }); assert.equal(p.total >= 0, true); inv(p);
  const old = shippingCfg({ free_shipping_min: 1499, shipping_fee: 99, cod_fee: 99, cod_prepaid_pct: 10, delivery_days: "3–4 business days", return_days: 7, cod_otp: true });
  assert.equal(old.codParts[0].pct, 10); assert.equal(old.etaMin, 3); assert.equal(old.etaMax, 4); assert.equal(old.codOtp, true); assert.equal(old.returnDays, 7);
});
