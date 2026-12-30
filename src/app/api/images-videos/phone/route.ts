import { caller } from "@/lib/images-videos/server/access";
import { phoneAct, phoneView } from "@/lib/images-videos/server/care";
import { bad, ids, readBody, route } from "@/lib/images-videos/server/http";

export const dynamic = "force-dynamic";

export const GET = route("images-videos/phone", async () => phoneView(await caller()));

export const POST = route("images-videos/phone", async (req) => {
  const who = await caller(), b = await readBody(req, 500_000);
  if ((b.asked === undefined) === (b.gone === undefined)) throw bad("Pick which photos first.");
  return phoneAct(who, b.asked !== undefined ? { asked: ids(b.asked, 5000) } : { gone: ids(b.gone, 5000) });
});
