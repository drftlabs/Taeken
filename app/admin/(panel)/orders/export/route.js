import { getAdmin } from "@/lib/admin";
import { serviceClient } from "@/lib/supabase/server";
import { toCSV } from "@/lib/csv";

export const dynamic = "force-dynamic";

// Download orders as CSV. Optional ?status=paid  (the same file layout works for the courier / shipping partner).
// cod_to_collect = cash the courier must collect on delivery (0 for prepaid orders).
export async function GET(req) {
  if (!(await getAdmin())) return new Response("Unauthorized", { status: 401 });
  const status = new URL(req.url).searchParams.get("status");
  let q = serviceClient().from("orders").select("*").neq("status", "pending_payment").order("created_at", { ascending: false }).limit(5000);
  if (status && status !== "all") q = q.eq("status", status);
  const { data } = await q;
  // ?risk=1 adds staff-only risk columns. The default file (for the courier) never has them.
  const withRisk = new URL(req.url).searchParams.get("risk") === "1";
  const rk = {};
  if (withRisk && data?.length) { const { data: rs } = await serviceClient().from("order_risk").select("order_id,risk_verdict,token_required,token_amount,call_done,risk_reasons").in("order_id", data.map((o) => o.id)); for (const r of rs || []) rk[r.order_id] = r; }
  const rows = (data || []).map((o) => ({
    ...(withRisk ? { risk_verdict: rk[o.id]?.risk_verdict || "", token_amount: rk[o.id]?.token_required ? rk[o.id].token_amount : 0, call_done: rk[o.id]?.call_done ? "yes" : "", risk_reasons: (rk[o.id]?.risk_reasons || []).join(" | ") } : {}),
    order_number: o.order_number, date: o.created_at, status: o.status, name: o.name, email: o.email, phone: o.phone,
    address: [o.shipping_address?.line1, o.shipping_address?.line2, o.shipping_address?.area].filter(Boolean).join(", "), city: o.shipping_address?.city, state: o.shipping_address?.state, pin: o.shipping_address?.pin,
    items: (o.items || []).map((i) => `${i.name}${i.color ? " (" + i.color + ")" : ""} UK${i.size} x${i.qty}`).join(" | "), quantity: (o.items || []).reduce((t, i) => t + i.qty, 0),
    subtotal: o.subtotal, discount: o.discount || 0, discount_code: o.discount_code || "", shipping: o.shipping, total: o.total,
    payment_method: (o.payment_method || "online").toUpperCase(), paid_online: o.amount_paid || 0, cod_to_collect: o.amount_due || 0, payment_id: o.razorpay_payment_id,
    address_check: o.address_check || "", address_check_reasons: (o.address_reasons || []).join(" | "), address_source: o.address_source || "", maps_link: o.address_lat != null ? `https://www.google.com/maps?q=${o.address_lat},${o.address_lng}` : "", courier: o.courier || "", tracking_number: o.tracking_number || "", tracking_url: o.tracking_url || "",
  }));
  const cols = ["order_number", "date", "status", "name", "email", "phone", "address", "city", "state", "pin", "items", "quantity", "subtotal", "discount", "discount_code", "shipping", "total", "payment_method", "paid_online", "cod_to_collect", "payment_id", "courier", "tracking_number", "tracking_url", "address_check", "address_check_reasons", "address_source", "maps_link", ...(withRisk ? ["risk_verdict", "token_amount", "call_done", "risk_reasons"] : [])];
  return new Response(toCSV(rows, cols), { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="taeken-orders-${new Date().toISOString().slice(0, 10)}.csv"` } });
}
