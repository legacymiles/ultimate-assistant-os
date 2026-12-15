// ---------------------------------------------------------------------------
// The asset manifest: what a game needs, what it has, where each piece came
// from, and whether a character's rig can actually play the moves assigned to
// it. A missing asset is never quietly swapped for a random stand-in: it is
// either `missing` (blocks the asset gate) or a tracked `placeholder` (blocks
// the final gate until replaced).
// ---------------------------------------------------------------------------

import type {
  AssetEntry,
  AssetManifest,
  AssetStatus,
  Blueprint,
  MoveRole,
} from "./types";

export const READY: AssetStatus[] = ["sourced", "generated", "approved"];

export function isReady(a: AssetEntry): boolean {
  return READY.includes(a.status);
}

export function upsertAsset(m: AssetManifest, a: AssetEntry): AssetManifest {
  const i = m.entries.findIndex((e) => e.id === a.id);
  if (i < 0) return { entries: [...m.entries, a] };
  const entries = m.entries.slice();
  // usedIn is a union, never a replacement: two maps can share a shelf.
  const usedIn = Array.from(new Set([...entries[i].usedIn, ...a.usedIn]));
  entries[i] = { ...entries[i], ...a, usedIn };
  return { entries };
}

export function setStatus(
  m: AssetManifest,
  id: string,
  status: AssetStatus,
  note?: string,
): AssetManifest {
  return {
    entries: m.entries.map((e) =>
      e.id === id
        ? {
            ...e,
            status,
            notes: note ?? e.notes,
            placeholder: status === "placeholder" ? e.placeholder : undefined,
          }
        : e,
    ),
  };
}

export interface ManifestSummary {
  total: number;
  required: number;
  ready: number;
  missing: AssetEntry[];
  placeholders: AssetEntry[];
  unlicensed: AssetEntry[];
  byKind: Record<string, { total: number; ready: number }>;
}

export function summarize(m: AssetManifest): ManifestSummary {
  const byKind: ManifestSummary["byKind"] = {};
  for (const e of m.entries) {
    const k = (byKind[e.kind] ??= { total: 0, ready: 0 });
    k.total += 1;
    if (isReady(e)) k.ready += 1;
  }
  return {
    total: m.entries.length,
    required: m.entries.filter((e) => e.required).length,
    ready: m.entries.filter(isReady).length,
    missing: m.entries.filter((e) => e.required && e.status === "missing"),
    placeholders: m.entries.filter((e) => e.status === "placeholder"),
    // A sourced file with no licence on record cannot ship.
    unlicensed: m.entries.filter(
      (e) =>
        (e.status === "sourced" || e.status === "approved") &&
        e.source &&
        !["procedural", "blender", "wangp", "upload"].includes(e.source.kind) &&
        !e.source.license,
    ),
    byKind,
  };
}

export interface CompatProblem {
  character: string;
  model?: string;
  move: MoveRole;
  problem: string;
}

/**
 * Can each character's rig play every required move? A move is covered when
 * the character's own model has a clip for that role, or a separate animation
 * asset on the SAME skeleton family has one. A Mixamo clip on a quadruped is
 * the classic silent failure — this is where it gets caught.
 */
export function rigCoverage(bp: Blueprint): CompatProblem[] {
  const problems: CompatProblem[] = [];
  const byId = new Map(bp.assets.entries.map((e) => [e.id, e]));
  const anims = bp.assets.entries.filter((e) => e.kind === "animation");

  for (const ch of bp.visual.characters) {
    const model = ch.model ? byId.get(ch.model) : undefined;
    const needs = bp.animation.moves.filter(
      (mv) => mv.required && (mv.for.includes("*") || mv.for.includes(ch.id)),
    );
    if (!model) {
      for (const mv of needs) {
        problems.push({ character: ch.id, move: mv.role, problem: "No model assigned." });
      }
      continue;
    }
    for (const mv of needs) {
      if (mv.source === "procedural") continue;
      const own = model.clips?.some((c) => c.role === mv.role);
      if (own) continue;
      const shared = anims.find(
        (a) =>
          a.skeleton &&
          model.skeleton &&
          a.skeleton === model.skeleton &&
          a.clips?.some((c) => c.role === mv.role),
      );
      if (shared) continue;
      const wrongRig = anims.find(
        (a) => a.clips?.some((c) => c.role === mv.role) && a.skeleton !== model.skeleton,
      );
      problems.push({
        character: ch.id,
        model: model.id,
        move: mv.role,
        problem: wrongRig
          ? `Only ${wrongRig.name} has a "${mv.role}" clip, and it is on the ${wrongRig.skeleton ?? "unknown"} skeleton, not ${model.skeleton ?? "unknown"}.`
          : `No "${mv.role}" clip on ${model.name} and none on its skeleton.`,
      });
    }
  }
  return problems;
}

/** Map a clip's own name to a move role. Clip names in the wild are messy. */
export function roleForClip(name: string): MoveRole | null {
  const n = name.toLowerCase().replace(/^.*\|/, "");
  const rules: [RegExp, MoveRole][] = [
    [/death|die|dead/, "death"],
    [/hit|react|damage|hurt/, "hit"],
    [/jump_?start|jump|leap/, "jump"],
    [/fall|air/, "fall"],
    [/land/, "land"],
    [/attack|bite|punch|kick|slash|shoot|headbutt|sword|claw/, "attack"],
    [/gallop|run|sprint/, "run"],
    [/strafe|side/, "strafe"],
    [/walk|trot/, "walk"],
    [/idle|breath|stand/, "idle"],
    [/wave|dance|yes|no|emote|eat|howl|roar|thumbs/, "emote"],
    [/spell|cast|ability|special/, "ability"],
  ];
  for (const [re, role] of rules) if (re.test(n)) return role;
  return null;
}
