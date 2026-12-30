import { caller } from "@/lib/images-videos/server/access";
import { id, readBody, route } from "@/lib/images-videos/server/http";
import { addNote, removeNote } from "@/lib/images-videos/server/library";

export const POST = route<{ id: string }>("images-videos/notes/add", async (req, p) => addNote(await caller(), id(p.id, "that photo"), await readBody(req, 900_000)));
export const DELETE = route<{ id: string }>("images-videos/notes/remove", async (req, p) =>
  removeNote(await caller(), id(p.id, "that photo"), new URL(req.url).searchParams.get("note") ?? ""));
