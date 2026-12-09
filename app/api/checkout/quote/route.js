import { NextResponse } from "next/server";
import { serviceClient } from "@/lib/supabase/server";
import { getSettings } from "@/lib/data";
import { priceOrder } from "@/lib/pricing";
import { prepare } from "@/lib/checkoutPrep";
import { getPin } from "@/lib/pinData";
import { codPinAnswer } from "@/lib/codPin";
import { parsePins } from "@/lib/addressCheck";
import { limited } from "@/lib/rateLimit";
export const dynamic = "force-dynamic";
const NO = { headers: { "Cache-Control": "no-store" } };

// What does this bag cost for each payment method, and is this PIN serviceable / COD-able? Read-only; no order is created.
export async function POST(req) {
  if (limited(req, "quote", 30)) return NextResponse.json({ error: "Please slow down." }, { status: 429, ...NO });
  const sb = serviceClient(); if (!sb) return NextResponse.json({ error: "unavailable" }, { status: 503, ...NO });
  let body; try { body = await req.json(); } catch { return NextResponse.json({ error: "Bad request" }, { status: 400, ...NO }); }
  const s = await getSettings(), p = await prepare(sb, body, s);
  if (p.fail) return NextResponse.json({ error: p.fail.error }, { status: p.fail.status, ...NO });
  const pin = p.address.pin, info = getPin(pin);
  const serviceable = !!info && !parsePins(s.pin_blocked).has(pin);
  const cod = codPinAnswer(pin, { codOff: s.pin_cod_off, codOn: s.pin_cod_on });
  const mk = (m) => { const r = priceOrder({ subtotal: p.subtotal, method: m, cfg: p.cfg, discount: p.rule }); return { total: r.total, payNow: r.payNow, due: r.due, shipping: r.shipping, discount: r.discount }; };
  return NextResponse.json({ serviceable, codOk: p.cfg.codEnabled && cod.available !== false, online: mk("online"), cod: mk("cod") }, NO);
}
