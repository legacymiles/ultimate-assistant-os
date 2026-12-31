import { tick } from "@/lib/images-videos/caretaker/server";
import { machine } from "@/lib/images-videos/server/access";
import { route } from "@/lib/images-videos/server/http";

export const POST = route("images-videos/caretaker/tick", async (req) => {
  machine(req, "IMAGES_VIDEOS_TICK_TOKEN");
  return tick(new URL(req.url).origin);
});
