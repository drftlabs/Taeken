// Builds data/pins.json (server-only PIN list) from the India Post post-office directory.
//   npm i --no-save india-pincode        (MIT-licensed repackaging of India Post / data.gov.in data)
//   node scripts/build-pins.mjs [path/to/pincodes.json.gz]
// Output per PIN: [city, state, [areas...], lat, lng, spreadKm]
import fs from "node:fs"; import zlib from "node:zlib";
import { STATES } from "../lib/format.js";
const src = process.argv[2] || "node_modules/india-pincode/data/pincodes.json.gz";
const rows = JSON.parse(zlib.gunzipSync(fs.readFileSync(src)).toString());
const norm = (s) => String(s || "").toLowerCase().replace(/&/g, "and").replace(/\s+/g, " ").trim();
const SM = Object.fromEntries(STATES.map((s) => [norm(s), s]));
SM["jammu and kashmir"] = SM["jammu and kashmir"] || "Jammu and Kashmir";
const stateOf = (r) => SM[norm(r.s)] || SM[norm(String(r.c || "").replace(/ circle$/i, ""))] || "";
const title = (s) => String(s || "").toLowerCase().replace(/\b[a-z]/g, (m) => m.toUpperCase()).replace(/\s+/g, " ").trim();
const cleanName = (s) => title(String(s || "").replace(/\s+(S\.?O\.?|B\.?O\.?|H\.?O\.?)(?=\s|$)/gi, " ").replace(/\b(B\.?O\.?|S\.?O\.?|H\.?O\.?|G\.?P\.?O\.?|P\.?O\.?)\s*$/i, "").replace(/\s*\(.*?\)\s*/g, " ").replace(/[.\s]+$/g, ""));
const km = (a, b, c, d) => { const R = 6371, t = Math.PI / 180, x = (c - a) * t, y = (d - b) * t; const h = Math.sin(x / 2) ** 2 + Math.cos(a * t) * Math.cos(c * t) * Math.sin(y / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(h)); };
const med = (a) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
const by = {}; for (const r of rows) if (/^\d{6}$/.test(r.p)) (by[r.p] ||= []).push(r);
const out = {}; let noState = 0;
for (const [pin, rs] of Object.entries(by)) {
  const st = rs.map(stateOf).filter(Boolean); const state = st.sort((a, b) => st.filter((x) => x === b).length - st.filter((x) => x === a).length)[0] || ""; if (!state) { noState++; continue; }
  const cities = rs.map((r) => title(r.i)).filter(Boolean); const city = cities.sort((a, b) => cities.filter((x) => x === b).length - cities.filter((x) => x === a).length)[0] || "";
  const areas = [...new Set(rs.map((r) => cleanName(r.o)).filter((x) => x.length > 1))].sort().slice(0, 40);
  const g = rs.filter((r) => Number.isFinite(r.a) && Number.isFinite(r.n) && r.a > 6 && r.a < 38 && r.n > 67 && r.n < 98);
  let lat = null, lng = null, spread = 0;
  if (g.length) { lat = +med(g.map((r) => r.a)).toFixed(4); lng = +med(g.map((r) => r.n)).toFixed(4); const ds = g.map((r) => km(lat, lng, r.a, r.n)).sort((x, y) => x - y); spread = Math.min(25, Math.round(ds[Math.min(ds.length - 1, Math.floor(ds.length * 0.9))])); }
  out[pin] = [city, state, areas, lat, lng, spread];
}
fs.writeFileSync("data/pins.json", JSON.stringify(out));
console.log("PINs:", Object.keys(out).length, "skipped (no state):", noState, "bytes:", fs.statSync("data/pins.json").size);
