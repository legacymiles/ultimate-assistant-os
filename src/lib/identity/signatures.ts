// ---------------------------------------------------------------------------
// Face signatures: the numbers a face is matched by, and who may keep them.
//
// Pure: the same rules run in the sorting tab, in the faces route and in tests.
//
//   - nobody's face is measured until the account holder switches grouping on;
//   - an unnamed signature lives only in that browser, for 30 days at most;
//   - a signature is saved only for a person who is NAMED and allowed
//     (`faceConsent` in Profiles), and a child's only with a guardian's yes;
//   - at most 12 per person, chosen to differ from each other.
// ---------------------------------------------------------------------------

import type { ProfilesData } from "@/lib/profiles/types";
import { isIdentity } from "./registry";

/** Signatures from different models or preparation steps are never compared. */
export const FACE_MODEL = "sface-2021dec-flip-v1";
/** At or above this two faces are taken to be one person. */
export const SAME_AT = 0.5;
/** Between this and SAME_AT the owner is asked. Below it, nothing is said. */
export const ASK_AT = 0.36;
export const MAX_PER_PERSON = 12;
export const UNNAMED_TTL_MS = 30 * 24 * 60 * 60 * 1000;
export const SIGNATURE_LENGTH = 128;

export interface KnownPerson {
  identityId: string;
  name: string;
  signatures: number[][];
}

/** Dot product of two unit vectors = their likeness, -1 to 1. */
export function likeness(a: ArrayLike<number>, b: ArrayLike<number>): number {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i] * b[i];
  return s;
}

/** Scaled to length 1 and rounded, so it is small to store. Null if it is not a face signature. */
export function cleanSignature(v: unknown): number[] | null {
  if (!Array.isArray(v) || v.length !== SIGNATURE_LENGTH || !v.every((x) => typeof x === "number" && Number.isFinite(x))) return null;
  const len = Math.hypot(...(v as number[]));
  if (!(len > 1e-6)) return null;
  return (v as number[]).map((x) => Math.round((x / len) * 1e5) / 1e5);
}

/**
 * How much a face looks like a known person: the mean of the three closest saved
 * signatures. One lucky (or unlucky) pair cannot decide it.
 */
export function scoreAgainst(face: ArrayLike<number>, signatures: readonly ArrayLike<number>[]): number {
  const best = signatures.map((s) => likeness(face, s)).sort((a, b) => b - a).slice(0, 3);
  return best.length ? best.reduce((a, b) => a + b, 0) / best.length : -1;
}

/** Up to `max` signatures that are as unlike each other as possible, keeping the first. */
export function pickDiverse<T extends { signature: ArrayLike<number> }>(items: readonly T[], max = MAX_PER_PERSON): T[] {
  if (items.length <= max) return [...items];
  const chosen = [items[0]];
  const rest = items.slice(1);
  const closest = rest.map((r) => likeness(r.signature, items[0].signature));
  while (chosen.length < max && rest.length) {
    let at = 0;
    for (let i = 1; i < rest.length; i++) if (closest[i] < closest[at]) at = i;
    const [next] = rest.splice(at, 1);
    closest.splice(at, 1);
    chosen.push(next);
    for (let i = 0; i < rest.length; i++) closest[i] = Math.max(closest[i], likeness(rest[i].signature, next.signature));
  }
  return chosen;
}

/** The people Profiles currently allows recognition for. */
export function consentedIds(profiles: ProfilesData | null): Set<string> {
  return new Set(Object.values(profiles?.nodes ?? {}).filter((n) => isIdentity(n) && n.faceConsent?.granted).map((n) => n.id));
}

export type KeepVerdict = "keep" | "name_only" | "ask_guardian";

/** May this person's signature be kept? */
export function mayKeep(q: { remember: boolean; minor: boolean; guardianConfirmed?: boolean }): KeepVerdict {
  if (!q.remember) return "name_only";
  if (!q.minor) return "keep";
  if (q.guardianConfirmed === undefined) return "ask_guardian";
  return q.guardianConfirmed ? "keep" : "name_only";
}
