"use client";
import { useState, useTransition } from "react";
import { saveSettings } from "@/lib/actions/admin";
import { Field } from "./Fields";

const G = [
  ["Announcement ticker", [{ name: "ticker", label: "Ticker lines (one per line)", type: "textarea", full: true, help: "Scrolls across the top of every page." }]],
  ["Business & legal (used in policy pages)", [
    { name: "business_name", label: "Brand name", type: "text" }, { name: "legal_name", label: "Registered business name", type: "text" },
    { name: "address", label: "Registered address", type: "text", full: true }, { name: "gst_number", label: "GSTIN", type: "text" },
    { name: "jurisdiction", label: "Jurisdiction (city, India)", type: "text" }, { name: "grievance_name", label: "Grievance Officer name", type: "text" }]],
  ["Contact & social", [
    { name: "contact_email", label: "Support email", type: "text" }, { name: "contact_phone", label: "Support phone", type: "text" },
    { name: "instagram", label: "Instagram handle", type: "text", help: "e.g. taeken (without @). Shows the Instagram link in the footer." }]],
  ["Shipping & policies", [
    { name: "free_shipping_min", label: "Free shipping above (₹)", type: "number" }, { name: "shipping_fee", label: "Flat shipping fee (₹)", type: "number" },
    { name: "dispatch_days", label: "Dispatch time (text)", type: "text" }, { name: "delivery_days", label: "Delivery time (text)", type: "text" },
    { name: "return_days", label: "Return window (days)", type: "number" }, { name: "exchange_days", label: "Exchange window (days)", type: "number" }, { name: "refund_days", label: "Refund processing (business days)", type: "number" }]],
  ["Cash on delivery & contact", [
    { name: "cod_enabled", label: "Offer cash on delivery (COD)", type: "checkbox" },
    { name: "cod_prepaid_pct", label: "COD: % paid online upfront", type: "number", help: "10 = customer pays 10% via Razorpay, the rest in cash. 0 = pure cash on delivery: nothing is paid online, the customer pays the full amount (plus the COD fee) in cash." },
    { name: "cod_otp", label: "Confirm 0% COD orders with a WhatsApp code", type: "checkbox", help: "Only applies when the upfront % above is 0. The customer gets a 4-digit WhatsApp code and the order is placed as soon as they enter it. Turn this on ONLY after WhatsApp is set up (see WHATSAPP_SETUP.md). With a % above 0 no code is asked." },
    { name: "cod_fee", label: "COD delivery fee (₹)", type: "number", help: "Added to every COD order and shown at checkout." },
    { name: "whatsapp", label: "WhatsApp number (with country code)", type: "text", help: "e.g. 919876543210. Shows a chat button on the site. Blank = hidden." },
    { name: "meta_pixel_id", label: "Meta (Facebook) Pixel ID", type: "text", help: "Digits only, from Meta Events Manager. Tracks PageView, ViewContent, AddToCart, InitiateCheckout and Purchase for your ads. Blank = off." }]],
  ["Address check (India)", [
    { name: "pin_blocked", label: "PINs we do not deliver to", type: "textarea", full: true, help: "6-digit PINs separated by commas or new lines. Orders to these PINs are refused at checkout." },
    { name: "pin_cod_off", label: "PINs where cash on delivery is OFF", type: "textarea", full: true, help: "Customers at these PINs must pay online." },
    { name: "pin_cod_on", label: "PINs where cash on delivery is confirmed available", type: "textarea", full: true, help: "Checked after the COD-off list. Once this list has any PIN (or a courier is connected), PINs that are in neither list count as “no COD answer” for the risk rule." },
    { name: "addr_distance_km", label: "Flag when the PIN is further than (km) from the pinned location", type: "number", help: "Default 35. The PIN's own spread is added. The order still goes through; it is only flagged for you." },
    { name: "addr_require_prepaid", label: "Require prepaid when the address is flagged", type: "checkbox", help: "Off by default. When on, a flagged address cannot use cash on delivery." }]],
  ["WhatsApp order messages", [
    { name: "wa_placed_on", label: "Send “order placed” on WhatsApp", type: "checkbox", help: "Needs the approved template named in WHATSAPP_T_PLACED (Vercel). Sent when the order is confirmed: right away for cash on delivery, after payment for online orders." },
    { name: "wa_shipped_on", label: "Send “order shipped” (with tracking) on WhatsApp", type: "checkbox", help: "Needs WHATSAPP_T_SHIPPED. Sent when you mark an order Shipped with a tracking number, or import tracking numbers." },
    { name: "wa_delivered_on", label: "Send “order delivered” on WhatsApp", type: "checkbox", help: "Needs WHATSAPP_T_DELIVERED. Sent when you mark an order Delivered." },
    { name: "wa_cart_on", label: "Send the abandoned-cart reminder on WhatsApp", type: "checkbox", help: "Needs WHATSAPP_T_CART and CRON_SECRET. Only goes to customers who ticked “remind me on WhatsApp” at checkout, and never to someone who has ordered since." },
    { name: "wa_cart_hours", label: "Send the reminder after (hours)", type: "number", help: "Default 4: the reminder goes out once the cart has been left alone this long." },
    { name: "wa_cart_discount", label: "Reminder discount (%)", type: "number", help: "Each reminder gets its own one-time code for this % off. 0 = no reminders are sent (the template promises a discount)." },
    { name: "wa_cart_valid_hours", label: "Reminder code valid for (hours)", type: "number", help: "Default 48. This number is also what the message tells the customer." }]],
  ["Microsoft Clarity (session recordings)", [
    { name: "clarity_id", label: "Clarity Project ID", type: "text", help: "Empty = Clarity is OFF. Find it in your Clarity snippet: it is the last value in the code (about 10 letters and numbers)." },
    { name: "clarity_url", label: "Recordings page URL (optional)", type: "text", help: "Paste your Clarity project's recordings page address (https://clarity.microsoft.com/...). The Watch recording button in Visitors opens it." }]],
  ["Catalogue", [{ name: "sizes", label: "UK sizes offered (comma separated)", type: "text", help: "e.g. 6,7,8,9,10,11. Used in the product form." }]],
];

export default function SettingsForm({ settings }) {
  const [v, setV] = useState({ wa_placed_on: true, wa_shipped_on: true, wa_delivered_on: true, wa_cart_on: true, wa_cart_hours: 4, wa_cart_valid_hours: 48, ...settings, ticker: (settings.ticker || []).join("\n") });
  const [msg, setMsg] = useState(null), [pending, start] = useTransition();
  return (
    <div>
      {G.map(([title, fields]) => <div className="panel" key={title}><h2 style={{ marginTop: 0 }}>{title}</h2><div className="af">{fields.map((f) => <Field key={f.name} f={f} value={v[f.name]} onChange={(x) => setV((s) => ({ ...s, [f.name]: x }))} />)}</div></div>)}
      <div className="bar-actions"><button className="abtn" disabled={pending} onClick={() => start(async () => { const r = await saveSettings(v); setMsg(r.error ? { err: r.error } : { ok: "Settings saved" }); })}>{pending ? "Saving…" : "Save settings"}</button>{msg && <span className={"flash" + (msg.err ? " err" : "")} style={{ margin: 0 }}>{msg.err || msg.ok}</span>}</div>
    </div>
  );
}
