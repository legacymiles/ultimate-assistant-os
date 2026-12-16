import { caller, errorResponse } from "@/lib/image-studio/styleprint/server/access";
import { listFavorites, listFollowing, listPublished, readOrFallback } from "@/lib/image-studio/styleprint/server/store";
import { seedStyleprints } from "@/lib/image-studio/styleprint/seed";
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
    // Explore is the first screen anyone sees, so it never dead-ends: a database
    // that is unreachable or unmigrated shows the styles the app ships with and
    // says so in a line, instead of an endless shimmer over a 500.
    const lib = await readOrFallback(() => listPublished(), seedStyleprints());
    const styles = lib.value;
    const mine = who
      ? await readOrFallback(() => Promise.all([listFavorites(who.id), listFollowing(who.id)]), [[], []] as [string[], string[]])
      : { value: [[], []] as [string[], string[]] };
    const [favorites, following] = mine.value;
    return Response.json({
      notice: lib.notice,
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
