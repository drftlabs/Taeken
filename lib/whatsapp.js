// Order messages on WhatsApp (Meta WhatsApp Cloud API). SERVER ONLY.
// Every message is an APPROVED template whose text names the store, because one WhatsApp number serves several brands.
// A failed or missing message NEVER blocks an order: every function returns { ok } / { skipped } / { error } and never throws.
import { normalizePhone } from "./otp.js";

const API = () => (process.env.WHATSAPP_API_BASE || "https://graph.facebook.com/v20.0").replace(/\/$/, "");
export const SITE = () => (process.env.NEXT_PUBLIC_SITE_URL || "https://www.taeken.in").replace(/\/$/, "");

/** Which approved template to use for each message (set the names in Vercel). Empty = that message is off. */
export const TEMPLATES = {
  placed: ["WHATSAPP_T_PLACED", "WHATSAPP_T_PLACED_LANG"],
  shipped: ["WHATSAPP_T_SHIPPED", "WHATSAPP_T_SHIPPED_LANG"],
  delivered: ["WHATSAPP_T_DELIVERED", "WHATSAPP_T_DELIVERED_LANG"],
  cart: ["WHATSAPP_T_CART", "WHATSAPP_T_CART_LANG"],
};
export const templateFor = (kind) => { const [n, l] = TEMPLATES[kind] || []; const name = (process.env[n] || "").trim(); return name ? { name, lang: (process.env[l] || "en").trim() } : null; };

const txt = (v, n = 60) => String(v ?? "").replace(/[\r\n\t]+/g, " ").replace(/\s{2,}/g, " ").trim().slice(0, n) || "-";   // WhatsApp rejects newlines/tabs and empty values in variables
export const rupees = (n) => Number(n || 0).toLocaleString("en-IN");
/** "Kuro Racer (UK 8)" or "Kuro Racer (UK 8) + 1 more" */
export function itemSummary(items = []) {
  const f = items[0]; if (!f) return "your items";
  return txt(`${f.name}${f.size ? ` (UK ${f.size})` : ""}${items.length > 1 ? ` + ${items.length - 1} more` : ""}`, 90);
}

/** Variables, in the order the template body expects them. The STORE NAME is written into each template's own text (one WhatsApp number serves several brands). See WHATSAPP_SETUP.md. */
export const builders = {
  // "Hi {{1}}, your TAEKEN order {{2}} is confirmed. Item: {{3}}. Amount: ₹{{4}}. ..."   button URL variable = the order's private link
  placed: (o) => ({ body: [firstName(o.name), o.order_number, itemSummary(o.items), rupees(o.total)], button: o.edit_token }),
  // "Hi {{1}}, your TAEKEN order {{2}} ({{3}}) has shipped via {{4}}. Tracking number: {{5}}. ..."
  shipped: (o) => ({ body: [firstName(o.name), o.order_number, itemSummary(o.items), o.courier || "our courier partner", o.tracking_number || "will follow"], button: o.edit_token }),
  // "Hi {{1}}, your TAEKEN order {{2}} has been delivered. ..."
  delivered: (o) => ({ body: [firstName(o.name), o.order_number], button: o.edit_token }),
  // "Hi {{1}}, you left {{2}} in your TAEKEN bag. Order within {{3}} hours and get {{4}}% off. ..."   button URL variable = the reminder code
  cart: (c, { pct, hours, code }) => ({ body: [firstName(c.name), itemSummary(c.items), String(hours), String(pct)], button: code }),
};
const firstName = (n) => String(n || "there").trim().split(/\s+/)[0] || "there";

/** Sends one template message. `v` = { body: [...], button?: "value for the {{1}} in the button URL" } */
export async function sendTemplate(phone, kind, v) {
  try {
    const token = process.env.WHATSAPP_TOKEN, id = process.env.WHATSAPP_PHONE_ID, t = templateFor(kind);
    if (!token || !id || !t) return { skipped: true };
    const to = normalizePhone(phone); if (!to) return { skipped: true, reason: "phone" };
    const components = [{ type: "body", parameters: v.body.map((x) => ({ type: "text", text: txt(x, 1000) })) }];
    if (v.button) components.push({ type: "button", sub_type: "url", index: "0", parameters: [{ type: "text", text: String(v.button).slice(0, 100) }] });
    const r = await fetch(`${API()}/${id.trim()}/messages`, {
      method: "POST", headers: { Authorization: `Bearer ${token.trim()}`, "Content-Type": "application/json" },
      body: JSON.stringify({ messaging_product: "whatsapp", recipient_type: "individual", to, type: "template", template: { name: t.name, language: { code: t.lang }, components } }),
      signal: AbortSignal.timeout(8000),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { const e = j.error || {}; console.error(`[whatsapp ${kind}]`, r.status, JSON.stringify(e).slice(0, 300)); return { error: `${e.code || r.status}: ${e.message || "rejected"}`.slice(0, 200) }; }
    return { ok: true, id: j.messages?.[0]?.id };
  } catch (e) { console.error(`[whatsapp ${kind}] network`, e.message); return { error: String(e.message || e).slice(0, 200) }; }
}

const on = (s, key) => !(s && (s[key] === false || s[key] === "false"));

/** After an order is confirmed (COD placed, or online payment received). Safe to call twice: it stamps wa_placed_at first. */
export async function notifyPlaced(sb, order, settings) {
  if (!order || !on(settings, "wa_placed_on") || order.wa_placed_at) return { skipped: true };
  const { data: got } = await sb.from("orders").update({ wa_placed_at: new Date().toISOString() }).eq("id", order.id).is("wa_placed_at", null).select("id").maybeSingle();
  if (!got) return { skipped: true };                                     // another request already sent it
  const r = await sendTemplate(order.phone, "placed", builders.placed(order));
  if (!r.ok) await sb.from("orders").update({ wa_placed_at: null }).eq("id", order.id);   // not sent: allow a retry
  return r;
}
export async function notifyShipped(sb, order, settings) {
  if (!order || !on(settings, "wa_shipped_on") || !order.tracking_number) return { skipped: true };
  const { data: got } = await sb.from("orders").update({ wa_shipped_at: new Date().toISOString() }).eq("id", order.id).select("id").maybeSingle();
  const r = await sendTemplate(order.phone, "shipped", builders.shipped(order));
  if (!r.ok && got) await sb.from("orders").update({ wa_shipped_at: null }).eq("id", order.id);
  return r;
}
export async function notifyDelivered(sb, order, settings) {
  if (!order || !on(settings, "wa_delivered_on") || order.wa_delivered_at) return { skipped: true };
  const r = await sendTemplate(order.phone, "delivered", builders.delivered(order));
  if (r.ok) await sb.from("orders").update({ wa_delivered_at: new Date().toISOString() }).eq("id", order.id);
  return r;
}
