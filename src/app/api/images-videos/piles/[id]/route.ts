import { caller } from "@/lib/images-videos/server/access";
import { id, readBody, route } from "@/lib/images-videos/server/http";
import { changePile, pileDetail } from "@/lib/images-videos/server/library";

export const GET = route<{ id: string }>("images-videos/piles/open", async (_req, p) => pileDetail(await caller(), id(p.id, "that pile")));
export const PATCH = route<{ id: string }>("images-videos/piles/change", async (req, p) => changePile(await caller(), id(p.id, "that pile"), await readBody(req, 100_000)));
