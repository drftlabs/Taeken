import test from "node:test"; import assert from "node:assert/strict";
process.env.RISK_IP_SALT = "test-salt-123456"; process.env.GOOGLE_MAPS_API_KEY = "x";
const { assess, ipHash, riskColumns, last10 } = await import("../lib/riskServer.js");
// minimal chainable fake of the Supabase query builder
function fake(tables) {
  return { from(name) {
    const rows = tables[name] ?? []; let single = false;
    const api = new Proxy({}, { get(_, k) {
      if (k === "then") return (res) => res({ data: single ? (rows[0] ?? null) : rows, error: null });
      if (k === "maybeSingle") return () => { single = true; return api; };
      return () => api; } });
    return api;
  } };
}
const base = { req: { headers: new Headers({ "x-forwarded-for": "1.2.3.4" }) }, customer: { phone: "+919876543210", email: "a@b.in" }, address: { line1: "12B", line2: "Near City Mall", area: "Connaught Place", pin: "110001" }, geo: { lat: 28.632, lng: 77.217, source: "gps" }, items: [{ id: "p1", size: "8", qty: 1 }], total: 2000, method: "cod", s: {}, vid: "v1" };
test("ip hash is salted, stable, and absent without a salt", () => { const a = ipHash("1.2.3.4"); assert.match(a, /^[0-9a-f]{40}$/); assert.equal(a, ipHash("1.2.3.4")); assert.notEqual(a, ipHash("1.2.3.5")); delete process.env.RISK_IP_SALT; assert.equal(ipHash("1.2.3.4"), null); process.env.RISK_IP_SALT = "test-salt-123456"; });
test("clean order: not risky, no token", async () => { const a = await assess(fake({}), base); assert.equal(a.res.risky, false); assert.equal(a.res.tokenRequired, false); });
test("high value COD asks a token and the row has no raw ip", async () => {
  const a = await assess(fake({}), { ...base, total: 6000 }); assert.equal(a.res.tokenRequired, true);
  const row = riskColumns(a, { tokenRequired: true, advance: 99 }); assert.equal(row.token_amount, 99); assert.ok(!JSON.stringify(row).includes("1.2.3.4"));
});
test("a trusted phone skips the rules", async () => { const a = await assess(fake({ phone_marks: [{ mark: "trusted" }] }), { ...base, total: 6000 }); assert.equal(a.res.risky, false); assert.equal(a.res.tokenRequired, false); });
test("last order RTO flags risky", async () => { const a = await assess(fake({ orders: [{ status: "delivered", delivery_outcome: "rto", created_at: new Date().toISOString() }] }), base); assert.ok(a.res.hits.some((h) => h.id === "last_undelivered")); });
test("last10", () => assert.equal(last10("+91 98765-43210"), "9876543210"));
