import "server-only";

// ---------------------------------------------------------------------------
// Where Game Studio projects live: one server document per account
// (public.server_docs, service role, no migration), or a file under the data
// directory locally. The Studio tab, Jarvis chat and Claude Code's connector
// all resolve to the same account id, so they all see the same projects —
// that is what makes Game Studio the one home for a game.
// ---------------------------------------------------------------------------

import { readDoc, writeDoc } from "@/lib/server/docStore";
import { dataDir } from "@/lib/recall/dataDir";
import { SEED_PROJECTS } from "../seeds";
import type { GameProject } from "../types";

export interface GameStudioDoc {
  v: 1;
  projects: GameProject[];
}

function docName(uid: string): string {
  return `.game-studio.${uid.replace(/[^a-zA-Z0-9-]/g, "")}.json`;
}

/** Seeds fill in missing projects only; a seed never overwrites real work. */
export function withSeeds(doc: GameStudioDoc): GameStudioDoc {
  const have = new Set(doc.projects.map((p) => p.id));
  const add = SEED_PROJECTS.filter((p) => !have.has(p.id));
  // A saved copy of a seeded project keeps its own history, but picks up the
  // preview links the seed gained after it was saved.
  const projects = doc.projects.map((p) => {
    const seed = SEED_PROJECTS.find((x) => x.id === p.id);
    return seed?.previews && !p.previews ? { ...p, previews: seed.previews } : p;
  });
  return { ...doc, projects: [...projects, ...add] };
}

export async function readStudio(uid: string): Promise<GameStudioDoc> {
  const raw = await readDoc<GameStudioDoc>(docName(uid), dataDir());
  const doc: GameStudioDoc = raw && Array.isArray(raw.projects) ? { v: 1, projects: raw.projects } : { v: 1, projects: [] };
  return withSeeds(doc);
}

export async function updateStudio(
  uid: string,
  change: (doc: GameStudioDoc) => GameStudioDoc,
): Promise<GameStudioDoc> {
  const next = change(await readStudio(uid));
  const saved = await writeDoc(docName(uid), dataDir(), next);
  if (!saved) {
    throw new Error("Game Studio could not save on this host. On a deployed site it needs SUPABASE_SERVICE_ROLE_KEY.");
  }
  return next;
}

/** Change one project; throws if it does not exist. Returns the saved project. */
export async function updateProject(
  uid: string,
  id: string,
  change: (p: GameProject) => GameProject,
): Promise<GameProject> {
  let out: GameProject | undefined;
  await updateStudio(uid, (doc) => {
    const i = doc.projects.findIndex((p) => p.id === id);
    if (i < 0) throw new Error(`No Game Studio project "${id}".`);
    out = change(doc.projects[i]);
    const projects = doc.projects.slice();
    projects[i] = out;
    return { ...doc, projects };
  });
  return out!;
}
