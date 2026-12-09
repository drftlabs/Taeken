// Order risk rules. PURE: no database, no network. The server gathers the facts (lib/riskServer.js) and passes them in.
// Customers never see anything produced here: it is for staff screens only.
import { isJunk } from "./addressCheck.js";

export const DEFAULT_TOKEN = 99;
export const DEFAULT_HIGH_VALUE = 5000;

/** id, label, desc (shown in Settings), default {risky, token}, optional limit (+ unit) and extra options {key, label, def}. */
export const RULES = [
  { id: "last_undelivered", n: 1, label: "Last order not delivered", desc: "The latest earlier order of the same phone or email is Confirmed, Processing, Shipped, Out for delivery, RTO or Refused (not Delivered). A delivered earlier order of this customer clears this rule and the same-IP rule.", risky: true, token: false },
  { id: "same_ip_new_identity", n: 2, label: "Same IP, new identity", desc: "An earlier order (not cancelled) from the same IP address under a different phone or email, within the window.", risky: true, token: false, limit: "days", limitDefault: 14, unit: "days", limitLabel: "Window (days)" },
  { id: "fast_to_checkout", n: 3, label: "Reached checkout too fast", desc: "Checkout opened less than this many seconds after the visit started.", risky: true, token: false, limit: "secs", limitDefault: 30, unit: "seconds", limitLabel: "Seconds", opts: [{ key: "skipDirect", label: "Do not time a visit that began on the checkout page itself (for example a WhatsApp reminder link)", def: true }] },
  { id: "gps_far", n: 4, label: "GPS far from the PIN", desc: "Only when the customer used Use current location and then changed the PIN: more than this far from the GPS point.", risky: true, token: false, limit: "km", limitDefault: 20, unit: "km", limitLabel: "Distance (km)" },
  { id: "address_typed", n: 5, label: "Address typed, not from Google", desc: "The area was typed instead of chosen from Google suggestions, or the PIN was changed after a Google pick. Skipped when Google address search is not working.", risky: true, token: false },
  { id: "house_incomplete", n: 6, label: "House number incomplete", desc: "The house / flat number has no digit in it (only words).", risky: true, token: false },
  { id: "landmark_junk", n: 7, label: "Landmark does not look like a name", desc: "The landmark looks like junk (for example na, ok, keyboard letters).", risky: true, token: false },
  { id: "area_junk", n: 8, label: "Area does not look like a name", desc: "The area looks like junk (for example xxxx, keyboard letters).", risky: true, token: false },
  { id: "duplicate", n: 9, label: "Duplicate order", desc: "The same items (same product and size, any quantity) as an earlier order of the same phone or email that is not delivered yet, placed within the days below.", risky: true, token: true, limit: "days", limitDefault: 30, unit: "days", limitLabel: "Look back (days)" },
  { id: "high_value", n: 10, label: "High order value", desc: "The order value after discounts (before shipping and the COD charge) is above this amount. 0 turns the amount check off.", risky: true, token: true, limit: "amount", limitDefault: DEFAULT_HIGH_VALUE, unit: "Rs", limitLabel: "Amount (Rs)", zeroOk: true },
  { id: "many_units", n: 11, label: "Several units, not a bundle", desc: "This many units of one product or more in the bag.", risky: true, token: false, limit: "units", limitDefault: 2, unit: "units", limitLabel: "Units (2 or more)" },
  { id: "no_cod_answer", n: 12, label: "No cash on delivery answer for the PIN", desc: "Nobody (the admin lists, a courier) could say whether COD works for this PIN. COD stays available.", risky: true, token: false },
  { id: "fast_add", n: 13, label: "Added to bag too fast", risky: false, token: false, limit: "secs", limitDefault: 5, unit: "seconds" },
  { id: "fast_form", n: 14, label: "Checkout form filled too fast", risky: false, token: false, limit: "secs", limitDefault: 20, unit: "seconds" },
  { id: "pin_state_mismatch", n: 15, label: "PIN and state do not match", risky: true, token: false },
  { id: "area_not_in_pin", n: 16, label: "Area not found in the PIN list", risky: false, token: false },
];
export const RULE_IDS = RULES.map((r) => r.id);

export function defaultConfig() {
  return { mode: "on", tokenAmount: DEFAULT_TOKEN, rules: Object.fromEntries(RULES.map((r) => [r.id, { risky: r.risky, token: r.token, ...(r.limit ? { limit: r.limitDefault } : {}), ...Object.fromEntries((r.opts || []).map((o) => [o.key, o.def])) }])) };
}
/** Merge whatever is stored with the defaults; never trusts shape. */
export function normalizeConfig(raw) {
  const d = defaultConfig(), c = raw && typeof raw === "object" ? raw : {};
  const mode = ["on", "record", "off"].includes(c.mode) ? c.mode : d.mode;
  const ta = Math.floor(Number(c.tokenAmount)), tokenAmount = ta > 0 ? Math.min(5000, ta) : d.tokenAmount;
  const rules = {};
  for (const r of RULES) {
    const s = c.rules?.[r.id] || {}, base = d.rules[r.id];
    rules[r.id] = { risky: typeof s.risky === "boolean" ? s.risky : base.risky, token: typeof s.token === "boolean" ? s.token : base.token };
    if (r.limit) { const n = Number(s.limit); rules[r.id].limit = n > 0 || (r.zeroOk && n === 0 && s.limit !== "" && s.limit != null) ? n : base.limit; }
    for (const o of r.opts || []) rules[r.id][o.key] = typeof s[o.key] === "boolean" ? s[o.key] : base[o.key];
  }
  const hrs = Math.floor(Number(c.codCacheHours));
  return { mode, tokenAmount, rules, codCacheHours: hrs > 0 ? Math.min(168, hrs) : 24 };
}

const num = (v) => (v == null || v === "" || Number.isNaN(Number(v)) ? null : Number(v));
const hasDigit = (s) => /\d/.test(String(s || ""));

/**
 * facts: {
 *   phoneMark: "trusted"|"always_risky"|null,
 *   lastOrderBad: bool,           // the customer's previous order was RTO, refused or came back undelivered
 *   ipOtherIdentities: number,    // other phone/email identities from the same IP hash in 14 days
 *   secsToCheckout: number|null,  // first visit -> checkout page
 *   secsToAdd: number|null,       // first product view -> first add to bag
 *   secsOnForm: number|null,      // checkout page open -> now
 *   gpsKm: number|null,           // GPS point -> typed PIN's centre (only when addressSource is gps)
 *   addressSource: "gps"|"google"|"typed", googleDown: bool, googleConfigured: bool,
 *   line1, line2, area, areaList: [..]|null, pinState, googleState,
 *   duplicateCount: number, total: number, maxUnitsOfOne: number,
 *   codPinAvailable: true|false|null  // null = no answer; undefined = not checked at all
 * }
 * cfg: normalizeConfig(...). method: "cod"|"online".
 * Returns { applies, mode, risky, tokenRequired, hits:[{id,label,detail,risky,token}], reasons:[text], note }.
 */
export function evaluate(facts, cfg, method) {
  const c = normalizeConfig(cfg), f = facts || {};
  const out = { mode: c.mode, risky: false, tokenRequired: false, hits: [], reasons: [], tokenAmount: c.tokenAmount, mark: f.phoneMark || null };
  if (c.mode === "off") return { ...out, applies: false };
  const hits = [];
  const hit = (id, detail) => { const r = RULES.find((x) => x.id === id), s = c.rules[id]; if (s.risky || s.token) hits.push({ id, label: r.label, detail, risky: !!s.risky, token: !!s.token }); };
  const lim = (id) => c.rules[id].limit;

  if (f.lastOrderBad) hit("last_undelivered", "The customer's last order was not delivered.");
  if (!f.lastDelivered && num(f.ipOtherIdentities) >= 1) hit("same_ip_new_identity", `${f.ipOtherIdentities} other customer identity(ies) used this connection in the last 14 days.`);
  if (num(f.secsToCheckout) != null && f.secsToCheckout < lim("fast_to_checkout") && !(c.rules.fast_to_checkout.skipDirect && f.directCheckout)) hit("fast_to_checkout", `Reached checkout in ${Math.round(f.secsToCheckout)} s (limit ${lim("fast_to_checkout")} s).`);
  if (f.addressSource === "gps" && num(f.gpsKm) != null && f.gpsKm > lim("gps_far")) hit("gps_far", `GPS is ${Math.round(f.gpsKm)} km from the PIN (limit ${lim("gps_far")} km).`);
  if (!f.googleDown && f.googleConfigured) {
    if (f.addressSource === "typed") hit("address_typed", "Area was typed, not chosen from Google.");
    else if (f.googlePinChanged) hit("address_typed", "PIN was changed after a Google pick.");
  }
  if (!hasDigit(f.line1)) hit("house_incomplete", `House/flat "${String(f.line1 || "").slice(0, 40)}" has no number.`);
  if (isJunk(f.line2, { digitsOk: false, min: 3 })) hit("landmark_junk", `Landmark "${String(f.line2 || "").slice(0, 40)}" looks like junk.`);
  if (isJunk(f.area, { digitsOk: false, min: 3 })) hit("area_junk", `Area "${String(f.area || "").slice(0, 40)}" looks like junk.`);
  if (num(f.duplicateCount) >= 1) hit("duplicate", `Same items as an earlier undelivered order in the last ${lim("duplicate")} days.`);
  const hv = lim("high_value"), val = num(f.orderValue) ?? num(f.total);
  if (hv > 0 && val != null && val > hv) hit("high_value", `Order value Rs ${val} is above Rs ${hv}.`);
  if (num(f.maxUnitsOfOne) >= lim("many_units")) hit("many_units", `${f.maxUnitsOfOne} units of one product (limit ${lim("many_units")}).`);
  if (f.codPinAvailable === null) hit("no_cod_answer", "No COD answer is available for this PIN.");
  if (num(f.secsToAdd) != null && f.secsToAdd < lim("fast_add")) hit("fast_add", `Added to bag ${Math.round(f.secsToAdd)} s after the first product view.`);
  if (num(f.secsOnForm) != null && f.secsOnForm < lim("fast_form")) hit("fast_form", `Checkout form done in ${Math.round(f.secsOnForm)} s.`);
  if (f.pinState && f.googleState && String(f.pinState).toLowerCase() !== String(f.googleState).toLowerCase()) hit("pin_state_mismatch", `PIN list says ${f.pinState}, Google says ${f.googleState}.`);
  if (Array.isArray(f.areaList) && f.areaList.length && f.area && !f.areaList.some((a) => String(a).toLowerCase().includes(String(f.area).trim().toLowerCase()) || String(f.area).trim().toLowerCase().includes(String(a).toLowerCase()))) hit("area_not_in_pin", `"${f.area}" is not in the PIN's area list.`);

  let risky = hits.some((h) => h.risky), token = hits.some((h) => h.token);
  let note = null;
  if (f.phoneMark === "trusted") { risky = false; token = false; note = "Trusted customer: rules skipped."; }
  else if (f.phoneMark === "always_risky") { risky = true; hits.push({ id: "mark_always", label: "Marked always-flag", detail: "This phone number is marked Always flag.", risky: true, token: false }); }
  return { ...out, applies: true, hits, risky, note, tokenRequired: method === "cod" && c.mode === "on" && token, reasons: hits.map((h) => `${h.label}: ${h.detail}`) };
}

/** What the order row stores. In "record" mode the verdict is saved but no token is asked. */
export function verdictOf(res) { return !res.applies ? null : res.risky ? "risky" : "ok"; }

/** Money for the COD token. Total unchanged; the token is paid now and deducted from the cash due. */
export function tokenSplit(total, token) { const t = Math.min(Math.max(0, Math.floor(token)), Math.max(0, Math.floor(total))); return { advance: t, due: Math.max(0, total - t) }; }
