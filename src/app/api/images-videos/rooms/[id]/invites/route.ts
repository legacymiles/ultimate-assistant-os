import { caller } from "@/lib/images-videos/server/access";
import { bad, id, readBody, route, text } from "@/lib/images-videos/server/http";
import { invite } from "@/lib/images-videos/server/rooms";

export const dynamic = "force-dynamic";

export const POST = route<{ id: string }>("images-videos/rooms/invites", async (req, p) => {
  const who = await caller(), b = await readBody(req, 2_000), email = text(b.email, 254, "their email").toLowerCase();
  if (!/^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>".]{2,}$/.test(email)) throw bad("That email doesn't look right. Check it and try again.");
  if (b.role !== "viewer" && b.role !== "reviewer") throw bad("Choose whether they can only watch, or answer too.");
  return invite(who, id(p.id, "that room"), email, b.role);
});
