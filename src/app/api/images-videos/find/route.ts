import { caller } from "@/lib/images-videos/server/access";
import { route } from "@/lib/images-videos/server/http";
import { find } from "@/lib/images-videos/server/library";

export const GET = route("images-videos/find", async (req) => find(await caller(), new URL(req.url).searchParams));
