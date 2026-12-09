"use server";
import { revalidatePath } from "next/cache";
import { guard } from "../admin";
import { serviceClient } from "../supabase/server";
import { normalizePhone } from "../otp";

/**
 * Sends the customer an address-confirmation message on WhatsApp.
 * Needs an APPROVED Utility template (name in WHATSAPP_ADDRESS_TEMPLATE). Template body (3 variables), English:
 *   "Hi {{1}}, thanks for your order {{2}}. Please confirm your delivery address: {{3}}. Reply YES if it is correct, or send the correct address."
 */
export async function sendAddressConfirm(orderId) {
  { const g = await guard("orders"); if (g) return g; }
  const token = process.env.WHATSAPP_TOKEN, id = process.env.WHATSAPP_PHONE_ID, tpl = process.env.WHATSAPP_ADDRESS_TEMPLATE;
  if (!token || !id) return { error: "WhatsApp isn't set up yet (WHATSAPP_TOKEN and WHATSAPP_PHONE_ID in Vercel)." };
  if (!tpl) return { error: "Add WHATSAPP_ADDRESS_TEMPLATE in Vercel with the name of an approved Utility template (see SETTINGS_GUIDE.md). Until then use the WhatsApp button on the order to message the customer." };
  const sb = serviceClient();
  const { data: o } = await sb.from("orders").select("id,order_number,name,phone,shipping_address").eq("id", orderId).maybeSingle();
  if (!o) return { error: "Order not found" };
  const to = normalizePhone(o.phone); if (!to) return { error: "This order has no valid phone number." };
  const a = o.shipping_address || {};
  const addr = [a.line1, a.area, a.line2 && `near ${a.line2}`, a.city, a.state, a.pin].filter(Boolean).join(", ").slice(0, 300);
  try {
    const r = await fetch(`https://graph.facebook.com/v20.0/${id.trim()}/messages`, {
      method: "POST", headers: { Authorization: `Bearer ${token.trim()}`, "Content-Type": "application/json" },
      body: JSON.stringify({ messaging_product: "whatsapp", to, type: "template", template: { name: tpl.trim(), language: { code: (process.env.WHATSAPP_ADDRESS_TEMPLATE_LANG || "en").trim() }, components: [{ type: "body", parameters: [String(o.name || "there").split(" ")[0], o.order_number, addr].map((text) => ({ type: "text", text })) }] } }),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) return { error: `WhatsApp refused it (${j.error?.code || r.status}): ${j.error?.message || "unknown error"}` };
  } catch (e) { return { error: "Couldn't reach WhatsApp: " + e.message }; }
  await sb.from("orders").update({ address_confirm_sent_at: new Date().toISOString() }).eq("id", orderId);
  revalidatePath(`/admin/orders/${orderId}`);
  return { ok: true };
}
