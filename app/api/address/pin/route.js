import { NextResponse } from "next/server";
import { getPin } from "@/lib/pinData";
import { limited } from "@/lib/rateLimit";
import { googleOn } from "@/lib/google";
export const dynamic = "force-dynamic";
const NO = { headers: { "Cache-Control": "no-store" } };
// PIN -> city, state, areas. The list stays on the server; the browser only ever receives the one PIN it asked for.
export async function GET(req) {
  if (limited(req, "pin", 90)) return NextResponse.json({ error: "slow" }, { status: 429, ...NO });
  const sp = new URL(req.url).searchParams;
  if (sp.get("status")) return NextResponse.json({ google: googleOn() }, NO);   // lets the form know whether to show the location button
  const pin = sp.get("pin") || "";
  const r = getPin(pin);
  return r ? NextResponse.json({ pin, city: r.city, state: r.state, areas: r.areas }, NO) : NextResponse.json({ error: "unknown" }, { status: 404, ...NO });
}
