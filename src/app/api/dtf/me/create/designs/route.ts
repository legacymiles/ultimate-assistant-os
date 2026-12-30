// GET  /api/dtf/me/create/designs — the caller's design library, newest first.
// POST /api/dtf/me/create/designs — { action, ... }:
//      save { design }               a new design, or the whole design after an edit (versions append, never overwrite)
//      rename { id, name } · duplicate { id } · delete { id } · favorite { id, on }
//
// A design's pictures are DTF assets the caller owns; a version pointing at
// anyone else's asset is dropped, never stored.
import { errorResponse, HttpError, requireUser } from "@/lib/dtf/server/access";
import { changeCreate, readCreate } from "@/lib/dtf/server/create";
import { getAsset } from "@/lib/dtf/server/store";
import { cleanDesign, duplicateDesign, libraryList } from "@/lib/dtf/create/library";

export const dynamic = "force-dynamic";

const idOf = (v: unknown) => (typeof v === "string" && /^[A-Za-z0-9_-]{4,80}$/.test(v) ? v : "");

export async function GET() {
  try {
    const user = await requireUser();
    const doc = await readCreate(user.id);
    return Response.json({ designs: libraryList(doc.designs) });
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
    let design = action === "save" ? cleanDesign(body.design, now) : null;
    if (action === "save") {
      if (!design) throw new HttpError(400, "There's no artwork in that design to save yet.");
      // Only the caller's own pictures may be named in a version.
      const checked = await Promise.all(design.versions.map(async (v) => ((await getAsset(v.assetId).catch(() => null))?.userId === user.id ? v : null)));
      const versions = checked.filter((v): v is NonNullable<typeof v> => Boolean(v));
      if (!versions.length) throw new HttpError(400, "That artwork couldn't be found in your uploads — draw it again.");
      design = { ...design, versions, current: Math.min(design.current, versions.length - 1) };
    }
    const out = await changeCreate(user.id, (doc) => {
      const find = () => doc.designs.find((d) => d.id === id);
      switch (action) {
        case "save": {
          const i = doc.designs.findIndex((d) => d.id === design!.id);
          if (i >= 0) doc.designs[i] = { ...design!, createdAt: doc.designs[i].createdAt, favorite: design!.favorite ?? doc.designs[i].favorite };
          else doc.designs.unshift(design!);
          return doc.designs.find((d) => d.id === design!.id)!;
        }
        case "rename": {
          const d = find();
          if (!d) throw new HttpError(404, "That design isn't here any more.");
          const name = typeof body.name === "string" ? body.name.replace(/\s+/g, " ").trim().slice(0, 60) : "";
          if (!name) throw new HttpError(400, "Give it a name.");
          d.name = name;
          d.updatedAt = now;
          return d;
        }
        case "duplicate": {
          const d = find();
          if (!d) throw new HttpError(404, "That design isn't here any more.");
          const copy = duplicateDesign(d, now, doc.designs.map((x) => x.name));
          doc.designs.unshift(copy);
          return copy;
        }
        case "delete": {
          const before = doc.designs.length;
          doc.designs = doc.designs.filter((d) => d.id !== id);
          if (doc.designs.length === before) throw new HttpError(404, "That design isn't here any more.");
          return null;
        }
        case "favorite": {
          const d = find();
          if (!d) throw new HttpError(404, "That design isn't here any more.");
          d.favorite = body.on === true ? true : undefined;
          return d;
        }
        default:
          throw new HttpError(400, "Unknown action.");
      }
    });
    return Response.json({ design: out });
  } catch (err) {
    return errorResponse(err);
  }
}
