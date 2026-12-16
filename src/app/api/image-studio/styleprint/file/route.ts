import { canSee, caller, errorResponse, HttpError } from "@/lib/image-studio/styleprint/server/access";
import { getBytes, getDraft, getGeneration, getStyleprint, refOwner } from "@/lib/image-studio/styleprint/server/store";
import type { StyleprintPreview } from "@/lib/image-studio/styleprint/types";

export const runtime = "nodejs";

// GET /api/image-studio/styleprint/file?k=<key>&sp|dr|gn=<id>&size=thumb
//
// Image bytes. The bucket is private and nothing is ever served by key alone:
// the caller must name the style, draft or generation the picture belongs to,
// and that container must both hold the key and be one they may see.
//
//   ref/…  a reference someone uploaded  → only its uploader, ever. A published
//          style publishes its SPEC, never the picture it was read from.
//   pv/…   a preview or example          → via a published style, or via a
//          draft or generation of the caller's own.
//
// An address therefore grants nothing on its own, which is the point: a key
// that leaks is not a picture that leaks.

const KEY = /^(pv|ref)\/[A-Za-z0-9_-]{4,80}\.webp$/;
const ID = /^[A-Za-z0-9_-]{4,80}$/;

function holds(previews: StyleprintPreview[], key: string): boolean {
  return previews.some((p) => p.src === key);
}

export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const key = url.searchParams.get("k") ?? "";
    if (!KEY.test(key)) throw new HttpError(400, "That isn't a picture address.");
    const thumb = url.searchParams.get("size") === "thumb";
    const who = await caller();

    if (key.startsWith("ref/")) {
      const id = key.slice(4).replace(/\.webp$/, "");
      const owner = await refOwner(id);
      if (!owner || !who || owner !== who.id) throw new HttpError(404, "That picture isn't here.");
    } else {
      const sp = url.searchParams.get("sp");
      const dr = url.searchParams.get("dr");
      const gn = url.searchParams.get("gn");
      if (sp && !ID.test(sp)) throw new HttpError(400, "That isn't a style id.");
      if (dr && !ID.test(dr)) throw new HttpError(400, "That isn't a draft id.");
      if (gn && !ID.test(gn)) throw new HttpError(400, "That isn't a generation id.");
      if (sp) {
        const style = await getStyleprint(sp);
        if (!style || !canSee(style, who)) throw new HttpError(404, "That picture isn't here.");
        if (!holds([...style.previews, ...style.examples], key)) throw new HttpError(404, "That picture isn't part of that style.");
      } else if (dr) {
        const draft = await getDraft(dr);
        if (!draft || !who || draft.ownerId !== who.id) throw new HttpError(404, "That picture isn't here.");
        if (!holds(draft.previews, key)) throw new HttpError(404, "That picture isn't part of that draft.");
      } else if (gn) {
        if (!who) throw new HttpError(404, "That picture isn't here.");
        const generation = await getGeneration(gn, who.id);
        if (!generation || !holds(generation.images, key)) throw new HttpError(404, "That picture isn't here.");
      } else {
        throw new HttpError(400, "Say which style, draft or generation this picture belongs to.");
      }
    }

    const bytes = await getBytes(key, thumb);
    if (!bytes) throw new HttpError(404, "That picture isn't stored any more.");
    return new Response(new Uint8Array(bytes), {
      headers: {
        "Content-Type": "image/webp",
        // Private: a shared cache must never hand one account's picture to
        // another, and the bytes behind a key never change anyway.
        "Cache-Control": "private, max-age=31536000, immutable",
      },
    });
  } catch (err) {
    return errorResponse(err);
  }
}
