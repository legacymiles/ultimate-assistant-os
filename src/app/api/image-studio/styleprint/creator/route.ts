import { caller, errorResponse, HttpError } from "@/lib/image-studio/styleprint/server/access";
import { countFollowers, listByCreator, listFollowing } from "@/lib/image-studio/styleprint/server/store";

export const runtime = "nodejs";

// GET /api/image-studio/styleprint/creator?id=<userId>
// A creator's public page: the styles they have PUBLISHED, how many people
// follow them, and whether you do.
//
// listByCreator() filters on published-and-not-removed in the query, so a
// creator's private work is not merely hidden by the page — it never leaves
// the database. Their email is never part of this answer either; a handle is.
export async function GET(req: Request) {
  try {
    const id = new URL(req.url).searchParams.get("id") ?? "";
    if (!/^[A-Za-z0-9_-]{4,80}$/.test(id)) throw new HttpError(400, "That isn't a creator id.");
    const who = await caller();
    const [styles, followers, following] = await Promise.all([
      listByCreator(id),
      countFollowers(id),
      who ? listFollowing(who.id) : Promise.resolve<string[]>([]),
    ]);
    return Response.json({
      creator: {
        id,
        handle: styles[0]?.creator ?? "Unknown creator",
        styles: styles.length,
        uses: styles.reduce((a, s) => a + s.uses, 0),
        favorites: styles.reduce((a, s) => a + s.favorites, 0),
        since: styles.length ? styles[styles.length - 1].createdAt : null,
        followers,
      },
      styles,
      following: following.includes(id),
      isMe: Boolean(who && who.id === id),
    });
  } catch (err) {
    return errorResponse(err);
  }
}
