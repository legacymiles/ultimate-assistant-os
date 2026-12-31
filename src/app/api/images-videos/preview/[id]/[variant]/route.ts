import { anyone } from "@/lib/images-videos/server/access";
import { route } from "@/lib/images-videos/server/http";
import { previewResponse } from "@/lib/images-videos/server/library";

export const GET = route<{ id: string; variant: string }>("images-videos/preview", async (_req, p) => previewResponse(await anyone(), p.id, p.variant));
