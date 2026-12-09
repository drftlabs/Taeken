"use client";
import { useState, useTransition } from "react";
import { markCallDone, setPhoneMark, setDeliveryOutcome } from "@/lib/actions/risk";
import { Pill } from "./Bits";
import { dateFmt } from "@/lib/format";

// Staff-only block at the top of the order page. Never rendered on the storefront.
export default function RiskBlock({ order, risk, mark, audit = [] }) {
  const [note, setNote] = useState(""), [reason, setReason] = useState(""), [msg, setMsg] = useState(null), [pending, start] = useTransition();
  const run = (fn) => start(async () => { const r = await fn(); setMsg(r?.error ? { err: r.error } : { ok: "Saved" }); });
  const risky = risk?.risk_verdict === "risky";
  const tokenPaid = risk?.token_required && order.status !== "pending_payment";
  return (
    <div className="panel" style={{ marginBottom: 16, borderColor: risky ? "#ff7a7f" : undefined }}>
      <h2 style={{ marginTop: 0 }}>Risk check {risky ? <Pill tone="warn">⚑ Risky: call to check</Pill> : risk?.risk_verdict === "ok" ? <Pill tone="ok">✓ No flags</Pill> : <span className="mut" style={{ fontSize: 13 }}>not evaluated</span>}
        {mark && <> <Pill tone={mark === "trusted" ? "ok" : "warn"}>{mark === "trusted" ? "Trusted customer" : "Always flag"}</Pill></>}
        {risk?.token_required && <> <Pill tone="ok">COD token Rs {risk.token_amount}</Pill></>}
        {risk?.token_refund_due && <> <Pill tone="warn">Token refund due (manual)</Pill></>}
      </h2>
      {risk && <p className="mut" style={{ fontSize: 12, margin: "0 0 8px" }}>Mode when ordered: {risk.risk_mode || "-"}{risk.risk_mode === "record" ? " (recorded only, no token asked)" : ""}{tokenPaid && !risk.token_refund_due ? " · token paid online and deducted from the cash due" : ""}</p>}
      {(risk?.risk_reasons || []).length > 0 && <ul style={{ margin: "0 0 10px 18px", padding: 0, fontSize: 13 }}>{risk.risk_reasons.map((r, i) => <li key={i}>{r}</li>)}</ul>}
      {risk?.risk_timing && <p className="mut" style={{ fontSize: 12, margin: "0 0 10px" }}>Timing: {[["to checkout", risk.risk_timing.secsToCheckout], ["to add", risk.risk_timing.secsToAdd], ["on form", risk.risk_timing.secsOnForm]].map(([l, v]) => `${l} ${v == null ? "not recorded" : Math.round(v) + " s"}`).join(" · ")}{risk.risk_timing.direct != null && ` · ${risk.risk_timing.direct ? "went straight to checkout" : "added to bag first"}`}{risk.risk_timing.reopens != null && ` · checkout re-opened ${risk.risk_timing.reopens}×`}</p>}
      <p className="mut" style={{ fontSize: 12, margin: "0 0 10px" }}>Address entered by: {order.address_source === "gps" ? "current location" : order.address_source === "google" ? "Google suggestion" : "typing"}{risk?.google_down ? " (Google did not answer)" : ""}{risk?.address_distance_km != null ? ` · GPS ${risk.address_distance_km} km from the PIN` : ""}{risk?.cod_pin_available != null ? ` · COD at this PIN: ${risk.cod_pin_available ? "yes" : "no"} (${risk.cod_pin_source})` : ""}</p>
      {risk?.call_done ? <p style={{ fontSize: 13 }}><Pill tone="ok">✓ Call done</Pill> {risk.call_by} · {dateFmt(risk.call_at)}{risk.call_note ? ` · “${risk.call_note}”` : ""}</p> : (
        <div className="bar-actions" style={{ margin: "0 0 8px" }}>
          <input className="in" style={{ width: 280 }} placeholder="What the customer said on the call" value={note} onChange={(e) => setNote(e.target.value)} />
          <button className="abtn sm" disabled={pending} onClick={() => run(() => markCallDone(order.id, note))}>Call done</button>
        </div>)}
      <div className="bar-actions" style={{ margin: "0 0 8px" }}>
        <button className="abtn sm ghost" disabled={pending} onClick={() => run(() => setPhoneMark(order.id, order.phone, "trusted"))}>Trusted (never flag this phone)</button>
        <button className="abtn sm ghost" disabled={pending} onClick={() => run(() => setPhoneMark(order.id, order.phone, "always_risky"))}>Always flag this phone</button>
        {mark && <button className="abtn sm ghost" disabled={pending} onClick={() => run(() => setPhoneMark(order.id, order.phone, "clear"))}>Clear mark</button>}
      </div>
      {["shipped", "delivered"].includes(order.status) || order.delivery_outcome ? (
        <div className="bar-actions" style={{ margin: 0 }}>
          <span className="mut" style={{ fontSize: 12 }}>Delivery outcome: {order.delivery_outcome === "rto" ? "Returned to origin" : order.delivery_outcome === "refused" ? "Refused by customer" : "none"}{order.status_reason ? ` (${order.status_reason})` : ""}</span>
          <input className="in" style={{ width: 200 }} placeholder="Reason (optional)" value={reason} onChange={(e) => setReason(e.target.value)} />
          <button className="abtn sm ghost" disabled={pending} onClick={() => run(() => setDeliveryOutcome(order.id, "rto", reason))}>Mark RTO</button>
          <button className="abtn sm ghost" disabled={pending} onClick={() => run(() => setDeliveryOutcome(order.id, "refused", reason))}>Mark refused</button>
          {order.delivery_outcome && <button className="abtn sm ghost" disabled={pending} onClick={() => run(() => setDeliveryOutcome(order.id, "", ""))}>Clear</button>}
        </div>) : null}
      {msg && <p style={{ fontSize: 12, margin: "6px 0 0", color: msg.err ? "#ff9a9a" : "#7fe0a0" }}>{msg.err || msg.ok}</p>}
      {audit.length > 0 && <details style={{ marginTop: 8 }}><summary className="mut" style={{ fontSize: 12, cursor: "pointer" }}>History ({audit.length})</summary>{audit.map((a) => <div key={a.id} className="mut" style={{ fontSize: 12 }}>{dateFmt(a.created_at)} · {a.by_user} · {a.action}{a.note ? ` · ${a.note}` : ""}</div>)}</details>}
    </div>
  );
}
