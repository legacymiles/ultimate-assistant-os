import { browserUid } from "@/lib/new-jarvis/server/requestsAuth";
import { reportServer } from "@/lib/site-errors/store";
import { body, fail } from "@/lib/social-personas/server/http";
import { audioKey, exists, MAX_LOCAL_AUDIO, put, read, readLink, uploadLink } from "@/lib/motion-lab/server/audio";

// The song itself. Too big for a document, so it goes to Storage under a key
// derived from the account and the project — never one the caller chose.
//
//   POST  { op: "start", projectId }   → { url } to PUT the file to, or { local: true }
//   POST  multipart { projectId, file }  → stores the bytes (local hub)
//   GET   ?id=<projectId>              → a signed link, or the bytes themselves
//   GET   ?id=<projectId>&check=1      → { ready: boolean }
//
// Why the song is kept at all: re-analysing is the slow part, and the export
// has to mux the owner's own audio so frame i and sample i·(rate/fps) share one
// clock. Opening a project on the phone needs the same file the laptop used.

export const runtime = "nodejs";
export const maxDuration = 60;

const ID = /^[a-z0-9_-]{6,64}$/i;
const AUDIO = /^audio\/|^video\/(mp4|webm|ogg)$/;

export async function POST(req: Request) {
  const uid = await browserUid();
  if (!uid) return fail(401, "Sign in to keep your songs on every device.");
  const type = req.headers.get("content-type") ?? "";

  try {
    if (type.includes("multipart/form-data")) {
      const form = await req.formData();
      const id = String(form.get("projectId") ?? "");
      const file = form.get("file");
      if (!ID.test(id) || !(file instanceof Blob)) return fail(400, "A project id and a file are both needed.");
      if (file.size > MAX_LOCAL_AUDIO) {
        return fail(413, `That song is ${(file.size / 1e6).toFixed(0)} MB. On this machine the limit is ${MAX_LOCAL_AUDIO / 1e6} MB — it still works here on this device, it just will not follow you to your phone.`);
      }
      const kind = file.type && AUDIO.test(file.type) ? file.type : "audio/mpeg";
      const ok = await put(audioKey(uid, id), Buffer.from(await file.arrayBuffer()), kind, MAX_LOCAL_AUDIO);
      if (!ok) return fail(500, "The song couldn't be stored. Your project still works on this device.");
      return Response.json({ ok: true, key: audioKey(uid, id) });
    }

    const b = await body(req);
    const id = String(b?.projectId ?? "");
    if (!ID.test(id)) return fail(400, "That isn't a project id.");
    if (b?.op !== "start") return fail(400, "Unknown op.");
    const key = audioKey(uid, id);
    const url = await uploadLink(key);
    return Response.json(url ? { key, url } : { key, local: true, limitBytes: MAX_LOCAL_AUDIO });
  } catch (e) {
    await reportServer(e, "motion-lab/audio");
    return fail(503, e instanceof Error ? e.message : "The song couldn't be stored just now.");
  }
}

export async function GET(req: Request) {
  const uid = await browserUid();
  if (!uid) return fail(401, "Sign in first.");
  const url = new URL(req.url);
  const id = url.searchParams.get("id") ?? "";
  if (!ID.test(id)) return fail(400, "That isn't a project id.");
  const key = audioKey(uid, id);

  try {
    if (url.searchParams.get("check")) return Response.json({ ready: await exists(key) });
    const link = await readLink(key);
    if (link) return Response.redirect(link, 302);
    const bytes = await read(key);
    if (!bytes) return fail(404, "This project's song isn't stored on the server — open it on the device you uploaded it from, or upload it again.");
    return new Response(new Uint8Array(bytes), {
      headers: { "content-type": "audio/mpeg", "cache-control": "private, max-age=3600" },
    });
  } catch (e) {
    await reportServer(e, "motion-lab/audio-read");
    return fail(503, e instanceof Error ? e.message : "The song couldn't be read just now.");
  }
}
