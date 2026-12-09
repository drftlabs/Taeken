import { NextResponse } from "next/server";
import { placeDetails, okToken } from "@/lib/google";
import { shapePlace } from "@/lib/addressApi";
import { limited } from "@/lib/rateLimit";
export const dynamic = "force-dynamic";
const NO = { headers: { "Cache-Control": "no-store" } };
export async function POST(req) {
  if (limited(req, "place", 30)) return NextResponse.json({ error: "slow" }, { status: 429, ...NO });
  let b = {}; try { b = await req.json(); } catch {}
  if (!okToken(b.token)) return NextResponse.json({ error: "bad" }, { status: 400, ...NO });
  const r = shapePlace(await placeDetails(String(b.id || ""), b.token), "google");
  return r ? NextResponse.json(r, NO) : NextResponse.json({ error: "none" }, { status: 404, ...NO });
}
