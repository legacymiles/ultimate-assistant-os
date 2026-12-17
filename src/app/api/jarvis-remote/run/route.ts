import { NextResponse } from "next/server";
import { RemoteError, canControl } from "@/lib/jarvis-remote/engine";
import { fail } from "@/lib/jarvis-remote/server/reply";
import { runSteps, say, sceneById, tileOwner } from "@/lib/jarvis-remote/server/service";

// ---------------------------------------------------------------------------
// Home-screen tiles: an iPhone Shortcut (no session) opens
//   /api/jarvis-remote/run?k=<key>&d=<device>&a=toggle
//   /api/jarvis-remote/run?k=<key>&s=<scene>
//   /api/jarvis-remote/run?k=<key>&say=turn off the lights
// The key belongs to one person, and can only switch what that person can.
// Session-exempt in middleware (exact path); the key is checked here.
// ---------------------------------------------------------------------------

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

export async function GET(req: Request) {
  try {
    const q = new URL(req.url).searchParams;
    const who = await tileOwner(q.get("k") ?? "");
    if (!who) throw new RemoteError("This tile's link isn't valid any more. Copy a new one from Jarvis Remote › Tiles.", 401);
    const { home, me } = who;
    if (q.get("say")) {
      const out = await say(home.id, me, q.get("say")!);
      return NextResponse.json({ ok: true, message: out.said });
    }
    const sceneId = q.get("s");
    let steps = sceneId ? sceneById(home, me, sceneId)?.steps : undefined;
    if (!steps) {
      const d = home.devices.find((x) => x.id === q.get("d"));
      if (!d || !canControl(me, d)) throw new RemoteError("That device or scene is gone.", 404);
      steps = [{ deviceId: d.id, cmd: { action: "toggle" } }];
    }
    const ran = await runSteps(home.id, me, steps.filter((s) => home.devices.some((d) => d.id === s.deviceId && canControl(me, d))));
    return NextResponse.json({ ok: ran.done.length > 0, message: ran.done.join(", ") || ran.failed[0] });
  } catch (e) {
    return fail(e);
  }
}
