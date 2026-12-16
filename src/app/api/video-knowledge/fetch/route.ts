import { NextResponse } from "next/server";
import { parseLink, PLATFORM_LABEL } from "@/lib/social-import/platform";
import { getVideo } from "@/lib/social-import/getVideo";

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
  // One door, which also writes the attempt down — see getVideo.ts. This is the
  // screen the owner reported the original failure on, and until now it kept no
  // record of it: the error went to the page and nowhere else.
  const tried = await getVideo(link.url, link.platform, { maxBytes: MAX_BYTES, app: "video-director" });
  if (!tried.ok) return NextResponse.json({ error: tried.problem, trail: tried.trail }, { status: 422 });
  const got = tried.video;
  return new NextResponse(new Uint8Array(got.bytes), {
    headers: {
      "content-type": got.contentType || "video/mp4",
      "cache-control": "no-store",
      "x-video-title": encodeURIComponent((got.title || got.caption || "").slice(0, 200)),
      "x-video-platform": PLATFORM_LABEL[link.platform] ?? link.platform,
      "x-video-via": got.via,
    },
  });
}
