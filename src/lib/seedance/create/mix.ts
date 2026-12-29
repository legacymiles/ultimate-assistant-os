// ---------------------------------------------------------------------------
// Mixing two editing styles into one.
//
// The owner's ask: "users can pick 1 or 2 and mix them". A director preset is a
// whole editing philosophy (presets/types.ts), so mixing two is not picking one
// and tinting it — every rule has to blend, and the result has to be a preset
// the director engine accepts without knowing it was made here.
//
// THE RULE THIS FILE IS BUILT ON: the ends are exact.
//   mix(a, b, 0) is `a`, and mix(a, b, 1) is `b`, field for field.
// A slider whose ends are not the pure styles is a slider that lies, and the
// user would be choosing a thing they never previewed. Everything else follows
// from that:
//
//   - Numbers blend (barsPerCut, intensities, shares, counts).
//   - Weighted pools blend by weight, so a technique only one style uses fades
//     in as you slide toward it rather than appearing at the halfway mark.
//   - Everything with no in-between — a boolean, a typography mode, WHICH
//     sections get a special pace — comes from whichever side is leading, and
//     flips at the midpoint. There is no half of `reverse: true`.
//   - Where both sides hold an opinion on the same section, the numbers blend.
//     Where only the leader does, the leader's stands. That is what keeps the
//     ends exact.
//
// A mix is never written into the preset registry: registry.ts's rule is that
// only the owner can approve a preset, and a mix must not become a back door to
// an approved one. A mix of two approved styles is approved (the owner made it
// by hand, out of things already approved); anything else stays `testing`.
//
// Pure. No React, no fetch, no storage, no clock.
// ---------------------------------------------------------------------------

import type { StructureLabel } from "../audio/music-map";
import type { FxUse } from "../direction/edl";
import type { DirectorPreset, PacingRule, Weighted } from "../presets/types";
import { builtInById } from "../presets/library";
import type { RenderingStyleId } from "../taxonomy";
import { mixRecipes } from "../vfx/recipe";
import { cutsPerMinute } from "./styles";

/** What the user chose: one style, or two and how far between them. */
export interface MixSpec {
  /** The first style's preset id. Always set. */
  a: string;
  /** The second style, or null when only one is picked. */
  b: string | null;
  /** 0 = all of `a`, 1 = all of `b`. Ignored when `b` is null. */
  blend: number;
}

const clamp01 = (n: number): number => (Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0);
/** Three decimals: enough to blend smoothly, few enough that ids and tests stay stable. */
const r3 = (n: number): number => Math.round(n * 1000) / 1000;
const lerp = (x: number, y: number, t: number): number => r3(x + (y - x) * t);

/** Whole numbers stay whole — `jumpCuts: 3.4` is not a thing the engine can use. */
const lerpInt = (x: number, y: number, t: number): number => Math.round(x + (y - x) * t);

/**
 * A stable id for a mix, so the same two styles at the same blend are always
 * the same mix — that is what lets "keep every mix you tried" dedupe, and what
 * lets a saved film say which mix made it.
 *
 * Sorted-pair ids would collide (A+B at 30% is B+A at 70% — the same edit), so
 * order is kept and the percentage is the one the user actually set.
 */
export function mixId(a: string, b: string, blend: number): string {
  return `mix:${a}+${b}@${Math.round(clamp01(blend) * 100)}`;
}

/** True for an id `mixPresets` produced. Used to keep mixes out of the registry. */
export const isMixId = (id: string): boolean => id.startsWith("mix:");

/**
 * Read a mix id back into the choice that made it.
 *
 * This is what lets the id be the ONE thing stored. The chosen cut is saved as
 * a plain string either way — `raw-kinetic` or `mix:larger-than-life+raw-kinetic@62`
 * — so a mix survives a reload, a share and a saved film without a second
 * field that could fall out of step with the first.
 *
 * Preset ids are kebab-case, so `+` and `@` cannot appear in one; the id is
 * unambiguous to split. Anything malformed returns null rather than a guess,
 * because a half-read mix would silently re-cut the film.
 */
export function parseMixId(id: string): MixSpec | null {
  if (!isMixId(id)) return null;
  const m = /^mix:([^+@]+)\+([^+@]+)@(\d{1,3})$/.exec(id);
  if (!m) return null;
  const pct = Number(m[3]);
  if (!Number.isFinite(pct) || pct > 100) return null;
  return { a: m[1], b: m[2], blend: pct / 100 };
}

/**
 * The choice behind any saved cut id: a mix id read back, or a single style.
 * Callers that just want "what did they pick" use this and never branch on
 * the string shape themselves.
 */
export function specOf(id: string): MixSpec {
  return parseMixId(id) ?? { a: id, b: null, blend: 0 };
}

/** The id for a spec — the inverse of `specOf`, so round-tripping is stable. */
export function idOf(spec: MixSpec): string {
  if (!spec.b || spec.b === spec.a) return spec.a;
  const pct = Math.round(clamp01(spec.blend) * 100);
  if (pct === 0) return spec.a;
  if (pct === 100) return spec.b;
  return mixId(spec.a, spec.b, spec.blend);
}

/** Blend two weighted pools. A technique only one side uses fades in with it. */
function mixWeighted(a: Weighted[] = [], b: Weighted[] = [], t: number): Weighted[] {
  const out = new Map<string, number>();
  for (const w of a) out.set(w.id, (out.get(w.id) ?? 0) + w.weight * (1 - t));
  for (const w of b) out.set(w.id, (out.get(w.id) ?? 0) + w.weight * t);
  return [...out.entries()]
    .map(([id, weight]) => ({ id, weight: r3(weight) }))
    .filter((w) => w.weight > 0)
    .sort((x, y) => y.weight - x.weight || (x.id < y.id ? -1 : 1));
}

/** Blend two effect stacks the same way, on intensity. Order follows strength. */
function mixStack(a: FxUse[] = [], b: FxUse[] = [], t: number): FxUse[] {
  const out = new Map<string, FxUse>();
  for (const f of a) out.set(f.id, { ...f, intensity: f.intensity * (1 - t) });
  for (const f of b) {
    const had = out.get(f.id);
    out.set(f.id, had ? { ...had, intensity: had.intensity + f.intensity * t } : { ...f, intensity: f.intensity * t });
  }
  return [...out.values()]
    .map((f) => ({ ...f, intensity: r3(f.intensity) }))
    .filter((f) => f.intensity > 0)
    .sort((x, y) => y.intensity - x.intensity || (x.id < y.id ? -1 : 1));
}

/** Union, leader's entries first, no duplicates. For plain string lists. */
function mixList(lead: string[] = [], sub: string[] = []): string[] {
  return [...new Set([...lead, ...sub])];
}

/**
 * Which sections get a special pace comes from the leader; where both have a
 * rule for the same section the numbers blend. This is the piece that keeps
 * `mix(a, b, 1)` exactly `b` — presence is never invented from the other side.
 */
function mixPacing(
  lead: Partial<Record<StructureLabel, PacingRule>>,
  sub: Partial<Record<StructureLabel, PacingRule>>,
  t: number,
): Partial<Record<StructureLabel, PacingRule>> {
  const out: Partial<Record<StructureLabel, PacingRule>> = {};
  for (const [key, rule] of Object.entries(lead) as [StructureLabel, PacingRule][]) {
    const other = sub[key];
    if (!other) {
      out[key] = { barsPerCut: [...rule.barsPerCut], hold: rule.hold };
      continue;
    }
    // `t` is always "how far toward b"; the caller passes rules in a/b order.
    out[key] = {
      barsPerCut: [lerp(rule.barsPerCut[0], other.barsPerCut[0], t), lerp(rule.barsPerCut[1], other.barsPerCut[1], t)],
      hold: lerp(rule.hold, other.hold, t),
    };
  }
  return out;
}

/**
 * Mix two editing styles into one the director engine can run.
 *
 * `blend` is how far toward `b`: 0 is `a` untouched, 1 is `b` untouched.
 */
export function mixPresets(a: DirectorPreset, b: DirectorPreset, blend: number): DirectorPreset {
  const t = clamp01(blend);
  if (t === 0) return { ...a };
  if (t === 1) return { ...b };

  // Everything with no middle value follows the leader, and flips at halfway.
  const leadIsB = t >= 0.5;
  const lead = leadIsB ? b : a;
  const sub = leadIsB ? a : b;
  // Pacing is read in a/b order whichever way round the leader is, so the
  // interpolation direction stays "toward b" and the ends stay exact.
  const pacing = leadIsB ? mixPacing(b.editing.pacing, a.editing.pacing, 1 - t) : mixPacing(a.editing.pacing, b.editing.pacing, t);

  const pct = Math.round(t * 100);
  return {
    id: mixId(a.id, b.id, t),
    name: `${a.name} × ${b.name}`,
    tagline: `${100 - pct}% ${a.name}, ${pct}% ${b.name}`,
    description:
      `A mix of two editing styles: ${a.name} (${100 - pct}%) and ${b.name} (${pct}%). ` +
      `Pacing, transition and effect strengths are blended; ${lead.name} leads on the choices that have no middle, ` +
      `such as whether shots reverse and how type behaves.`,
    category: a.category === b.category ? a.category : "cross-genre",
    genres: mixList(lead.genres, sub.genres),
    moods: mixList(lead.moods, sub.moods),
    version: 1,
    createdAt: lead.createdAt,
    // A mix must not be a back door to an approved preset — see the header.
    status: a.status === "approved" && b.status === "approved" ? "approved" : "testing",
    references: [...a.references, ...b.references],

    visual: {
      concept: `${a.visual.concept} Crossed with: ${b.visual.concept}`,
      // The leader's default look stays first, so picking a mix does not silently
      // change what the shots are made of more than the blend already says.
      renderingStyles: [...new Set([...lead.visual.renderingStyles, ...sub.visual.renderingStyles])] as RenderingStyleId[],
      palette: [...new Set([...lead.visual.palette, ...sub.visual.palette])],
      lighting: lead.visual.lighting,
      camera: lead.visual.camera,
      lens: lead.visual.lens,
      setDesign: lead.visual.setDesign,
    },

    composition: {
      mix: (() => {
        const out: Record<string, number> = {};
        for (const [k, v] of Object.entries(a.composition.mix)) out[k] = (out[k] ?? 0) + (v ?? 0) * (1 - t);
        for (const [k, v] of Object.entries(b.composition.mix)) out[k] = (out[k] ?? 0) + (v ?? 0) * t;
        for (const k of Object.keys(out)) {
          out[k] = r3(out[k]);
          if (out[k] <= 0) delete out[k];
        }
        return out as DirectorPreset["composition"]["mix"];
      })(),
      performanceShare: lerp(a.composition.performanceShare, b.composition.performanceShare, t),
      bySection: (() => {
        const out: DirectorPreset["composition"]["bySection"] = {};
        for (const [k, v] of Object.entries(lead.composition.bySection) as [StructureLabel, string[]][]) {
          out[k] = [...new Set([...v, ...((sub.composition.bySection[k] as string[] | undefined) ?? [])])] as never;
        }
        return out;
      })(),
    },

    editing: {
      pacing,
      accentsPerMinute: lerp(a.editing.accentsPerMinute, b.editing.accentsPerMinute, t),
      beatBursts: lead.editing.beatBursts,
      jumpCuts: lerpInt(a.editing.jumpCuts, b.editing.jumpCuts, t),
      flashCuts: lerpInt(a.editing.flashCuts, b.editing.flashCuts, t),
      crossCut: lead.editing.crossCut,
    },

    sync: {
      phrase: lerp(a.sync.phrase, b.sync.phrase, t),
      // Drop moves are discrete gestures; a drop gets one. Pooling both styles'
      // moves lets the director pick from either, which is the point of a mix.
      drop: [...new Set([...lead.sync.drop, ...sub.sync.drop])],
    },

    transitions: {
      share: lerp(a.transitions.share, b.transitions.share, t),
      palette: mixWeighted(a.transitions.palette, b.transitions.palette, t),
      sectionChange: mixWeighted(a.transitions.sectionChange, b.transitions.sectionChange, t),
    },

    vfx: {
      accents: mixWeighted(a.vfx.accents, b.vfx.accents, t),
      treatments: mixWeighted(a.vfx.treatments, b.vfx.treatments, t),
      intensity: lerp(a.vfx.intensity, b.vfx.intensity, t),
    },

    overlays: (() => {
      const out = new Map<string, DirectorPreset["overlays"][number]>();
      for (const o of a.overlays) out.set(o.id, { ...o, intensity: o.intensity * (1 - t) });
      for (const o of b.overlays) {
        const had = out.get(o.id);
        out.set(o.id, had ? { ...had, intensity: had.intensity + o.intensity * t } : { ...o, intensity: o.intensity * t });
      }
      return [...out.values()].map((o) => ({ ...o, intensity: r3(o.intensity) })).filter((o) => o.intensity > 0);
    })(),

    grade: {
      stack: mixStack(a.grade.stack, b.grade.stack, t),
      shifts: (() => {
        const out: DirectorPreset["grade"]["shifts"] = {};
        for (const [k, v] of Object.entries(lead.grade.shifts) as [StructureLabel, FxUse[]][]) {
          const other = sub.grade.shifts[k];
          out[k] = other ? mixStack(leadIsB ? other : v, leadIsB ? v : other, t) : v;
        }
        return out;
      })(),
    },

    camera: {
      post: mixWeighted(a.camera.post, b.camera.post, t),
      shoot: mixList(lead.camera.shoot, sub.camera.shoot),
    },

    motion: {
      slowMotionIn: [...new Set([...lead.motion.slowMotionIn, ...sub.motion.slowMotionIn])],
      rampOnAccents: lead.motion.rampOnAccents,
      freezeOnAccents: lead.motion.freezeOnAccents,
      stutter: lead.motion.stutter,
      reverse: lead.motion.reverse,
    },

    typography: { mode: lead.typography.mode, style: lead.typography.style },

    lyrics: {
      approach: lead.lyrics.approach,
      literal: lerp(a.lyrics.literal, b.lyrics.literal, t),
      contrast: lead.lyrics.contrast,
    },

    guidance: {
      use: mixList(lead.guidance.use, sub.guidance.use),
      avoid: mixList(lead.guidance.avoid, sub.guidance.avoid),
      // Both styles' clichés are avoided. Dropping one side's list because it is
      // not leading would let the mix do the thing that style exists to avoid.
      cliches: mixList(a.guidance.cliches, b.guidance.cliches),
    },

    // Two recipes blend step by step; one recipe thins out toward the other end.
    ...(lead.vfxStyle || sub.vfxStyle
      ? {
          vfxStyle: {
            ...(lead.vfxStyle ?? sub.vfxStyle)!,
            signature: mixList(lead.vfxStyle?.signature ?? [], sub.vfxStyle?.signature ?? []),
            recipe: mixRecipes(a.vfxStyle?.recipe ?? null, b.vfxStyle?.recipe ?? null, t)!,
          },
        }
      : {}),

    history: [],
    tests: [],
  };
}

/** Resolve a `MixSpec` against the styles available. Returns null if `a` is gone. */
export function resolveMix(spec: MixSpec, presets: DirectorPreset[]): DirectorPreset | null {
  // A retired style is on no list, but work saved with one still opens.
  const find = (id: string) => presets.find((p) => p.id === id) ?? builtInById(id);
  const a = find(spec.a);
  if (!a) return null;
  if (!spec.b) return a;
  const b = find(spec.b);
  if (!b || b.id === a.id) return a;
  return mixPresets(a, b, spec.blend);
}

/**
 * One plain sentence about what the mix does to the cut, measured against the
 * song in the room — the same promise the single-style line makes in styles.ts,
 * because a mix the user cannot read back is a mix they cannot judge.
 */
export function describeMix(a: DirectorPreset, b: DirectorPreset, blend: number, bpm: number): string {
  const t = clamp01(blend);
  const pct = Math.round(t * 100);
  if (pct === 0) return `All ${a.name}.`;
  if (pct === 100) return `All ${b.name}.`;
  const mixed = mixPresets(a, b, t);
  const [ca, cb, cm] = [cutsPerMinute(a, bpm), cutsPerMinute(b, bpm), cutsPerMinute(mixed, bpm)];
  const lead = t >= 0.5 ? b : a;
  const pace =
    cm > Math.max(ca, cb) || cm < Math.min(ca, cb)
      ? `about ${cm} cuts a minute`
      : `about ${cm} cuts a minute, between ${a.name}'s ${ca} and ${b.name}'s ${cb}`;
  return `${100 - pct}% ${a.name}, ${pct}% ${b.name} — ${pace}, with ${lead.name} deciding the calls that have no middle.`;
}

/** The label a mix tile shows. Short enough for a chip on a phone. */
export function mixLabel(a: DirectorPreset, b: DirectorPreset | null, blend: number): string {
  if (!b || b.id === a.id) return a.name;
  const pct = Math.round(clamp01(blend) * 100);
  if (pct === 0) return a.name;
  if (pct === 100) return b.name;
  return `${a.name} × ${b.name} ${100 - pct}/${pct}`;
}
