import "server-only";

// Which face he wears, when the owner has chosen one.
//
//   .realtime-agent-anam-face.json   (server_docs, service role only)
//
// It holds an avatar id and enough to show it — never a photograph. The
// uploaded picture is sent straight to Anam and is not kept here: Anam returns
// its own hosted still, and keeping a second copy of somebody's face would be
// a second place for it to leak from.
//
// Not per-account, deliberately: one Anam organisation, one gallery of faces,
// and this page is owner-only in `routeAccess`. The day it is shared, this is
// the file that grows a uid.

import { readDoc, writeDoc } from "@/lib/server/docStore";
import { dataDir } from "@/lib/recall/dataDir";

const DOC = ".realtime-agent-anam-face.json";

export interface ChosenFace {
  id: string;
  name: string;
  /** Anam's own hosted still, which expires — treated as a hint, never a source of truth. */
  image: string | null;
  chosenAt: string;
}

const CACHE_MS = 15_000;
let cache: { at: number; face: ChosenFace | null } | null = null;

export async function chosenFace(): Promise<ChosenFace | null> {
  if (cache && Date.now() - cache.at < CACHE_MS) return cache.face;
  let face: ChosenFace | null = null;
  try {
    const raw = await readDoc<ChosenFace>(DOC, dataDir());
    if (raw && typeof raw.id === "string" && raw.id) {
      face = {
        id: raw.id,
        name: typeof raw.name === "string" && raw.name ? raw.name : raw.id,
        image: typeof raw.image === "string" && raw.image ? raw.image : null,
        chosenAt: typeof raw.chosenAt === "string" ? raw.chosenAt : "",
      };
    }
  } catch {
    // Unreadable means "none chosen", which falls back to the gallery — the
    // behaviour the page had before any of this existed.
  }
  cache = { at: Date.now(), face };
  return face;
}

export async function chooseFace(face: { id: string; name: string; image: string | null }): Promise<boolean> {
  const next: ChosenFace = { ...face, chosenAt: new Date().toISOString() };
  try {
    const ok = await writeDoc(DOC, dataDir(), next);
    if (ok) cache = { at: Date.now(), face: next };
    return ok;
  } catch {
    return false;
  }
}

/** Back to whatever the gallery offers first. */
export async function forgetFace(): Promise<boolean> {
  try {
    const ok = await writeDoc(DOC, dataDir(), {});
    if (ok) cache = { at: Date.now(), face: null };
    return ok;
  } catch {
    return false;
  }
}
