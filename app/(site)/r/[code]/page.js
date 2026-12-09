import { serviceClient } from "@/lib/supabase/server";
import { getProducts, getColors } from "@/lib/data";
import RestoreCart from "@/components/RestoreCart";
import Link from "next/link";

export const metadata = { title: "Complete your order", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

// The link in the WhatsApp reminder: rebuilds the customer's bag (current prices and stock) and opens checkout with their discount applied.
export default async function Recover({ params }) {
  const code = String(params.code || "").toUpperCase().replace(/[^A-Z0-9_-]/g, "").slice(0, 30), sb = serviceClient();
  const { data: c } = code.startsWith("BACK") && sb ? await sb.from("checkouts").select("items").eq("wa_code", code).maybeSingle() : { data: null };
  const [all, colors] = c ? await Promise.all([getProducts(), getColors()]) : [[], []];
  const cname = Object.fromEntries((colors || []).map((x) => [x.slug, x.name]));
  const cart = [];
  for (const i of c?.items || []) {
    const p = (all || []).find((x) => x.id === i.id);
    if (!p || p.active === false || !(Number(p.sizes?.[i.size]) > 0)) continue;       // sold out or removed: leave it out
    const col = (p.colors || []).find((s) => (cname[s] || s) === i.color) || p.colors?.[0] || "";
    cart.push({ id: p.id, slug: p.slug, name: p.name, price: p.price, image: p.images?.[0] || "", size: String(i.size), qty: Math.min(Math.max(1, i.qty || 1), Number(p.sizes[i.size])), color: col, colorName: cname[col] || col });
  }
  if (!c || !cart.length) return <div className="page"><div className="wrap" style={{ maxWidth: 700 }}><h1 className="page-title">Welcome <em>back</em></h1><p className="lead">Those items are no longer available, but there's plenty more. <Link href="/collections/all">Keep shopping</Link></p></div></div>;
  return <RestoreCart cart={cart} code={code} />;
}
