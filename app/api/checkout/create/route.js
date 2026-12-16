import { NextResponse } from "next/server";
import Razorpay from "razorpay";
import { serviceClient, sessionClient } from "@/lib/supabase/server";
import { getSettings } from "@/lib/data";
import { priceOrder, codPartOptions } from "@/lib/pricing";
import { markPaid } from "@/lib/orders";
import { checkToken, normalizePhone } from "@/lib/otp";
import { getPin } from "@/lib/pinData";
import { checkAddress } from "@/lib/addressCheck";
import { prepare, clean } from "@/lib/checkoutPrep";
import { assess, riskColumns } from "@/lib/riskServer";
import { tokenSplit } from "@/lib/risk";
import { limited } from "@/lib/rateLimit";

export const dynamic = "force-dynamic";
const inr = (n) => "Rs " + Number(n).toLocaleString("en-IN");

// Step 1 of checkout: re-price the bag from the DATABASE (never trust browser prices), run the risk rules, save the order,
// then create a Razorpay order for what must be paid NOW (full amount for online; the advance and/or the COD token for COD).
export async function POST(req) {
  const sb = serviceClient();
  if (!sb) return NextResponse.json({ error: "The store backend isn't connected yet." }, { status: 503 });
  if (limited(req, "create", 12)) return NextResponse.json({ error: "Too many attempts. Please wait a minute and try again." }, { status: 429 });
  let body; try { body = await req.json(); } catch { return NextResponse.json({ error: "Bad request" }, { status: 400 }); }

  const s = await getSettings();
  const p = await prepare(sb, body, s);
  if (p.fail) return NextResponse.json({ error: p.fail.error }, { status: p.fail.status });
  const { customer, address, geo, items, subtotal, rule, cfg, method, vid } = p;
  // which COD option: "full" (all in cash) or "p1"/"p2" (pay a share now). Online orders have no plan.
  const wanted = clean(body.plan, 6), plan = method !== "cod" ? "" : codPartOptions(cfg).some((o) => o.key === wanted) ? wanted : "full";
  if (method === "cod" && plan === "full" && !cfg.codFullOn) return NextResponse.json({ error: "Please choose how much to pay now for cash on delivery." }, { status: 400 });
  if (!customer.name || !/^\S+@\S+\.\S+$/.test(customer.email) || customer.phone.replace(/\D/g, "").length < 10) return NextResponse.json({ error: "Please enter your name, a valid email and a 10-digit phone number." }, { status: 400 });
  if (!address.line1 || !address.city || !address.state || !/^\d{6}$/.test(address.pin)) return NextResponse.json({ error: "Please complete your delivery address (6-digit pin code)." }, { status: 400 });
  if (method === "cod" && !cfg.codEnabled) return NextResponse.json({ error: "Cash on delivery isn't available right now." }, { status: 400 });
  if (method === "online" && (!process.env.RAZORPAY_KEY_ID || !process.env.RAZORPAY_KEY_SECRET)) return NextResponse.json({ error: "Online payments are not configured yet." }, { status: 503 });

  // the same checkout button pressed twice (or a retry) returns the same order instead of making a second one
  const key = clean(body.key, 60).replace(/[^A-Za-z0-9_-]/g, "");
  if (key) {
    const { data: prev } = await sb.from("orders").select("*").eq("idem_key", key).maybeSingle();
    if (prev) {
      if (prev.status !== "pending_payment") return NextResponse.json({ cod: prev.payment_method === "cod" && !prev.razorpay_order_id, replay: true, orderNumber: prev.order_number, due: prev.amount_due, total: prev.total, ...(prev.razorpay_order_id ? { alreadyPaid: true } : {}) });
      if (prev.razorpay_order_id) return NextResponse.json({ orderId: prev.id, orderNumber: prev.order_number, rzpOrderId: prev.razorpay_order_id, amount: (prev.total - prev.amount_due) * 100, due: prev.amount_due, total: prev.total, method: prev.payment_method, key: process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID || process.env.RAZORPAY_KEY_ID, prefill: customer });
    }
  }

  // COD at a PIN where the courier / admin says no COD: refuse with the saving, never silently switch
  const base0 = priceOrder({ subtotal, method, cfg, discount: rule, plan });
  const risk = await assess(sb, { req, body, customer, address, geo, items, total: base0.total, orderValue: Math.max(0, subtotal - (base0.discount || 0)), method, s, vid, googleDown: p.googleDown, googleState: geo?.googleState }).catch((e) => { console.error("[risk]", e.message); return null; });
  if (method === "cod" && risk?.cod.available === false) {
    const onl = priceOrder({ subtotal, method: "online", cfg, discount: rule }), save = Math.max(0, base0.total - onl.total);
    return NextResponse.json({ error: `Cash on delivery isn't available for this PIN. Pay online${save > 0 ? ` and save ${inr(save)}` : ""}.`, codOff: true }, { status: 422 });
  }

  // COD token: only when the rules ask for it and the mode is On. It is part of the advance and is deducted from the cash due.
  const tokenRequired = !!(method === "cod" && plan === "full" && risk?.res.tokenRequired);   // a part-pay option is already an advance
  const advance = tokenRequired ? tokenSplit(base0.total, risk.res.tokenAmount).advance : 0;
  const price = priceOrder({ subtotal, method, cfg, discount: rule, advance, plan });
  const eT = Number(body.expectedTotal), eD = Number(body.expectedDue);
  if ((Number.isFinite(eT) && body.expectedTotal != null && eT !== price.total) || (Number.isFinite(eD) && body.expectedDue != null && eD !== price.due))
    return NextResponse.json({ error: "The amount changed. Please check the new figures.", changed: true, total: price.total, due: price.due, payNow: price.payNow, advance }, { status: 409 });

  // pure COD with the WhatsApp check on: refuse unless this phone passed the code check (token is signed + expires)
  let verified = false;
  if (method === "cod" && price.payNow === 0 && cfg.codOtp) {
    if (!checkToken(body.otpToken, normalizePhone(customer.phone))) return NextResponse.json({ error: "Please confirm your phone number on WhatsApp.", needOtp: true }, { status: 403 });
    verified = true;
  }

  // address check (server side, never trust the browser): hard blocks stop the order, soft flags are saved on it
  const chk = checkAddress({ address, method, payNow: price.payNow, phoneVerified: verified, geo }, { lookup: getPin, blocked: s.pin_blocked, codOff: s.pin_cod_off, farKm: s.addr_distance_km });
  if (chk.result === "block") return NextResponse.json({ error: chk.block, addressBlock: true }, { status: 400 });
  if (chk.result === "flag" && method === "cod" && (s.addr_require_prepaid === true || s.addr_require_prepaid === "true")) return NextResponse.json({ error: "We couldn't fully confirm this address for cash on delivery. Please pay online, or check the PIN code and area.", addressFlag: true }, { status: 409 });
  address.city = chk.fixed.city; address.state = chk.fixed.state;

  let userId = null;
  try { const ses = sessionClient(); const { data: { user } } = await ses.auth.getUser(); userId = user?.id || null; } catch {}

  const baseRow = { user_id: userId, email: customer.email, phone: customer.phone, name: customer.name, shipping_address: address, items, subtotal, shipping: price.shipping, total: price.total, status: "pending_payment" };
  const extra = { payment_method: method, amount_due: price.due, discount: price.discount, discount_code: price.discount ? rule.code : null, ...(verified ? { phone_verified: true } : {}) };
  const addrCols = { address_lat: geo?.lat ?? null, address_lng: geo?.lng ?? null, address_source: geo?.source || "typed", google_pin: geo?.googlePin || null, address_check: chk.result, address_reasons: chk.reasons, visitor_id: vid || null };
  const riskCols = { ...(key ? { idem_key: key } : {}), ...(plan ? { pay_plan: plan } : {}) };
  // newest columns first; each older tier is used only if the database has not been migrated yet (42703 = unknown column)
  const tiers = [{ ...baseRow, ...extra, ...addrCols, ...riskCols }, { ...baseRow, ...extra, ...addrCols }, { ...baseRow, ...extra }, ...(method === "online" && !price.discount ? [baseRow] : [])];
  let order = null, error = null;
  for (const row of tiers) { ({ data: order, error } = await sb.from("orders").insert(row).select().single()); if (!error || error.code !== "42703") break; }
  if (error?.code === "23505" && key) { const { data: prev } = await sb.from("orders").select("*").eq("idem_key", key).maybeSingle(); if (prev) return NextResponse.json({ orderNumber: prev.order_number, replay: true }); }
  if (error) return NextResponse.json({ error: error.code === "42703" ? verified ? "Store setup is incomplete (run migration_6.sql in Supabase)." : "Store setup is incomplete (run migration_2.sql in Supabase)." : "Could not create your order. Please try again." }, { status: 500 });

  if (risk) { try { await sb.from("order_risk").insert({ order_id: order.id, ...riskColumns(risk, { tokenRequired, advance, googleDown: p.googleDown }) }); } catch (e) { console.error("[order_risk]", e.message); } }   // staff-only; skipped quietly until migration_12 is run
  if (vid) { try { await sb.rpc("visitor_order", { p_vid: vid, p_order: order.order_number }); } catch {} }   // links this visitor to the order (migration_10; harmless if not run yet)

  // COD with nothing to pay now: no online payment at all
  if (price.payNow === 0) {
    const r = await markPaid(order.id, "COD");
    if (r.error) return NextResponse.json({ error: r.error }, { status: 500 });
    return NextResponse.json({ cod: true, orderNumber: order.order_number, due: price.due, total: price.total });
  }
  try {
    const rzp = new Razorpay({ key_id: process.env.RAZORPAY_KEY_ID, key_secret: process.env.RAZORPAY_KEY_SECRET });
    const ro = await rzp.orders.create({ amount: price.payNow * 100, currency: "INR", receipt: order.order_number, notes: { order_id: order.id, method, plan, ...(tokenRequired ? { token: "1" } : {}) } });
    await sb.from("orders").update({ razorpay_order_id: ro.id }).eq("id", order.id);
    return NextResponse.json({ orderId: order.id, orderNumber: order.order_number, rzpOrderId: ro.id, amount: price.payNow * 100, due: price.due, total: price.total, method, token: tokenRequired, key: process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID || process.env.RAZORPAY_KEY_ID, prefill: customer });
  } catch (e) {
    console.error("[razorpay create]", e);
    return NextResponse.json({ error: "Payment gateway error. Please try again." }, { status: 502 });
  }
}
