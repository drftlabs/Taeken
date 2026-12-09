// SERVER ONLY. Gathers the facts the pure rules in lib/risk.js need, evaluates, and saves verdicts.
// Nothing here is ever sent to the browser. Never throws: if a lookup fails the fact is simply left out.
import crypto from "node:crypto";
import { evaluate, normalizeConfig, verdictOf } from "./risk.js";
import { codPinAnswer } from "./codPin.js";
import { getPin, distKm } from "./pinData.js";
import { googleOn } from "./google.js";

export const last10 = (p) => String(p || "").replace(/\D/g, "").slice(-10);
export const ipOf = (req) => (req.headers.get("x-forwarded-for") || req.headers.get("x-real-ip") || "").split(",")[0].trim();
/** Salted hash. Without RISK_IP_SALT nothing is stored (never an unsalted hash, never the raw IP). */
export function ipHash(ip) {
  const salt = process.env.RISK_IP_SALT;
  if (!salt || salt.length < 8 || !ip) return null;
  return crypto.createHash("sha256").update(salt + "|" + ip).digest("hex").slice(0, 40);
}
export async function loadRiskConfig(sb) {
  try { const { data } = await sb.from("risk_settings").select("value").eq("key", "risk").maybeSingle(); return normalizeConfig(data?.value); } catch { return normalizeConfig(null); }
}
const iso = (ms) => new Date(Date.now() - ms).toISOString();
const DAY = 86400000;

async function timings(sb, vid) {
  if (!vid) return { secsToCheckout: null, secsToAdd: null, secsOnForm: null, reopens: null, direct: null };
  try {
    const { data } = await sb.from("site_events").select("type,path,created_at").eq("vid", vid).gte("created_at", iso(DAY)).order("created_at", { ascending: true }).limit(400);
    const ev = data || []; if (!ev.length) return { secsToCheckout: null, secsToAdd: null, secsOnForm: null, reopens: null, direct: null };
    const t = (e) => new Date(e.created_at).getTime(), first = (f) => ev.find(f);
    const firstEv = ev[0], firstView = first((e) => e.type === "view" && /^\/products\//.test(e.path || "")), firstCart = first((e) => e.type === "cart");
    const checkouts = ev.filter((e) => e.type === "checkout"), firstCo = checkouts[0];
    const s = (a, b) => (a && b && t(b) >= t(a) ? (t(b) - t(a)) / 1000 : null);
    return {
      secsToCheckout: s(firstEv, firstCo),
      secsToAdd: s(firstView, firstCart),
      secsOnForm: firstCo ? (Date.now() - t(checkouts[checkouts.length - 1])) / 1000 : null,
      reopens: checkouts.length ? checkouts.length - 1 : null,
      direct: firstCo && !firstCart ? true : firstCart ? false : null,
    };
  } catch { return { secsToCheckout: null, secsToAdd: null, secsOnForm: null, reopens: null, direct: null }; }
}

/**
 * input: { req, body, customer, address, geo, items, total, method, s (site settings), vid, googleDown }
 * returns { res, facts, ipHash, timing, cod, gpsKm }
 */
export async function assess(sb, input) {
  const { req, customer, address, geo, items, total, method, s } = input;
  const cfg = await loadRiskConfig(sb), ipDays = cfg.rules.same_ip_new_identity.limit, dupDays = cfg.rules.duplicate.limit, p10 = last10(customer.phone), email = customer.email, h = ipHash(ipOf(req));
  const info = getPin(address.pin);
  const facts = { total, orderValue: input.orderValue ?? total, googlePinChanged: !!(geo?.googlePin && geo.googlePin !== address.pin), line1: address.line1, line2: address.line2, area: address.area, pinState: info?.state || "", areaList: info?.areas || null, googleState: input.googleState || "", addressSource: geo?.source || "typed", googleDown: !!input.googleDown, googleConfigured: googleOn() };
  facts.maxUnitsOfOne = Object.values(items.reduce((m, i) => ((m[i.id] = (m[i.id] || 0) + i.qty), m), {})).reduce((a, b) => Math.max(a, b), 0);
  let gpsKm = null; if (geo && info?.lat != null) gpsKm = distKm(geo.lat, geo.lng, info.lat, info.lng);
  facts.gpsKm = gpsKm;

  const jobs = await Promise.allSettled([
    p10 ? sb.from("phone_marks").select("mark").eq("phone", p10).maybeSingle() : null,
    sb.from("orders").select("status,shipped_at,created_at,delivery_outcome").or(`email.eq.${email}${p10 ? `,phone.ilike.%${p10}` : ""}`).neq("status", "pending_payment").order("created_at", { ascending: false }).limit(1),
    h ? sb.from("order_risk").select("orders(email,phone,status)").eq("ip_hash", h).gte("created_at", iso(ipDays * DAY)).limit(50) : null,
    sb.from("orders").select("items,shipping_address,status").or(`email.eq.${email}${p10 ? `,phone.ilike.%${p10}` : ""}`).gte("created_at", iso(dupDays * DAY)).not("status", "in", "(pending_payment,cancelled,refunded,delivered)").limit(20),
    timings(sb, input.vid),
    address.pin ? sb.from("cod_pin_cache").select("available,checked_at").eq("pin", address.pin).maybeSingle() : null,
  ]);
  const val = (i) => (jobs[i].status === "fulfilled" ? jobs[i].value : null);
  facts.phoneMark = val(0)?.data?.mark || null;
  const last = val(1)?.data?.[0];
  facts.lastOrderBad = !!last && (["paid", "processing", "shipped", "out_for_delivery", "rto", "refused"].includes(last.status) || ["rto", "refused"].includes(last.delivery_outcome));
  facts.lastDelivered = !!last && last.status === "delivered" && !last.delivery_outcome;
  facts.ipOtherIdentities = new Set((val(2)?.data || []).map((r) => r.orders).filter(Boolean).filter((o) => o.status !== "cancelled").filter((o) => o.email !== email && last10(o.phone) !== p10).map((o) => o.email)).size;
  const sig = (its) => [...new Set(its.map((i) => `${i.id}:${i.size}`))].sort().join("|"), mine = sig(items);
  facts.duplicateCount = (val(3)?.data || []).filter((o) => sig(o.items || []) === mine).length;
  const tm = val(4) || {}; facts.directCheckout = tm.direct === true; facts.secsToCheckout = tm.secsToCheckout; facts.secsToAdd = tm.secsToAdd; facts.secsOnForm = tm.secsOnForm;
  const cacheRow = val(5)?.data, hrs = cfg.codCacheHours || 24;
  const cached = cacheRow && Date.now() - new Date(cacheRow.checked_at).getTime() < hrs * 3600000 ? cacheRow : null;
  const cod = codPinAnswer(address.pin, { codOff: s.pin_cod_off, codOn: s.pin_cod_on, cached, courierConfigured: false });
  facts.codPinAvailable = cod.available;
  const res = evaluate(facts, cfg, method);
  return { res, facts, cfg, ipHash: h, timing: { ...tm }, cod, gpsKm };
}
export { verdictOf };

/** The row saved in order_risk (service-role only table; never on the orders row the customer can read). */
export function riskColumns(a, extra = {}) {
  const r = a.res;
  return {
    risk_verdict: verdictOf(r), risk_reasons: r.reasons, risk_mode: r.mode, token_required: !!extra.tokenRequired, token_amount: extra.tokenRequired ? extra.advance : 0,
    ip_hash: a.ipHash, risk_timing: a.timing, address_distance_km: a.gpsKm != null ? +a.gpsKm.toFixed(1) : null,
    cod_pin_available: typeof a.cod.available === "boolean" ? a.cod.available : null, cod_pin_source: a.cod.source, google_down: !!extra.googleDown,
  };
}
