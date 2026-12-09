"use server";
import { revalidatePath } from "next/cache";
import { guard, getAdminCtx } from "../admin";
import { serviceClient } from "../supabase/server";
import { normalizeConfig, RULES } from "../risk.js";
import { autocomplete, placeDetails, reverseGeocode, googleOn } from "../google";

const db = () => serviceClient();
const who = async () => { try { const c = await getAdminCtx(); return String(c?.email || c?.name || c?.userId || c?.user?.email || "staff").slice(0, 80); } catch { return "staff"; } };
const p10 = (p) => String(p || "").replace(/\D/g, "").slice(-10);
const audit = async (row) => { try { await db().from("risk_audit").insert({ ...row, by_user: await who() }); } catch {} };

/** Order risk rules card in Settings. Stored under its own settings row ("risk"), which is never sent to the browser by the storefront. */
export async function saveRiskSettings(v) {
  { const g = await guard("settings"); if (g) return g; }
  const cfg = normalizeConfig(v);
  const { error } = await db().from("risk_settings").upsert({ key: "risk", value: cfg, updated_at: new Date().toISOString() });
  if (error) return { error: error.message };
  await audit({ action: "settings_saved", note: `mode ${cfg.mode}, token Rs ${cfg.tokenAmount}` });
  revalidatePath("/admin/settings"); return { ok: true };
}

/** "Call done" with a note: who and when are recorded. */
export async function markCallDone(orderId, note) {
  { const g = await guard("orders"); if (g) return g; }
  const by = await who();
  const { error } = await db().from("order_risk").upsert({ order_id: orderId, call_done: true, call_note: String(note || "").slice(0, 500), call_by: by, call_at: new Date().toISOString() });
  if (error) return { error: error.message };
  await audit({ order_id: orderId, action: "call_done", note: String(note || "").slice(0, 500) });
  revalidatePath(`/admin/orders/${orderId}`); revalidatePath("/admin/orders"); return { ok: true };
}

/** mark: "trusted" | "always_risky" | "clear". Applies to every future order from this phone number. */
export async function setPhoneMark(orderId, phone, mark) {
  { const g = await guard("orders"); if (g) return g; }
  const ph = p10(phone); if (ph.length !== 10) return { error: "No valid phone number on this order." };
  if (mark === "clear") await db().from("phone_marks").delete().eq("phone", ph);
  else if (["trusted", "always_risky"].includes(mark)) { const { error } = await db().from("phone_marks").upsert({ phone: ph, mark, by_user: await who(), created_at: new Date().toISOString() }); if (error) return { error: error.message }; }
  else return { error: "Unknown mark" };
  await audit({ order_id: orderId, phone: ph, action: "mark_" + mark });
  revalidatePath(`/admin/orders/${orderId}`); return { ok: true };
}

/** How the delivery ended: "rto" | "refused" | "" (clear). Feeds rule 1 (last order not delivered). */
export async function setDeliveryOutcome(orderId, outcome, reason) {
  { const g = await guard("orders"); if (g) return g; }
  if (!["rto", "refused", ""].includes(outcome)) return { error: "Unknown outcome" };
  const { error } = await db().from("orders").update({ delivery_outcome: outcome || null, status_reason: outcome ? String(reason || "").slice(0, 300) : null, status_at: outcome ? new Date().toISOString() : null }).eq("id", orderId);
  if (error) return { error: error.code === "42703" ? "Run supabase/migration_12.sql first." : error.message };
  await audit({ order_id: orderId, action: "outcome_" + (outcome || "clear"), note: String(reason || "").slice(0, 300) });
  revalidatePath(`/admin/orders/${orderId}`); return { ok: true };
}

/** Admin "Address search status": runs the three Google calls once and reports each. Keys are never shown. */
export async function testAddressSearch() {
  { const g = await guard("settings"); if (g) return g; }
  if (!googleOn()) return { rows: [["Google key", false, "GOOGLE_MAPS_API_KEY is not set in Vercel."]] };
  const rows = [["Google key", true, "present"]];
  const tok = "adm" + Math.random().toString(36).slice(2, 12);
  const s = await autocomplete("Connaught Place", tok); rows.push(["Suggestions (Places Autocomplete)", !!s?.length, s?.length ? `${s.length} results` : "no answer: enable Places API (New) and check billing"]);
  const d = s?.[0] ? await placeDetails(s[0].id, tok) : null; rows.push(["Place details (Places API New)", !!d, d ? "ok" : "no answer"]);
  const g = await reverseGeocode(28.6315, 77.2167); rows.push(["Location to address (Geocoding API)", !!g, g ? "ok" : "no answer: enable Geocoding API"]);
  return { rows };
}
