import { NextResponse } from "next/server";
import { RemoteError } from "@/lib/jarvis-remote/engine";
import { fail } from "@/lib/jarvis-remote/server/reply";
import { helperHome, helperPoll, type HelperReport } from "@/lib/jarvis-remote/server/service";

// ---------------------------------------------------------------------------
// The laptop helper's door (tools/jarvis-bridge/remote). The hub never calls
// the laptop; the laptop asks here. Session-exempt in middleware (exact path);
// the home's helper key is checked here and reaches that one home only.
// ---------------------------------------------------------------------------

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

export async function POST(req: Request) {
  try {
    const home = await helperHome((req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, ""));
    if (!home) throw new RemoteError("This laptop isn't linked any more. Press Connect this laptop again.", 401);
    const raw = await req.text();
    if (raw.length > 3_000_000) throw new RemoteError("Too much at once.", 413);
    const report = JSON.parse(raw || "{}") as HelperReport;
    return NextResponse.json({ ok: true, ...(await helperPoll(home, report)) });
  } catch (e) {
    return fail(e);
  }
}
