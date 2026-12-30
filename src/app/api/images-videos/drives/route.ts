import { caller } from "@/lib/images-videos/server/access";
import { drives, removeDrive, updateDrives } from "@/lib/images-videos/server/drive";
import { bad, id, ids, readBody, route, text } from "@/lib/images-videos/server/http";

export const GET = route("images-videos/drives", async () => drives((await caller()).id));

export const PATCH = route("images-videos/drives", async (req) => {
  const who = await caller();
  const b = await readBody(req, 20_000);
  if (b.paused !== undefined && typeof b.paused !== "boolean") throw bad("That didn't come through right.");
  await updateDrives(who.id, {
    order: b.order === undefined ? undefined : ids(b.order, 50),
    id: b.id === undefined ? undefined : id(b.id, "that Drive"),
    paused: b.paused as boolean | undefined,
    label: b.label === undefined ? undefined : b.label === "" ? "" : text(b.label, 60, "a name"),
  });
  return drives(who.id);
});

export const DELETE = route("images-videos/drives", async (req) => {
  const who = await caller();
  await removeDrive(who.id, id(new URL(req.url).searchParams.get("id"), "that Drive"));
  return drives(who.id);
});
