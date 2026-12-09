// COD answer for a PIN. Order of checks: admin COD-off list -> admin allowed list -> courier answer (cached) -> no answer.
// Returns { available: true|false|null|undefined, source }. undefined = nothing is configured to answer (rule 12 then stays quiet).
import { parsePins } from "./addressCheck.js";

export function codPinAnswer(pin, { codOff = "", codOn = "", cached = null, courierConfigured = false } = {}) {
  if (parsePins(codOff).has(pin)) return { available: false, source: "admin_off" };
  if (parsePins(codOn).has(pin)) return { available: true, source: "admin_on" };
  if (cached && typeof cached.available === "boolean") return { available: cached.available, source: "courier" };
  if (courierConfigured || parsePins(codOn).size > 0) return { available: null, source: "none" };
  return { available: undefined, source: "unchecked" };
}
