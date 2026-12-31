import { caller } from "@/lib/images-videos/server/access";
import { id, readBody, route } from "@/lib/images-videos/server/http";
import { changeFile, fileDetail } from "@/lib/images-videos/server/library";

export const GET = route<{ id: string }>("images-videos/files/open", async (_req, p) => fileDetail(await caller(), id(p.id, "that photo")));
export const PATCH = route<{ id: string }>("images-videos/files/change", async (req, p) => changeFile(await caller(), id(p.id, "that photo"), await readBody(req, 10_000)));
