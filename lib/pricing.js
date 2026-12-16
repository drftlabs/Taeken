// ONE place that decides what a customer pays. Used by the browser (to show totals) and by the server (to charge).
//
// cfg (see shippingCfg): { min, fee, shipMode, online:{type,value,max}, codEnabled, codFullOn, codFullShip, codFee, codParts:[{pct,save,freeShip}], ... }
// method "online": coupon, then the online-payment discount, then shipping (free / free above min / always paid).
// method "cod" with plan "full" (or none): cash for everything on delivery: + COD charge (+ shipping when codFullShip).
// method "cod" with plan "p1" / "p2": pay pct% now online, the rest in cash. Saves `save` rupees, no COD charge, delivery free if freeShip.
// `discount` = coupon { type:'percent'|'flat', value, min_order } or null. `advance` = a COD token (rupees) paid now on a full-COD order.
// The returned `discount` is every rupee taken off (coupon + online discount + part-pay saving), so subtotal - discount + shipping = total.
const n0 = (v, d = 0) => (v == null || v === "" || Number.isNaN(Number(v)) ? d : Number(v));

export function onlineDiscount(after, o) {
  if (!o || !o.type || o.type === "none") return 0;
  const v = n0(o.value);
  if (v <= 0) return 0;
  let d = o.type === "percent" ? Math.floor((after * Math.min(100, v)) / 100) : Math.floor(v);
  const max = n0(o.max);
  if (o.type === "percent" && max > 0) d = Math.min(d, max);
  return Math.max(0, Math.min(d, after));
}
const shipFor = (after, cfg) => (cfg.shipMode === "free" ? 0 : cfg.shipMode === "paid" ? n0(cfg.fee) : after >= n0(cfg.min) ? 0 : n0(cfg.fee));

/** The part-pay options a customer can pick, as [{ key:"p1", pct, save, freeShip }] (only the ones that are switched on). */
export const codPartOptions = (cfg) => (cfg.codParts || []).map((p, i) => ({ key: "p" + (i + 1), ...p })).filter((p) => p.pct > 0);

export function priceOrder({ subtotal, method = "online", cfg, discount = null, advance = 0, plan = "" }) {
  let coupon = 0;
  if (discount && subtotal >= (Number(discount.min_order) || 0)) {
    coupon = discount.type === "percent" ? Math.floor((subtotal * Number(discount.value)) / 100) : Math.min(Number(discount.value) || 0, subtotal);
  }
  const after = subtotal - coupon;
  if (method === "cod") {
    const part = codPartOptions(cfg).find((p) => p.key === plan);
    if (part) {
      const save = Math.min(Math.max(0, part.save), after), net = after - save, shipOnly = part.freeShip ? 0 : shipFor(net, cfg), total = net + shipOnly;
      let payNow = Math.max(1, Math.ceil((total * part.pct) / 100));
      if (advance > 0) payNow = Math.max(payNow, Math.floor(advance));
      payNow = Math.min(total, payNow);
      return { method, plan: part.key, subtotal, discount: coupon + save, planSave: save, shipOnly, codCharge: 0, shipping: shipOnly, total, payNow, due: total - payNow, partPct: part.pct };
    }
    const shipOnly = cfg.codFullShip ? shipFor(after, cfg) : 0, codCharge = n0(cfg.codFee), shipping = shipOnly + codCharge, total = after + shipping;
    const payNow = advance > 0 ? Math.min(total, Math.floor(advance)) : 0;
    return { method, plan: "full", subtotal, discount: coupon, planSave: 0, shipOnly, codCharge, shipping, total, payNow, due: total - payNow };
  }
  const od = onlineDiscount(after, cfg.online), net = after - od, shipping = shipFor(net, cfg), total = net + shipping;
  return { method: "online", plan: "", subtotal, discount: coupon + od, planSave: od, shipOnly: shipping, codCharge: 0, shipping, total, payNow: total, due: 0 };
}

const days = (txt) => { const m = String(txt || "").match(/\d+/g); const a = m ? Number(m[0]) : 3; return [a, m && m[1] ? Number(m[1]) : a + 1]; };
const flag = (v, d) => (v == null || v === "" ? d : v === true || v === "true");

export const shippingCfg = (s) => {
  const [etaMin, etaMax] = days(s.delivery_days);
  const part = (i, defPct) => ({ pct: Math.min(100, Math.max(0, n0(s[`cod_p${i}_pct`], defPct))), save: Math.max(0, n0(s[`cod_p${i}_save`], 0)), freeShip: flag(s[`cod_p${i}_free_ship`], false) });
  return {
    min: Number(s.free_shipping_min), fee: Number(s.shipping_fee), shipMode: ["free", "paid", "min"].includes(s.online_ship_mode) ? s.online_ship_mode : "min",
    online: { type: ["percent", "flat"].includes(s.online_disc_type) ? s.online_disc_type : "none", value: n0(s.online_disc_value), max: n0(s.online_disc_max) },
    codEnabled: s.cod_enabled !== false && s.cod_enabled !== "false",
    codFullOn: flag(s.cod_full_on, true), codFullShip: flag(s.cod_full_ship, false),
    codFee: s.cod_fee == null || s.cod_fee === "" ? 99 : Number(s.cod_fee),
    codParts: [part(1, n0(s.cod_prepaid_pct, 10)), part(2, 0)],
    codOtp: flag(s.cod_otp, false), returnDays: n0(s.return_days, 7), etaMin, etaMax,
  };
};

// Validate a discount row against the subtotal. Returns { ok, rule?, error? }.
export function checkDiscount(d, subtotal) {
  if (!d || !d.active) return { ok: false, error: "That code isn't valid." };
  if (d.expires_at && new Date(d.expires_at) < new Date()) return { ok: false, error: "That code has expired." };
  if (d.max_uses != null && d.used >= d.max_uses) return { ok: false, error: "That code has been fully used." };
  if (subtotal < (d.min_order || 0)) return { ok: false, error: `Add items worth ₹${Number(d.min_order).toLocaleString("en-IN")} to use this code.` };
  return { ok: true, rule: { code: d.code, type: d.type, value: d.value, min_order: d.min_order } };
}
