"use client";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useShop } from "./ShopProvider";
import { inr, STATES, etaRange } from "@/lib/format";
import { track } from "@/lib/track";
import { ping, ids } from "@/lib/analytics";
import { clarityTag } from "./Clarity";
import { priceOrder, codPartOptions } from "@/lib/pricing";
import AddressFields from "./AddressFields";
import { Arrow } from "./Media";
import { optimg } from "@/lib/img";
import WhatsAppOtp from "./WhatsAppOtp";

function loadRzp() {
  return new Promise((res, rej) => {
    if (window.Razorpay) return res();
    const s = document.createElement("script"); s.src = "https://checkout.razorpay.com/v1/checkout.js"; s.onload = res; s.onerror = () => rej(new Error("Could not load the payment window. Check your connection.")); document.body.appendChild(s);
  });
}
const CSS = `
.cod-plans{display:grid;gap:8px;margin-top:10px}
.plan{position:relative;display:grid;grid-template-columns:22px 1fr auto;gap:12px;align-items:start;padding:14px;border:1px solid #333;background:#1c1c1e;cursor:pointer}
.plan.on{border-color:#D7262B;background:#221819}
.plan input{position:absolute;opacity:0}
.plan .dot{width:18px;height:18px;border:2px solid #777;border-radius:50%;margin-top:2px;position:relative}
.plan.on .dot{border-color:#D7262B}.plan.on .dot:after{content:"";position:absolute;inset:3px;border-radius:50%;background:#D7262B}
.plan .pt b{display:block;font-size:14px}.plan .pt small{display:block;color:#aaa;margin-top:2px}
.plan .chips{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}.plan .chips i{font-style:normal;font-size:11px;letter-spacing:.04em;padding:3px 8px;border:1px solid #3a3a3d;color:#cfcdc7}.plan .chips i.g{border-color:#2f7d4f;color:#7fe0a0}
.plan .pa{font-weight:700;white-space:nowrap}
.house-row{display:flex;gap:8px;align-items:stretch}.house-row input{flex:1;min-width:0}
.loc-sm{flex:none;padding:0 10px;white-space:nowrap;font-size:11px;letter-spacing:.06em;gap:6px}
@media(max-width:420px){.loc-sm span{display:none}.loc-sm{padding:0 12px}}
.sug button.hi{background:#222226}
.co2 .field input[aria-invalid="true"]{border-color:#ff7a7f}
.pay-opt.cod .pt small{min-height:3.1em}.pay-opt.off{opacity:.55;cursor:not-allowed}
.tokline{color:var(--chalk)}
.co-pay.m-cod{background:#D7262B;color:#fff}.co-pay.m-cod:hover{background:#b81e22;color:#fff}
.co-pay.m-online{background:#EFEBE3;color:#141414}.co-pay.m-online:hover{background:#fff;color:#141414}
.co-pay{min-height:64px}
`;
const EMPTY = { name: "", email: "", phone: "", pin: "", area: "", line1: "", line2: "", city: "", state: "" };

export default function CheckoutForm({ modal = false, onClose }) {
  const { items, subtotal, shipping: cfg, clear, setQty, remove, email: loginEmail, ready } = useShop();
  const router = useRouter();
  const [f, setF] = useState(EMPTY), [geo, setGeo] = useState(null);
  const [method, setMethod] = useState("online"), [code, setCode] = useState(""), [rule, setRule] = useState(null), [codeMsg, setCodeMsg] = useState(null);
  const [busy, setBusy] = useState(false), [err, setErr] = useState(""), [otp, setOtp] = useState(false), otpTok = useRef("");
  const [eta, setEta] = useState(""), [plan, setPlan] = useState(""), wa = true;   // the WhatsApp cart reminder is on by default (no tick box shown)
  const [errs, setErrs] = useState({}), [googleDown, setGoogleDown] = useState(false);
  const [quote, setQuote] = useState(null), [tok, setTok] = useState({ ready: true, advance: 0 }), [note, setNote] = useState("");
  const idem = useRef("");
  useEffect(() => { setEta(etaRange(cfg.etaMin || 3, cfg.etaMax || 4)); }, [cfg.etaMin, cfg.etaMax]);

  // remember details on this device so the next order is one tap
  useEffect(() => { try { const s = JSON.parse(localStorage.getItem("tk_co") || "null"); if (s) { setF((x) => ({ ...x, ...s })); } } catch {} }, []);
  useEffect(() => { try { localStorage.setItem("tk_co", JSON.stringify(f)); } catch {} }, [f]);
  useEffect(() => { if (loginEmail && !f.email) setF((x) => ({ ...x, email: loginEmail })); }, [loginEmail]); // eslint-disable-line
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));

  const contactOk = f.name.trim().length > 1 && /^\S+@\S+\.\S+$/.test(f.email) && f.phone.replace(/\D/g, "").length >= 10;
  const addrOk = /^\d{6}$/.test(f.pin) && f.line1.trim().length > 0 && f.area.trim().length > 1 && f.line2.trim().length > 1 && f.city.trim() && f.state;
  const pinOk = /^\d{6}$/.test(f.pin) && !!f.city && !!f.state;       // the PIN list knew this PIN: show the summary and payment
  const codOk = cfg.codEnabled && (cfg.codFullOn || (cfg.codParts || []).some((p) => p.pct > 0)) && quote?.codOk !== false;
  const parts = useMemo(() => codPartOptions(cfg), [cfg]);
  const curPlan = plan === "full" && cfg.codFullOn ? "full" : parts.some((p) => p.key === plan) ? plan : parts[0]?.key || "full";   // first pay-now option is pre-selected
  const adv = method === "cod" && curPlan === "full" && tok.advance > 0 ? tok.advance : 0;
  const online = useMemo(() => priceOrder({ subtotal, method: "online", cfg, discount: rule }), [subtotal, cfg, rule]);
  const cod = useMemo(() => priceOrder({ subtotal, method: "cod", cfg, discount: rule, advance: adv, plan: curPlan }), [subtotal, cfg, rule, adv, curPlan]);
  const planQ = useMemo(() => Object.fromEntries([...parts.map((p) => p.key), "full"].map((k) => [k, priceOrder({ subtotal, method: "cod", cfg, discount: rule, plan: k, advance: k === "full" ? adv : 0 })])), [subtotal, cfg, rule, parts, adv]);
  const price = method === "cod" ? cod : online;
  const save = Math.max(0, cod.total - online.total);

  // validation: one message under the field, focus on the first problem, nothing typed is cleared
  function validate() {
    const e = {}, g = (k) => String(f[k] || "").trim();
    if (g("name").length < 2) e.name = "Please enter your full name.";
    if (!/^\S+@\S+\.\S+$/.test(g("email"))) e.email = "Please enter a valid email address.";
    if (f.phone.replace(/\D/g, "").slice(-10).length < 10) e.phone = "Please enter a 10-digit phone number.";
    if (!g("line1")) e.line1 = "Please enter your house or flat number.";
    if (g("line2").length < 2) e.line2 = "Please enter a landmark near your address.";
    if (g("area").length < 2) e.area = "Please enter your area.";
    if (!/^\d{6}$/.test(f.pin)) e.pin = "Please enter your 6-digit PIN code."; else if (!f.city || !f.state) e.pin = "We could not find this PIN code. Please check it.";
    return e;
  }
  const ORDER = ["name", "email", "phone", "line1", "line2", "area", "pin"], FID = { name: "name", email: "email", phone: "phone", line1: "l1", line2: "l2", area: "area", pin: "pin" };
  const payload = () => ({ items: items.map((i) => ({ id: i.id, size: i.size, qty: i.qty, color: i.color || "" })), code: rule?.code || "", customer: { name: f.name, email: f.email, phone: f.phone }, address: { line1: f.line1, line2: f.line2, area: f.area, city: f.city, state: f.state, pin: f.pin }, geo: geo || null, vid: ids().vid, googleDown, plan: method === "cod" ? curPlan : "" });

  // what each method costs at this PIN, and whether COD is offered here (server answer)
  useEffect(() => {
    if (!ready || !items.length || !pinOk) { setQuote(null); return; }
    const t = setTimeout(async () => {
      const d = await fetch("/api/checkout/quote", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...payload(), method }) }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
      if (d) { setQuote(d); if (d.codOk === false) setMethod((m) => (m === "cod" ? "online" : m)); }
    }, 300);
    return () => clearTimeout(t);
  }, [ready, items, f.pin, f.city, rule]); // eslint-disable-line

  // COD picked and the form is complete: ask the server whether an advance (token) is needed. The answer is only an amount.
  useEffect(() => {
    if (method !== "cod" || curPlan !== "full" || !pinOk || Object.keys(validate()).length) { setTok({ ready: true, advance: 0 }); return; }
    setTok((x) => ({ ...x, ready: false }));
    const t = setTimeout(async () => {
      const d = await fetch("/api/checkout/risk-quote", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...payload(), method: "cod" }) }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
      setTok({ ready: true, advance: Math.max(0, Number(d?.advance) || 0) });
      if (d && d.cod === false) setMethod("online");
    }, 600);
    return () => clearTimeout(t);
  }, [method, curPlan, f.name, f.email, f.phone, f.line1, f.line2, f.area, f.pin, f.city, items, rule, geo]); // eslint-disable-line

  async function applyCode() {
    setCodeMsg(null); if (!code.trim()) return;
    const r = await fetch("/api/checkout/discount", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code, subtotal }) }).then((x) => x.json()).catch(() => ({ ok: false, error: "Couldn't check the code. Try again." }));
    if (r.ok) { setRule(r.rule); setCodeMsg({ ok: true, t: `${r.rule.code} applied` }); } else { setRule(null); setCodeMsg({ ok: false, t: r.error }); }
  }

  // a code in the link (?code=...) from the WhatsApp reminder is applied once the bag is loaded
  const urlCode = useRef("");
  useEffect(() => { try { const c = (new URLSearchParams(location.search).get("code") || "").toUpperCase().replace(/[^A-Z0-9_-]/g, "").slice(0, 30); if (c) { urlCode.current = c; setCode(c); } } catch {} }, []);
  useEffect(() => { if (urlCode.current && ready && subtotal > 0 && code === urlCode.current) { urlCode.current = ""; applyCode(); } }, [ready, subtotal, code]); // eslint-disable-line

  const fired = useRef(false);
  useEffect(() => { if (ready && items.length && !fired.current) { fired.current = true; track("InitiateCheckout", { content_ids: items.map((i) => i.id), num_items: items.reduce((t, i) => t + i.qty, 0), value: subtotal, currency: "INR" }); } }, [ready, items.length]); // eslint-disable-line

  useEffect(() => { otpTok.current = ""; }, [f.phone]);    // a WhatsApp check only counts for the number it was done on
  const sentCo = useRef(false);
  useEffect(() => { if (ready && items.length && !sentCo.current) { sentCo.current = true; ping({ t: "checkout", path: "/checkout" }); } }, [ready, items.length]); // eslint-disable-line
  // once a valid email is typed, remember the bag so we can follow up if they leave (abandoned cart)
  useEffect(() => {
    if (!ready || !items.length || !/^\S+@\S+\.\S+$/.test(f.email)) return;
    const t = setTimeout(() => { try { fetch("/api/cart/capture", { method: "POST", keepalive: true, headers: { "Content-Type": "text/plain" }, body: JSON.stringify({ sid: ids().sid, vid: ids().vid, wa: wa ? 1 : 0, email: f.email, name: f.name, phone: f.phone, city: f.city, state: f.state, pin: f.pin, items: items.map((i) => ({ id: i.id, name: i.name, size: i.size, qty: i.qty, price: i.price, image: i.image, color: i.colorName || i.color })) }) }).catch(() => {}); } catch {} }, 1500);
    return () => clearTimeout(t);
  }, [ready, items, f.email, f.name, f.phone, f.pin, wa]); // eslint-disable-line

  if (ready && !items.length) return <div className="center"><h1 className="page-title">Your bag is <em>empty</em></h1><p className="lead">Pick a pair first.</p><Link className="btn" href="/collections/all" onClick={onClose}>Shop the collection <Arrow /></Link></div>;

  // pure COD (0% upfront) + the WhatsApp check switched on in Settings -> confirm the phone first
  const needOtp = method === "cod" && price.payNow === 0 && !!cfg.codOtp;
  async function pay(e) {
    e.preventDefault(); setErr("");
    const e2 = validate(); setErrs(e2);
    const bad = ORDER.find((k) => e2[k]);
    if (bad) { setErr(""); setTimeout(() => document.getElementById(FID[bad])?.focus(), 0); return; }
    if (method === "cod" && !tok.ready) return;
    if (needOtp && !otpTok.current) { setOtp(true); return; }
    place();
  }
  async function place() {
    setBusy(true); track("AddPaymentInfo", { value: price.total, currency: "INR" });
    if (!idem.current) idem.current = "k" + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
    const done = (num, due, total) => {
      try { sessionStorage.setItem("tk_last", JSON.stringify({ o: num, total, due, method, name: f.name, addr: [f.line1, f.line2, f.area, f.city, f.state, f.pin].filter(Boolean).join(", "), items: items.map((i) => ({ n: i.name, s: i.size, c: i.colorName || "", q: i.qty, p: i.price, img: i.image })) })); } catch {}
      clarityTag("order", num); clarityTag("last_action", "purchase");
      clear(); onClose?.(); router.push(`/checkout/success?o=${encodeURIComponent(num)}${due ? `&due=${due}` : ""}${total ? `&v=${total}` : ""}&m=${method}${needOtp && otpTok.current ? "&w=1" : ""}`); };
    try {
      const r = await fetch("/api/checkout/create", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...payload(), method, otpToken: needOtp ? otpTok.current : "", key: idem.current, expectedTotal: price.total, expectedDue: price.due }) });
      const d = await r.json();
      if (d.needOtp) { otpTok.current = ""; setBusy(false); setOtp(true); return; }
      if (r.status === 409 && d.changed) { setTok({ ready: true, advance: d.advance || 0 }); idem.current = ""; setNote("The amount changed. Please check the new figures and confirm again."); setBusy(false); return; }
      if (r.status === 422 && d.codOff) { setQuote((q) => ({ ...(q || {}), codOk: false })); setMethod("online"); idem.current = ""; setBusy(false); setErr(d.error); return; }
      if (!r.ok) throw new Error(d.error || "Could not start payment");
      if (d.cod) return done(d.orderNumber, d.due, d.total);
      await loadRzp();
      const rz = new window.Razorpay({
        key: d.key, amount: d.amount, currency: "INR", name: "Taeken", description: d.method === "cod" ? `Order ${d.orderNumber}: advance for cash on delivery` : `Order ${d.orderNumber}`, order_id: d.rzpOrderId,
        prefill: { name: d.prefill.name, email: d.prefill.email, contact: d.prefill.phone }, theme: { color: "#D7262B" },
        modal: { ondismiss: () => { setBusy(false); setErr("Payment was not completed. Your bag is saved, so you can try again."); } },
        handler: async (resp) => {
          const v = await fetch("/api/checkout/verify", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ order_id: d.orderId, ...resp }) });
          const vd = await v.json();
          if (!v.ok) { setBusy(false); setErr((vd.error || "Verification failed") + " If money was deducted, it will be confirmed automatically or refunded. Contact us with order " + d.orderNumber + "."); return; }
          done(vd.orderNumber, d.due, d.total);
        },
      });
      rz.on("payment.failed", (x) => { setBusy(false); setErr(x.error?.description || "Payment failed. Please try again."); });
      rz.open();
    } catch (x) { setErr(x.message); setBusy(false); }
  }

  return (
    <form className={"co2" + (modal ? " in-modal" : "")} onSubmit={pay} noValidate>
      <style>{CSS}</style>
      <section className="co-step">
        <h2><i>01</i>Contact</h2>
        <div className="form">
          <div className="field"><label htmlFor="name">Full name</label><input id="name" autoComplete="name" value={f.name} onChange={set("name")} aria-invalid={!!errs.name} />{errs.name && <p className="hint bad" role="alert">{errs.name}</p>}</div>
          <div className="field"><label htmlFor="email">Email</label><input id="email" type="email" autoComplete="email" inputMode="email" value={f.email} onChange={set("email")} aria-invalid={!!errs.email} />{errs.email && <p className="hint bad" role="alert">{errs.email}</p>}</div>
          <div className="field"><label htmlFor="phone">Phone</label><input id="phone" type="tel" inputMode="tel" autoComplete="tel" placeholder="10-digit mobile number" value={f.phone} onChange={set("phone")} aria-invalid={!!errs.phone} />{errs.phone && <p className="hint bad" role="alert">{errs.phone}</p>}</div>
        </div>
      </section>

      <section className="co-step">
        <h2><i>02</i>Delivery address</h2>
        <AddressFields f={f} setF={setF} geo={geo} setGeo={setGeo} errs={errs} onGoogleDown={setGoogleDown} />
      </section>

      {!pinOk ? <p className="co-wait"><span aria-hidden="true">⬆</span> Enter your PIN code to see your order summary and payment options.</p> : (
        <>
          <section className="co-step reveal">
            <h2><i>03</i>Order summary</h2>
            {eta && <p className="co-eta"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 7h11v9H3zM14 10h4l3 3v3h-7" /><circle cx="7" cy="17" r="1.6" /><circle cx="17" cy="17" r="1.6" /></svg><span>Estimated delivery: <b>{eta}</b></span></p>}
            <div className="co-sum">
              {items.map((i) => <div className="li" key={i.id + i.size + (i.color || "")}><div className="thumb">{i.image && <img src={optimg(i.image, 256)} alt={i.name} />}</div><div><h3>{i.name}</h3><small>UK {i.size}{i.colorName ? ` · ${i.colorName}` : ""}</small>
                <div className="co-qty"><button type="button" aria-label="Decrease quantity" onClick={() => setQty(i.id, i.size, i.qty - 1, i.color)}>−</button><span>{i.qty}</span><button type="button" aria-label="Increase quantity" onClick={() => setQty(i.id, i.size, Math.min(10, i.qty + 1), i.color)}>+</button><button type="button" className="co-rm" onClick={() => remove(i.id, i.size, i.color)}>Remove</button></div></div><div className="pr">{inr(i.price * i.qty)}</div></div>)}
              <div className="code-row">{rule ? <div className="code-ok"><b>{rule.code}</b> applied <button type="button" onClick={() => { setRule(null); setCode(""); setCodeMsg(null); }}>Remove</button></div> : <><input aria-label="Discount code" placeholder="Discount code" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), applyCode())} /><button type="button" onClick={applyCode}>Apply</button></>}</div>
              {codeMsg && <p className={"hint" + (codeMsg.ok ? " ok" : " bad")}>{codeMsg.t}</p>}
              <div className="line"><span>Subtotal</span><span>{inr(price.subtotal)}</span></div>
              {price.discount - price.planSave > 0 && <div className="line save"><span>Discount code</span><span>−{inr(price.discount - price.planSave)}</span></div>}
              {price.planSave > 0 && <div className="line save"><span>{method === "online" ? "Online payment discount" : "You save for paying now"}</span><span>−{inr(price.planSave)}</span></div>}
              <div className="line"><span>Shipping</span><span>{price.shipOnly ? inr(price.shipOnly) : "Free"}</span></div>
              {price.codCharge > 0 && <div className="line"><span>COD charge</span><span>{inr(price.codCharge)}</span></div>}
              <div className="line tot"><span>Total</span><span>{inr(price.total)}</span></div>
              {method === "cod" && price.payNow > 0 && <div className="line split"><span>Pay now (advance)</span><span>{inr(price.payNow)}</span></div>}
              {method === "cod" && <div className="line split"><span>{price.payNow > 0 ? "Pay in cash on delivery" : "Pay in cash on delivery (total)"}</span><span>{inr(price.due)}</span></div>}
            </div>
          </section>

          <section className="co-step reveal">
            <h2><i>04</i>Payment</h2>
            <div className="pay-opts" role="radiogroup" aria-label="Payment method">
              <label className={"pay-opt" + (method === "online" ? " on" : "")}>
                <span className={"pay-chip" + (online.planSave > 0 || online.shipping === 0 ? " free" : "")}>{online.planSave > 0 ? `Save ${inr(online.planSave)}${online.shipping === 0 ? " + free delivery" : ""}` : online.shipping === 0 ? "Free shipping" : cfg.shipMode === "min" && cfg.min > 0 ? `Free shipping above ${inr(cfg.min)}` : `Shipping ${inr(online.shipping)}`}</span>
                <input type="radio" name="m" checked={method === "online"} onChange={() => setMethod("online")} />
                <span className="dot" />
                <span className="pt"><b>Pay online</b><small>UPI · Cards · Netbanking · Wallets · EMI. Opens the secure Razorpay window.</small></span>
                <span className="pa">{inr(online.total)}</span>
              </label>
              {cfg.codEnabled && (
                <label className={"pay-opt cod" + (method === "cod" ? " on" : "") + (!codOk ? " off" : "")} aria-disabled={!codOk}>
                  <span className={"pay-chip cod" + (Math.max(0, ...parts.map((p) => p.save)) > 0 ? " free" : "")}>{parts.length && Math.max(0, ...parts.map((p) => p.save)) > 0 ? `Pay part now, save up to ${inr(Math.max(...parts.map((p) => p.save)))}` : "Cash on delivery"}</span>
                  <input type="radio" name="m" checked={method === "cod"} disabled={!codOk} onChange={() => codOk && setMethod("cod")} />
                  <span className="dot" />
                  <span className="pt"><b>Cash on delivery</b>{!codOk ? <small>Cash on delivery isn&apos;t available for this PIN.{save > 0 ? ` Pay online and save ${inr(save)}.` : " Please pay online."}</small> : <small>{parts.length ? "Pay a small part now and the rest when it arrives" : "Pay in cash when it arrives"}.</small>}</span>
                  <span className="pa">{inr(cod.total)}</span>
                </label>
              )}
            </div>
            {method === "cod" && codOk && (
              <div className="cod-plans" role="radiogroup" aria-label="Cash on delivery option">
                {parts.map((p) => { const q = planQ[p.key]; return (
                  <label key={p.key} className={"plan" + (curPlan === p.key ? " on" : "")}>
                    <input type="radio" name="plan" checked={curPlan === p.key} onChange={() => setPlan(p.key)} /><span className="dot" />
                    <span className="pt"><b>Pay {p.pct}% now ({inr(q.payNow)})</b><small>Balance {inr(q.due)} in cash on delivery.</small>
                      <span className="chips">{q.planSave > 0 && <i className="g">Save {inr(q.planSave)}</i>}{q.shipOnly === 0 && <i className="g">Free delivery</i>}<i className="g">No COD charge</i></span></span>
                    <span className="pa">{inr(q.total)}</span>
                  </label>); })}
                {cfg.codFullOn && (() => { const q = planQ.full; return (
                  <label className={"plan" + (curPlan === "full" ? " on" : "")}>
                    <input type="radio" name="plan" checked={curPlan === "full"} onChange={() => setPlan("full")} /><span className="dot" />
                    <span className="pt"><b>Pay everything on delivery</b>
                      {adv > 0 ? <small className="tokline">An advance of {inr(adv)} is needed for cash on delivery on this order. Pay {inr(adv)} now and {inr(q.due)} on delivery.</small>
                        : <small>{q.codCharge > 0 ? `${inr(q.codCharge)} COD charge` : "No COD charge"}{q.shipOnly > 0 ? ` + ${inr(q.shipOnly)} shipping` : ""}.{cfg.codOtp ? " We confirm your number on WhatsApp." : ""}</small>}</span>
                    <span className="pa">{inr(q.total)}</span>
                  </label>); })()}
              </div>
            )}
          </section>

          {err && <p className="msg-err" role="alert">{err}</p>}
          {note && <p className="hint" role="status">{note}</p>}
          <button className={"btn co-pay " + (method === "cod" ? "m-cod" : "m-online")} type="submit" disabled={busy || (method === "cod" && !tok.ready)}>{busy ? (method === "cod" ? "Confirming your order…" : "Opening payment…") : method === "cod" ? (price.payNow ? <>Pay {inr(price.payNow)} now &amp; confirm COD <Arrow /></> : <>Confirm order <Arrow /></>) : <>Pay {inr(price.total)} <Arrow /></>}</button>
          <div className="secure-row"><span>🔒 Secure payment by Razorpay</span><span>↺ {cfg.returnDays}-day returns &amp; exchange</span><span>✓ Your card details never touch our server</span></div>
          <p className="secure">By ordering you agree to our <Link className="link" href="/policies/terms" style={{ fontSize: 12 }} onClick={onClose}>Terms</Link> and <Link className="link" href="/policies/returns" style={{ fontSize: 12 }} onClick={onClose}>Return Policy</Link>.</p>
        </>
      )}
      {!pinOk && err && <p className="msg-err" role="alert">{err}</p>}
      {otp && <WhatsAppOtp phone={f.phone} onClose={() => setOtp(false)} onVerified={(t) => { otpTok.current = t; setOtp(false); place(); }} />}
    </form>
  );
}
