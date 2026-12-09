// Small per-instance limiter (resets on cold start; it is a courtesy guard, the Google daily quota cap is the real limit).
const hits = new Map();
export function limited(req, name, max = 40, windowMs = 60000) {
  const ip = (req.headers.get("x-forwarded-for") || req.headers.get("x-real-ip") || "ip").split(",")[0].trim();
  const k = name + ":" + ip, now = Date.now();
  const arr = (hits.get(k) || []).filter((t) => now - t < windowMs);
  arr.push(now); hits.set(k, arr);
  if (hits.size > 5000) for (const [kk, v] of hits) if (!v.some((t) => now - t < windowMs)) hits.delete(kk);
  return arr.length > max;
}
