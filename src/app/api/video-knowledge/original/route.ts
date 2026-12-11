import { NextResponse } from "next/server";
import { viewerUid } from "@/lib/social-personas/server/http";
import { loadOriginal } from "@/lib/video-knowledge/server/recreation";

// GET /api/video-knowledge/original?study=<id> — the studied reference itself,
// played beside each recreation attempt. Owner-only (middleware default).
// Served from this origin (not a signed Storage URL) so the page can read its
// frames on a canvas for the judge. Supports Range so the player can seek.

export const runtime = "nodejs";

export async function GET(req: Request) {
  const study = new URL(req.url).searchParams.get("study") ?? "";
  if (!/^[\w-]+$/.test(study)) return NextResponse.json({ error: "study is required." }, { status: 400 });
  const got = await loadOriginal(await viewerUid(), study);
  if (!got) return NextResponse.json({ error: "The original video was not kept for this Study (Studies from before recreations were added do not have it). Study the video again." }, { status: 404 });
  const size = got.bytes.length;
  const headers = { "Content-Type": got.contentType, "Accept-Ranges": "bytes", "Cache-Control": "private, max-age=3600" };
  const m = /bytes=(\d*)-(\d*)/.exec(req.headers.get("range") ?? "");
  if (m) {
    const start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2] || 0));
    const end = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
    if (start >= size || start > end) return new NextResponse(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
    return new NextResponse(new Uint8Array(got.bytes.subarray(start, end + 1)), { status: 206, headers: { ...headers, "Content-Length": String(end - start + 1), "Content-Range": `bytes ${start}-${end}/${size}` } });
  }
  return new NextResponse(new Uint8Array(got.bytes), { headers: { ...headers, "Content-Length": String(size) } });
}
