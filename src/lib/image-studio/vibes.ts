// ---------------------------------------------------------------------------
// Image Studio — the vibe registry's types and pure logic.
//
// A vibe is one named look. The five hand-written agents are vibes flagged
// `builtin`; everything the Vibe Lab names is a vibe flagged `community`, and
// they are the same shape on purpose — the matcher has one list to check
// against, and the Generate picker draws both from one array.
//
// Nothing here touches the network, storage or the DOM, so the rules that
// matter can be tested: that a model cannot invent a category, and that it
// cannot answer "cartoon".
// ---------------------------------------------------------------------------

import type { Aspect, ImageAgent } from "./agents";

export type VibeKind = "builtin" | "community";

/** Samples needed before a vibe's dataset is worth training on. */
export const TRAINABLE_AT = 20;

/** The shortest the deepest rung may be. Below this it is a label, not a read. */
export const MIN_VIBE_WORDS = 6;

export interface Vibe {
  id: string;
  name: string;
  /** Coarsest rung — "photography", "animation", "illustration". */
  family: string;
  /** Middle rung — "cel anime", "vintage film". */
  style: string;
  /** Deepest rung. A sentence, never a noun. */
  vibe: string;
  /** System prompt that rewrites a request in this look. */
  brief: string;
  /** Style suffix used when nothing rewrote the prompt. */
  styleBlock: string;
  aspect: Aspect;
  model: string;
  hue: [number, number];
  icon: string;
  kind: VibeKind;
  uses: number;
  datasetCount: number;
  coverPath: string | null;
  createdBy: string | null;
  createdAt: number;
}

/** The compact form handed to the model so it can match instead of invent. */
export interface VibeCandidate {
  id: string;
  name: string;
  family: string;
  style: string;
  vibe: string;
}

export function toCandidate(v: Vibe): VibeCandidate {
  return { id: v.id, name: v.name, family: v.family, style: v.style, vibe: v.vibe };
}

/** Words, not characters. The filter is what makes a blank string count 0. */
export function wordCount(s: string): number {
  return s.trim().split(/\s+/).filter(Boolean).length;
}

export function slugify(name: string): string {
  const slug = name
    .toLowerCase()
    // NFKD splits an accented letter into its base plus a combining mark, so
    // dropping the marks leaves "Cinéma" as "cinema" instead of "cinma".
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    // Apostrophes are removed BEFORE the hyphenation below, or "90's" slugs
    // as "90-s".
    .replace(/['\u2019]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48)
    // Trimmed a second time: the slice can cut mid-separator and leave the
    // slug ending in a hyphen, which the trim above ran too early to catch.
    .replace(/-+$/g, "");
  return slug || "vibe";
}

/**
 * A free slug near `base`.
 *
 * Collisions are expected rather than exceptional: two people photographing
 * the same decade will land on the same name, and the second one must still
 * get a row.
 */
export function uniqueSlug(base: string, taken: Iterable<string>): string {
  const used = new Set(taken);
  if (!used.has(base)) return base;
  for (let n = 2; n < 1000; n++) {
    const next = `${base}-${n}`;
    if (!used.has(next)) return next;
  }
  return `${base}-${Date.now()}`;
}

/**
 * How far a vibe's dataset is from being worth training on.
 *
 * The `|| 0` absorbs a NaN count, and the floor stops a fractional row count
 * from reading as a fraction of an image.
 */
export function datasetProgress(datasetCount: number): { count: number; needed: number; trainable: boolean } {
  const count = Math.max(0, Math.floor(datasetCount || 0));
  return { count, needed: Math.max(0, TRAINABLE_AT - count), trainable: count >= TRAINABLE_AT };
}

/** A vibe, in the shape the composer and both existing routes already read. */
export function vibeToAgent(v: Vibe): ImageAgent {
  return {
    id: v.id,
    name: v.name,
    icon: v.icon,
    pitch: v.vibe,
    examples: [],
    brief: v.brief,
    styleBlock: v.styleBlock,
    model: v.model,
    aspect: v.aspect,
    hue: v.hue,
  };
}
