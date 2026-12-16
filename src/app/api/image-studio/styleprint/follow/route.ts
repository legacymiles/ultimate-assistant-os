import { errorResponse, HttpError, readJson, requireUser, str } from "@/lib/image-studio/styleprint/server/access";
import { countFollowers, setFollow } from "@/lib/image-studio/styleprint/server/store";

export const runtime = "nodejs";

// POST /api/image-studio/styleprint/follow
// Body: { creatorId, on }  →  { on, followers }
// Follows a creator, or stops. Following is public — a creator page shows a
// count, and you need to be able to see whether you already follow someone —
// but it says nothing about WHAT either of you has made privately.
export async function POST(req: Request) {
  try {
    const who = await requireUser("follow a creator");
    const body = await readJson(req);
    const creatorId = str(body.creatorId, 80);
    if (!creatorId) throw new HttpError(400, "Say which creator.");
    if (creatorId === who.id) throw new HttpError(400, "You already have all your own styles.");
    const on = await setFollow(who.id, creatorId, body.on !== false);
    return Response.json({ on, followers: await countFollowers(creatorId) });
  } catch (err) {
    return errorResponse(err);
  }
}
