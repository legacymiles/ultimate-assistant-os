// ---------------------------------------------------------------------------
// The store.
//
// localStorage is the read path and Supabase is the second home for the same
// bytes, exactly as every other app here works (src/lib/sync/appState.ts). So
// the vault opens instantly, works with no keys configured, and the same
// features show up on the phone.
//
// Seeds and owner edits live together under one rule: SAME ID WINS. A seeded
// feature the owner edits is written into the store under its own id and from
// then on the stored copy is the feature; the seed is still in the code but
// nothing reads it. A deleted seed is remembered in `hiddenSeeds`, because
// otherwise it reappears on the next reload, which is the most annoying bug a
// vault can have.
// ---------------------------------------------------------------------------

import { loadLocal, saveSynced } from "@/lib/sync/appState";
import { SEED_BOTS, SEED_IDEAS, seedFeatures } from "./seed";
import {
  emptyDraft,
  emptyStore,
  type Bot,
  type Draft,
  type EaWorldStore,
  type Feature,
  type Idea,
} from "./types";

export const EA_WORLD_KEY = "ea-world:v1";

/** Short unique id. Enough for a personal vault; no collision risk in practice. */
export function uid(prefix = "x"): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

/** What is actually on this device, before seeds are folded in. */
export function loadRaw(): EaWorldStore {
  const raw = loadLocal<Partial<EaWorldStore>>(EA_WORLD_KEY, {});
  return {
    bots: Array.isArray(raw.bots) ? raw.bots : [],
    features: Array.isArray(raw.features) ? raw.features : [],
    ideas: Array.isArray(raw.ideas) ? raw.ideas : [],
    draft: { ...emptyDraft(), ...(raw.draft ?? {}) },
    hiddenSeeds: Array.isArray(raw.hiddenSeeds) ? raw.hiddenSeeds : [],
  };
}

export function save(store: EaWorldStore): void {
  saveSynced(EA_WORLD_KEY, store);
}

/**
 * Fold a seed list and a stored list into one, by id.
 *
 * Stored wins, hidden is dropped, and anything stored that has no seed behind
 * it is simply appended — which is the ordinary case for everything the owner
 * adds. Exported because all three collections need exactly this and a second
 * implementation of it would drift.
 */
export function mergeById<T extends { id: string }>(
  seeds: T[],
  stored: T[],
  hidden: string[],
): T[] {
  const hide = new Set(hidden);
  const overrides = new Map(stored.map((x) => [x.id, x]));
  const out: T[] = [];

  for (const seed of seeds) {
    // The override is consumed either way. Skipping the delete on a hidden
    // seed leaves an edited copy in the map, and the loop below then appends
    // it — so deleting a seed you had once edited would resurrect it.
    const override = overrides.get(seed.id);
    overrides.delete(seed.id);
    if (hide.has(seed.id)) continue;
    out.push(override ?? seed);
  }
  // Whatever is left was never a seed: the owner's own entries.
  for (const own of stored) {
    if (overrides.has(own.id)) out.push(own);
  }
  return out;
}

export interface Vault {
  bots: Bot[];
  features: Feature[];
  ideas: Idea[];
  draft: Draft;
  /** True for anything the store holds — i.e. owner-added or owner-edited. */
  isOwn: (id: string) => boolean;
}

/** The whole vault as the UI sees it: seeds and edits already reconciled. */
export function resolve(raw: EaWorldStore): Vault {
  const own = new Set([
    ...raw.bots.map((b) => b.id),
    ...raw.features.map((f) => f.id),
    ...raw.ideas.map((i) => i.id),
  ]);
  return {
    bots: mergeById(SEED_BOTS, raw.bots, raw.hiddenSeeds),
    features: mergeById(seedFeatures(), raw.features, raw.hiddenSeeds),
    ideas: mergeById(SEED_IDEAS, raw.ideas, raw.hiddenSeeds),
    draft: raw.draft,
    isOwn: (id) => own.has(id),
  };
}

export function load(): Vault {
  return resolve(loadRaw());
}

// --- writes ----------------------------------------------------------------
// Each returns the new raw store rather than writing it, so the component
// holds one state and one save path. A seeded record being edited for the
// first time arrives here with no stored copy, so "update" is an upsert.

type Collection = "bots" | "features" | "ideas";

export function upsert<T extends { id: string }>(
  raw: EaWorldStore,
  collection: Collection,
  record: T,
): EaWorldStore {
  const list = raw[collection] as unknown as T[];
  const at = list.findIndex((x) => x.id === record.id);
  const next = at === -1 ? [record, ...list] : list.map((x) => (x.id === record.id ? record : x));
  return { ...raw, [collection]: next } as EaWorldStore;
}

/**
 * Remove a record. A stored record is deleted; a seed is hidden. Both at once
 * for a seed the owner had edited — otherwise the seed comes back.
 */
export function remove(raw: EaWorldStore, collection: Collection, id: string): EaWorldStore {
  const list = raw[collection] as unknown as { id: string }[];
  const seedIds = new Set([
    ...SEED_BOTS.map((b) => b.id),
    ...seedFeatures().map((f) => f.id),
    ...SEED_IDEAS.map((i) => i.id),
  ]);
  const next = {
    ...raw,
    [collection]: list.filter((x) => x.id !== id),
    hiddenSeeds: seedIds.has(id) ? [...new Set([...raw.hiddenSeeds, id])] : raw.hiddenSeeds,
  } as EaWorldStore;
  // Dropping it from the draft too: a bench citing a deleted feature compiles
  // a prompt with a hole in it.
  return {
    ...next,
    draft: {
      ...next.draft,
      featureIds: next.draft.featureIds.filter((x) => x !== id),
      botIds: next.draft.botIds.filter((x) => x !== id),
      ideaIds: next.draft.ideaIds.filter((x) => x !== id),
    },
  };
}

export function setDraft(raw: EaWorldStore, draft: Draft): EaWorldStore {
  return { ...raw, draft };
}

/** Add or remove one id from the draft. The bench's only write. */
export function toggleDraft(
  raw: EaWorldStore,
  kind: "featureIds" | "botIds" | "ideaIds",
  id: string,
): EaWorldStore {
  const list = raw.draft[kind];
  const next = list.includes(id) ? list.filter((x) => x !== id) : [...list, id];
  return { ...raw, draft: { ...raw.draft, [kind]: next } };
}

export { emptyStore };
