// Server-side address check, shared by checkout and admin. Pure functions: pass `lookup(pin)` in (see lib/pinData.js).
// Result: { result: "pass"|"flag"|"block", block: message|null, reasons: [text], codes: [code], fixed: {city,state} }
export const DEFAULT_FAR_KM = 35;

const MASH = /(asdf|qwer|zxcv|sdfg|dfgh|hjkl|qaz|wsx|test|xxxx|abcd|none|null|nil|na$|n\/a|aaaa|zzzz)/i;
/** true when a typed address part looks like junk. */
export function isJunk(text, { digitsOk = true, min = 2 } = {}) {
  const t = String(text || "").trim();
  if (!t) return true;
  const hasDigit = /\d/.test(t);
  if (t.length < (hasDigit ? 1 : min)) return true;
  if (/^[^a-z0-9]+$/i.test(t)) return true;                  // only symbols
  if (/^(.)\1{2,}$/.test(t.replace(/\s/g, ""))) return true;  // aaaa, 1111
  if (!digitsOk && /^[\d\s\-\/,.]+$/.test(t)) return true;   // numbers only (landmark)
  if (t.length >= 3 && MASH.test(t.replace(/\s/g, "")) && t.replace(/[^a-z]/gi, "").length <= 6) return true;
  return false;
}
const list = (v) => new Set(String(v || "").split(/[\s,;]+/).filter((x) => /^\d{6}$/.test(x)));
export const parsePins = list;

/**
 * input: { address:{line1,line2,area,pin,city,state}, method:"cod"|"online", payNow:number, phoneVerified:boolean,
 *          geo:{lat,lng,source,googlePin}|null }
 * opts:  { lookup, blocked:"...", codOff:"...", farKm:number }
 */
export function checkAddress(input, opts) {
  const a = input.address || {}, geo = input.geo || null, cod = input.method === "cod";
  const info = opts.lookup(a.pin);
  const reasons = [], codes = [];
  const flag = (code, text) => { codes.push(code); reasons.push(text); };
  const block = (msg) => ({ result: "block", block: msg, reasons: [msg], codes: ["blocked"], fixed: null });

  if (!/^\d{6}$/.test(String(a.pin || "")) || !info) return block("We couldn't find that PIN code. Please check it and try again.");
  if (isJunk(a.line1, { digitsOk: true, min: 2 })) return block("Please enter your house / flat number and building.");
  if (isJunk(a.area, { digitsOk: false, min: 2 })) return block("Please enter your area or locality.");
  if (isJunk(a.line2, { digitsOk: false, min: 2 })) return block("Please enter a landmark near your address, for example a shop, school or temple.");
  if (list(opts.blocked).has(a.pin)) return block("Sorry, we can't deliver to this PIN code yet.");
  if (cod && list(opts.codOff).has(a.pin)) return block("Cash on delivery isn't available at this PIN code. Please choose Pay online.");

  const far = Number(opts.farKm) > 0 ? Number(opts.farKm) : DEFAULT_FAR_KM;
  if (geo && Number.isFinite(geo.lat) && Number.isFinite(geo.lng) && info.lat != null) {
    // distance as the crow flies from the pinned location to the middle of the typed PIN's post offices
    const R = 6371, t = Math.PI / 180, x = (info.lat - geo.lat) * t, y = (info.lng - geo.lng) * t;
    const h = Math.sin(x / 2) ** 2 + Math.cos(geo.lat * t) * Math.cos(info.lat * t) * Math.sin(y / 2) ** 2;
    const d = 2 * R * Math.asin(Math.sqrt(h));
    if (d > far + (info.spreadKm || 0)) flag("pin_far", `PIN ${a.pin} is about ${Math.round(d)} km from the pinned location (limit ${Math.round(far + (info.spreadKm || 0))} km).`);
  }
  if (geo?.googlePin && /^\d{6}$/.test(geo.googlePin) && geo.googlePin !== a.pin) flag("pin_differs", `Customer's PIN ${a.pin} differs from Google's PIN ${geo.googlePin}.`);
  const fixedState = info.state;
  if (a.state && a.state !== fixedState) flag("state_corrected", `State "${a.state}" didn't match PIN ${a.pin}; corrected to ${fixedState}.`);
  if (cod && Number(input.payNow || 0) === 0 && !input.phoneVerified) flag("cod_unverified", "Cash on delivery and the phone number was not confirmed on WhatsApp.");

  return { result: codes.length ? "flag" : "pass", block: null, reasons, codes, fixed: { city: info.city, state: fixedState } };
}
