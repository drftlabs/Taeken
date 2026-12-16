import { NextResponse } from "next/server";
import { serviceClient } from "@/lib/supabase/server";
import { getSettings } from "@/lib/data";
import { priceOrder, shippingCfg, checkDiscount } from "@/lib/pricing";
import { getPin } from "@/lib/pinData";
import { checkAddress } from "@/lib/addressCheck";
import { canEdit, EDITABLE, settle, describeChanges, stockDeltas } from "@/lib/orderEdit";
import { limited } from "@/lib/rateLimit";
import { sendEmail } from "@/lib/email";
import { revalidateTag } from "next/cache";

export const dynamic = "force-dynamic";
const clean = (v, n = 200) => String(v ?? "").trim().slice(0, n);
const TOKEN = /^[a-f0-9]{32}$/;
const no = (error, status = 400, extra = {}) => NextResponse.json({ error, ...extra }, { status, headers: { "Cache-Control": "no-store" } });

// The customer's edit link is the login for ONE order. Everything is re-checked here from the database; nothing from the browser is trusted.
export async function POST(req) {
  if (limited(req, "order-edit", 20, 60_000)) return no("Too many tries. Please wait a minute.", 429);
  let b; try { b = await req.json(); } catch { return no("Bad request"); }
  const token = clean(b.token, 64); if (!TOKEN.test(token)) return no("This link isn't valid.", 404);
  const sb = serviceClient(); if (!sb) return no("Editing isn't available right now.", 503);
  const { data: o } = await sb.from("orders").select("*").eq("edit_token", token).maybeSingle();
  if (!o) return no("This link isn't valid.", 404);
  if (!canEdit(o)) return no(o.status === "shipped" || o.status === "delivered" ? "This order has already shipped, so it can't be changed now." : "This order can't be changed now.", 409, { locked: true });

  const s = await getSettings(), cfg = shippingCfg(s);
  const reqItems = (Array.isArray(b.items) ? b.items : []).slice(0, 30).map((i) => ({ id: clean(i.id, 60), size: clean(i.size, 8), qty: Math.max(0, Math.min(10, parseInt(i.qty) || 0)), color: clean(i.color, 60) })).filter((i) => i.qty > 0);
  if (!reqItems.length) return no("An order needs at least one item. To cancel it, please message us.");
  const merged = new Map(); for (const i of reqItems) { const k = i.id + "|" + i.size; const e = merged.get(k); if (e) e.qty = Math.min(10, e.qty + i.qty); else merged.set(k, { ...i }); }
  const lines = [...merged.values()];

  const ids = [...new Set(lines.map((i) => i.id))];
  const { data: prods } = await sb.from("products").select("id,name,price,images,sizes,active,colors").in("id", ids);
  const byId = Object.fromEntries((prods || []).map((p) => [p.id, p]));
  const { data: cl } = await sb.from("colors").select("slug,name"); const cname = Object.fromEntries((cl || []).map((c) => [c.slug, c.name]));
  const oldQty = {}; for (const i of o.items || []) oldQty[i.id + "|" + i.size] = (oldQty[i.id + "|" + i.size] || 0) + i.qty;
  const oldBy = {}; for (const i of o.items || []) if (!oldBy[i.id]) oldBy[i.id] = i;
  const items = [];
  for (const it of lines) {
    const p = byId[it.id], was = oldBy[it.id];
    if (!p || (!p.active && !was)) return no("One of the items is no longer available.", 409);
    const have = (Number(p.sizes?.[it.size]) || 0) + (oldQty[it.id + "|" + it.size] || 0);   // pairs this order already holds count as available
    if (have < it.qty) return no(`${p.name} (UK ${it.size}) has only ${Math.max(0, have)} pair${have === 1 ? "" : "s"} left.`, 409);
    const colorName = it.color && p.colors?.includes(it.color) ? cname[it.color] || it.color : was?.color || cname[p.colors?.[0]] || p.colors?.[0] || "";
    // items already on the order keep the price the customer agreed to; newly added items use today's price
    items.push({ id: p.id, name: p.name, size: it.size, qty: it.qty, price: was ? was.price : p.price, image: was?.image || p.images?.[0] || "", color: colorName });
  }
  const subtotal = items.reduce((t, i) => t + i.price * i.qty, 0);

  let rule = null, droppedCode = false;
  if (o.discount_code) {
    const { data: d } = await sb.from("discounts").select("*").eq("code", o.discount_code).maybeSingle();
    const chk = d ? checkDiscount({ ...d, expires_at: null, max_uses: null, active: true }, subtotal) : { ok: false };   // the customer already holds this code
    if (chk.ok) rule = chk.rule; else droppedCode = true;
  }
  const price = priceOrder({ subtotal, method: o.payment_method === "cod" ? "cod" : "online", plan: o.pay_plan || (o.payment_method === "cod" ? "full" : ""), cfg, discount: rule });
  const money = settle(o, price.total); if (!money.ok) return no(money.error, 409);

  const a = b.address || {}, oa = o.shipping_address || {};
  const address = { line1: clean(a.line1, 200), line2: clean(a.line2, 200), area: clean(a.area, 80), city: clean(a.city, 80), state: clean(a.state, 60), pin: clean(a.pin, 6) };
  let addrExtra = {};
  if (b.address) {
    if (!address.line1 || !address.city || !address.state || !/^\d{6}$/.test(address.pin)) return no("Please complete the delivery address (6-digit pin code).");
    const chk = checkAddress({ address, method: o.payment_method, payNow: o.payment_method === "cod" ? 0 : o.total, phoneVerified: !!o.phone_verified, geo: null }, { lookup: getPin, blocked: s.pin_blocked, codOff: s.pin_cod_off, farKm: s.addr_distance_km });
    if (chk.result === "block") return no(chk.block, 400, { addressBlock: true });
    address.city = chk.fixed.city; address.state = chk.fixed.state;
    if (JSON.stringify([address.line1, address.line2, address.area, address.pin]) !== JSON.stringify([oa.line1, oa.line2, oa.area, oa.pin])) addrExtra = { address_check: chk.result, address_reasons: chk.reasons, address_source: "typed", address_lat: null, address_lng: null, google_pin: null };
  }
  const newAddr = b.address ? address : oa;
  const changes = describeChanges(o.items || [], items, oa, newAddr);
  if (droppedCode) changes.push(`Discount code ${o.discount_code} no longer applies to the new items`);
  if (!changes.length) return NextResponse.json({ ok: true, unchanged: true }, { headers: { "Cache-Control": "no-store" } });

  // write ONLY if the order is still editable (the owner may have shipped it a second ago)
  const patch = { items, subtotal, shipping: price.shipping, total: price.total, discount: price.discount, discount_code: rule ? rule.code : null, amount_due: money.amount_due, shipping_address: newAddr, edit_count: (o.edit_count || 0) + 1, edited_at: new Date().toISOString(), ...addrExtra };
  const { data: upd, error } = await sb.from("orders").update(patch).eq("id", o.id).in("status", EDITABLE).select().maybeSingle();
  if (error) return no("We couldn't save the change. Please try again.", 500);
  if (!upd) return no("This order has just been shipped, so it can't be changed now.", 409, { locked: true });

  let stockOk = true;   // give back what was dropped, take what was added
  for (const d of stockDeltas(o.items || [], items)) { const { error: e } = await sb.rpc(d.delta > 0 ? "decrement_stock" : "increment_stock", { p_id: d.id, p_size: d.size, p_qty: Math.abs(d.delta) }); if (e) stockOk = false; }
  try { revalidateTag("db"); } catch {}
  const note = [...changes, ...(money.refund_due ? [`REFUND TO PAY BACK MANUALLY: ₹${money.refund_due}`] : []), ...(money.extra_due ? [`Extra to collect on delivery: ₹${money.extra_due}`] : []), ...(stockOk ? [] : ["Stock could not be adjusted automatically: check Inventory"])];
  await sb.from("order_edits").insert({ order_id: o.id, changes: note, old_total: o.total, new_total: price.total, refund_due: money.refund_due, extra_due: money.extra_due });
  if (process.env.ADMIN_NOTIFY_EMAIL) await sendEmail({ to: process.env.ADMIN_NOTIFY_EMAIL, subject: `Customer edited order ${o.order_number} (₹${o.total} → ₹${price.total})`, html: `<p>${String(o.name || "").replace(/</g, "&lt;")} changed order <b>${o.order_number}</b> before shipping:</p><ul>${note.map((x) => `<li>${String(x).replace(/</g, "&lt;")}</li>`).join("")}</ul>` });
  return NextResponse.json({ ok: true, total: price.total, refund_due: money.refund_due, extra_due: money.extra_due, changes }, { headers: { "Cache-Control": "no-store" } });
}
