import { getAdminCtx } from "@/lib/admin";
import { serviceClient } from "@/lib/supabase/server";
import { toCSV } from "@/lib/csv";
import { parseFilters, loadVisitors } from "@/lib/visitorsData";
import { actionLabel, visitorName } from "@/lib/visitors";

export const dynamic = "force-dynamic";
export async function GET(req) {
  const ctx = await getAdminCtx();
  if (!ctx || !(ctx.isOwner || ctx.perms?.includes("visitors"))) return new Response("Unauthorized", { status: 401 });
  const f = parseFilters(Object.fromEntries(new URL(req.url).searchParams));
  const { rows } = await loadVisitors(serviceClient(), f, { all: true });
  const out = rows.map((v) => ({ visitor: visitorName(v.no), name: v.name, first_seen: v.first_seen, last_seen: v.last_seen, landing_page: v.landing, seconds_on_site: v.seconds, pages_viewed: v.pages, last_action: actionLabel(v.last_action), source: v.source || "", device: v.device || "", city: v.city || "", orders: (v.orders || []).join(" | "), visitor_id: v.vid }));
  return new Response(toCSV(out, ["visitor", "name", "first_seen", "last_seen", "landing_page", "seconds_on_site", "pages_viewed", "last_action", "source", "device", "city", "orders", "visitor_id"]), { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="visitors-${new Date().toISOString().slice(0, 10)}.csv"` } });
}
