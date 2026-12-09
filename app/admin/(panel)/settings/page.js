import { serviceClient } from "@/lib/supabase/server";
import SettingsForm from "@/components/admin/SettingsForm";
import RiskSettings from "@/components/admin/RiskSettings";
import { normalizeConfig } from "@/lib/risk";
import { SETTINGS } from "@/lib/fallback";

export default async function Settings() {
  const sb = serviceClient();
  const [{ data }, { data: risk }] = await Promise.all([sb.from("site_settings").select("value").eq("key", "site").maybeSingle(), sb.from("risk_settings").select("value").eq("key", "risk").maybeSingle()]);
  return <><h1>Settings</h1><p className="sub">Ticker, business details, contact info, shipping and policy numbers. Policy pages pick these up automatically.</p><SettingsForm settings={{ ...SETTINGS, ...(data?.value || {}) }} /><RiskSettings initial={normalizeConfig(risk?.value)} /></>;
}
