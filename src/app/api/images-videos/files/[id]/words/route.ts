import { caller } from "@/lib/images-videos/server/access";
import { id, readBody, route } from "@/lib/images-videos/server/http";
import { addWord, removeWord } from "@/lib/images-videos/server/library";

export const POST = route<{ id: string }>("images-videos/words/add", async (req, p) => addWord(await caller(), id(p.id, "that photo"), await readBody(req, 10_000)));
export const DELETE = route<{ id: string }>("images-videos/words/remove", async (req, p) =>
  removeWord(await caller(), id(p.id, "that photo"), new URL(req.url).searchParams.get("word") ?? ""));
