import { NextResponse } from "next/server";
import { reverseGeocode } from "@/lib/google";
import { shapePlace } from "@/lib/addressApi";
import { limited } from "@/lib/rateLimit";
export const dynamic = "force-dynamic";
const NO = { headers: { "Cache-Control": "no-store" } };
export async function POST(req) {
  if (limited(req, "geo", 12)) return NextResponse.json({ error: "slow" }, { status: 429, ...NO });
  let b = {}; try { b = await req.json(); } catch {}
  const lat = Number(b.lat), lng = Number(b.lng);
  if (!(lat > 6 && lat < 38 && lng > 67 && lng < 98)) return NextResponse.json({ error: "outside" }, { status: 400, ...NO });
  const r = shapePlace(await reverseGeocode(+lat.toFixed(6), +lng.toFixed(6)), "gps");
  return r ? NextResponse.json(r, NO) : NextResponse.json({ error: "none" }, { status: 404, ...NO });
}
