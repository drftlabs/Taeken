// SERVER ONLY. Shared by /api/checkout/create, /quote and /risk-quote so all three read the bag the same way:
// prices always come from the database, never from the browser.
import { shippingCfg, checkDiscount } from "./pricing.js";
export const clean = (v, n = 200) => String(v ?? "").trim().slice(0, n);

export async function prepare(sb, body, s) {
  const c = body.customer || {}, a = body.address || {};
  const customer = { name: clean(c.name, 120), email: clean(c.email).toLowerCase(), phone: clean(c.phone, 15).replace(/[^\d+]/g, "") };
  const address = { line1: clean(a.line1), line2: clean(a.line2), area: clean(a.area, 80), city: clean(a.city, 80), state: clean(a.state, 60), pin: clean(a.pin, 6) };
  const g = body.geo && typeof body.geo === "object" ? body.geo : null;
  const geo = g && Number(g.lat) > 6 && Number(g.lat) < 38 && Number(g.lng) > 67 && Number(g.lng) < 98
    ? { lat: +Number(g.lat).toFixed(6), lng: +Number(g.lng).toFixed(6), source: ["gps", "google"].includes(g.source) ? g.source : "typed", googlePin: /^\d{6}$/.test(g.gpin || "") ? g.gpin : "", googleState: clean(g.gstate, 60) } : null;
  const fail = (error, status = 400, extra = {}) => ({ fail: { error, status, ...extra } });
  const reqItems = Array.isArray(body.items) ? body.items.slice(0, 30) : [];
  if (!reqItems.length) return fail("Your bag is empty.");
  const cfg = shippingCfg(s), method = body.method === "cod" ? "cod" : "online";

  const ids = [...new Set(reqItems.map((i) => i.id))];
  const { data: prods } = await sb.from("products").select("id,name,price,images,sizes,active,colors").in("id", ids);
  const byId = Object.fromEntries((prods || []).map((p) => [p.id, p]));
  const { data: cl } = await sb.from("colors").select("slug,name");
  const cname = Object.fromEntries((cl || []).map((x) => [x.slug, x.name]));
  const items = [];
  for (const it of reqItems) {
    const p = byId[it.id]; const qty = Math.max(1, Math.min(10, parseInt(it.qty) || 1)); const size = String(it.size);
    if (!p || !p.active) return fail("An item in your bag is no longer available.", 409);
    if ((Number(p.sizes?.[size]) || 0) < qty) return fail(`${p.name} (UK ${size}) is out of stock or has fewer pairs left than you asked for.`, 409);
    const col = p.colors?.includes(it.color) ? it.color : p.colors?.[0] || "";
    items.push({ id: p.id, name: p.name, size, qty, price: p.price, image: p.images?.[0] || "", color: cname[col] || col });
  }
  const subtotal = items.reduce((t, i) => t + i.price * i.qty, 0);
  let rule = null; const code = clean(body.code, 30).toUpperCase().replace(/[^A-Z0-9_-]/g, "");
  if (code) {
    const { data: d } = await sb.from("discounts").select("*").eq("code", code).maybeSingle();
    const chk = checkDiscount(d, subtotal);
    if (!chk.ok) return fail(chk.error);
    rule = chk.rule;
  }
  return { customer, address, geo, items, subtotal, rule, cfg, method, vid: clean(body.vid, 60), googleDown: body.googleDown === true };
}
