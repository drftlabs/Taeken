import Link from "next/link";
import { serviceClient } from "@/lib/supabase/server";
import TrackingImport from "@/components/admin/TrackingImport";
import Row from "@/components/admin/Row";
import { PayBadge, StageBadge, RepeatBadge, Pill } from "@/components/admin/Bits";
import { inr, dateFmt } from "@/lib/format";
import { STAGE, repeatMap } from "@/lib/orderMeta";
import { loadRepeatBase } from "@/lib/stats";

const RISKF = [["all", "Any"], ["risky", "Risky"], ["call", "To call"], ["token", "Token asked"], ["refund", "Token refund due"]];

const FILTERS = ["all", "paid", "processing", "shipped", "delivered", "cancelled", "refunded", "pending_payment"];
const FLABEL = { ...STAGE, paid: "Unfulfilled (new)" };
export default async function Orders({ searchParams }) {
  const status = FILTERS.includes(searchParams.status) ? searchParams.status : "all";
  const pay = ["cod", "online"].includes(searchParams.pay) ? searchParams.pay : "all";
  const q = String(searchParams.q || "").trim().replace(/[%,()]/g, "");
  const sb = serviceClient();
  const risk = RISKF.some(([k]) => k === searchParams.risk) ? searchParams.risk : "all";
  const src = ["gps", "google", "typed"].includes(searchParams.src) ? searchParams.src : "all";
  let riskIds = null;   // risk filters read the staff-only order_risk table first (empty until migration_12 is run)
  if (risk !== "all") {
    let rq = sb.from("order_risk").select("order_id").order("created_at", { ascending: false }).limit(500);
    if (risk === "risky") rq = rq.eq("risk_verdict", "risky"); else if (risk === "call") rq = rq.eq("risk_verdict", "risky").eq("call_done", false); else if (risk === "token") rq = rq.eq("token_required", true); else if (risk === "refund") rq = rq.eq("token_refund_due", true);
    riskIds = ((await rq).data || []).map((r) => r.order_id);
  }
  let query = sb.from("orders").select("*").order("created_at", { ascending: false }).limit(200);
  if (status !== "all") query = query.eq("status", status); else query = query.neq("status", "pending_payment");
  if (pay === "cod") query = query.eq("payment_method", "cod"); else if (pay === "online") query = query.neq("payment_method", "cod");
  if (riskIds) query = query.in("id", riskIds.length ? riskIds : ["00000000-0000-0000-0000-000000000000"]);
  if (src !== "all") query = src === "typed" ? query.or("address_source.eq.typed,address_source.is.null") : query.eq("address_source", src);
  if (q) query = query.or(`order_number.ilike.%${q}%,email.ilike.%${q}%,name.ilike.%${q}%,phone.ilike.%${q}%`);
  const [{ data: orders }, base, { data: newEdits }] = await Promise.all([query, loadRepeatBase(sb), sb.from("order_edits").select("order_id").eq("seen", false).limit(500)]);
  const { data: rrows } = (orders || []).length ? await sb.from("order_risk").select("order_id,risk_verdict,token_required,token_amount,call_done,token_refund_due").in("order_id", orders.map((o) => o.id)) : { data: [] };
  const rk = Object.fromEntries((rrows || []).map((r) => [r.order_id, r]));
  const { count: toCall } = await sb.from("order_risk").select("order_id", { count: "exact", head: true }).eq("risk_verdict", "risky").eq("call_done", false);
  const edited = new Set((newEdits || []).map((e) => e.order_id));
  const rep = repeatMap(base);
  const href = (o) => "?" + new URLSearchParams({ ...(status !== "all" ? { status } : {}), ...(pay !== "all" ? { pay } : {}), ...(risk !== "all" ? { risk } : {}), ...(src !== "all" ? { src } : {}), ...(q ? { q } : {}), ...o }).toString();
  const clear = (k) => { const o = { status, pay, risk, src, q }; delete o[k]; return "?" + new URLSearchParams(Object.fromEntries(Object.entries(o).filter(([, v]) => v && v !== "all"))).toString(); };
  return (
    <>
      <h1>Orders</h1><p className="sub">Click anywhere on an order to open it. Export orders for your courier, then import tracking numbers back: customers are emailed automatically.</p>
      <div className="bar-actions">
        {FILTERS.map((f) => <Link key={f} className={"abtn sm " + (f === status ? "" : "ghost")} href={f === "all" ? clear("status") : href({ status: f })}>{f === "all" ? "All" : FLABEL[f]}</Link>)}
      </div>
      <div className="bar-actions">
        <span className="mut" style={{ fontSize: 12 }}>Payment:</span>
        {[["all", "Any"], ["online", "Prepaid"], ["cod", "COD"]].map(([k, l]) => <Link key={k} className={"abtn sm " + (k === pay ? "" : "ghost")} href={k === "all" ? clear("pay") : href({ pay: k })}>{l}</Link>)}
      </div>
      <div className="bar-actions">
        <span className="mut" style={{ fontSize: 12 }}>Risk:</span>
        {RISKF.map(([k, l]) => <Link key={k} className={"abtn sm " + (k === risk ? "" : "ghost")} href={k === "all" ? clear("risk") : href({ risk: k })}>{l}{k === "call" && toCall ? ` (${toCall})` : ""}</Link>)}
        <span className="mut" style={{ fontSize: 12, marginLeft: 8 }}>Address by:</span>
        {[["all", "Any"], ["gps", "Location"], ["google", "Google"], ["typed", "Typed"]].map(([k, l]) => <Link key={k} className={"abtn sm " + (k === src ? "" : "ghost")} href={k === "all" ? clear("src") : href({ src: k })}>{l}</Link>)}
      </div>
      <div className="bar-actions">
        <form style={{ display: "flex", gap: 8 }}><input className="in" style={{ width: 280 }} name="q" defaultValue={q} placeholder="Search order #, name, email, phone" />{status !== "all" && <input type="hidden" name="status" value={status} />}{pay !== "all" && <input type="hidden" name="pay" value={pay} />}<button className="abtn sm">Search</button></form>
        <a className="abtn sm ghost" href={`/admin/orders/export${status !== "all" ? `?status=${status}` : ""}`}>⬇ Export CSV</a>
        <a className="abtn sm ghost" href={`/admin/orders/export?risk=1${status !== "all" ? `&status=${status}` : ""}`}>⬇ CSV with risk columns (staff only)</a>
      </div>
      <div className="tblwrap"><table className="tbl"><thead><tr><th>Order</th><th>Date</th><th>Customer</th><th>Items</th><th>Total</th><th>Payment</th><th>Fulfilment</th><th>Tracking</th></tr></thead><tbody>
        {(orders || []).map((o) => <Row key={o.id} href={`/admin/orders/${o.id}`}>
          <td><Link href={`/admin/orders/${o.id}`}><b>{o.order_number}</b></Link></td>
          <td className="mut">{dateFmt(o.created_at)}</td>
          <td>{o.name}<br /><span className="mut">{o.email}</span><div style={{ marginTop: 4 }}><RepeatBadge r={rep.get(o.id)} />{o.phone_verified && <Pill tone="ok">✓ WhatsApp</Pill>}{rk[o.id]?.risk_verdict === "risky" && <Pill tone="warn">{rk[o.id].call_done ? "✓ Called" : "⚑ Call to check"}</Pill>}{rk[o.id]?.token_required && <Pill tone="ok">Token Rs {rk[o.id].token_amount}</Pill>}{rk[o.id]?.token_refund_due && <Pill tone="warn">Token refund due</Pill>}{edited.has(o.id) && <Pill tone="warn">✎ Customer edited</Pill>}{o.address_check === "flag" && <Pill tone="warn" title={(o.address_reasons || []).join(" | ")}>⚑ Check address</Pill>}</div></td>
          <td>{(o.items || []).reduce((t, i) => t + i.qty, 0)}</td><td>{inr(o.total)}</td>
          <td><PayBadge o={o} /></td><td><StageBadge o={o} /></td><td className="mut">{o.tracking_number || "-"}</td></Row>)}
        {!orders?.length && <tr><td colSpan="8" className="mut">No orders found.</td></tr>}
      </tbody></table></div>
      <h2>Bulk tracking</h2><TrackingImport />
    </>
  );
}
