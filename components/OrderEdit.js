"use client";
import { useState } from "react";
import AddressFields from "@/components/AddressFields";
import { inr } from "@/lib/format";

// Lets the customer change an order that has not shipped yet. The server re-checks everything (price, stock, status) when they save.
export default function OrderEdit({ token, order, catalog, colors }) {
  const prod = (id) => catalog.find((p) => p.id === id);
  const slugOf = (p, name) => (p?.colors || []).find((s) => (colors.find((c) => c.slug === s)?.name || s) === name) || p?.colors?.[0] || "";
  const [items, setItems] = useState(order.items.map((i) => ({ ...i, color: slugOf(prod(i.id), i.color) })));
  const [f, setF] = useState({ pin: order.address.pin, area: order.address.area, line1: order.address.line1, line2: order.address.line2, city: order.address.city, state: order.address.state });
  const [geo, setGeo] = useState(null), [busy, setBusy] = useState(false), [msg, setMsg] = useState(null), [done, setDone] = useState(null), [add, setAdd] = useState("");
  const set = (n, k, v) => setItems((a) => a.map((x, i) => (i === n ? { ...x, [k]: v } : x)));
  const sizesOf = (it) => Object.entries(prod(it.id)?.sizes || {}).filter(([s, q]) => q > 0 || s === it.size).map(([s]) => s).sort((a, b) => a - b);
  const cname = (s) => colors.find((c) => c.slug === s)?.name || s;
  const addLine = () => { const p = prod(add); if (!p) return; const s = Object.entries(p.sizes).find(([, q]) => q > 0)?.[0]; if (!s) { setMsg({ err: `${p.name} is sold out.` }); return; } setItems((a) => [...a, { id: p.id, name: p.name, image: p.image, size: s, qty: 1, color: p.colors[0] || "" }]); setAdd(""); setMsg(null); };
  const save = async () => {
    setBusy(true); setMsg(null);
    const r = await fetch("/api/order/edit", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token, items: items.map((i) => ({ id: i.id, size: i.size, qty: i.qty, color: i.color })), address: { line1: f.line1, line2: f.line2, area: f.area, city: f.city, state: f.state, pin: f.pin } }) }).then((x) => x.json()).catch(() => ({ error: "Couldn't reach the store. Please try again." }));
    setBusy(false);
    if (r.ok) { setDone(r); setMsg(null); } else setMsg({ err: r.error || "Something went wrong." });
  };
  if (done) return <div className="order" style={{ marginTop: 20 }}><b>{done.unchanged ? "Nothing was changed." : "Your order is updated."}</b>{!done.unchanged && <><ul className="oe-ch">{done.changes.map((c, k) => <li key={k}>{c}</li>)}</ul><p>New total: <b>{inr(done.total)}</b>{done.extra_due > 0 && <> · extra {inr(done.extra_due)} to pay on delivery</>}{done.refund_due > 0 && <> · we will refund {inr(done.refund_due)} to you</>}</p></>}<p style={{ fontSize: 13, color: "var(--concrete)" }}>You can keep changing it until it ships.</p><button className="btn formbtn" onClick={() => location.reload()}>Done</button></div>;
  return (
    <section className="order oe" style={{ marginTop: 20 }}>
      <h2 style={{ marginTop: 0 }}>Change your order</h2>
      <p style={{ fontSize: 13, color: "var(--concrete)" }}>You can change size, colour, quantity, items or the address until we ship it. {order.cod ? "Extra items are paid in cash on delivery." : "This order is paid, so the total can go down but not up here."}</p>
      {items.map((it, n) => { const p = prod(it.id); return (
        <div className="oe-line" key={n}>
          {it.image ? <img src={it.image} alt="" width="56" height="56" /> : <i />}
          <div className="oe-main"><b>{it.name}</b>
            <div className="oe-sel">
              <label>Size<select value={it.size} onChange={(e) => set(n, "size", e.target.value)}>{sizesOf(it).map((s) => <option key={s} value={s}>UK {s}</option>)}</select></label>
              {(p?.colors || []).length > 1 && <label>Colour<select value={it.color} onChange={(e) => set(n, "color", e.target.value)}>{p.colors.map((s) => <option key={s} value={s}>{cname(s)}</option>)}</select></label>}
              <label>Qty<select value={it.qty} onChange={(e) => set(n, "qty", +e.target.value)}>{[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((q) => <option key={q}>{q}</option>)}</select></label>
            </div></div>
          <button type="button" className="oe-rm" disabled={items.length < 2} onClick={() => setItems((a) => a.filter((_, i) => i !== n))} aria-label={`Remove ${it.name}`}>Remove</button>
        </div>); })}
      <div className="oe-add"><select value={add} onChange={(e) => setAdd(e.target.value)} aria-label="Add another product"><option value="">Add another product…</option>{catalog.map((p) => <option key={p.id} value={p.id} disabled={!Object.values(p.sizes).some((q) => q > 0)}>{p.name} · {inr(p.price)}</option>)}</select><button type="button" className="abtn sm ghost" disabled={!add} onClick={addLine}>Add</button></div>
      <h3 style={{ margin: "22px 0 8px" }}>Delivery address</h3>
      <div className="addr"><AddressFields f={f} setF={setF} geo={geo} setGeo={setGeo} /></div>
      {msg?.err && <p className="msg-err" role="alert">{msg.err}</p>}
      <button className="btn formbtn" disabled={busy} onClick={save}>{busy ? "Saving…" : "Save changes"}</button>
    </section>
  );
}
