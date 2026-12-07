import { NextResponse } from "next/server";

import { canStart, leftMinutes, leftSeconds, minutesLine, usedSeconds } from "@/lib/realtime-agent/minutes";
import { readMinutes, recordSeconds, viewerUid } from "@/lib/realtime-agent/server/minutesStore";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// GET  /api/realtime-agent/anam/minutes  — what is left of the month
// POST /api/realtime-agent/anam/minutes  — { seconds } a finished session used
//
// POST also arrives as a `sendBeacon` when the page is closed mid-session, so
// it must work from a beacon's body: text, no custom headers, no reply read.
//
// Access: none of its own, on purpose. `routeAccess` in lib/hubAccess.ts
// defaults every unlisted path to "owner" and the middleware runs on /api.

const noStore = { headers: { "Cache-Control": "no-store" } };

/** A session cannot be longer than the plan allows, so neither can a claim about one. */
const MOST = 60 * 60;

function view(doc: Parameters<typeof leftMinutes>[0]) {
  return {
    left: leftMinutes(doc),
    leftSeconds: leftSeconds(doc),
    used: usedSeconds(doc),
    line: minutesLine(doc),
    out: !canStart(doc),
  };
}

export async function GET() {
  return NextResponse.json(view(await readMinutes(await viewerUid())), noStore);
}

export async function POST(request: Request) {
  const raw = await request.text().catch(() => "");
  let seconds = 0;
  try {
    const body = JSON.parse(raw) as { seconds?: unknown };
    if (typeof body.seconds === "number" && Number.isFinite(body.seconds)) seconds = body.seconds;
  } catch {
    // A beacon that arrives unparseable costs the count one session, not the page.
    return NextResponse.json(view(await readMinutes(await viewerUid())), noStore);
  }
  const clamped = Math.min(Math.max(0, Math.round(seconds)), MOST);
  return NextResponse.json(view(await recordSeconds(await viewerUid(), clamped)), noStore);
}
