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

function str(v: unknown, max: number): string {
  return typeof v === "string" ? v.trim().slice(0, max) : "";
}

/**
 * A confidence, however the model expressed it. Models answer 0.94 and 94 with
 * equal conviction, and a 94 read as a probability pins every bar to full.
 */
function num01(v: unknown, fallback: number): number {
  const n = typeof v === "number" ? v : Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(1, Math.max(0, n > 1 ? n / 100 : n));
}

function hueNum(v: unknown, fallback: number): number {
  const n = typeof v === "number" ? v : Number(v);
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
      message: `The deepest rung came back as "${ladder.vibe}" — that is a label, not a read.`,
    });
  }

  const confRaw = (r.confidence ?? {}) as Record<string, unknown>;
  const confidence = {
    family: num01(confRaw.family, 0.6),
    style: num01(confRaw.style, 0.5),
    vibe: num01(confRaw.vibe, 0.4),
  };

  const rivals: VibeRival[] = (Array.isArray(r.rivals) ? r.rivals : [])
    .slice(0, 4)
    .map((x) => {
      const o = (x ?? {}) as Record<string, unknown>;
      return {
        label: str(o.label, 120),
        depth: DEPTHS.find((d) => d === o.depth) ?? "style",
        confidence: num01(o.confidence, 0.3),
        why: str(o.why, 300),
      };
    })
    .filter((x) => x.label.length > 0);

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
  if (claimedId) {
    if (allowed.has(claimedId)) {
      match = {
        vibeId: claimedId,
        confidence: num01(matchRaw?.confidence, 0.6),
        why: str(matchRaw?.why, 300),
      };
    } else {
      problems.push({
        field: "match.vibeId",
        message: `The model matched "${claimedId}", which is not a vibe that exists. Treated as a new vibe instead.`,
      });
    }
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
  }

  // Reusing a vibe always beats minting a near-duplicate of it, so when the
  // model hedged by sending both, the match wins.
  if (match && proposal) proposal = null;
  if (!match && !proposal) {
    return "The model neither matched an existing vibe nor proposed a new one.";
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
