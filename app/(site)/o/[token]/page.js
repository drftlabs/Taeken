import Link from "next/link";
import { serviceClient } from "@/lib/supabase/server";
import { getProducts, getColors } from "@/lib/data";
import { dayFmt, STATUS, STEPS, inr } from "@/lib/format";
import { canEdit } from "@/lib/orderEdit";
import OrderEdit from "@/components/OrderEdit";

export const metadata = { title: "Your order", robots: { index: false, follow: false }, referrer: "no-referrer" };
export const dynamic = "force-dynamic";

// The link we send on WhatsApp. The long random value in the address is the login for this ONE order:
// before it ships the customer can change it here; after it ships this page shows the tracking details.
export default async function MyOrder({ params }) {
  const token = String(params.token || "").slice(0, 64), sb = serviceClient();
  const { data: o } = /^[a-f0-9]{32}$/.test(token) && sb ? await sb.from("orders").select("*").eq("edit_token", token).maybeSingle() : { data: null };
  if (!o || o.status === "pending_payment") return (
    <div className="page"><div className="wrap" style={{ maxWidth: 700 }}><h1 className="page-title">Order <em>not found</em></h1><p className="lead">This link isn't valid. Use the link in your latest WhatsApp message, or <Link href="/track">track your order</Link> with your order number and email.</p></div></div>
  );
  const idx = STEPS.indexOf(o.status), editable = canEdit(o);
  let catalog = [], colors = [];
  if (editable) {
    const [all, cl] = await Promise.all([getProducts(), getColors()]);
    colors = (cl || []).map((c) => ({ slug: c.slug, name: c.name }));
    catalog = (all || []).filter((p) => p.active !== false).map((p) => ({ id: p.id, name: p.name, price: p.price, image: p.images?.[0] || "", sizes: Object.fromEntries(Object.entries(p.sizes || {}).map(([k, v]) => [k, Number(v) || 0])), colors: p.colors || [] }));
  }
  const addr = o.shipping_address || {};
  return (
    <div className="page"><div className="wrap" style={{ maxWidth: 760 }}>
      <div className="crumbs"><Link href="/">Home</Link><span>Your order</span></div>
      <h1 className="page-title">Your <em>order</em></h1>
      <article className="order">
        <div className="order-top"><div><b>{o.order_number}</b><div style={{ fontSize: 12, color: "var(--concrete)", marginTop: 4 }}>{dayFmt(o.created_at)} · {inr(o.total)}{o.payment_method === "cod" && o.amount_due > 0 ? ` · pay ${inr(o.amount_due)} on delivery` : ""}</div></div><span className={"pill " + o.status}>{STATUS[o.status] || o.status}</span></div>
        {idx >= 0 && <div className="steps">{STEPS.map((s, i) => <div key={s} className={i <= idx ? "on" : ""}>{STATUS[s]}</div>)}</div>}
        {["cancelled", "refunded"].includes(o.status) && <p className="lead">This order is {STATUS[o.status].toLowerCase()}.</p>}
        {!editable && <div className="o-items">{(o.items || []).map((i, k) => <div key={k}>{i.name} · UK {i.size}{i.color ? ` · ${i.color}` : ""} × {i.qty}</div>)}</div>}
        {!editable && <p style={{ fontSize: 13, color: "var(--concrete)", marginTop: 12 }}>Delivering to {[addr.line1, addr.line2, addr.area, addr.city, addr.pin].filter(Boolean).join(", ")}</p>}
        {["shipped", "delivered"].includes(o.status) && (
          <div className="track" style={{ marginTop: 16 }}><b>Tracking</b><br />{o.tracking_number ? <>{o.courier || "Courier"}: <b>{o.tracking_number}</b>{o.tracking_url && <> · <a href={o.tracking_url} target="_blank" rel="noopener noreferrer">Track on the courier's site</a></>}</> : "Your tracking number will appear here soon."}<br /><small style={{ color: "var(--concrete)" }}>This order has shipped, so it can no longer be changed.</small></div>
        )}
      </article>
      {editable && <OrderEdit token={token} order={{ number: o.order_number, cod: o.payment_method === "cod", total: o.total, items: (o.items || []).map((i) => ({ id: i.id, name: i.name, image: i.image, size: String(i.size), qty: i.qty, color: i.color || "" })), address: { line1: addr.line1 || "", line2: addr.line2 || "", area: addr.area || "", city: addr.city || "", state: addr.state || "", pin: addr.pin || "" } }} catalog={catalog} colors={colors} />}
    </div></div>
  );
}
