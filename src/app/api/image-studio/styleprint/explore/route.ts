import { caller, errorResponse } from "@/lib/image-studio/styleprint/server/access";
import { listFavorites, listFollowing, listPublished } from "@/lib/image-studio/styleprint/server/store";
import { categoryCounts, creators, shelves } from "@/lib/image-studio/styleprint/explore";

export const runtime = "nodejs";

// GET /api/image-studio/styleprint/explore
// The discovery wall: every PUBLISHED style that has not been taken down, with
// the shelves already worked out, plus which of them this viewer has
// favourited and whose work they follow.
//
// Private styles never reach this route — the store's listPublished() filters
// on the column, and row-level security would refuse them a second time.
export async function GET() {
  try {
    const who = await caller();
    const styles = await listPublished();
    const [favorites, following] = who ? await Promise.all([listFavorites(who.id), listFollowing(who.id)]) : [[], []];
    return Response.json({
      styles,
      shelves: shelves(styles),
      creators: creators(styles),
      categories: categoryCounts(styles),
      favorites,
      following,
    });
  } catch (err) {
    return errorResponse(err);
  }
}
