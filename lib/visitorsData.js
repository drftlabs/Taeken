import { timeline } from "./visitors.js";
// SERVER ONLY. Loads the Visitors list (one row per visitor) with names from linked orders / abandoned carts.
const IST = "+05:30";
export const PAGE = 50;
export function parseFilters(sp = {}) {
  const pick = (k, ok) => (ok.includes(sp[k]) ? sp[k] : "");
  const d = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(v || "") ? v : "");
  return {
    from: d(sp.from), to: d(sp.to), ordered: pick("ordered", ["yes", "no"]), action: pick("action", ["view_home", "view_product", "view_other", "add_to_bag", "checkout", "purchase"]),
    device: pick("device", ["Mobile", "Desktop", "Tablet"]), source: String(sp.source || "").trim().replace(/[%,()]/g, "").slice(0, 40),
    q: String(sp.q || "").trim().replace(/[%,()"]/g, "").slice(0, 60), page: Math.max(1, parseInt(sp.page) || 1),
  };
}
export async function loadVisitors(sb, f, { all = false } = {}) {
  let q = sb.from("visitors").select("*", { count: "exact" }).order("last_seen", { ascending: false });
  if (f.from) q = q.gte("last_seen", `${f.from}T00:00:00${IST}`);
  if (f.to) q = q.lte("last_seen", `${f.to}T23:59:59${IST}`);
  if (f.ordered === "yes") q = q.not("orders", "eq", "{}"); else if (f.ordered === "no") q = q.eq("orders", "{}");
  if (f.action) q = q.eq("last_action", f.action);
  if (f.device) q = q.eq("device", f.device);
  if (f.source) q = q.ilike("source", `%${f.source}%`);
  if (f.q) {
    const num = f.q.replace(/^visitor\s*/i, "");
    if (/^\d+$/.test(num)) q = q.eq("no", Number(num));
    else if (/^[A-Za-z]{1,4}-?\d{3,}$/.test(f.q)) q = q.contains("orders", [f.q.toUpperCase()]);
    else {
      const [o, c] = await Promise.all([sb.from("orders").select("visitor_id").ilike("name", `%${f.q}%`).not("visitor_id", "is", null).limit(300), sb.from("checkouts").select("vid").ilike("name", `%${f.q}%`).not("vid", "is", null).limit(300)]);
      const v = [...new Set([...(o.data || []).map((x) => x.visitor_id), ...(c.data || []).map((x) => x.vid)])];
      q = v.length ? q.in("vid", v) : q.eq("vid", "__none__");
    }
  }
  q = all ? q.limit(5000) : q.range((f.page - 1) * PAGE, f.page * PAGE - 1);
  const { data, count, error } = await q;
  if (error) return { error, rows: [], count: 0 };
  const vids = (data || []).map((v) => v.vid);
  const [o, c] = vids.length ? await Promise.all([sb.from("orders").select("id,order_number,name,visitor_id").in("visitor_id", vids), sb.from("checkouts").select("vid,name").in("vid", vids).not("name", "is", null)]) : [{ data: [] }, { data: [] }];
  const byV = {}; for (const x of o.data || []) { byV[x.visitor_id] ||= { orders: [], name: "" }; byV[x.visitor_id].orders.push(x); byV[x.visitor_id].name ||= x.name; }
  for (const x of c.data || []) { byV[x.vid] ||= { orders: [], name: "" }; byV[x.vid].name ||= x.name; }
  const rows = (data || []).map((v) => ({ ...v, name: byV[v.vid]?.name || "", orderLinks: byV[v.vid]?.orders || [] }));
  return { rows, count: count || 0 };
}
/** Visitor + timeline for an order or an abandoned cart (by visitor id). */
export async function loadVisitorBlock(sb, vid, orderAt = null) {
  if (!vid) return null;
  const [v, e] = await Promise.all([sb.from("visitors").select("*").eq("vid", vid).maybeSingle(), sb.from("site_events").select("type,path,sid,created_at").eq("vid", vid).order("created_at", { ascending: true }).limit(400)]);
  return { v: v.data || null, tl: timeline(e.data || [], orderAt) };
}
