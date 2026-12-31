import { caller } from "@/lib/images-videos/server/access";
import { id, readBody, route } from "@/lib/images-videos/server/http";
import { albumDetail, changeAlbum, removeAlbum } from "@/lib/images-videos/server/library";

export const GET = route<{ id: string }>("images-videos/albums/open", async (req, p) =>
  albumDetail(await caller(), id(p.id, "that album"), new URL(req.url).searchParams.get("cursor")));
export const PATCH = route<{ id: string }>("images-videos/albums/change", async (req, p) => changeAlbum(await caller(), id(p.id, "that album"), await readBody(req, 100_000)));
export const DELETE = route<{ id: string }>("images-videos/albums/remove", async (_req, p) => removeAlbum(await caller(), id(p.id, "that album")));
