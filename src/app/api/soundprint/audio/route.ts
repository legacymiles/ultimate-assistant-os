import path from "node:path";
import { NextResponse } from "next/server";
import { getBlob, isRemoteConfigured, putBlob, signedBlobUrl, signedUploadUrl } from "@/lib/server/blobStore";
import { failure, requireOwner } from "@/lib/soundprint/server/access";
import { BUCKET, DIR, MAX_AUDIO_BYTES, StoreError, audioKey, ownsKey, prepareBucket, validId } from "@/lib/soundprint/server/store";

export const runtime = "nodejs";
export const maxDuration = 120;

const LOCAL = path.join(DIR, "audio");
const AUDIO_MIME = /^(audio\/[a-z0-9.+-]+|video\/(mp4|webm|quicktime))$/i;
const EXT_MIME: Record<string, string> = {
  mp3: "audio/mpeg",
  wav: "audio/wav",
  m4a: "audio/mp4",
  aac: "audio/aac",
  flac: "audio/flac",
  ogg: "audio/ogg",
  oga: "audio/ogg",
  opus: "audio/ogg",
  aif: "audio/aiff",
  aiff: "audio/aiff",
  webm: "audio/webm",
  mp4: "video/mp4",
};

// POST /api/soundprint/audio  { recordId, sourceId, ext, mime, bytes }
//   → { key, uploadUrl }   signed PUT straight to Storage (the song never passes through a function body)
//   → { key, local: true } no Storage configured: PUT the bytes to this route instead
// PUT  /api/soundprint/audio?key=…   the bytes (local backend only)
// GET  /api/soundprint/audio?key=…   play it back — redirects to a short signed link, or streams the local file
export async function POST(req: Request) {
  try {
    const owner = await requireOwner();
    // A body that is not JSON is answered with a plain 400 just below, not ignored.
    const b = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!b || !validId(b.recordId) || !validId(b.sourceId)) throw new StoreError(400, "Upload needs a Soundprint and a song id.");
    const ext = String(b.ext ?? "").toLowerCase();
    const mime = String(b.mime ?? "") || EXT_MIME[ext] || "";
    const bytes = Number(b.bytes);
    if (!EXT_MIME[ext] && !AUDIO_MIME.test(mime)) throw new StoreError(415, "That isn't an audio file Soundprint can play — use MP3, WAV, M4A, FLAC, OGG or AIFF.");
    if (!Number.isFinite(bytes) || bytes <= 0) throw new StoreError(400, "That file is empty.");
    if (bytes > MAX_AUDIO_BYTES) throw new StoreError(413, `That file is ${(bytes / 1048576).toFixed(0)} MB — the limit is ${MAX_AUDIO_BYTES / 1048576} MB per song. Export it as an MP3 and try again.`);
    const key = audioKey(owner, b.recordId, b.sourceId, ext || "bin");
    if (!isRemoteConfigured()) return NextResponse.json({ key, local: true });
    await prepareBucket();
    const uploadUrl = await signedUploadUrl(BUCKET, key);
    if (!uploadUrl) throw new StoreError(503, "Storage didn't hand out an upload link. The song is still analysed on this screen — try saving again in a moment.");
    return NextResponse.json({ key, uploadUrl });
  } catch (err) {
    return failure(err, "audio/start");
  }
}

export async function PUT(req: Request) {
  try {
    const owner = await requireOwner();
    const key = new URL(req.url).searchParams.get("key") ?? "";
    if (!ownsKey(owner, key)) throw new StoreError(403, "That isn't your song.");
    if (isRemoteConfigured()) throw new StoreError(400, "Upload straight to Storage with the link from POST.");
    const body = Buffer.from(await req.arrayBuffer());
    if (!body.length) throw new StoreError(400, "That file is empty.");
    if (body.length > MAX_AUDIO_BYTES) throw new StoreError(413, "That file is over the size limit.");
    const ext = key.split(".").pop() ?? "";
    if (!(await putBlob(BUCKET, key, LOCAL, body, EXT_MIME[ext] ?? "application/octet-stream"))) throw new StoreError(503, "The song couldn't be saved on this computer.");
    return NextResponse.json({ key });
  } catch (err) {
    return failure(err, "audio/put");
  }
}

export async function GET(req: Request) {
  try {
    const owner = await requireOwner();
    const key = new URL(req.url).searchParams.get("key") ?? "";
    if (!ownsKey(owner, key)) throw new StoreError(403, "That isn't your song.");
    const ext = key.split(".").pop() ?? "";
    if (isRemoteConfigured()) {
      const url = await signedBlobUrl(BUCKET, key, 60 * 60);
      if (!url) throw new StoreError(404, "That song's audio isn't stored any more.");
      return NextResponse.redirect(url, 302);
    }
    const bytes = await getBlob(BUCKET, key, LOCAL);
    if (!bytes) throw new StoreError(404, "That song's audio isn't stored any more.");
    return new Response(new Uint8Array(bytes), {
      headers: { "content-type": EXT_MIME[ext] ?? "application/octet-stream", "cache-control": "private, max-age=3600", "content-length": String(bytes.length) },
    });
  } catch (err) {
    return failure(err, "audio/get");
  }
}
