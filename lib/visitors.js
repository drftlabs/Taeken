// Shared, dependency-free helpers for visitors + Microsoft Clarity (also unit-tested in tests/).
export const BOT = /bot|crawl|spider|slurp|facebookexternalhit|preview|headless|lighthouse|pingdom|uptime|monitor|curl|wget|python|axios|node-fetch|clarity/i;
export const RETENTION_DAYS = 30;                     // Clarity keeps playback data for about 30 days (favourites longer)
export const ACTIONS = { view_home: "Viewed home", view_product: "Viewed product", view_other: "Other", add_to_bag: "Added to bag", checkout: "Opened checkout", purchase: "Placed order" };
export const actionLabel = (a) => ACTIONS[a] || "Other";

/** What a beacon means for the visitor's "last action". */
export function actionFor(type, path) {
  if (type === "cart") return "add_to_bag";
  if (type === "checkout") return "checkout";
  if (type === "view") return path === "/" ? "view_home" : String(path || "").startsWith("/products/") ? "view_product" : "view_other";
  return null;
}
/** Visitor is gone from Clarity after ~30 days. */
export function recordingExpired(lastSeen, now = Date.now(), days = RETENTION_DAYS) {
  const t = new Date(lastSeen).getTime();
  return !Number.isFinite(t) || now - t > days * 86400000;
}
/** The ONLY things we ever pass to Clarity: a random visitor id and short tags. No name, phone, email or address. */
export function clarityCalls(visitorId, action, orderNumber) {
  const calls = [["identify", String(visitorId)]];
  calls.push(["set", "visitor", String(visitorId).slice(0, 8)]);
  if (action) calls.push(["set", "last_action", String(action)]);
  if (orderNumber && /^[A-Za-z0-9-]{3,20}$/.test(orderNumber)) calls.push(["set", "order", String(orderNumber)]);
  return calls;
}
export const visitorName = (no) => `Visitor ${no}`;

const sec = (a, b) => Math.max(0, Math.round((new Date(b) - new Date(a)) / 1000));
export function fmtSecs(n) { n = Math.round(Number(n) || 0); if (n < 60) return `${n}s`; const m = Math.floor(n / 60); return m < 60 ? `${m}m ${n % 60}s` : `${Math.floor(m / 60)}h ${m % 60}m`; }
/**
 * Visitor timeline from this visitor's traffic events (site_events rows: type, path, sid, created_at) and the order time (if any).
 * Returns first seen, landing page, seconds before the first add-to-bag, seconds from opening checkout to ordering, last action, visits.
 */
export function timeline(events = [], orderAt = null) {
  const ev = [...events].sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
  if (!ev.length) return null;
  const first = ev[0], cart = ev.find((e) => e.type === "cart"), co = ev.find((e) => e.type === "checkout");
  const last = ev[ev.length - 1];
  const checkoutBefore = orderAt ? [...ev].reverse().find((e) => e.type === "checkout" && new Date(e.created_at) <= new Date(orderAt)) : null;
  return {
    firstSeen: first.created_at, landing: first.path,
    toFirstBag: cart ? sec(first.created_at, cart.created_at) : null,
    checkoutToOrder: orderAt && checkoutBefore ? sec(checkoutBefore.created_at, orderAt) : null,
    openedCheckout: co ? co.created_at : null,
    lastAction: orderAt ? "purchase" : actionFor(last.type, last.path),
    visits: new Set(ev.map((e) => e.sid)).size, events: ev.length,
  };
}
