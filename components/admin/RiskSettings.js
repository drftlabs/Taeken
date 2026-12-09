"use client";
import { useState, useTransition } from "react";
import { saveRiskSettings, testAddressSearch } from "@/lib/actions/risk";
import { RULES } from "@/lib/risk";

export default function RiskSettings({ initial }) {
  const [c, setC] = useState(initial), [msg, setMsg] = useState(null), [pending, start] = useTransition(), [st, setSt] = useState(null), [tp, startT] = useTransition();
  const rule = (id, patch) => setC((x) => ({ ...x, rules: { ...x.rules, [id]: { ...x.rules[id], ...patch } } }));
  return (
    <div className="panel">
      <h2 style={{ marginTop: 0 }}>Order risk rules</h2>
      <p className="mut" style={{ fontSize: 13 }}>Every order is checked against the rules below. For each rule choose what happens when it matches: <b>Mark Risky</b> (your team sees “Risky: call and check” on the order) and <b>Ask token</b> (a customer paying by cash on delivery must first pay the token online, and pays the rest on delivery). A rule with neither ticked is off. Customers never see the word risky or the reasons.</p>
      <div className="af">
        <div className="field"><label>Mode</label><select className="in" value={c.mode} onChange={(e) => setC({ ...c, mode: e.target.value })}><option value="on">On: mark risky and ask tokens</option><option value="record">Record only: mark risky, never ask a token</option><option value="off">Off: do nothing</option></select></div>
        <div className="field"><label>Token amount for cash on delivery (Rs)</label><input className="in" type="number" min="1" value={c.tokenAmount} onChange={(e) => setC({ ...c, tokenAmount: e.target.value })} /></div>
      </div>
      {RULES.map((r) => (
        <div key={r.id} className="panel" style={{ margin: "10px 0", padding: 14 }}>
          <b>{r.n}. {r.label}</b>
          <p className="mut" style={{ fontSize: 12.5, margin: "4px 0 8px" }}>{r.desc}</p>
          {r.limit && <div className="field" style={{ maxWidth: 220 }}><label>{r.limitLabel || r.unit}</label><input className="in" type="number" min={r.zeroOk ? 0 : 1} value={c.rules[r.id].limit} onChange={(e) => rule(r.id, { limit: e.target.value })} /></div>}
          {(r.opts || []).map((o) => <label key={o.key} style={{ display: "flex", gap: 8, fontSize: 13, margin: "6px 0" }}><input type="checkbox" checked={!!c.rules[r.id][o.key]} onChange={(e) => rule(r.id, { [o.key]: e.target.checked })} />{o.label}</label>)}
          <div className="bar-actions" style={{ margin: "6px 0 0" }}>
            <label style={{ display: "flex", gap: 6, fontSize: 13 }}><input type="checkbox" checked={!!c.rules[r.id].risky} onChange={(e) => rule(r.id, { risky: e.target.checked })} />Mark Risky (call and check)</label>
            <label style={{ display: "flex", gap: 6, fontSize: 13 }}><input type="checkbox" checked={!!c.rules[r.id].token} onChange={(e) => rule(r.id, { token: e.target.checked })} />Ask token (cash on delivery)</label>
          </div>
        </div>))}
      <p className="mut" style={{ fontSize: 13 }}>Also: a phone number you mark Trusted on an order page is never flagged, and one marked Always flag is always Risky.</p>
      <div className="field" style={{ maxWidth: 260 }}><label>Remember a PIN&apos;s COD answer (hours)</label><input className="in" type="number" min="1" max="168" value={c.codCacheHours} onChange={(e) => setC({ ...c, codCacheHours: e.target.value })} /></div>
      <p className="mut" style={{ fontSize: 12.5 }}>Cash on delivery by PIN uses the lists &ldquo;COD off PINs&rdquo; and &ldquo;COD confirmed PINs&rdquo; in the Delivery settings above. A courier check (for example Shadowfax) is not connected yet.</p>
      <div className="bar-actions">
        <button className="abtn" disabled={pending} onClick={() => start(async () => { const r = await saveRiskSettings(c); setMsg(r.error ? { err: r.error } : { ok: "Risk rules saved" }); })}>{pending ? "Saving…" : "Save risk rules"}</button>
        {msg && <span style={{ fontSize: 13, color: msg.err ? "#ff9a9a" : "#7fe0a0" }}>{msg.err || msg.ok}</span>}
      </div>
      <h3>Address search status</h3>
      <p className="mut" style={{ fontSize: 12 }}>Runs the three Google calls once (suggestions, place details, location to address).</p>
      <button className="abtn sm ghost" disabled={tp} onClick={() => startT(async () => setSt(await testAddressSearch()))}>{tp ? "Testing…" : "Test now"}</button>
      {st?.error && <p style={{ color: "#ff9a9a" }}>{st.error}</p>}
      {st?.rows && <table className="kv" style={{ marginTop: 8 }}><tbody>{st.rows.map(([a, ok, t]) => <tr key={a}><td>{a}</td><td style={{ color: ok ? "#7fe0a0" : "#ff9a9a" }}>{ok ? "✓ " : "✗ "}{t}</td></tr>)}</tbody></table>}
    </div>
  );
}
