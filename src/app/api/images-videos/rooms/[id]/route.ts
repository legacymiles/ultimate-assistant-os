import { caller } from "@/lib/images-videos/server/access";
import { bad, id, readBody, route, text } from "@/lib/images-videos/server/http";
import { changeRoom, roomDetail, type RoomChange } from "@/lib/images-videos/server/rooms";

export const dynamic = "force-dynamic";
type P = { id: string };

export const GET = route<P>("images-videos/rooms/id", async (_req, p) => roomDetail(await caller(), id(p.id, "that room")));

export const PATCH = route<P>("images-videos/rooms/id", async (req, p) => {
  const who = await caller(), roomId = id(p.id, "that room"), b = await readBody(req, 5_000), c: RoomChange = {};
  if (b.name !== undefined) c.name = text(b.name, 80, "their name");
  if (b.state !== undefined) {
    if (b.state !== "open" && b.state !== "archived") throw bad("A room is either open or put away.");
    c.state = b.state;
  }
  for (const k of ["allowUpload", "allowDownload"] as const) {
    if (b[k] === undefined) continue;
    if (typeof b[k] !== "boolean") throw bad("That switch didn't come through right.");
    c[k] = b[k];
  }
  if (b.removeMember !== undefined) c.removeMember = id(b.removeMember, "that person");
  if (b.revokeInvite !== undefined) c.revokeInvite = id(b.revokeInvite, "that invite");
  if (!Object.keys(c).length) throw bad("Nothing to change came through.");
  return changeRoom(who, roomId, c);
});
