// ---------------------------------------------------------------------------
// The preset registry — built-ins, research candidates and the owner's edits,
// with the approval rules in one place.
//
// State is a plain object (`PresetState`) so it can live in the app's synced
// JSON blob (src/lib/sync/appState) and be tested without a browser. Every
// change goes through a function here, and every function returns a NEW state
// with a history entry — nothing mutates a preset in place, so rollback is
// always possible.
//
// THE RULE: only `approveBy("owner", …)` can make a preset `approved`, and the
// research job writes candidates through `fileCandidate`, which clamps status
// to `awaiting-approval` at most. `publishedPresets` returns approved and not
// disabled — the only list a production UI may offer.
// ---------------------------------------------------------------------------

import { BUILT_IN_PRESETS, builtInById } from "./library";
import { CANDIDATE_PRESETS } from "./candidates";
import type { DirectorPreset, PresetStatus } from "./types";

export const PRESET_STATE_KEY = "mv-presets:v1";

export interface PresetState {
  /** Owner-edited or newly created presets, by id. Shadows a built-in of the same id. */
  presets: Record<string, DirectorPreset>;
  /** Status overrides on built-ins and candidates, by id. */
  statuses: Record<string, PresetStatus>;
}

export const emptyPresetState = (): PresetState => ({ presets: {}, statuses: {} });

const RESEARCH_CEILING: PresetStatus[] = ["researching", "in-development", "testing", "awaiting-approval"];

const now = () => new Date().toISOString();

const strip = (p: DirectorPreset): Omit<DirectorPreset, "history"> => {
  const { history: _h, ...rest } = p;
  void _h;
  return rest;
};

/** Every preset known, with the owner's state applied. */
export function allPresets(state: PresetState): DirectorPreset[] {
  const byId = new Map<string, DirectorPreset>();
  for (const p of [...BUILT_IN_PRESETS, ...CANDIDATE_PRESETS]) byId.set(p.id, p);
  for (const p of Object.values(state.presets)) byId.set(p.id, p);
  return [...byId.values()].map((p) => (state.statuses[p.id] ? { ...p, status: state.statuses[p.id] } : p));
}

/** What a production UI may offer: approved and not disabled. */
export function publishedPresets(state: PresetState): DirectorPreset[] {
  return allPresets(state).filter((p) => p.status === "approved");
}

export function presetById(state: PresetState, id: string): DirectorPreset | undefined {
  return allPresets(state).find((p) => p.id === id) ?? builtInById(id);
}

function write(state: PresetState, next: DirectorPreset): PresetState {
  const statuses = { ...state.statuses };
  delete statuses[next.id];
  return { presets: { ...state.presets, [next.id]: next }, statuses };
}

/** Status change with a history line. Approval is owner-only. */
export function setStatus(
  state: PresetState,
  id: string,
  status: PresetStatus,
  by: "owner" | "research" | "system",
  why = "",
): PresetState {
  const p = presetById(state, id);
  if (!p) throw new Error(`No preset "${id}".`);
  if (by !== "owner" && !RESEARCH_CEILING.includes(status)) {
    throw new Error(`Only the owner can set a preset to "${status}".`);
  }
  if (p.status === status) return state;
  return write(state, {
    ...p,
    status,
    history: [...p.history, { at: now(), version: p.version, by, what: `${p.status} → ${status}${why ? `: ${why}` : ""}`, snapshot: strip(p) }],
  });
}

export const approve = (s: PresetState, id: string) => setStatus(s, id, "approved", "owner", "approved for production");
export const reject = (s: PresetState, id: string, why = "") => setStatus(s, id, "rejected", "owner", why);
export const disable = (s: PresetState, id: string) => setStatus(s, id, "disabled", "owner", "taken out of production");

/**
 * The owner edits a preset: new version, old one kept in history. An edit to an
 * approved preset stays approved — the owner is the approver — but an edit from
 * research drops it back to awaiting approval.
 */
export function editPreset(
  state: PresetState,
  id: string,
  patch: Partial<Omit<DirectorPreset, "id" | "version" | "history" | "createdAt">>,
  by: "owner" | "research",
  what: string,
): PresetState {
  const p = presetById(state, id);
  if (!p) throw new Error(`No preset "${id}".`);
  const status: PresetStatus =
    by === "owner" ? (patch.status ?? p.status) : RESEARCH_CEILING.includes(patch.status ?? p.status) ? (patch.status ?? p.status) : "awaiting-approval";
  if (by === "research" && p.status === "approved") {
    // Research may not change a production preset under the owner. It files a
    // new candidate instead.
    throw new Error("Research cannot edit an approved preset; file a new candidate.");
  }
  return write(state, {
    ...p,
    ...patch,
    status,
    version: p.version + 1,
    history: [...p.history, { at: now(), version: p.version + 1, by, what, snapshot: strip(p) }],
  });
}

/** Put a preset back to how it was at `version`. The rollback is itself a version. */
export function rollback(state: PresetState, id: string, version: number): PresetState {
  const p = presetById(state, id);
  if (!p) throw new Error(`No preset "${id}".`);
  const entry = [...p.history].reverse().find((h) => h.snapshot && h.snapshot.version === version);
  if (!entry?.snapshot) throw new Error(`No saved version ${version} of "${id}".`);
  return write(state, {
    ...entry.snapshot,
    version: p.version + 1,
    history: [...p.history, { at: now(), version: p.version + 1, by: "owner", what: `rolled back to v${version}`, snapshot: strip(p) }],
  });
}

/** A new candidate from the research job. Can never arrive approved. */
export function fileCandidate(state: PresetState, candidate: DirectorPreset): PresetState {
  if (presetById(state, candidate.id)) throw new Error(`"${candidate.id}" already exists; research files new ids.`);
  const status = RESEARCH_CEILING.includes(candidate.status) ? candidate.status : "awaiting-approval";
  return write(state, {
    ...candidate,
    status,
    history: [{ at: now(), version: candidate.version, by: "research", what: "filed as a candidate" }],
  });
}

/** Genre and mood are suggestions, never a filter that hides the rest. */
export function recommend(presets: DirectorPreset[], genre: string, mood = ""): DirectorPreset[] {
  const g = genre.toLowerCase();
  const m = mood.toLowerCase();
  const score = (p: DirectorPreset) =>
    (g && p.genres.some((x) => g.includes(x) || x.includes(g)) ? 2 : 0) +
    (m && p.moods.some((x) => m.includes(x) || x.includes(m)) ? 1 : 0) +
    (p.genres.includes("any") ? 0.5 : 0);
  return [...presets].sort((a, b) => score(b) - score(a));
}
