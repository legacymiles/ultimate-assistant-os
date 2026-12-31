// The sample preview's stand-in for Google's upload address. It answers the way
// Google does (308 with Range until the last piece), so the uploader is the same.

import { caller } from "@/lib/images-videos/server/access";
import { FAKE_UPLOAD_PATH, fakeDrive } from "@/lib/images-videos/server/drive/fake";
import { DriveError } from "@/lib/images-videos/server/drive/types";
import { bad, Fail, id, notFound, route } from "@/lib/images-videos/server/http";
import { sampleMode } from "@/lib/images-videos/server/repo";

export const PUT = route<{ sid: string }>("images-videos/drive/fake-upload", async (req, { sid }) => {
  if (!sampleMode()) throw notFound("that upload");
  await caller();
  const url = FAKE_UPLOAD_PATH + id(sid, "that upload");
  const m = /^bytes (?:(\d+)-(\d+)|\*)\/(\d+)$/.exec(req.headers.get("content-range") ?? "");
  if (!m) throw bad("That piece didn't come through right.");
  const piece = new Uint8Array(await req.arrayBuffer());
  if (piece.length > 16 * 1024 * 1024) throw bad("That piece is too big.");
  try {
    const s = m[1] === undefined
      ? await fakeDrive.uploadStatus(url, Number(m[3]))
      : await fakeDrive.putPiece(url, piece, Number(m[1]), Number(m[3]));
    if (s.state === "gone") throw notFound("that upload");
    if (s.state === "done") return Response.json(s.file);
    return new Response(null, { status: 308, headers: s.offset ? { range: `bytes=0-${s.offset - 1}` } : {} });
  } catch (e) {
    if (e instanceof DriveError) throw new Fail(e.kind === "full" ? 403 : 400, e.kind, e.message);
    throw e;
  }
});
