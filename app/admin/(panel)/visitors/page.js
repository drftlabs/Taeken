import Link from "next/link";
import { serviceClient } from "@/lib/supabase/server";
import { getSettings } from "@/lib/data";
import { parseFilters, loadVisitors, PAGE } from "@/lib/visitorsData";
import { ACTIONS, actionLabel, visitorName, fmtSecs } from "@/lib/visitors";
import WatchRecording from "@/components/admin/WatchRecording";
import { dateFmt } from "@/lib/format";

export const dynamic = "force-dynamic";
export default async function Visitors({ searchParams }) {
  const f = parseFilters(searchParams), sb = serviceClient();
  const [{ rows, count, error }, s] = await Promise.all([loadVisitors(sb, f), getSettings()]);
  if (error) return <><h1>Visitors</h1><p className="flash err">Run <code>supabase/migration_10.sql</code> in Supabase → SQL Editor to start collecting visitors.</p></>;
  const on = !!(s.clarity_id || process.env.NEXT_PUBLIC_CLARITY_ID);
  const qs = (o) => "?" + new URLSearchParams(Object.fromEntries(Object.entries({ ...f, page: "", ...o }).filter(([, v]) => v))).toString();
  const pages = Math.max(1, Math.ceil(count / PAGE));
  return (
    <>
      <h1>Visitors</h1>
      <p className="sub">One row per visitor (browser), newest first. Names appear once the visitor has ordered or entered details at checkout. {on ? "Recordings are held by Microsoft Clarity for about 30 days." : "Microsoft Clarity is off: add the Project ID in Settings to enable recordings."}</p>
      <form className="bar-actions vis-filters" style={{ flexWrap: "wrap", gap: 8 }}>
        <input className="in" style={{ width: 230, maxWidth: "100%" }} name="q" defaultValue={f.q} placeholder="Name, Visitor 123, order number" />
        <input className="in" type="date" name="from" defaultValue={f.from} aria-label="From" /><input className="in" type="date" name="to" defaultValue={f.to} aria-label="To" />
        <select className="in" name="ordered" defaultValue={f.ordered}><option value="">Ordered: any</option><option value="yes">Ordered</option><option value="no">Not ordered</option></select>
        <select className="in" name="action" defaultValue={f.action}><option value="">Last action: any</option>{Object.entries(ACTIONS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        <select className="in" name="device" defaultValue={f.device}><option value="">Device: any</option><option>Mobile</option><option>Desktop</option><option>Tablet</option></select>
        <input className="in" style={{ width: 130 }} name="source" defaultValue={f.source} placeholder="Source" />
        <button className="abtn sm">Filter</button><Link className="abtn sm ghost" href="/admin/visitors">Reset</Link>
        <a className="abtn sm ghost" href={"/admin/visitors/export" + qs({})}>⬇ Export CSV</a>
      </form>
      <p className="mut" style={{ fontSize: 12 }}>{count.toLocaleString("en-IN")} visitor{count === 1 ? "" : "s"} · page {f.page} of {pages} · times are India time</p>
      <div className="tblwrap"><table className="tbl"><thead><tr><th>Visitor</th><th>First seen</th><th>Last seen</th><th>Landing page</th><th>Time on site</th><th>Pages</th><th>Last action</th><th>Source / device</th><th>Orders</th><th>Recording</th></tr></thead><tbody>
        {rows.map((v) => <tr key={v.vid}>
          <td><b>{v.name || visitorName(v.no)}</b>{v.name && <><br /><span className="mut">{visitorName(v.no)}</span></>}</td>
          <td className="mut">{dateFmt(v.first_seen)}</td><td className="mut">{dateFmt(v.last_seen)}</td>
          <td className="mut" style={{ maxWidth: 160, overflow: "hidden", textOverflow: "ellipsis" }}>{v.landing || "-"}</td>
          <td>{fmtSecs(v.seconds)}</td><td>{v.pages}</td><td>{actionLabel(v.last_action)}</td>
          <td className="mut">{v.source || "Direct"}<br />{v.device || "-"}{v.city ? ` · ${v.city}` : ""}</td>
          <td>{v.orderLinks.length ? v.orderLinks.map((o) => <div key={o.id}><Link href={`/admin/orders/${o.id}`}>{o.order_number}</Link></div>) : <span className="mut">-</span>}</td>
          <td><WatchRecording vid={v.vid} lastSeen={v.last_seen} enabled={on} url={s.clarity_url} /></td>
        </tr>)}
        {!rows.length && <tr><td colSpan="10" className="mut">No visitors match. Visitors appear as people browse the site.</td></tr>}
      </tbody></table></div>
      <div className="bar-actions">{f.page > 1 && <Link className="abtn sm ghost" href={qs({ page: f.page - 1 })}>← Newer</Link>}{f.page < pages && <Link className="abtn sm ghost" href={qs({ page: f.page + 1 })}>Older →</Link>}</div>
    </>
  );
}
