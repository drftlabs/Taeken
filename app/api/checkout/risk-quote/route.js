import { NextResponse } from "next/server";
import { serviceClient } from "@/lib/supabase/server";
import { getSettings } from "@/lib/data";
import { priceOrder } from "@/lib/pricing";
import { prepare } from "@/lib/checkoutPrep";
import { assess } from "@/lib/riskServer";
import { tokenSplit } from "@/lib/risk";
import { limited } from "@/lib/rateLimit";
export const dynamic = "force-dynamic";
const NO = { headers: { "Cache-Control": "no-store" } };

// Called when the customer picks cash on delivery. Answers ONLY { ready, advance, cod }: the browser never learns why.
// The verdict is saved in checkout_risk for staff. Safe to fail: the checkout then continues without a token
// and /create re-checks everything anyway.
export async function POST(req) {
  const quiet = { ready: true, advance: 0, cod: true };
  if (limited(req, "riskq", 20)) return NextResponse.json(quiet, NO);
  try {
    const sb = serviceClient(); if (!sb) return NextResponse.json(quiet, NO);
    let body; try { body = await req.json(); } catch { return NextResponse.json(quiet, NO); }
    body.method = "cod";
    if (String(body.plan || "full") !== "full") return NextResponse.json(quiet, NO);   // part-pay options are already an advance: no token
    const s = await getSettings(), p = await prepare(sb, body, s);
    if (p.fail || !/^\d{6}$/.test(p.address.pin)) return NextResponse.json(quiet, NO);
    const price = priceOrder({ subtotal: p.subtotal, method: "cod", plan: "full", cfg: p.cfg, discount: p.rule });
    const a = await assess(sb, { req, body, customer: p.customer, address: p.address, geo: p.geo, items: p.items, total: price.total, orderValue: Math.max(0, p.subtotal - (price.discount || 0)), method: "cod", s, vid: p.vid, googleDown: p.googleDown, googleState: p.geo?.googleState });
    const codOk = a.cod.available !== false;
    const advance = a.res.tokenRequired ? tokenSplit(price.total, a.res.tokenAmount).advance : 0;
    try { await sb.from("checkout_risk").insert({ phone: String(p.customer.phone).replace(/\D/g, "").slice(-10), vid: p.vid || null, ip_hash: a.ipHash, total: price.total, verdict: a.res.applies ? (a.res.risky ? "risky" : "ok") : null, reasons: a.res.reasons, token_required: advance > 0, advance, mode: a.res.mode }); } catch {}
    return NextResponse.json({ ready: true, advance, cod: codOk }, NO);
  } catch (e) { console.error("[risk-quote]", e.message); return NextResponse.json(quiet, NO); }
}
