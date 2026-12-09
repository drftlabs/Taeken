// SERVER ONLY. Google Places (New) + Geocoding. Every call returns null on any problem so checkout keeps working without Google.
import { matchState } from "./format.js";
const KEY = () => process.env.GOOGLE_MAPS_API_KEY || "";
// base URLs can be overridden (GOOGLE_PLACES_BASE / GOOGLE_GEOCODE_BASE) only to point tests at a stand-in server
const PLACES = () => (process.env.GOOGLE_PLACES_BASE || "https://places.googleapis.com").replace(/\/$/, "");
const GEOCODE = () => (process.env.GOOGLE_GEOCODE_BASE || "https://maps.googleapis.com").replace(/\/$/, "");
export const googleOn = () => !!KEY();
export const okToken = (t) => typeof t === "string" && /^[A-Za-z0-9_-]{8,36}$/.test(t);

async function call(url, init, ms = 4500) {
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), ms);
  try { const r = await fetch(url, { ...init, signal: ctl.signal, cache: "no-store" }); if (!r.ok) return null; return await r.json(); } catch { return null; } finally { clearTimeout(t); }
}
/** components -> { area, pin, city, state } */
export function parseComponents(comps = []) {
  const get = (...types) => { for (const t of types) { const c = comps.find((x) => x.types?.includes(t)); if (c) return c.longText || c.long_name || ""; } return ""; };
  return {
    area: get("sublocality_level_1", "sublocality", "sublocality_level_2", "neighborhood", "route"),
    pin: String(get("postal_code")).replace(/\D/g, "").slice(0, 6),
    city: get("locality", "administrative_area_level_3", "administrative_area_level_2"),
    state: matchState(get("administrative_area_level_1")),
  };
}
/** Places Autocomplete (New), India only. One session token per address entry. */
export async function autocomplete(input, token) {
  if (!googleOn()) return null;
  const d = await call(`${PLACES()}/v1/places:autocomplete`, {
    method: "POST", headers: { "Content-Type": "application/json", "X-Goog-Api-Key": KEY() },
    body: JSON.stringify({ input: String(input).slice(0, 120), includedRegionCodes: ["in"], languageCode: "en", sessionToken: token }),
  });
  if (!d) return null;
  return (d.suggestions || []).filter((s) => s.placePrediction).slice(0, 5).map((s) => {
    const p = s.placePrediction;
    return { id: p.placeId, main: p.structuredFormat?.mainText?.text || p.text?.text || "", secondary: p.structuredFormat?.secondaryText?.text || "" };
  });
}
/** Place Details (New): only address components, location and formatted address (Essentials fields; nothing from a pricier tier). */
export async function placeDetails(placeId, token) {
  if (!googleOn() || !/^[A-Za-z0-9_-]{10,200}$/.test(placeId || "")) return null;
  const d = await call(`${PLACES()}/v1/places/${encodeURIComponent(placeId)}?sessionToken=${encodeURIComponent(token)}`, {
    headers: { "X-Goog-Api-Key": KEY(), "X-Goog-FieldMask": "addressComponents,location,formattedAddress" },
  });
  if (!d?.location) return null;
  return { ...parseComponents(d.addressComponents), lat: d.location.latitude, lng: d.location.longitude, formatted: d.formattedAddress || "" };
}
/** Geocoding API reverse lookup (GPS -> address). */
export async function reverseGeocode(lat, lng) {
  if (!googleOn()) return null;
  const d = await call(`${GEOCODE()}/maps/api/geocode/json?latlng=${lat},${lng}&language=en&region=in&key=${encodeURIComponent(KEY())}`, {});
  if (!d || d.status !== "OK" || !d.results?.length) return null;
  // merge components from the best results so a missing PIN on result[0] can come from the next one
  const merged = {}; for (const r of d.results.slice(0, 4)) { const p = parseComponents(r.address_components); for (const k of Object.keys(p)) if (!merged[k] && p[k]) merged[k] = p[k]; }
  return { area: "", pin: "", city: "", state: "", ...merged, lat, lng, formatted: d.results[0].formatted_address || "" };
}
