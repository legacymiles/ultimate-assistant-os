import { browserUid } from "@/lib/new-jarvis/server/requestsAuth";
import { reportServer } from "@/lib/site-errors/store";
import { body, fail } from "@/lib/social-personas/server/http";
import { exists, MAX_LOCAL_VIDEO, put, read, readLink, renderKey, uploadLink } from "@/lib/motion-lab/server/audio";

// A finished video, kept so Render history is the same list on every device.
//
//   POST  { op: "start", projectId, renderId }  → { url } to PUT to, or
//                                                { local: true, limitBytes }
//   POST  multipart { projectId, renderId, file } → stores the bytes (local hub)
//   GET   ?id=&render=                          → a link, or the bytes
//   GET   ?id=&render=&download=name.mp4        → the same, as a download
//
// The render is made in the BROWSER (or on the PC) — this route never encodes
// anything. It is storage and a link, nothing else, which is why it cannot
// report fake progress: there is no job here to be in progress.

export const runtime = "nodejs";
export const maxDuration = 60;

const ID = /^[a-z0-9_-]{6,64}$/i;
const NAME = /^[\w. -]{1,80}$/;

export async function POST(req: Request) {
  const uid = await browserUid();
  if (!uid) return fail(401, "Sign in to keep your exports on every device.");
  const type = req.headers.get("content-type") ?? "";

  try {
    if (type.includes("multipart/form-data")) {
      const form = await req.formData();
      const id = String(form.get("projectId") ?? "");
      const renderId = String(form.get("renderId") ?? "");
      const file = form.get("file");
      if (!ID.test(id) || !ID.test(renderId) || !(file instanceof Blob)) return fail(400, "A project id, a render id and a file are all needed.");
      if (file.size > MAX_LOCAL_VIDEO) {
        return fail(413, `That video is ${(file.size / 1e6).toFixed(0)} MB — over this machine's ${MAX_LOCAL_VIDEO / 1e6} MB limit. It downloaded fine; it just will not be in Render history on your other devices.`);
      }
      const kind = file.type || "video/mp4";
      const ok = await put(renderKey(uid, id, renderId), Buffer.from(await file.arrayBuffer()), kind, MAX_LOCAL_VIDEO);
      if (!ok) return fail(500, "The video couldn't be stored. The download you already have is fine.");
      return Response.json({ ok: true, key: renderKey(uid, id, renderId) });
    }

    const b = await body(req);
    const id = String(b?.projectId ?? "");
    const renderId = String(b?.renderId ?? "");
    if (!ID.test(id) || !ID.test(renderId)) return fail(400, "A project id and a render id are both needed.");
    if (b?.op !== "start") return fail(400, "Unknown op.");
    const key = renderKey(uid, id, renderId);
    const url = await uploadLink(key);
    return Response.json(url ? { key, url } : { key, local: true, limitBytes: MAX_LOCAL_VIDEO });
  } catch (e) {
    await reportServer(e, "motion-lab/render");
    return fail(503, e instanceof Error ? e.message : "The video couldn't be stored just now.");
  }
}

export async function GET(req: Request) {
  const uid = await browserUid();
  if (!uid) return fail(401, "Sign in first.");
  const url = new URL(req.url);
  const id = url.searchParams.get("id") ?? "";
  const renderId = url.searchParams.get("render") ?? "";
  if (!ID.test(id) || !ID.test(renderId)) return fail(400, "A project id and a render id are both needed.");
  const key = renderKey(uid, id, renderId);
  const asked = url.searchParams.get("download") ?? "";
  const download = NAME.test(asked) ? asked : undefined;

  try {
    if (url.searchParams.get("check")) return Response.json({ ready: await exists(key) });
    const link = await readLink(key, download);
    if (link) return Response.redirect(link, 302);
    const bytes = await read(key);
    if (!bytes) return fail(404, "That export isn't stored on the server. Render it again, or find the file you downloaded.");
    return new Response(new Uint8Array(bytes), {
      headers: {
        "content-type": "video/mp4",
        "cache-control": "private, max-age=3600",
        ...(download ? { "content-disposition": `attachment; filename="${download}"` } : {}),
      },
    });
  } catch (e) {
    await reportServer(e, "motion-lab/render-read");
    return fail(503, e instanceof Error ? e.message : "The video couldn't be read just now.");
  }
}
