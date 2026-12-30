import { caller } from "@/lib/images-videos/server/access";
import { bad, id, readBody, route, text } from "@/lib/images-videos/server/http";
import { addVersion, setVersionState } from "@/lib/images-videos/server/rooms";
import type { VersionRow } from "@/lib/images-videos/types";

export const dynamic = "force-dynamic";
type P = { id: string };
const STATES: VersionRow["state"][] = ["draft", "shared", "approved", "changes"];

/** A new version starts as a draft: the client sees nothing until it is shared. */
export const POST = route<P>("images-videos/rooms/versions", async (req, p) => {
  const who = await caller(), b = await readBody(req, 5_000);
  return addVersion(who, id(p.id, "that room"), {
    mediaId: id(b.mediaId, "that video"),
    cutName: b.cutName === undefined || b.cutName === null ? "Main" : text(b.cutName, 80, "a name for this cut"),
    note: b.note === undefined || b.note === null || b.note === "" ? null : text(b.note, 1000, "the note"),
  });
});

export const PATCH = route<P>("images-videos/rooms/versions", async (req, p) => {
  const who = await caller(), b = await readBody(req, 2_000), state = STATES.find((s) => s === b.state);
  if (!state) throw bad("Pick draft, shared, approved or changes.");
  return setVersionState(who, id(p.id, "that room"), id(b.id, "that version"), state);
});
