"use server";
import { revalidatePath } from "next/cache";
import { guard } from "../admin";
import { serviceClient } from "../supabase/server";

/** Owner has read the customer's changes: clears the "customer edited" badge. */
export async function markEditsSeen(orderId) {
  { const g = await guard("orders"); if (g) return g; }
  const { error } = await serviceClient().from("order_edits").update({ seen: true }).eq("order_id", orderId).eq("seen", false);
  if (error) return { error: error.message };
  revalidatePath("/admin/orders"); revalidatePath(`/admin/orders/${orderId}`); revalidatePath("/admin");
  return { ok: true };
}
