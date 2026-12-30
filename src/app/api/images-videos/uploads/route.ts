import { anyone } from "@/lib/images-videos/server/access";
import { listUploads, startUpload, wantedUploads } from "@/lib/images-videos/server/drive/uploads";
import { readBody, route } from "@/lib/images-videos/server/http";

// GET ?wanted=1 → {wanted: mediaId[]}: kept files Drive does not have yet.
export const GET = route("images-videos/uploads", async (req) => {
  const who = await anyone();
  return new URL(req.url).searchParams.has("wanted") ? { wanted: await wantedUploads(who) } : listUploads(who);
});

export const POST = route("images-videos/uploads", async (req) => {
  const who = await anyone();
  const body = await readBody(req, 20_000);
  return startUpload(who, body, req.headers.get("origin") ?? new URL(req.url).origin);
});
