import { NextResponse } from "next/server";
import { getPod, isBilling, stopPod } from "@/lib/realtime-agent/pod";
import { pageGone, readSession, writeSession } from "@/lib/realtime-agent/podState";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// GET /api/realtime-agent/pod/tick — the once-a-minute check (vercel.json crons).
//
// The third way the RunPod agent stops (the page and the pod itself are the
// first two): if a start is in play and its page hasn't said it is still there
// for 90 seconds — or, while he is still setting up and the page is only
// waiting, a few minutes — stop the pod. It can only ever STOP the agent's own pod, and
// only when nobody is there, so it needs no login (session-exempt in the
// middleware) — the worst a stranger calling it can do is what it does anyway.
// With nothing in play it doesn't even ask RunPod.

export async function GET() {
  const now = Date.now();
  const s = await readSession();
  if (!s.active) return NextResponse.json({ ok: true, active: false });
  try {
    if (pageGone(s, now)) {
      await writeSession({ ...s, active: false, bootKey: "", ready: false });
      const pod = await stopPod();
      return NextResponse.json({ ok: true, stopped: true, status: pod?.status ?? null });
    }
    // Stopped some other way (the pod's own idle stop, RunPod's console): stop watching.
    const pod = await getPod();
    if (!pod || !isBilling(pod.status)) await writeSession({ ...s, active: false, bootKey: "", ready: false });
    return NextResponse.json({ ok: true, active: !!pod && isBilling(pod.status) });
  } catch {
    return NextResponse.json({ ok: false }, { status: 502 });
  }
}
