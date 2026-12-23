import { NextResponse } from "next/server";

// ---------------------------------------------------------------------------
// The door the PC helper drains parked downloads through.
// Authorization: Bearer <JARVIS_MCP_TOKEN> — the same token the memory
// connector uses, so there is nothing new for the owner to set up. Token-exempt
// in middleware by exact path; checked here.
//
//   JSON { op: "claim" }                → { job } or { job: null } — also the
//                                         helper's check-in, so the phone can
//                                         say whether the PC is on
//   JSON { op: "sign", id }             → { url, key } — PUT the MP4 there
//                                         (Content-Type: video/mp4, x-upsert: true),
//                                         or { local: true } on a hub with no Storage
//   JSON { op: "done", id, bytes }      → marks the job finished
//   JSON { op: "fail", id, error }      → one failed go; under the retry limit
//                                         the job goes back in the queue
//   multipart { id, file }              → the bytes straight in (local hub only)
//
// Deliberately the same shape as /api/new-jarvis/requests/video, which is how a
// PC agent already sends a finished video back. One idea, two users.
// ---------------------------------------------------------------------------

import { mcpContext } from "@/lib/jarvis/server/mcpAuth";
import { MAX_INLINE_BYTES } from "@/lib/mp3-download/server/bridge";
import { putBlob } from "@/lib/server/blobStore";
import { dataDir } from "@/lib/recall/dataDir";
import {
  blobKey,
  claim,
  complete,
  DOWNLOAD_BUCKET,
  fail,
  getJob,
  uploadTarget,
} from "@/lib/social-import/server/downloadQueueStore";

export const runtime = "nodejs";
export const maxDuration = 300;

export async function POST(req: Request) {
  const ctx = mcpContext(req);
  if (!ctx.available) return NextResponse.json({ error: ctx.reason }, { status: ctx.status });
  const uid = ctx.userId;
  const type = req.headers.get("content-type") ?? "";

  try {
    // Local hub with no Storage: the helper sends the bytes through the site.
    if (type.includes("multipart/form-data")) {
      const form = await req.formData();
      const id = String(form.get("id") ?? "");
      const file = form.get("file");
      if (!id || !(file instanceof Blob)) {
        return NextResponse.json({ error: "id and file are required." }, { status: 400 });
      }
      if (!(await getJob(uid, id))) return NextResponse.json({ error: "No such job." }, { status: 404 });
      if (file.size > MAX_INLINE_BYTES) {
        return NextResponse.json({ error: "Too big to send inline — ask for a signed link." }, { status: 413 });
      }
      const body = Buffer.from(await file.arrayBuffer());
      const stored = await putBlob(DOWNLOAD_BUCKET, blobKey(uid, id), dataDir(), body, "video/mp4");
      if (!stored) return NextResponse.json({ error: "The video couldn't be stored." }, { status: 500 });
      return NextResponse.json({ ok: await complete(uid, id, body.length) });
    }

    const body = (await req.json().catch(() => null)) as
      | { op?: string; id?: string; error?: string; bytes?: number }
      | null;
    const op = typeof body?.op === "string" ? body.op : "";
    const id = typeof body?.id === "string" ? body.id : "";

    if (op === "claim") {
      return NextResponse.json({ job: await claim(uid) });
    }

    if (!id) return NextResponse.json({ error: "id is required." }, { status: 400 });

    if (op === "sign") {
      const target = await uploadTarget(uid, id);
      return NextResponse.json(target ?? { local: true });
    }
    if (op === "done") {
      const bytes = typeof body?.bytes === "number" && Number.isFinite(body.bytes) ? Math.max(0, Math.round(body.bytes)) : 0;
      const ok = await complete(uid, id, bytes);
      return ok ? NextResponse.json({ ok }) : NextResponse.json({ error: "No such job." }, { status: 404 });
    }
    if (op === "fail") {
      await fail(uid, id, typeof body?.error === "string" ? body.error : "the PC didn't say why");
      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ error: "Unknown op." }, { status: 400 });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Queue call failed." }, { status: 500 });
  }
}
