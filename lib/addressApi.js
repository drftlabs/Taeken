// SERVER ONLY. Shapes a Google result into what the form needs: PIN from Google or from the coordinates, city/state from the PIN list.
import { getPin, nearestPin } from "./pinData.js";
export function shapePlace(r, source) {
  if (!r) return null;
  const gpin = /^\d{6}$/.test(r.pin) ? r.pin : "";
  let pin = gpin, guess = false;
  if (!pin) { pin = nearestPin(r.lat, r.lng) || ""; guess = !!pin; }
  const info = pin ? getPin(pin) : null;
  return {
    source, lat: r.lat, lng: r.lng, area: r.area || "", pin: info ? pin : gpin, gpin, guess,
    city: info?.city || r.city || "", state: info?.state || r.state || "", formatted: r.formatted || "", areas: info?.areas || [],
  };
}
