import { NextResponse } from "next/server";
import crypto from "crypto";
import { serviceClient } from "@/lib/supabase/server";
import { getSettings } from "@/lib/data";
import { sendTemplate, builders, templateFor } from "@/lib/whatsapp";
import { normalizePhone } from "@/lib/otp";
import { emailKey, phoneKey } from "@/lib/orderMeta";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
const MAX_PER_RUN = 25, MAX_AGE_H = 72;

// Runs on a schedule (vercel.json). Sends ONE WhatsApp reminder per abandoned cart, N hours after the customer left,
// only to people who ticked "remind me on WhatsApp", never to someone who has since ordered.
export async function GET(req) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return NextResponse.json({ error: "Set CRON_SECRET in Vercel first." }, { status: 503 });
  if (req.headers.get("authorization") !== `Bearer ${secret}`) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const sb = serviceClient(); if (!sb) return NextResponse.json({ error: "No database" }, { status: 503 });
  const s = await getSettings();
  if (s.wa_cart_on === false || s.wa_cart_on === "false") return NextResponse.json({ skipped: "switched off in Settings" });
  if (!templateFor("cart") || !process.env.WHATSAPP_TOKEN) return NextResponse.json({ skipped: "WHATSAPP_T_CART or the WhatsApp token isn't set" });
  const hours = Math.max(1, Math.min(48, Number(s.wa_cart_hours) || 4)), pct = Math.max(0, Math.min(90, Math.floor(Number(s.wa_cart_discount) || 0))), validH = Math.max(1, Math.min(720, Number(s.wa_cart_valid_hours) || 48));
  if (pct < 1) return NextResponse.json({ skipped: "set the reminder discount % in Settings (the template says 'get N% off')" });

  const now = Date.now(), idleBefore = new Date(now - hours * 3600e3).toISOString(), notBefore = new Date(now - MAX_AGE_H * 3600e3).toISOString();
  const { data: carts, error } = await sb.from("checkouts").select("*").eq("wa_optin", true).is("wa_sent_at", null).not("phone", "is", null).lt("updated_at", idleBefore).gte("updated_at", notBefore).order("updated_at").limit(MAX_PER_RUN * 3);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  const since = (carts || []).reduce((m, c) => (c.created_at < m ? c.created_at : m), new Date().toISOString());
  const { data: ords } = (carts || []).length ? await sb.from("orders").select("email,phone,created_at,status").gte("created_at", new Date(new Date(since) - 3600e3).toISOString()).limit(2000) : { data: [] };
  const out = { checked: (carts || []).length, sent: 0, skipped: 0, failed: 0 };
  for (const c of carts || []) {
    if (out.sent + out.failed >= MAX_PER_RUN) break;
    const bought = (ords || []).some((o) => !["pending_payment", "cancelled"].includes(o.status) && new Date(o.created_at) >= new Date(c.created_at) - 60e3 && (emailKey(o.email) === emailKey(c.email) || (phoneKey(c.phone).length === 10 && phoneKey(o.phone) === phoneKey(c.phone))));
    if (bought || !normalizePhone(c.phone) || !(c.items || []).length) { out.skipped++; await sb.from("checkouts").update({ wa_sent_at: new Date().toISOString(), wa_error: bought ? "ordered" : "no valid phone" }).eq("sid", c.sid).is("wa_sent_at", null); continue; }
    // claim it first so two overlapping runs can never both send
    const code = "BACK" + crypto.randomBytes(5).toString("hex").toUpperCase().slice(0, 8);
    const { data: claimed } = await sb.from("checkouts").update({ wa_sent_at: new Date().toISOString(), wa_code: code }).eq("sid", c.sid).is("wa_sent_at", null).select("sid").maybeSingle();
    if (!claimed) continue;
    const { error: de } = await sb.from("discounts").insert({ code, type: "percent", value: pct, min_order: 0, max_uses: 1, expires_at: new Date(now + validH * 3600e3).toISOString(), active: true });
    if (de) { out.failed++; await sb.from("checkouts").update({ wa_error: "could not create code" }).eq("sid", c.sid); continue; }
    const r = await sendTemplate(c.phone, "cart", builders.cart(c, { pct, hours: validH, code }));
    if (r.ok) { out.sent++; await sb.from("checkouts").update({ reminded_at: new Date().toISOString(), reminder_count: (c.reminder_count || 0) + 1 }).eq("sid", c.sid); }
    else { out.failed++; await sb.from("checkouts").update({ wa_error: String(r.error || r.reason || "not sent").slice(0, 200) }).eq("sid", c.sid); await sb.from("discounts").delete().eq("code", code); }
  }
  return NextResponse.json(out);
}
