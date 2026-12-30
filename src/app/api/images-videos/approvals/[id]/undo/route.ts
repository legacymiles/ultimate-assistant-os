import { caller } from "@/lib/images-videos/server/access";
import { id, route } from "@/lib/images-videos/server/http";
import { undoKeep } from "@/lib/images-videos/server/library";

export const POST = route<{ id: string }>("images-videos/approvals/undo", async (_req, p) => undoKeep(await caller(), id(p.id, "that Keep")));
