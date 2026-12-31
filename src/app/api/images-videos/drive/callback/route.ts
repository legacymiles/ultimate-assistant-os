import { caller } from "@/lib/images-videos/server/access";
import { callback } from "@/lib/images-videos/server/drive/oauth";
import { route } from "@/lib/images-videos/server/http";

export const GET = route("images-videos/drive/callback", async (req) => callback(await caller(), req));
