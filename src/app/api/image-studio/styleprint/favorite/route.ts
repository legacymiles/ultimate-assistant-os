import { canSee, errorResponse, HttpError, readJson, requireUser } from "@/lib/image-studio/styleprint/server/access";
import { getStyleprint, setFavorite } from "@/lib/image-studio/styleprint/server/store";
import * as v from "@/lib/image-studio/styleprint/server/validate";

export const runtime = "nodejs";

// POST /api/image-studio/styleprint/favorite
// Body: { id, on }  →  { on, favorites }
// Saves a style to Favourites, or takes it out. Returns the state it settled
// on, so a double tap can never leave the heart and the count disagreeing.
export async function POST(req: Request) {
  try {
    const who = await requireUser("save a favourite");
    const body = await readJson(req);
    const id = v.id(body.id, "style id");
    const style = await getStyleprint(id);
    if (!style || !canSee(style, who)) throw new HttpError(404, "That style isn't here, or isn't shared with you.");
    const on = await setFavorite(who.id, id, body.on !== false);
    const after = await getStyleprint(id);
    return Response.json({ on, favorites: after?.favorites ?? style.favorites });
  } catch (err) {
    return errorResponse(err);
  }
}
