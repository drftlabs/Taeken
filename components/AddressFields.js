"use client";
import { useEffect, useRef, useState } from "react";
import { lookupPin } from "@/lib/pin";

const token = () => (typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : "t" + Math.random().toString(36).slice(2) + Date.now().toString(36)).slice(0, 36);
const post = (url, body) => fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
const Err = ({ m }) => (m ? <p className="hint bad" role="alert">{m}</p> : null);

/**
 * Order: House / flat no. (+ compact location button) → Landmark → Area (Google suggestions) → PIN.
 * City and state are NOT shown: they are filled from the server PIN list and saved in the form state.
 * Works with no Google key: typing + the PIN list only.
 * f / setF = form state; geo / setGeo = the pinned location + where it came from ("gps" | "google"); errs = one message per field.
 * onGoogleDown(true) tells the form Google did not answer, so the "typed address" rule is skipped for this order.
 */
export default function AddressFields({ f, setF, geo, setGeo, errs = {}, onGoogleDown }) {
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const house = useRef(null), sess = useRef(token()), lastPin = useRef(""), picking = useRef(false), picked = useRef("");
  const [pinMsg, setPinMsg] = useState(""), [sug, setSug] = useState([]), [open, setOpen] = useState(false), [hi, setHi] = useState(-1), [typing, setTyping] = useState(false);
  const [locBusy, setLocBusy] = useState(false), [locErr, setLocErr] = useState(""), [canLoc, setCanLoc] = useState(false);

  // show the location button only when the browser can locate AND the server has a Google key
  useEffect(() => {
    if (typeof navigator === "undefined" || !navigator.geolocation) return;
    fetch("/api/address/pin?status=1", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then((d) => setCanLoc(!!d?.google)).catch(() => {});
  }, []);

  // PIN -> city, state (hidden fields). Editing the PIN refills them.
  useEffect(() => {
    if (f.pin.length !== 6) { setPinMsg(""); lastPin.current = ""; return; }
    if (f.pin === lastPin.current) return;
    lastPin.current = f.pin; setPinMsg("Looking up PIN code…");
    lookupPin(f.pin).then((r) => {
      if (f.pin !== lastPin.current) return;
      if (!r) { setPinMsg(""); setF((x) => ({ ...x, city: "", state: "" })); return; }
      setPinMsg(`✓ ${r.city}${r.state ? ", " + r.state : ""}`);
      setF((x) => ({ ...x, city: r.city || "", state: r.state || "" }));
    });
  }, [f.pin]); // eslint-disable-line

  // Area suggestions: after 2 letters + a 250 ms pause; only while the customer is typing in the field
  useEffect(() => {
    if (picking.current) { picking.current = false; return; }
    const q = f.area.trim();
    if (!typing || q.length < 2) { setSug([]); return; }
    const t = setTimeout(async () => {
      const d = await post("/api/address/suggest", { q, token: sess.current });
      if (!d || d.off) { onGoogleDown?.(true); setSug([]); return; }
      onGoogleDown?.(false);
      setSug((d.suggestions || []).slice(0, 5)); setOpen(true); setHi(-1);
    }, 250);
    return () => clearTimeout(t);
  }, [f.area, typing]); // eslint-disable-line

  // typing in Area after a Google / GPS pick makes the address "typed" again
  function onArea(e) {
    const v = e.target.value; setTyping(true);
    if (geo && v !== picked.current) setGeo(null);
    setF((x) => ({ ...x, area: v }));
  }
  function applyPlace(d, source) {
    picking.current = true; lastPin.current = d.pin || ""; picked.current = d.area || f.area; setTyping(false);
    setF((x) => ({ ...x, area: d.area || x.area, pin: d.pin || x.pin, city: d.city || x.city, state: d.state || x.state }));
    setPinMsg(d.pin ? `✓ ${d.city}${d.state ? ", " + d.state : ""}` : "");
    setGeo({ lat: d.lat, lng: d.lng, source, gpin: d.gpin || "", gstate: d.state || "" });
  }
  async function pick(s) {
    setOpen(false); setSug([]);
    const d = await post("/api/address/place", { id: s.id, token: sess.current });
    sess.current = token(); // the session ended with the details call
    if (d) { applyPlace(d, "google"); onGoogleDown?.(false); setTimeout(() => house.current?.focus(), 0); } else onGoogleDown?.(true);
  }
  function onKey(e) {
    if (!open || !sug.length) return;
    if (e.key === "ArrowDown") { e.preventDefault(); setHi((i) => (i + 1) % sug.length); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setHi((i) => (i <= 0 ? sug.length - 1 : i - 1)); }
    else if (e.key === "Enter" && hi >= 0) { e.preventDefault(); pick(sug[hi]); }
    else if (e.key === "Escape") setOpen(false);
  }

  // GPS: keep listening until the reading is within 40 m or 9 seconds pass, then use the best reading. House and landmark stay empty.
  function useLocation() {
    if (!navigator.geolocation || locBusy) return;
    setLocBusy(true); setLocErr("");
    let best = null, done = false, wid = null, timer = null;
    const finish = async () => {
      if (done) return; done = true; clearTimeout(timer); if (wid != null) navigator.geolocation.clearWatch(wid);
      if (!best) { setLocBusy(false); setLocErr("We could not get your location. Please type your address."); return; }
      const d = await post("/api/address/geo", { lat: best.latitude, lng: best.longitude });
      setLocBusy(false);
      if (d) { applyPlace(d, "gps"); onGoogleDown?.(false); house.current?.focus(); } else { setLocErr("We could not get your location. Please type your address."); }
    };
    wid = navigator.geolocation.watchPosition((p) => {
      if (!best || p.coords.accuracy < best.accuracy) best = p.coords;
      if (p.coords.accuracy <= 40) finish();
    }, () => finish(), { enableHighAccuracy: true, maximumAge: 0, timeout: 9000 });
    timer = setTimeout(finish, 9000);
  }

  return (
    <div className="form addr">
      <div className="field">
        <label htmlFor="l1">House / flat no.</label>
        <div className="house-row">
          <input id="l1" ref={house} autoComplete="address-line1" placeholder="e.g. 12B, Tower 3" value={f.line1} onChange={set("line1")} aria-invalid={!!errs.line1} />
          {canLoc && <button type="button" className="loc-btn loc-sm" onClick={useLocation} disabled={locBusy} aria-label="Use current location"><svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M12 8a4 4 0 100 8 4 4 0 000-8zm8.9 3A9 9 0 0013 3.1V1h-2v2.1A9 9 0 003.1 11H1v2h2.1A9 9 0 0011 20.9V23h2v-2.1a9 9 0 007.9-7.9H23v-2h-2.1zM12 19a7 7 0 110-14 7 7 0 010 14z" fill="currentColor" /></svg><span>{locBusy ? "Finding…" : "Use current location"}</span></button>}
        </div>
        <Err m={errs.line1} />{locErr && <p className="hint bad" role="alert">{locErr}</p>}
      </div>
      <div className="field"><label htmlFor="l2">Landmark</label><input id="l2" autoComplete="off" placeholder="Near a shop, school or temple" value={f.line2} onChange={set("line2")} aria-invalid={!!errs.line2} /><Err m={errs.line2} /></div>
      <div className="field sugwrap">
        <label htmlFor="area">Area</label>
        <input id="area" autoComplete="off" placeholder="Area" value={f.area} onChange={onArea} onKeyDown={onKey} onBlur={() => setTimeout(() => { setOpen(false); setTyping(false); }, 150)} role="combobox" aria-expanded={open && sug.length > 0} aria-controls="area-sug" aria-invalid={!!errs.area} />
        {open && typing && sug.length > 0 && (
          <div className="sug" id="area-sug" role="listbox">
            {sug.map((s, i) => <button type="button" role="option" aria-selected={i === hi} className={i === hi ? "hi" : ""} key={s.id} onMouseDown={(e) => e.preventDefault()} onClick={() => pick(s)}><b>{s.main}</b><span>{s.secondary}</span></button>)}
            <p className="gp">Powered by Google</p>
          </div>
        )}
        <Err m={errs.area} />
      </div>
      <div className="field"><label htmlFor="pin">PIN code</label><input id="pin" inputMode="numeric" autoComplete="postal-code" maxLength={6} placeholder="6 digits" value={f.pin} onChange={(e) => setF((x) => ({ ...x, pin: e.target.value.replace(/\D/g, "").slice(0, 6) }))} aria-invalid={!!errs.pin} />
        {pinMsg && !errs.pin && <p className={"hint" + (pinMsg.startsWith("✓") ? " ok" : "")}>{pinMsg}</p>}<Err m={errs.pin} /></div>
    </div>
  );
}
