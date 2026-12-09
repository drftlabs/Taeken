"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { markEditsSeen } from "@/lib/actions/orderEdits";
import { inr, dateFmt } from "@/lib/format";

// What the customer changed through their WhatsApp link before the order shipped.
export default function EditNotice({ orderId, edits }) {
  const [pending, start] = useTransition(), [err, setErr] = useState(""), router = useRouter();
  if (!edits?.length) return null;
  const unseen = edits.some((e) => !e.seen);
  return (
    <div className="panel" style={{ marginBottom: 16, borderColor: unseen ? "#b8860b" : undefined }}>
      <h2 style={{ marginTop: 0 }}>{unseen ? "✎ Customer changed this order" : "Customer changes"}</h2>
      {edits.map((e) => (
        <div key={e.id} style={{ margin: "0 0 12px", opacity: e.seen ? 0.65 : 1 }}>
          <div className="mut" style={{ fontSize: 12 }}>{dateFmt(e.created_at)} · total {inr(e.old_total)} → <b>{inr(e.new_total)}</b>{!e.seen && " · NEW"}</div>
          <ul style={{ margin: "4px 0 0", paddingLeft: 18, lineHeight: 1.6 }}>{(e.changes || []).map((c, k) => <li key={k} style={/REFUND|Extra to collect|Stock could not/.test(c) ? { color: "#ffb347", fontWeight: 700 } : undefined}>{c}</li>)}</ul>
        </div>
      ))}
      {unseen && <button className="abtn sm" disabled={pending} onClick={() => start(async () => { const r = await markEditsSeen(orderId); if (r?.error) setErr(r.error); router.refresh(); })}>{pending ? "Saving…" : "Mark changes as seen"}</button>}
      {err && <p className="flash err">{err}</p>}
    </div>
  );
}
