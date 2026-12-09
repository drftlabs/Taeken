const cache = new Map();
// Looks up an Indian pin code through OUR server (the PIN list never ships to the browser). Returns { city, state, areas[] } or null. Never throws.
export async function lookupPin(pin) {
  if (!/^\d{6}$/.test(pin)) return null;
  if (cache.has(pin)) return cache.get(pin);
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 6000);
  try {
    const r = await fetch(`/api/address/pin?pin=${pin}`, { signal: ctl.signal, cache: "no-store" });
    if (r.status === 404) { cache.set(pin, null); return null; }
    if (!r.ok) return null;
    const d = await r.json(); const out = { city: d.city, state: d.state, areas: d.areas || [] };
    cache.set(pin, out); return out;
  } catch { return null; } finally { clearTimeout(t); }
}
