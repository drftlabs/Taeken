import { requireAdmin } from "@/lib/admin";
import AdminNav from "@/components/admin/AdminNav";
import StaffMark from "@/components/admin/StaffMark";
import { serviceClient } from "@/lib/supabase/server";

export default async function Panel({ children }) {
  const user = await requireAdmin();
  let edits = 0;   // customer edits the owner has not looked at yet (shown next to "Orders")
  try { if (user.perms.includes("orders")) { const { count } = await serviceClient().from("order_edits").select("id", { count: "exact", head: true }).eq("seen", false); edits = count || 0; } } catch {}
  return (
    <div className="adm-wrap">
      <StaffMark />
      <AdminNav label={user.label || user.email} perms={user.perms} badges={{ "/admin/orders": edits }} />
      <main className="adm-main">{children}</main>
    </div>
  );
}
