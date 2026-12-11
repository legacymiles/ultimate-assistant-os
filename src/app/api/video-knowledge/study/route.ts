import { NextResponse } from "next/server";
import { viewerUid } from "@/lib/social-personas/server/http";
import { loadStudy } from "@/lib/video-knowledge/server/store";
import { MAX_STUDY_BYTES, runStudy, StudyError } from "@/lib/video-knowledge/server/runStudy";

// Reverse Engineer's Study — watch a reference with its audio and learn from it.
//
//   POST /api/video-knowledge/study?source=&note=&blueprintId=&types=a,b
//        body: the video bytes (≤ 20 MB). Files the Study and its lessons.
//   GET  /api/video-knowledge/study?id=   one full Study.
//
// Owner-only (middleware default).

export const runtime = "nodejs";
export const maxDuration = 180;

export async function POST(req: Request) {
  const uid = await viewerUid();
  const q = new URL(req.url).searchParams;
  const declared = Number(req.headers.get("content-length") ?? 0);
  if (declared > MAX_STUDY_BYTES) return NextResponse.json({ error: "The Study watches up to 20 MB of video. Trim it to the part that matters." }, { status: 413 });
  const bytes = Buffer.from(await req.arrayBuffer());
  try {
    const out = await runStudy({
      uid,
      bytes,
      contentType: req.headers.get("content-type") ?? "video/mp4",
      source: (q.get("source") ?? "uploaded video").slice(0, 500),
      note: q.get("note")?.slice(0, 600) || undefined,
      wantTypes: q.get("types")?.split(",").map((t) => t.trim()).filter(Boolean).slice(0, 4),
      blueprintId: q.get("blueprintId") || undefined,
    });
    return NextResponse.json(out);
  } catch (e) {
    if (e instanceof StudyError) return NextResponse.json({ error: e.message }, { status: e.status });
    return NextResponse.json({ error: `The Study failed: ${e instanceof Error ? e.message : e}` }, { status: 502 });
  }
}

export async function GET(req: Request) {
  const uid = await viewerUid();
  const id = new URL(req.url).searchParams.get("id") ?? "";
  const study = id ? await loadStudy(uid, id) : null;
  return study ? NextResponse.json({ study }) : NextResponse.json({ error: "No such study." }, { status: 404 });
}
