import { anyone } from "@/lib/images-videos/server/access";
import { cancelUpload, finishUpload, uploadState } from "@/lib/images-videos/server/drive/uploads";
import { readBody, route } from "@/lib/images-videos/server/http";

type P = { id: string };

export const GET = route<P>("images-videos/uploads/id", async (req, { id }) =>
  uploadState(await anyone(), id, new URL(req.url).searchParams.get("problem") === "full"));

export const POST = route<P>("images-videos/uploads/id", async (req, { id }) => {
  const who = await anyone();
  return finishUpload(who, id, (await readBody(req, 2_000)).sha256);
});

export const DELETE = route<P>("images-videos/uploads/id", async (_req, { id }) => cancelUpload(await anyone(), id));
