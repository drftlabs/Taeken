// SERVER ONLY. The PIN list (data/pins.json, built from India Post data by scripts/build-pins.mjs). Never import this from a client component.
import fs from "node:fs";
import path from "node:path";

let DB = null;
function load() {
  if (DB) return DB;
  try { DB = JSON.parse(fs.readFileSync(path.join(process.cwd(), "data", "pins.json"), "utf8")); } catch { DB = {}; }
  return DB;
}
export function distKm(a, b, c, d) {
  const R = 6371, t = Math.PI / 180, x = (c - a) * t, y = (d - b) * t;
  const h = Math.sin(x / 2) ** 2 + Math.cos(a * t) * Math.cos(c * t) * Math.sin(y / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
/** { pin, city, state, areas[], lat, lng, spreadKm } or null when the PIN is not in the list. */
export function getPin(pin) {
  const r = /^\d{6}$/.test(String(pin)) ? load()[pin] : null;
  return r ? { pin, city: r[0], state: r[1], areas: r[2], lat: r[3], lng: r[4], spreadKm: r[5] || 0 } : null;
}
/** Nearest PIN to a coordinate (used only when Google returns no PIN). Null if nothing within maxKm. */
export function nearestPin(lat, lng, maxKm = 12) {
  let best = null, bd = maxKm;
  for (const [pin, r] of Object.entries(load())) {
    if (r[3] == null || Math.abs(r[3] - lat) > 0.2 || Math.abs(r[4] - lng) > 0.2) continue;
    const d = distKm(lat, lng, r[3], r[4]); if (d < bd) { bd = d; best = pin; }
  }
  return best;
}
export function pinCount() { return Object.keys(load()).length; }
