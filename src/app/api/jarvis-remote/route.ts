import { NextResponse } from "next/server";
import { RemoteError } from "@/lib/jarvis-remote/engine";
import { requireMember, requirePerson } from "@/lib/jarvis-remote/server/auth";
import { fail } from "@/lib/jarvis-remote/server/reply";
import { act, join, view } from "@/lib/jarvis-remote/server/service";

// ---------------------------------------------------------------------------
// Jarvis Remote, for the browser.
//   GET                   -> what this person may see
//   POST { action, ... }  -> do it, then the same view
// Reachable by any signed-in account (household members), so every call resolves
// the person and their role here (see server/auth.ts).
// ---------------------------------------------------------------------------

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

export async function GET(req: Request) {
  try {
    const p = await requirePerson();
    const { home } = await requireMember(p);
    const glance = new URL(req.url).searchParams.has("glance");
    return NextResponse.json(await view(home.id, p.uid, { watching: !glance }));
  } catch (e) {
    return fail(e);
  }
}

export async function POST(req: Request) {
  try {
    const p = await requirePerson();
    const raw = await req.text();
    if (raw.length > 400_000) throw new RemoteError("Too much at once.", 413);
    const body = (() => {
      try {
        return JSON.parse(raw) as Record<string, unknown>;
      } catch {
        throw new RemoteError("That didn't come through. Try again.");
      }
    })();
    if (body.action === "join") {
      await join(p, String(body.code ?? ""));
      return NextResponse.json({ ok: true, view: await view((await requireMember(p)).home.id, p.uid) });
    }
    const { home, me } = await requireMember(p);
    const result = await act(p, home.id, me, body);
    return NextResponse.json({ ok: true, result, view: await view(home.id, p.uid) });
  } catch (e) {
    return fail(e);
  }
}
