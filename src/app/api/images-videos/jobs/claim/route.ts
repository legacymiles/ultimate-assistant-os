import { machine } from "@/lib/images-videos/server/access";
import { route } from "@/lib/images-videos/server/http";
import { claimJob } from "@/lib/images-videos/server/jobs";

export const POST = route("images-videos/jobs/claim", async (req) => {
  machine(req, "IMAGES_VIDEOS_PC_TOKEN");
  return { job: await claimJob() };
});
