import { NextResponse } from "next/server";

import { addRun, readRuns, viewerUid } from "@/lib/realtime-agent/server/geminiUsage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// GET  /api/realtime-agent/gemini/usage — past sessions and what they cost
// POST /api/realtime-agent/gemini/usage — { seconds, cost, custom } one that ended
//
// POST also arrives as a `sendBeacon` when the page closes mid-session, so it
// reads a plain-text body and needs no custom headers.
//
// Access: none of its own — `routeAccess` defaults unlisted /api paths to "owner".

const noStore = { headers: { "Cache-Control": "no-store" } };

/** A session cannot outlive Google's own ten-minute cap by much, nor cost this. */
const MOST_SECONDS = 60 * 60;
const MOST_COST = 100;

export async function GET() {
  return NextResponse.json({ runs: await readRuns(await viewerUid()) }, noStore);
}

export async function POST(request: Request) {
  const raw = await request.text().catch(() => "");
  let seconds = 0;
  let cost = 0;
  let custom = false;
  try {
    const body = JSON.parse(raw) as { seconds?: unknown; cost?: unknown; custom?: unknown };
    if (typeof body.seconds === "number" && Number.isFinite(body.seconds)) seconds = body.seconds;
    if (typeof body.cost === "number" && Number.isFinite(body.cost)) cost = body.cost;
    custom = body.custom === true;
  } catch {
    return NextResponse.json({ runs: await readRuns(await viewerUid()) }, noStore);
  }
  if (seconds <= 0) return NextResponse.json({ runs: await readRuns(await viewerUid()) }, noStore);
  const run = {
    at: Date.now(),
    seconds: Math.min(Math.max(0, Math.round(seconds)), MOST_SECONDS),
    cost: Math.min(Math.max(0, cost), MOST_COST),
    custom,
  };
  return NextResponse.json({ runs: await addRun(await viewerUid(), run) }, noStore);
}
