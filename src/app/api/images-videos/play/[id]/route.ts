import { anyone } from "@/lib/images-videos/server/access";
import { playTicket } from "@/lib/images-videos/server/drive/play";
import { readBody, route } from "@/lib/images-videos/server/http";

export const POST = route<{ id: string }>("images-videos/play", async (req, { id }) => {
  const who = await anyone();
  return playTicket(who, id, (await readBody(req, 1_000)).download === true);
});
