import { NextResponse } from "next/server";

// ---------------------------------------------------------------------------
// The owner's own view of parked downloads, for any screen that takes a link.
//
//   GET                       → { jobs, pcOnline, lastSeen } — jobs that are
//                               done carry a signed link to the video
//   POST { op: "add", url }   → park a link by hand
//   POST { op: "retry", id }  → put a failed one back
//   POST { op: "forget", id } → drop it
//
// Parking normally happens on the server door (social-import/getVideo.ts) the
// moment a download fails, so no screen has to remember to do it. "add" is for
// the case where the owner knows perfectly well the PC is off and would rather
// not watch it fail first.
// ---------------------------------------------------------------------------

import { browserUid } from "@/lib/new-jarvis/server/requestsAuth";
import { worthParking } from "@/lib/social-import/downloadQueue";
import { parseLink } from "@/lib/social-import/platform";
import { downloadUrl, forget, park, readQueue, retry } from "@/lib/social-import/server/downloadQueueStore";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const signIn = () => NextResponse.json({ error: "Sign in to see your downloads." }, { status: 401 });

export async function GET() {
  const uid = await browserUid();
  if (!uid) return signIn();

  const view = await readQueue(uid);
  const jobs = await Promise.all(
    view.jobs.map(async (job) =>
      job.state === "done" ? { ...job, video: await downloadUrl(uid, job.id) } : job,
    ),
  );
  return NextResponse.json({ ...view, jobs });
}

export async function POST(req: Request) {
  const uid = await browserUid();
  if (!uid) return signIn();

  const body = (await req.json().catch(() => null)) as { op?: string; id?: string; url?: string; app?: string } | null;
  const op = typeof body?.op === "string" ? body.op : "";
  const id = typeof body?.id === "string" ? body.id : "";

  if (op === "retry" && id) {
    await retry(uid, id);
    return NextResponse.json({ ok: true });
  }
  if (op === "forget" && id) {
    await forget(uid, id);
    return NextResponse.json({ ok: true });
  }
  if (op === "add") {
    // parseLink takes whatever the share sheet produced, not just a bare URL.
    const link = parseLink(String(body?.url ?? ""));
    if (!link) return NextResponse.json({ error: "That doesn't look like a link." }, { status: 400 });
    const { url, platform } = link;
    if (!worthParking(platform)) {
      return NextResponse.json(
        { error: "There's no video on that page for your PC to find, so waiting wouldn't help." },
        { status: 400 },
      );
    }
    const job = await park(uid, {
      url: url.href,
      platform,
      app: typeof body?.app === "string" ? body.app.slice(0, 60) : "by hand",
      why: "you asked for it to wait for your PC",
    });
    if (!job) return NextResponse.json({ error: "Couldn't save it to download later." }, { status: 500 });
    return NextResponse.json({ ok: true, job });
  }

  return NextResponse.json({ error: "Unknown op." }, { status: 400 });
}
