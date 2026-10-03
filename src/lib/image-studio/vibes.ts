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

// ---------------------------------------------------------------------------
// The verdict contract, and the gate on it.
// ---------------------------------------------------------------------------

export interface VibeLadder {
  family: string;
  style: string;
  vibe: string;
}

export interface VibeRival {
  label: string;
  depth: "family" | "style" | "vibe";
  confidence: number;
  why: string;
}

export interface VibeEvidence {
  /** Hex colours, already filtered to the ones that parse. */
  palette: string[];
  grain: string;
  lighting: string;
  era: string;
  framing: string;
  subject: string;
}

export interface VibeMatch {
  vibeId: string;
  confidence: number;
  why: string;
}

export interface VibeProposal {
  name: string;
  slug: string;
  icon: string;
  brief: string;
  styleBlock: string;
  aspect: Aspect;
  hue: [number, number];
}

export type LoraVerdictKind = "distinctive" | "borderline" | "generic";

export interface LoraVerdict {
  verdict: LoraVerdictKind;
  why: string;
}

export interface VibeVerdict {
  ladder: VibeLadder;
  confidence: { family: number; style: number; vibe: number };
  rivals: VibeRival[];
  evidence: VibeEvidence;
  match: VibeMatch | null;
  proposal: VibeProposal | null;
  lora: LoraVerdict;
}

/** Something survivable the model got wrong. Shown, not thrown. */
export interface VerdictProblem {
  field: string;
  message: string;
}

const ASPECTS: Aspect[] = ["portrait", "square", "landscape"];
const DEPTHS = ["family", "style", "vibe"] as const;
const HEX = /^#[0-9a-fA-F]{6}$/;

/**
 * A trimmed, length-capped string out of anything.
 *
 * `max` is not cosmetic. It is applied BEFORE the invented-id comparison and
 * before the word count on the deepest rung, so a careless cap changes what
 * the gate decides. Two hazards it has to avoid:
 *
 *   A plain slice cuts mid-word, and the mangled sentence flows on into the
 *   shared taxonomy, the Generate picker's pitch and the style suffix — so an
 *   over-long value is backed up to its last word boundary instead. That also
 *   stops truncation dropping a long rung under the six-word floor and
 *   manufacturing a "that is a label" problem that the model did not earn.
 *
 *   Slicing counts UTF-16 units, so a cut between a surrogate pair leaves a
 *   lone surrogate. That is not valid UTF-8, renders as a replacement glyph,
 *   and Postgres rejects it outright inside a jsonb payload — turning a
 *   verbose model into a 500 from the vibe store, which this app may not do.
 */
function str(v: unknown, max: number): string {
  if (typeof v !== "string") return "";
  const trimmed = v.trim();
  if (trimmed.length <= max) return trimmed;

  let cut = trimmed.slice(0, max);
  const last = cut.charCodeAt(cut.length - 1);
  if (last >= 0xd800 && last <= 0xdbff) cut = cut.slice(0, -1);

  // Only back up to a boundary that survives reasonably late, or a single
  // very long token would be erased down to nothing.
  const space = cut.lastIndexOf(" ");
  if (space > max * 0.6) cut = cut.slice(0, space);
  return cut.trimEnd();
}

/**
 * A number out of a model's answer, or NaN when there wasn't one.
 *
 * `Number()` on its own is wrong here: `Number(null)`, `Number("")` and
 * `Number([])` are all 0, and 0 is finite, so the fallbacks below would never
 * fire for an explicitly null field. A null confidence would then paint an
 * empty bar — "certain it is wrong" — where the model actually said nothing.
 */
function numOrNaN(v: unknown): number {
  if (typeof v === "number") return v;
  if (typeof v === "string" && v.trim()) return Number(v);
  return NaN;
}

/**
 * A confidence, however the model expressed it. Models answer 0.94 and 94 with
 * equal conviction, and a 94 read as a probability pins every bar to full.
 */
function num01(v: unknown, fallback: number): number {
  const n = numOrNaN(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(1, Math.max(0, n > 1 ? n / 100 : n));
}

function hueNum(v: unknown, fallback: number): number {
  const n = numOrNaN(v);
  return Number.isFinite(n) ? ((Math.round(n) % 360) + 360) % 360 : fallback;
}

/**
 * Turns whatever the model returned into a verdict, or says why it could not.
 *
 * A string back is a hard failure and the turn is retried or surfaced. An
 * object back is usable, with `problems` listing what was corrected on the
 * way — the UI shows those rather than hiding them, because a silently
 * downgraded answer is how "cartoon" gets back in.
 *
 * @param candidateIds Every vibe id we showed the model. An id outside this
 *   list is dropped: the model may reuse a category, never invent one, and
 *   this is the only thing keeping the shared taxonomy from filling with six
 *   spellings of the same decade.
 */
export function validateVerdict(
  raw: unknown,
  candidateIds: string[],
): { verdict: VibeVerdict; problems: VerdictProblem[] } | string {
  const r = (raw ?? {}) as Record<string, unknown>;
  const problems: VerdictProblem[] = [];

  const ladderRaw = (r.ladder ?? {}) as Record<string, unknown>;
  const ladder: VibeLadder = {
    family: str(ladderRaw.family, 60),
    style: str(ladderRaw.style, 120),
    vibe: str(ladderRaw.vibe, 400),
  };
  if (!ladder.family || !ladder.style || !ladder.vibe) {
    return "The model didn't return all three rungs of the ladder.";
  }
  if (wordCount(ladder.vibe) < MIN_VIBE_WORDS) {
    problems.push({
      field: "ladder.vibe",
      message: `The deepest rung came back as "${str(ladder.vibe, 80)}" — that is a label, not a read.`,
    });
  }

  const confRaw = (r.confidence ?? {}) as Record<string, unknown>;
  const confidence = {
    family: num01(confRaw.family, 0.6),
    style: num01(confRaw.style, 0.5),
    vibe: num01(confRaw.vibe, 0.4),
  };

  // Filtered before capping, not after: a model that leads with blank labels
  // would otherwise spend the whole budget on them and leave an empty rivals
  // row, which reads as a broken UI rather than a quiet model.
  const rivals: VibeRival[] = (Array.isArray(r.rivals) ? r.rivals : [])
    .map((x) => {
      const o = (x ?? {}) as Record<string, unknown>;
      return {
        label: str(o.label, 120),
        depth: DEPTHS.find((d) => d === o.depth) ?? "style",
        confidence: num01(o.confidence, 0.3),
        why: str(o.why, 300),
      };
    })
    .filter((x) => x.label.length > 0)
    .slice(0, 4);

  const evRaw = (r.evidence ?? {}) as Record<string, unknown>;
  const evidence: VibeEvidence = {
    palette: (Array.isArray(evRaw.palette) ? evRaw.palette : [])
      .map((h) => str(h, 9))
      .filter((h) => HEX.test(h))
      .slice(0, 8),
    grain: str(evRaw.grain, 200),
    lighting: str(evRaw.lighting, 200),
    era: str(evRaw.era, 200),
    framing: str(evRaw.framing, 200),
    subject: str(evRaw.subject, 200),
  };

  const allowed = new Set(candidateIds);
  let match: VibeMatch | null = null;
  const matchRaw = (r.match ?? null) as Record<string, unknown> | null;
  const claimedId = matchRaw ? str(matchRaw.vibeId, 80) : "";
  if (claimedId && allowed.has(claimedId)) {
    match = {
      vibeId: claimedId,
      confidence: num01(matchRaw?.confidence, 0.6),
      why: str(matchRaw?.why, 300),
    };
  } else if (r.match) {
    // Any truthy `match` that did not yield a usable id is still an attempt to
    // reuse a category and has to be reported as one. Without this branch a
    // vibeId of 42, {} or [] — or a `match` sent as a bare string, which
    // models do emit — drops silently and a near-duplicate gets minted with
    // nothing on screen. That is the exact failure this gate exists to stop,
    // arriving through a different door than the id-not-in-the-list case.
    problems.push({
      field: "match.vibeId",
      message: claimedId
        ? `The model matched "${claimedId}", which is not a vibe that exists. Treated as a new vibe instead.`
        : "The model's match didn't name a vibe that exists. Treated as a new vibe instead.",
    });
  }

  let proposal: VibeProposal | null = null;
  const propRaw = (r.proposal ?? null) as Record<string, unknown> | null;
  const proposedName = propRaw ? str(propRaw.name, 80) : "";
  if (proposedName) {
    const hueRaw = Array.isArray(propRaw?.hue) ? (propRaw!.hue as unknown[]) : [];
    proposal = {
      name: proposedName,
      slug: slugify(str(propRaw?.slug, 80) || proposedName),
      icon: str(propRaw?.icon, 8) || "✦",
      brief: str(propRaw?.brief, 4000),
      styleBlock: str(propRaw?.styleBlock, 800),
      aspect: ASPECTS.find((a) => a === propRaw?.aspect) ?? "portrait",
      hue: [hueNum(hueRaw[0], 210), hueNum(hueRaw[1], 280)],
    };
    if (!proposal.brief || !proposal.styleBlock) {
      problems.push({
        field: "proposal",
        message: "The proposed vibe came back without a brief, so it cannot become an agent until it is read again.",
      });
    }
  } else if (r.proposal) {
    // `name` is the key this block keys off, so an unnamed proposal vanishes.
    // Say so, or the caller is told nothing was proposed when something was.
    problems.push({
      field: "proposal.name",
      message: "The model proposed a vibe without naming it, so there was nothing to save it as.",
    });
  }

  // Reusing a vibe always beats minting a near-duplicate of it, so when the
  // model hedged by sending both, the match wins.
  if (match && proposal) proposal = null;
  if (!match && !proposal) {
    // The problems found above are the only account of WHY this turn failed,
    // and a bare sentence throws them away — so a caller would be told
    // "neither matched nor proposed" when what actually happened is that the
    // model named a vibe that does not exist. Both routes and the Lab surface
    // this string directly, so it has to be the real reason.
    const found = problems.map((p) => p.message).join(" ");
    return found
      ? `${found} Nothing was left to save.`
      : "The model neither matched an existing vibe nor proposed a new one.";
  }

  const loraRaw = (r.lora ?? {}) as Record<string, unknown>;
  const lora: LoraVerdict = {
    verdict:
      loraRaw.verdict === "distinctive" || loraRaw.verdict === "generic"
        ? loraRaw.verdict
        : "borderline",
    why: str(loraRaw.why, 400),
  };

  return { verdict: { ladder, confidence, rivals, evidence, match, proposal, lora }, problems };
}

// ---------------------------------------------------------------------------
// The seed merge.
//
// Kept here rather than in vibe-store.ts because it is that file's only real
// rule, and a rule deserves a test. The rule: for a built-in, code wins on
// identity, and counters come from the row.
// ---------------------------------------------------------------------------

/** A row's shape, structurally — so this file never imports a server module. */
export interface VibeRowLike {
  id: string;
  name: string;
  family: string;
  style: string;
  vibe: string;
  brief: string;
  style_block: string;
  aspect: string;
  model: string;
  hue: number[] | null;
  icon: string;
  kind: string;
  uses: number;
  dataset_count: number;
  cover_path: string | null;
  created_by: string | null;
  created_at: string;
}

function rowToVibe(r: VibeRowLike): Vibe {
  const hue = Array.isArray(r.hue) && r.hue.length >= 2 ? r.hue : [210, 280];
  return {
    id: r.id,
    name: r.name,
    family: r.family ?? "",
    style: r.style ?? "",
    vibe: r.vibe ?? "",
    brief: r.brief ?? "",
    styleBlock: r.style_block ?? "",
    aspect: ASPECTS.find((a) => a === r.aspect) ?? "portrait",
    model: r.model ?? "",
    hue: [hueNum(hue[0], 210), hueNum(hue[1], 280)],
    icon: r.icon || "✦",
    // Never read from the row. A forged `builtin` must gain nothing by it;
    // only an id present in the seed is built-in, and mergeWithSeed decides.
    kind: "community",
    uses: Number(r.uses) || 0,
    datasetCount: Number(r.dataset_count) || 0,
    coverPath: r.cover_path ?? null,
    createdBy: r.created_by ?? null,
    createdAt: Date.parse(r.created_at ?? "") || 0,
  };
}

/**
 * The registry as the app sees it: every seed vibe, plus every stored row.
 *
 * A stored row whose id is in the seed is a MATERIALISED BUILT-IN — created so
 * samples could be filed against one of the five agents — and contributes only
 * its counters, cover and dates. Its name, ladder, brief and style block come
 * from the seed, so a brief has exactly one home and cannot drift.
 */
export function mergeWithSeed(rows: VibeRowLike[], seed: Vibe[]): Vibe[] {
  const seedById = new Map(seed.map((v) => [v.id, v]));
  const out = new Map<string, Vibe>();

  for (const v of seed) out.set(v.id, { ...v });

  for (const r of rows) {
    const fromRow = rowToVibe(r);
    const builtin = seedById.get(r.id);
    if (builtin) {
      out.set(r.id, {
        ...builtin,
        uses: fromRow.uses,
        datasetCount: fromRow.datasetCount,
        coverPath: fromRow.coverPath ?? builtin.coverPath,
        createdAt: fromRow.createdAt || builtin.createdAt,
      });
    } else {
      out.set(r.id, fromRow);
    }
  }

  // Most-used first, which is what the library is for. The tiebreak matters
  // more than it looks: on a fresh install every row has `uses: 0`, so the
  // tiebreak alone decides what the Generate picker shows first and what
  // `vibes[0]` is. Alphabetical would put Cartoon → Real at the head and
  // Nostalgia — AGENTS[0], and this app's default since it shipped — last,
  // silently changing the default for every caller. Seed order wins instead,
  // and a built-in outranks an equally-unused community vibe because the five
  // are the curated set.
  const seedOrder = new Map(seed.map((v, i) => [v.id, i]));
  const rank = (v: Vibe) => seedOrder.get(v.id) ?? seedOrder.size;
  return [...out.values()].sort(
    (a, b) => b.uses - a.uses || rank(a) - rank(b) || a.name.localeCompare(b.name),
  );
}
