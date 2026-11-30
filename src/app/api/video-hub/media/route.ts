import { deleteBlob, getBlob, isRemoteConfigured, signedBlobUrl } from "@/lib/server/blobStore";
import { fail, viewerUid } from "@/lib/social-personas/server/http";
import { MEDIA_BUCKET, mediaDir } from "@/lib/social-personas/server/publish";

export const runtime = "nodejs";

const TYPES: Record<string, string> = { mp4: "video/mp4", mov: "video/quicktime", webm: "video/webm", jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp" };

async function owned(req: Request): Promise<string | null> {
  const key = new URL(req.url).searchParams.get("key") ?? "";
  const folder = (await viewerUid()).replace(/[^a-z0-9_-]/gi, "") || "local";
  return key.startsWith(`${folder}/`) && !key.includes("..") ? key : null;
}

// GET ?key=…[&download=name] : a library video or its poster. The library keeps
// its files in the posting queue's own bucket (uploaded through
// /api/social-personas/media), so a video can be scheduled without a second copy.
export async function GET(req: Request) {
  const key = await owned(req);
  if (!key) return fail(403, "That isn't your video.");
  const download = new URL(req.url).searchParams.get("download")?.replace(/[^\w .-]/g, "_").slice(0, 90);
  if (isRemoteConfigured()) {
    const url = await signedBlobUrl(MEDIA_BUCKET, key, 3600, download || undefined);
    if (!url) return fail(404, "That file isn't in storage any more.");
    return new Response(null, { status: 302, headers: { Location: url, "Cache-Control": "private, max-age=1800" } });
  }
  const bytes = await getBlob(MEDIA_BUCKET, key, mediaDir());
  if (!bytes) return fail(404, "That file isn't on this computer any more.");
  const type = TYPES[key.split(".").pop()?.toLowerCase() ?? ""] ?? "application/octet-stream";
  return new Response(new Uint8Array(bytes), { headers: { "Content-Type": type, "Cache-Control": "private, max-age=600", ...(download ? { "Content-Disposition": `attachment; filename="${download}"` } : {}) } });
}

export async function DELETE(req: Request) {
  const key = await owned(req);
  if (!key) return fail(403, "That isn't your video.");
  await deleteBlob(MEDIA_BUCKET, key, mediaDir());
  return Response.json({ ok: true });
}
