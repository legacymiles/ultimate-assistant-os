import { caller } from "@/lib/images-videos/server/access";
import { readBody, route } from "@/lib/images-videos/server/http";
import { albumViews, makeAlbum } from "@/lib/images-videos/server/library";

export const GET = route("images-videos/albums/list", async () => albumViews(await caller()));
export const POST = route("images-videos/albums/make", async (req) => makeAlbum(await caller(), await readBody(req, 10_000)));
