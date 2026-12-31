// GET  /api/dtf/me/create/styles — every style the caller can use (their own + the starters).
//      Signed out: the starters only, so Explore is never empty and never a wall.
// POST /api/dtf/me/create/styles — { action, ... }:
//      save { style }            approve a draft into Explore (new or edited)
//      duplicate { id }          a copy of any style, starters included, that is the caller's own
//      rename { id, name }
//      delete { id }             own styles only; starters are read-only
//      favorite { id, on }
//      use { id }                counted and dated when a design is drawn in it ("Popular", "Last used")
//      preview { id, assetId }   a design drawn in this style becomes its card picture
import { caller, errorResponse, HttpError, requireUser } from "@/lib/dtf/server/access";
import { allStyles, changeCreate, readCreate } from "@/lib/dtf/server/create";
import { getAsset } from "@/lib/dtf/server/store";
import { cleanStyle, duplicateStyle, STARTER_STYLES, styleUsable } from "@/lib/dtf/create/styles";

export const dynamic = "force-dynamic";

const idOf = (v: unknown) => (typeof v === "string" && /^[A-Za-z0-9_-]{4,80}$/.test(v) ? v : "");

export async function GET() {
  try {
    const who = await caller();
    if (!who) return Response.json({ styles: STARTER_STYLES, signedIn: false });
    const doc = await readCreate(who.id);
    return Response.json({ styles: allStyles(doc), signedIn: true });
  } catch (err) {
    return errorResponse(err);
  }
}

export async function POST(req: Request) {
  try {
    const user = await requireUser();
    // A body that is not JSON is answered with a plain 400 below, not swallowed.
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body) throw new HttpError(400, "That request arrived garbled — try again.");
    const action = String(body.action ?? "");
    const id = idOf(body.id);
    const now = new Date().toISOString();
    const style = await changeCreate(user.id, async (doc) => {
      const own = (sid: string) => doc.styles.find((s) => s.id === sid);
      const any = (sid: string) => allStyles(doc).find((s) => s.id === sid);
      switch (action) {
        case "save": {
          const s = cleanStyle(body.style, now);
          if (s.id.startsWith("starter-")) throw new HttpError(400, "Starter styles are read-only — duplicate it to make your own version.");
          if (!styleUsable(s)) throw new HttpError(400, "This style isn't described enough to reuse yet — keep talking to the artist, or fill in a few more traits.");
          if (s.referenceAssetId) {
            // A missing reference only means no "read from" picture; the style itself is saved.
            const a = await getAsset(s.referenceAssetId).catch(() => null);
            if (!a || a.userId !== user.id) s.referenceAssetId = undefined;
          }
          const i = doc.styles.findIndex((x) => x.id === s.id);
          if (i >= 0) doc.styles[i] = { ...s, createdAt: doc.styles[i].createdAt, uses: doc.styles[i].uses, favorite: doc.styles[i].favorite, lastUsedAt: doc.styles[i].lastUsedAt, previewAssetId: s.previewAssetId ?? doc.styles[i].previewAssetId };
          else doc.styles.unshift(s);
          return doc.styles.find((x) => x.id === s.id)!;
        }
        case "duplicate": {
          const src = any(id);
          if (!src) throw new HttpError(404, "That style isn't here any more.");
          const copy = duplicateStyle(src, now, doc.styles.map((x) => x.name));
          doc.styles.unshift(copy);
          return copy;
        }
        case "rename": {
          const s = own(id);
          if (!s) throw new HttpError(id.startsWith("starter-") ? 400 : 404, id.startsWith("starter-") ? "Starter styles keep their names — duplicate it first." : "That style isn't here any more.");
          const name = typeof body.name === "string" ? body.name.replace(/\s+/g, " ").trim().slice(0, 48) : "";
          if (!name) throw new HttpError(400, "Give it a name.");
          s.name = name;
          s.updatedAt = now;
          return s;
        }
        case "delete": {
          if (id.startsWith("starter-")) throw new HttpError(400, "Starter styles can't be deleted — unfavourite it to move it down the list.");
          const before = doc.styles.length;
          doc.styles = doc.styles.filter((s) => s.id !== id);
          if (doc.styles.length === before) throw new HttpError(404, "That style isn't here any more.");
          return null;
        }
        case "favorite":
        case "use":
        case "preview": {
          const s = own(id);
          if (s) {
            if (action === "favorite") s.favorite = body.on === true ? true : undefined;
            if (action === "use") {
              s.uses += 1;
              s.lastUsedAt = now;
            }
            if (action === "preview") s.previewAssetId = idOf(body.assetId) || s.previewAssetId;
            return s;
          }
          if (!id.startsWith("starter-") || !any(id)) throw new HttpError(404, "That style isn't here any more.");
          const mark = (doc.starterMarks[id] ??= {});
          if (action === "favorite") mark.favorite = body.on === true;
          if (action === "use") {
            mark.uses = (mark.uses ?? 0) + 1;
            mark.lastUsedAt = now;
          }
          return any(id)!;
        }
        default:
          throw new HttpError(400, "Unknown action.");
      }
    });
    const doc = await readCreate(user.id);
    return Response.json({ style, styles: allStyles(doc) });
  } catch (err) {
    return errorResponse(err);
  }
}
