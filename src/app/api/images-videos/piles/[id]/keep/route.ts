import { caller } from "@/lib/images-videos/server/access";
import { id, readBody, route } from "@/lib/images-videos/server/http";
import { keepPile } from "@/lib/images-videos/server/library";

export const POST = route<{ id: string }>("images-videos/piles/keep", async (req, p) => keepPile(await caller(), id(p.id, "that pile"), await readBody(req, 10_000)));
