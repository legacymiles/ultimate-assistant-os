import { anyone } from "@/lib/images-videos/server/access";
import { bad, id, readBody, route, text } from "@/lib/images-videos/server/http";
import { clientSide, guestAct, guestRoom, readComment, type GuestAct } from "@/lib/images-videos/server/rooms";

export const dynamic = "force-dynamic";
type P = { id: string };

export const GET = route<P>("images-videos/guest", async (_req, p) => {
  const who = await anyone(), roomId = id(p.id, "that room");
  return guestRoom(await clientSide(who, roomId), roomId);
});

export const POST = route<P>("images-videos/guest", async (req, p) => {
  const who = await anyone(), roomId = id(p.id, "that room"), b = await readBody(req, 10_000), act: GuestAct = {};
  if (b.comment !== undefined) act.comment = readComment(b.comment);
  if (b.decision !== undefined) {
    const d = (b.decision ?? {}) as Record<string, unknown>;
    if (d.decision !== "approved" && d.decision !== "changes") throw bad("Say yes, or ask for changes.");
    act.decision = { versionId: id(d.versionId, "that version"), decision: d.decision, note: d.note === undefined || d.note === null || d.note === "" ? null : text(d.note, 2000, "the note") };
  }
  if (b.recognition !== undefined) {
    if (typeof b.recognition !== "boolean") throw bad("That switch didn't come through right.");
    act.recognition = b.recognition;
  }
  if (Object.keys(act).length !== 1) throw bad("One thing at a time: a note, an answer, or the face switch.");
  return guestAct(await clientSide(who, roomId), roomId, act);
});
