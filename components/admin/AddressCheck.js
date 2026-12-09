"use client";
import { useState, useTransition } from "react";
import { sendAddressConfirm } from "@/lib/actions/address";
import { Pill } from "./Bits";
import { dateFmt } from "@/lib/format";

export default function AddressCheck({ order }) {
  const o = order, a = o.shipping_address || {};
  const [msg, setMsg] = useState(null), [pending, start] = useTransition();
  const flagged = o.address_check === "flag";
  const text = [a.line1, a.area, a.line2, a.city, a.state, a.pin].filter(Boolean).join(", ");
  const map = o.address_lat != null ? `https://www.google.com/maps?q=${o.address_lat},${o.address_lng}` : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(text)}`;
  return (
    <div style={{ marginTop: 10 }}>
      <p style={{ margin: "0 0 6px" }}>{o.address_check ? <Pill tone={flagged ? "warn" : "ok"}>{flagged ? "⚑ Check address" : "✓ Address OK"}</Pill> : <span className="mut">Address not checked (older order)</span>} {o.address_source && <span className="mut" style={{ fontSize: 12 }}>· entered by {o.address_source === "gps" ? "current location" : o.address_source === "google" ? "Google suggestion" : "typing"}</span>}</p>
      {flagged && <ul style={{ margin: "0 0 8px 18px", padding: 0, fontSize: 13 }}>{(o.address_reasons || []).map((r) => <li key={r}>{r}</li>)}</ul>}
      <div className="bar-actions" style={{ margin: 0, gap: 6 }}>
        <a className="abtn sm ghost" href={map} target="_blank" rel="noopener noreferrer">📍 Open in Google Maps</a>
        {flagged && <button className="abtn sm" disabled={pending} onClick={() => start(async () => { const r = await sendAddressConfirm(o.id); setMsg(r.error ? { err: r.error } : { ok: "Address confirmation sent on WhatsApp" }); })}>{pending ? "Sending…" : "Send address confirmation (WhatsApp)"}</button>}
      </div>
      {o.address_confirm_sent_at && <p className="mut" style={{ fontSize: 12, margin: "6px 0 0" }}>Confirmation sent {dateFmt(o.address_confirm_sent_at)}</p>}
      {msg && <p style={{ fontSize: 12, margin: "6px 0 0", color: msg.err ? "#ff9a9a" : "#7fe0a0" }}>{msg.err || msg.ok}</p>}
    </div>
  );
}
