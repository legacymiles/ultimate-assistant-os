import { caller } from "@/lib/images-videos/server/access";
import { currentLocation, receiptFor, restoreLocation, verifyLocation } from "@/lib/images-videos/server/drive";
import { Fail, id, notFound, readBody, route } from "@/lib/images-videos/server/http";

// POST → Receipt, asking Drive now. {restore:true} first brings it back from Drive's bin.
export const POST = route<{ id: string }>("images-videos/files/check", async (req, params) => {
  const who = await caller();
  const mediaId = id(params.id, "that file");
  const restore = (await readBody(req, 1_000)).restore === true;
  if (!(await who.db.get("media_files", { id: mediaId }))) throw notFound("that file");
  const loc = await currentLocation(who.id, mediaId);
  if (!loc) throw new Fail(404, "not_in_drive", "This one isn't in Drive yet.", { label: "See uploads", href: "/apps/images-videos/storage" });
  return receiptFor(who.id, restore ? await restoreLocation(loc) : await verifyLocation(loc.id));
});
