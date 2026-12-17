import path from "node:path";

import { ensureBucket, getBlob, isRemoteConfigured, putBlob } from "@/lib/server/blobStore";
import { body, fail, viewerUid } from "@/lib/social-personas/server/http";
import { MEDIA_BUCKET, mediaDir } from "@/lib/social-personas/server/publish";

// The clip Video Director rendered, onto the post it was made for.
//
// POST { draftId, productionId, clipKey } → { media: { key, name, size, type } }
//
// WHY A COPY RATHER THAN A POINTER: Director's clips live in the
// `video-director` bucket; publishing reads `social-personas-media` and only
// that one. Pointing a post at a key in the other bucket would look fine on
// every screen and then fail at the single moment that matters — when the post
// is being sent. So the bytes are copied here, server-side, and the post ends
// up with an ordinary media key indistinguishable from an uploaded one.
//
// The copy never passes through the browser: both reads are service-role.

export const runtime = "nodejs";
export const maxDuration = 60;

const DIRECTOR_BUCKET = "video-director";
const DIRECTOR_DIR = () => path.resolve(process.env.VIDEO_DIRECTOR_MEDIA_DIR || ".data/video-director-media");
const folder = (uid: string) => uid.replace(/[^a-z0-9_-]/gi, "") || "local";
const TYPES: Record<string, string> = { mp4: "video/mp4", webm: "video/webm", mov: "video/quicktime", m4v: "video/x-m4v" };

export async function POST(req: Request) {
  const b = await body(req);
  const draftId = typeof b?.draftId === "string" ? b.draftId.slice(0, 64) : "";
  const productionId = typeof b?.productionId === "string" ? b.productionId.slice(0, 64) : "";
  const clipKey = typeof b?.clipKey === "string" ? b.clipKey.slice(0, 300) : "";
  if (!draftId || !productionId || !clipKey) return fail(400, "Say which post and which clip, and try again.");

  const uid = await viewerUid();
  const mine = folder(uid);
  // Only the caller's own Director files, and only a video.
  if (!clipKey.startsWith(`${mine}/`) || clipKey.includes("..")) return fail(403, "That clip belongs to another account.");
  const ext = clipKey.split(".").pop()?.toLowerCase() ?? "";
  const type = TYPES[ext];
  if (!type) return fail(400, "That file isn't a video, so it can't go on a post.");

  const bytes = await getBlob(DIRECTOR_BUCKET, clipKey, DIRECTOR_DIR());
  if (!bytes) return fail(404, "That clip isn't in storage any more. Render it again in Director Chat.");

  if (isRemoteConfigured() && !(await ensureBucket(MEDIA_BUCKET))) {
    return fail(503, "Storage isn't reachable right now. Try again in a minute.");
  }
  const name = `${clipKey.split("/").pop() || "clip.mp4"}`;
  const key = `${mine}/${Date.now().toString(36)}-${productionId.slice(0, 12)}-${name.replace(/[^a-z0-9._-]/gi, "_").slice(-60)}`;
  if (!(await putBlob(MEDIA_BUCKET, key, mediaDir(), bytes, type))) {
    return fail(503, "The clip couldn't be saved onto the post. Try again in a minute.");
  }

  return Response.json({ media: { key, name, size: bytes.byteLength, type } });
}
