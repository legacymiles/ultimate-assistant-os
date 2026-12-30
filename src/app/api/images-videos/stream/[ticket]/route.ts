import { anyone, machine } from "@/lib/images-videos/server/access";
import { stream } from "@/lib/images-videos/server/drive/play";
import { route } from "@/lib/images-videos/server/http";

export const GET = route<{ ticket: string }>("images-videos/stream", async (req, { ticket }) =>
  stream(ticket, req.headers.get("range"), anyone, () => machine(req, "IMAGES_VIDEOS_PC_TOKEN")));
