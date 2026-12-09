import { NextResponse } from "next/server";
import { autocomplete, okToken } from "@/lib/google";
import { limited } from "@/lib/rateLimit";
export const dynamic = "force-dynamic";
const NO = { headers: { "Cache-Control": "no-store" } };
export async function POST(req) {
  if (limited(req, "suggest", 60)) return NextResponse.json({ suggestions: [] }, { status: 429, ...NO });
  let b = {}; try { b = await req.json(); } catch {}
  const q = String(b.q || "").trim();
  if (q.length < 3 || !okToken(b.token)) return NextResponse.json({ suggestions: [] }, NO);
  const s = await autocomplete(q, b.token);
  return NextResponse.json({ suggestions: s || [], off: s === null }, NO);
}
