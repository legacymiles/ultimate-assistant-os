import { caller } from "@/lib/images-videos/server/access";
import { route } from "@/lib/images-videos/server/http";
import { pileViews } from "@/lib/images-videos/server/library";

export const GET = route("images-videos/piles/list", async () => pileViews(await caller()));
