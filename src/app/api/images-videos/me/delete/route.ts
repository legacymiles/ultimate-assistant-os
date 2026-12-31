import { anyone } from "@/lib/images-videos/server/access";
import { bad, readBody, route } from "@/lib/images-videos/server/http";
import { deleteEverything } from "@/lib/images-videos/server/me";

export const dynamic = "force-dynamic";

/** Open to a client too: leaving is everyone's right, and it only ever touches their own rows. */
export const POST = route("images-videos/me/delete", async (req) => {
  const who = await anyone();
  if ((await readBody(req, 1_000)).confirm !== "DELETE") throw bad("Type DELETE in capital letters to go ahead.");
  return deleteEverything(who);
});
