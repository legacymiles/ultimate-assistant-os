import { NextResponse } from "next/server";

// GET /api/social-import/queue/file?job=<id>
//
// Collect a drained download from a hub with no Supabase Storage, where the
// helper put the bytes on local disk instead of behind a signed link. On the
// deployed hub the browser never reaches this route — downloadUrl() hands it a
// Storage URL and the video goes straight from Supabase to the browser without
// passing through a function body.
//
// Unlike mp3-download's twin, the file is NOT discarded once collected: a
// parked download is usually wanted BY an app (a recipe's clip, a board tile),
// which may well read it more than once, and the point of the queue is that the
// video is there when the owner comes back to it.

import { browserUid } from "@/lib/new-jarvis/server/requestsAuth";
import { dataDir } from "@/lib/recall/dataDir";
import { getBlob } from "@/lib/server/blobStore";
import { DOWNLOAD_BUCKET, getJob } from "@/lib/social-import/server/downloadQueueStore";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

export async function GET(request: Request) {
  const uid = await browserUid();
  if (!uid) return NextResponse.json({ error: "Sign in to collect your downloads." }, { status: 401 });

  const id = new URL(request.url).searchParams.get("job") ?? "";
  if (!id) return NextResponse.json({ error: "job is required." }, { status: 400 });

  // Scoped to the session's own account, so a job id alone reaches nobody else's
  // video — the key is rebuilt from the uid rather than taken from the caller.
  const job = await getJob(uid, id);
  if (!job?.key || job.state !== "done") return NextResponse.json({ error: "Not ready." }, { status: 404 });

  const bytes = await getBlob(DOWNLOAD_BUCKET, job.key, dataDir());
  if (!bytes) return NextResponse.json({ error: "That file is gone." }, { status: 404 });

  return new Response(new Uint8Array(bytes), {
    headers: {
      "content-type": "video/mp4",
      "content-length": String(bytes.length),
      "cache-control": "no-store",
    },
  });
}
