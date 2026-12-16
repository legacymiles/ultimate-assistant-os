// ---------------------------------------------------------------------------
// Image Studio › Styleprint — the mixing engine.
//
// Pure. The AI writes the *words* of a mixed facet (server/ai.ts); this file
// decides the SHAPE of the mix — which parent owns which facet, what the
// influences are, and which facets are blendable at all. That split matters:
// the arithmetic has to be the same every time or the sliders are a lie, and
// it has to be testable without a model.
//
// The rule that makes a mix a style rather than two prompts stapled together:
//
//   A HARD facet is taken WHOLE from one parent. Lighting, composition,
//   technique and signature cannot be averaged — "bare on-camera flash" at 70%
//   plus "motivated three-point key" at 30% is not 70% of a lighting setup, it
//   is a sentence describing no lighting setup that exists. The dominant
//   parent wins it outright and the mix SAYS so, so the person can see what
//   was chosen rather than wondering why their slider did nothing.
//
//   A SOFT facet is genuinely blended, with the influences as weights.
// ---------------------------------------------------------------------------

import { FACETS, FACET_BY_ID, FACET_IDS, type FacetId, type MixPart, type MixRequest, type StyleSpec, type Styleprint } from "./types";
import { ANTI_COPY, emptySpec } from "./spec";

export const MAX_PARTS = 5;
export const MIN_PARTS = 2;
export const MIN_INFLUENCE = 5;

/**
 * Make the influences add to exactly 100 without letting any part vanish.
 *
 * The largest part absorbs the rounding drift, because moving 1% on the
 * biggest slider is the change a person is least likely to notice — doing it
 * on the smallest one makes a 5% part visibly jump to 6% for no reason.
 */
export function normaliseInfluence(parts: MixPart[]): MixPart[] {
  const live = parts.filter((p) => p.styleprintId).slice(0, MAX_PARTS);
  if (!live.length) return [];
  const floor = live.map((p) => ({ ...p, influence: Math.max(MIN_INFLUENCE, Math.round(Number(p.influence) || 0)) }));
  const sum = floor.reduce((a, p) => a + p.influence, 0);
  const scaled = floor.map((p) => ({ ...p, influence: Math.max(MIN_INFLUENCE, Math.round((p.influence / sum) * 100)) }));
  const drift = 100 - scaled.reduce((a, p) => a + p.influence, 0);
  if (drift) {
    let biggest = 0;
    scaled.forEach((p, i) => { if (p.influence > scaled[biggest].influence) biggest = i; });
    scaled[biggest].influence = Math.max(MIN_INFLUENCE, scaled[biggest].influence + drift);
  }
  return scaled;
}

/**
 * Move one slider and rebalance the rest proportionally.
 *
 * The others keep their relative sizes, which is what makes dragging one
 * slider feel like a mix rather than like a reset.
 */
export function setInfluence(parts: MixPart[], styleprintId: string, next: number): MixPart[] {
  const i = parts.findIndex((p) => p.styleprintId === styleprintId);
  if (i < 0 || parts.length < 2) return normaliseInfluence(parts);
  const want = Math.max(MIN_INFLUENCE, Math.min(100 - MIN_INFLUENCE * (parts.length - 1), Math.round(next)));
  const others = parts.filter((_, n) => n !== i);
  const rest = 100 - want;
  const sum = others.reduce((a, p) => a + p.influence, 0) || others.length;
  const out = parts.map((p, n) =>
    n === i ? { ...p, influence: want } : { ...p, influence: Math.max(MIN_INFLUENCE, Math.round(((p.influence || 1) / sum) * rest)) },
  );
  return normaliseInfluence(out);
}

export interface MixPlan {
  parts: (MixPart & { style: Styleprint })[];
  /** Which parent owns each facet, and whether it was taken whole or blended. */
  assignments: {
    facet: FacetId;
    label: string;
    hard: boolean;
    /** The parent whose wording leads. */
    ownerId: string;
    ownerName: string;
    /** Every parent's text for this facet, strongest first, for the AI to blend. */
    sources: { id: string; name: string; influence: number; text: string }[];
    /** Set when a parent was overruled rather than averaged. */
    overruled?: { name: string; text: string }[];
    locked?: boolean;
  }[];
  /** Everything a mixed spec should never do, from all parents. */
  negative: string[];
}

/**
 * Work out the shape of the mix: who owns what, and what the AI has to blend.
 *
 * Returns null when there is nothing to mix — fewer than two parents, or no
 * parent that actually says anything.
 */
export function planMix(request: MixRequest, styles: Styleprint[]): MixPlan | null {
  const byId = new Map(styles.map((s) => [s.id, s]));
  const parts = normaliseInfluence(request.parts)
    .map((p) => ({ ...p, style: byId.get(p.styleprintId)! }))
    .filter((p) => p.style);
  if (parts.length < MIN_PARTS) return null;

  const locked = new Map((request.locked ?? []).map((l) => [l.facet, l.styleprintId]));
  const strongest = [...parts].sort((a, b) => b.influence - a.influence);

  const assignments: MixPlan["assignments"] = [];
  for (const id of FACET_IDS) {
    const meta = FACET_BY_ID[id];
    const sources = strongest
      .map((p) => ({ id: p.styleprintId, name: p.style.name, influence: p.influence, text: (p.style.spec.facets[id] ?? "").trim() }))
      .filter((s) => s.text);
    if (!sources.length) continue;

    const pin = locked.get(id);
    const owner = (pin && sources.find((s) => s.id === pin)) || sources[0];
    const hard = Boolean(meta.hard) || sources.length === 1;

    assignments.push({
      facet: id,
      label: meta.label,
      hard,
      ownerId: owner.id,
      ownerName: owner.name,
      sources,
      ...(hard && sources.length > 1 ? { overruled: sources.filter((s) => s.id !== owner.id).map((s) => ({ name: s.name, text: s.text })) } : {}),
      ...(pin ? { locked: true } : {}),
    });
  }

  if (!assignments.length) return null;

  const negative = [...new Set(parts.flatMap((p) => p.style.spec.negative))].filter((n) => !ANTI_COPY.includes(n));
  return { parts, assignments, negative: [...ANTI_COPY, ...negative].slice(0, 20) };
}

/**
 * A mix with no AI at all.
 *
 * Every hard facet is its owner's wording verbatim; every soft facet is its
 * owner's wording with the next parent's appended. Not as good as the model's
 * blend — but it means the Mixer works with no key set, and it is what the
 * route falls back to when the model answers unusably, instead of failing.
 */
export function draftMix(plan: MixPlan): StyleSpec {
  const spec = emptySpec();
  for (const a of plan.assignments) {
    const own = a.sources.find((s) => s.id === a.ownerId) ?? a.sources[0];
    if (a.hard || a.sources.length === 1) {
      spec.facets[a.facet] = own.text;
      continue;
    }
    const other = a.sources.find((s) => s.id !== own.id)!;
    spec.facets[a.facet] = `${own.text.replace(/\s*\.$/, "")}, with ${other.text.charAt(0).toLowerCase()}${other.text.slice(1).replace(/\s*\.$/, "")}`.slice(0, 420);
  }
  spec.positive = [...new Set(plan.parts.flatMap((p) => p.style.spec.positive))].slice(0, 12);
  spec.negative = plan.negative;
  return spec;
}

/** What the mix is called before anyone names it. */
export function draftMixName(plan: MixPlan): string {
  return plan.parts
    .slice()
    .sort((a, b) => b.influence - a.influence)
    .map((p) => p.style.name.split(/\s+/)[0])
    .join(" × ")
    .slice(0, 60);
}

/**
 * The provenance table: which parent each characteristic came from, in words.
 *
 * Written from the plan rather than asked of the model, so it is always true —
 * a model asked to explain its own blend will happily say it kept something it
 * dropped.
 */
export function explainMix(plan: MixPlan): { facet: FacetId; label: string; from: string; why: string }[] {
  return plan.assignments.map((a) => {
    const meta = FACETS.find((f) => f.id === a.facet)!;
    if (a.locked) {
      return { facet: a.facet, label: a.label, from: a.ownerName, why: `Pinned to ${a.ownerName}, so the influence sliders leave it alone.` };
    }
    if (a.sources.length === 1) {
      return { facet: a.facet, label: a.label, from: a.ownerName, why: `Only ${a.ownerName} describes this, so it carries over whole.` };
    }
    if (a.hard) {
      const lost = a.overruled?.map((o) => o.name).join(" and ") ?? "";
      return {
        facet: a.facet,
        label: a.label,
        from: a.ownerName,
        why: `${meta.label} cannot be averaged, so the strongest influence takes it whole. ${a.ownerName} wins it; ${lost}'s version was dropped rather than blended into something that describes nothing.`,
      };
    }
    const mix = a.sources.map((s) => `${s.name} ${s.influence}%`).join(", ");
    return { facet: a.facet, label: a.label, from: "both", why: `Blended — ${mix}. This one layers, so both parents survive in it.` };
  });
}
