import { caller } from "@/lib/images-videos/server/access";
import { bad, id, readBody, route } from "@/lib/images-videos/server/http";
import { finishComment, ownerComment, readComment } from "@/lib/images-videos/server/rooms";

export const dynamic = "force-dynamic";
type P = { id: string };

export const POST = route<P>("images-videos/rooms/comments", async (req, p) => {
  const who = await caller();
  return ownerComment(who, id(p.id, "that room"), readComment(await readBody(req, 10_000)));
});

export const PATCH = route<P>("images-videos/rooms/comments", async (req, p) => {
  const who = await caller(), b = await readBody(req, 2_000);
  if (typeof b.done !== "boolean") throw bad("Say whether the note is done.");
  return finishComment(who, id(p.id, "that room"), id(b.id, "that note"), b.done);
});
