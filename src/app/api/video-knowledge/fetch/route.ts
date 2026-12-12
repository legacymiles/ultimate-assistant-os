import { NextResponse } from "next/server";
import { parseLink, PLATFORM_LABEL } from "@/lib/social-import/platform";
import { downloadVideo, VideoUnavailableError } from "@/lib/social-import/videoDownload";

// POST /api/video-knowledge/fetch { url } — the reference video behind a
// Facebook / Instagram / TikTok / YouTube / X link, as mp4 bytes, so Reverse
// Engineer can find its shots in the browser and Study it. Owner-only (the
// middleware default). When a platform refuses, it says so — it never
// pretends the video was read.

export const runtime = "nodejs";
export const maxDuration = 120;

const MAX_BYTES = 60 * 1024 * 1024;

export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as { url?: unknown } | null;
  const link = typeof body?.url === "string" ? parseLink(body.url) : null;
  if (!link) return NextResponse.json({ error: "Paste a video link (Facebook, Instagram, TikTok, YouTube, X…)." }, { status: 400 });
  try {
    const got = await downloadVideo(link.url, link.platform, { maxBytes: MAX_BYTES });
    return new NextResponse(new Uint8Array(got.bytes), {
      headers: {
        "content-type": got.contentType || "video/mp4",
        "cache-control": "no-store",
        "x-video-title": encodeURIComponent((got.title || got.caption || "").slice(0, 200)),
        "x-video-platform": PLATFORM_LABEL[link.platform] ?? link.platform,
        "x-video-via": got.via,
      },
    });
  } catch (e) {
    const message =
      e instanceof VideoUnavailableError
        ? e.message
        : `Couldn't get the video from ${PLATFORM_LABEL[link.platform] ?? "that site"} (${e instanceof Error ? e.message : e}). Download it on your phone and upload the file instead.`;
    return NextResponse.json({ error: message }, { status: 422 });
  }
}
