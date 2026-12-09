export const inr = (n) => "₹" + Number(n || 0).toLocaleString("en-IN");
export const slugify = (s) => String(s || "").toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
export const dateFmt = (d) => d ? new Date(d).toLocaleString("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" }) : "";
export const dayFmt = (d) => d ? new Date(d).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric", timeZone: "Asia/Kolkata" }) : "";

export const STATUS = {
  pending_payment: "Awaiting payment", paid: "Paid", processing: "Processing", shipped: "Shipped", out_for_delivery: "Out for delivery",
  delivered: "Delivered", cancelled: "Cancelled", refunded: "Refunded", rto: "Returned to origin", refused: "Refused",
};
export const STEPS = ["paid", "processing", "shipped", "delivered"];

export const STATES = ["Andaman and Nicobar Islands","Andhra Pradesh","Arunachal Pradesh","Assam","Bihar","Chandigarh","Chhattisgarh","Dadra and Nagar Haveli and Daman and Diu","Delhi","Goa","Gujarat","Haryana","Himachal Pradesh","Jammu and Kashmir","Jharkhand","Karnataka","Kerala","Ladakh","Lakshadweep","Madhya Pradesh","Maharashtra","Manipur","Meghalaya","Mizoram","Nagaland","Odisha","Puducherry","Punjab","Rajasthan","Sikkim","Tamil Nadu","Telangana","Tripura","Uttar Pradesh","Uttarakhand","West Bengal"];

export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "https://www.taeken.in").replace(/\/$/, "");

// Map the state names returned by the pin-code service onto our dropdown values.
export function matchState(name) {
  const n = String(name || "").toLowerCase().replace(/&/g, "and").replace(/\s+/g, " ").trim();
  const alias = { orissa: "odisha", pondicherry: "puducherry", uttaranchal: "uttarakhand", "dadra and nagar haveli": "dadra and nagar haveli and daman and diu", "daman and diu": "dadra and nagar haveli and daman and diu", "andaman and nicobar": "andaman and nicobar islands", "jammu and kashmir": "jammu and kashmir", "nct of delhi": "delhi" };
  const want = alias[n] || n;
  return STATES.find((x) => x.toLowerCase() === want) || "";
}

// ---- restored helpers (re-created after an upload overwrote this file) ----
const KANJI = ["闘", "走", "速", "高", "魂", "形", "物", "街", "語", "低", "厚", "古"];   // only glyphs included in the site font subset
const hash = (s) => { let h = 0; for (const c of String(s || "")) h = (h * 31 + c.codePointAt(0)) >>> 0; return h; };
/** One decorative kanji for a product (stable for the same slug). */
export const kanjiFor = (slug) => KANJI[hash(slug) % KANJI.length];
/** Two different kanji for the product page background. */
export const kanjiPair = (slug) => { const h = hash(slug); const a = h % KANJI.length; return [KANJI[a], KANJI[(a + 1 + ((h >>> 4) % (KANJI.length - 1))) % KANJI.length]]; };
/** "Sizes" setting ("6,7,8,...") -> clean list of size labels, numbers first in order. */
export function mergeSizes(v) {
  const list = (Array.isArray(v) ? v : String(v || "").split(",")).map((x) => String(x).trim()).filter(Boolean);
  const uniq = [...new Set(list)];
  return uniq.sort((a, b) => (isNaN(a) || isNaN(b) ? (isNaN(a) ? 1 : -1) || 0 : Number(a) - Number(b)));
}
/** Delivery window text from today, e.g. "14 Dec to 16 Dec". */
export function etaRange(min = 3, max = 4) {
  const f = (n) => new Date(Date.now() + Number(n) * 86400000).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" });
  const a = f(min), b = f(Math.max(Number(min), Number(max)));
  return a === b ? a : `${a} to ${b}`;
}
