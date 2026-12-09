// Rules for customer order edits. PURE (no database): used by the server route and by the tests.
// A customer can change an order only until it is shipped.
export const EDITABLE = ["paid", "processing"];
export const canEdit = (o) => !!o && EDITABLE.includes(o.status);

const key = (i) => `${i.id}|${i.size}`;
const label = (i) => `${i.name} (UK ${i.size}${i.color ? ", " + i.color : ""})`;
const addr = (a = {}) => [a.line1, a.line2, a.area, a.city, a.state, a.pin].filter(Boolean).join(", ");

/** Net stock to take (+) or give back (-) per product+size. */
export function stockDeltas(oldItems = [], newItems = []) {
  const m = new Map();
  for (const i of oldItems) m.set(key(i), { id: i.id, size: String(i.size), delta: -i.qty });
  for (const i of newItems) { const k = key(i), e = m.get(k) || { id: i.id, size: String(i.size), delta: 0 }; e.delta += i.qty; m.set(k, e); }
  return [...m.values()].filter((d) => d.delta !== 0);
}

/** Plain-language list of what changed (shown to the owner). */
export function describeChanges(oldItems = [], newItems = [], oldAddr = {}, newAddr = {}) {
  const out = [], oldBy = new Map(oldItems.map((i, n) => [n, i]));
  const used = new Set();
  for (const n of newItems) {
    // same product: match by id first (so a size/colour change reads as a change, not remove + add)
    const idx = [...oldBy.entries()].find(([k, o]) => !used.has(k) && o.id === n.id)?.[0];
    if (idx === undefined) { out.push(`Added ${n.qty} × ${label(n)}`); continue; }
    used.add(idx); const o = oldBy.get(idx);
    if (String(o.size) !== String(n.size)) out.push(`${o.name}: size UK ${o.size} → UK ${n.size}`);
    if ((o.color || "") !== (n.color || "")) out.push(`${o.name}: colour ${o.color || "-"} → ${n.color || "-"}`);
    if (o.qty !== n.qty) out.push(`${o.name}: quantity ${o.qty} → ${n.qty}`);
  }
  for (const [k, o] of oldBy) if (!used.has(k)) out.push(`Removed ${o.qty} × ${label(o)}`);
  if (addr(oldAddr) !== addr(newAddr)) out.push(`Address changed: ${addr(newAddr)}`);
  return out;
}

/**
 * Money after an edit. Prepaid money is never taken back automatically: a lower total creates a refund the owner pays MANUALLY.
 * A HIGHER total is only allowed on cash-on-delivery orders (the extra is collected on delivery); a prepaid order can't be topped up here.
 */
export function settle(order, newTotal) {
  const total = Number(order.total) || 0, paid = Number(order.amount_paid) || 0;
  if (newTotal > total && order.payment_method !== "cod") return { ok: false, error: "This order was paid online, so the total can't go up here. Please place a new order for the extra item, or message us on WhatsApp." };
  if (order.payment_method === "cod") return { ok: true, amount_due: Math.max(0, newTotal - paid), refund_due: Math.max(0, paid - newTotal), extra_due: Math.max(0, newTotal - total) };
  return { ok: true, amount_due: 0, refund_due: Math.max(0, paid - newTotal), extra_due: 0 };
}
