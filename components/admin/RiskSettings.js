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
      <p className="mut" style={{ fontSize: 13 }}>Staff-only. Customers never see these rules or why a token is asked. <b>Mark risky</b> puts the order in the “call to check” list. <b>Ask token</b> asks a cash-on-delivery customer to pay a small advance online (deducted from the total).</p>
      <div className="af">
        <div className="field"><label>Mode</label><select className="in" value={c.mode} onChange={(e) => setC({ ...c, mode: e.target.value })}><option value="on">On: mark risky and ask tokens</option><option value="record">Record only: mark risky, never ask a token</option><option value="off">Off: do nothing</option></select></div>
        <div className="field"><label>Token amount (Rs)</label><input className="in" type="number" min="1" value={c.tokenAmount} onChange={(e) => setC({ ...c, tokenAmount: e.target.value })} /></div>
      </div>
      <div className="tblwrap"><table className="tbl"><thead><tr><th>#</th><th>Rule</th><th>Limit</th><th>Mark risky</th><th>Ask token</th></tr></thead><tbody>
        {RULES.map((r) => <tr key={r.id}><td>{r.n}</td><td>{r.label}</td>
          <td>{r.limit ? <><input className="in" style={{ width: 90 }} type="number" min="1" value={c.rules[r.id].limit} onChange={(e) => rule(r.id, { limit: e.target.value })} /> <span className="mut">{r.unit}</span></> : <span className="mut">-</span>}</td>
          <td><input type="checkbox" checked={!!c.rules[r.id].risky} onChange={(e) => rule(r.id, { risky: e.target.checked })} /></td>
          <td><input type="checkbox" checked={!!c.rules[r.id].token} onChange={(e) => rule(r.id, { token: e.target.checked })} /></td></tr>)}
      </tbody></table></div>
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
