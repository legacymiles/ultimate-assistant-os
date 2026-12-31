import { caller } from "@/lib/images-videos/server/access";
import { cleanupAct, cleanupView } from "@/lib/images-videos/server/care";
import { bad, ids, readBody, route } from "@/lib/images-videos/server/http";

export const dynamic = "force-dynamic";

export const GET = route("images-videos/cleanup", async () => cleanupView(await caller()));

export const POST = route("images-videos/cleanup", async (req) => {
  const who = await caller(), b = await readBody(req, 100_000);
  const act = { remove: ids(b.remove ?? []), keep: ids(b.keep ?? []), restore: ids(b.restore ?? []) };
  if (!act.remove.length && !act.keep.length && !act.restore.length) throw bad("Pick a photo first.");
  return cleanupAct(who, act);
});
