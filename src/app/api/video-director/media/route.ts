import path from "node:path";
import { ensureBucket, getBlob, isRemoteConfigured, putBlob, signedBlobUrl, signedUploadUrl } from "@/lib/server/blobStore";
import { fail, viewerUid } from "@/lib/social-personas/server/http";

// Video Director Chat's files: test clips (lab) and production clips/uploads.
//
// POST {action:"sign", scope, folder, name}  → a one-time Storage PUT, or {url:null} with no Storage
// POST multipart (scope, folder, name, file) → stored on this machine (no Storage configured)
// GET  ?key=                                 → the file (signed redirect, or the bytes)
//
// Keys are built here, always under the caller's own uid — the browser never names one.

export const runtime = "nodejs";

const BUCKET = "video-director";
const LOCAL = () => path.resolve(process.env.VIDEO_DIRECTOR_MEDIA_DIR || ".data/video-director-media");
const PART = /^[a-z0-9][a-z0-9_.-]{0,80}$/i;
const TYPES: Record<string, string> = { mp4: "video/mp4", webm: "video/webm", mov: "video/quicktime", m4v: "video/x-m4v", jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", mp3: "audio/mpeg", wav: "audio/wav", m4a: "audio/mp4" };

function keyOf(uid: string, scope: unknown, folder: unknown, name: unknown): string | null {
  const s = String(scope);
  if (s !== "lab" && s !== "prod") return null;
  const parts = String(folder ?? "").split("/").filter(Boolean);
  if (!parts.length || parts.length > 3 || !parts.every((p) => PART.test(p))) return null;
  const n = String(name ?? "");
  if (!PART.test(n) || !TYPES[n.split(".").pop()!.toLowerCase()]) return null;
  return `${uid.replace(/[^a-z0-9_-]/gi, "") || "local"}/${s}/${parts.join("/")}/${n}`;
}

export async function POST(req: Request) {
  const uid = await viewerUid();
  const type = req.headers.get("content-type") ?? "";
  if (type.includes("multipart/form-data")) {
    const form = await req.formData().catch(() => null);
    const file = form?.get("file");
    if (!form || !(file instanceof Blob)) return fail(400, "No file came with that upload.");
    if (file.size > 60_000_000) return fail(413, "That file is over 60 MB.");
    const key = keyOf(uid, form.get("scope"), form.get("folder"), form.get("name"));
    if (!key) return fail(400, "That file name or folder isn't allowed.");
    const ok = await putBlob(BUCKET, key, LOCAL(), Buffer.from(await file.arrayBuffer()), TYPES[key.split(".").pop()!.toLowerCase()]);
    return ok ? Response.json({ key }) : fail(503, "The file couldn't be stored just now.");
  }
  const b = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (b?.action !== "sign") return fail(400, "Unknown action.");
  const key = keyOf(uid, b.scope, b.folder, b.name);
  if (!key) return fail(400, "That file name or folder isn't allowed.");
  if (!isRemoteConfigured() || !(await ensureBucket(BUCKET))) return Response.json({ url: null, key });
  return Response.json({ url: await signedUploadUrl(BUCKET, key), key });
}

export async function GET(req: Request) {
  const uid = (await viewerUid()).replace(/[^a-z0-9_-]/gi, "") || "local";
  const key = new URL(req.url).searchParams.get("key") ?? "";
  if (!key.startsWith(`${uid}/`) || key.includes("..")) return fail(404, "That file isn't yours or isn't here.");
  if (isRemoteConfigured()) {
    const url = await signedBlobUrl(BUCKET, key, 3600);
    return url ? Response.redirect(url, 302) : fail(404, "That file isn't here any more.");
  }
  const bytes = await getBlob(BUCKET, key, LOCAL());
  if (!bytes) return fail(404, "That file isn't here any more.");
  return new Response(new Uint8Array(bytes), { headers: { "Content-Type": TYPES[key.split(".").pop()!.toLowerCase()] ?? "application/octet-stream", "Cache-Control": "private, max-age=3600" } });
}
