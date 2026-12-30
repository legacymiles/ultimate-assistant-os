import { machine } from "@/lib/images-videos/server/access";
import { readBody, route } from "@/lib/images-videos/server/http";
import { finishJob, reviewUploadLink } from "@/lib/images-videos/server/jobs";

// {jobId, wantUpload: bytes} → {url} for a playable copy; otherwise the result of a job.
export const POST = route("images-videos/jobs/result", async (req) => {
  machine(req, "IMAGES_VIDEOS_PC_TOKEN");
  const body = await readBody(req, 5_000_000);
  if (body.wantUpload !== undefined) return reviewUploadLink(body.jobId, body.wantUpload, new URL(req.url).origin);
  return finishJob(body);
});
