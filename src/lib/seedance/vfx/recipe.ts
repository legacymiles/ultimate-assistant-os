// ---------------------------------------------------------------------------
// The shape of an executable VFX recipe.
//
// A recipe is what a style, or a custom request, hands the planner (plan.ts).
// It names techniques (techniques.ts) and says when, how often, how hard and on
// which shots. Everything that is a property of the technique itself (its
// layer, its blending, what it needs, its fallback) stays on the technique, and
// `specOf` below reads the two together into the full written specification.
// ---------------------------------------------------------------------------

import { FAMILY_NAME, LAYER_MEANS, LAYER_ORDER, techniqueById, type VfxTechnique } from "./techniques";

/** The musical moment that fires a step. */
export type Trigger = "drop" | "hit" | "section" | "high" | "low" | "any";
export const TRIGGER_MEANS: Record<Trigger, string> = {
  drop: "on the downbeat of a hook or drop", hit: "on the strongest hits inside loud sections", section: "on the first shot of a new section",
  high: "through hooks, builds and drops", low: "through intros, verses, bridges and outros", any: "anywhere in the song",
};
export type ShotNeed = "performer" | "close" | "wide" | "empty" | "any";
export const SHOT_MEANS: Record<ShotNeed, string> = { performer: "shots with a clear performer", close: "close-ups", wide: "wide shots", empty: "shots with nobody in them", any: "any shot" };

export interface RecipeStep {
  technique: string;
  role: "signature" | "support" | "finish";
  when: Trigger[];
  /** Share of the shots that qualify which really get it, 0–1. */
  share: number;
  /** Strength in the quietest and the loudest place it may fire. */
  strength: [number, number];
  shots: ShotNeed;
  params?: Record<string, string | number | boolean>;
}

export interface VfxRecipe {
  objective: string;
  steps: RecipeStep[];
  /** Two-shot transitions, by technique, most typical first. */
  joins: string[];
  /** Share of cuts that get one. The rest stay clean. */
  joinShare: number;
  /** Most techniques on one shot, finishing not counted. */
  maxPerShot: 1 | 2 | 3;
  /** Share of shots deliberately left alone. */
  clean: number;
  footage: string;
  shotLogic: string;
  subject: string;
  environment: string;
  motion: string;
  audio: string;
  broll: string;
}

export const step = (technique: string, role: RecipeStep["role"], when: Trigger[], share: number, strength: [number, number], shots: ShotNeed = "any", params?: RecipeStep["params"]): RecipeStep =>
  ({ technique, role, when, share, strength, shots, ...(params ? { params } : {}) });

export const techniquesOf = (r: VfxRecipe): VfxTechnique[] =>
  [...new Set([...r.steps.map((s) => s.technique), ...r.joins])].map((id) => techniqueById(id)).filter((x): x is VfxTechnique => !!x);

/** Every line of the written specification. Read from the recipe and the techniques, never typed twice. */
export function specOf(r: VfxRecipe): { label: string; value: string }[] {
  const ts = techniquesOf(r);
  const fx = r.steps.map((s) => ({ s, t: techniqueById(s.technique)! })).filter((x) => x.t);
  const byLayer = [...fx].sort((a, b) => LAYER_ORDER.indexOf(a.t.layer) - LAYER_ORDER.indexOf(b.t.layer));
  const joins = r.joins.map((id) => techniqueById(id)).filter((x): x is VfxTechnique => !!x);
  const cut = ts.filter((x) => x.needs.includes("performer"));
  const held = ts.filter((x) => x.needs.includes("steady-camera"));
  const list = (xs: VfxTechnique[]) => xs.map((x) => x.name).join(", ");
  return [
    { label: "Objective", value: r.objective },
    { label: "Technique modules", value: ts.map((x) => `${x.name} (${FAMILY_NAME[x.family].toLowerCase()})`).join(", ") },
    { label: "Effect sequence", value: fx.map(({ s, t }) => `${t.name} ${s.when.map((w) => TRIGGER_MEANS[w]).join(" and ")}`).join("; then ") },
    { label: "Footage it needs", value: r.footage },
    { label: "Shot selection", value: `${r.shotLogic} ${Math.round(r.clean * 100)}% of shots are left clean, and no shot carries more than ${r.maxPerShot} effect${r.maxPerShot > 1 ? "s" : ""}.` },
    { label: "Subject tracking", value: cut.length ? `The performer is tracked as an outline, frame by frame, for ${list(cut)}. ${r.subject}` : `Not needed. ${r.subject}` },
    { label: "Object tracking", value: ts.some((x) => x.needs.includes("shine")) ? "Small hard highlights (chains, watches, rims) are found and followed; a named point is followed frame to frame and let go when it is lost." : "Not needed by this style." },
    { label: "Rotoscoping", value: cut.length ? "Automatic cut-out on this PC's graphics card, scored per shot; under the pass mark the shot gets the fallback instead." : "Not needed by this style." },
    { label: "Camera tracking", value: held.length ? `Drift, turn and zoom are tracked so ${list(held)} stay${held.length > 1 ? "" : "s"} fixed to the room. A camera that travels is solved in 3D first; if that cannot be trusted the shot gets the fallback.` : "Particles ride the camera's drift; nothing is fixed to a wall." },
    { label: "B-roll", value: r.broll },
    { label: "Overlay assets", value: "None to download: smoke, fire, particles, light, type and 3D are generated for the shot at its size and light." },
    { label: "Layer order", value: byLayer.map(({ t }) => `${t.name} (${LAYER_MEANS[t.layer]})`).join(" → ") },
    { label: "Blending", value: [...new Set(byLayer.map(({ t }) => `${t.name}: ${t.blend}`))].join(", ") },
    { label: "Triggers", value: [...new Set(r.steps.flatMap((s) => s.when))].map((w) => TRIGGER_MEANS[w]).join("; ") },
    { label: "Sync to the audio", value: r.audio },
    { label: "Duration", value: fx.map(({ t }) => `${t.name}: ${t.span === "hit" ? `${t.hitSec ?? 0.6} s from the hit` : t.span === "phrase" ? "part of the shot, eased in and out" : "the whole shot"}`).join("; ") },
    { label: "Intensity", value: fx.map(({ s, t }) => `${t.name} ${Math.round(s.strength[0] * 100)}–${Math.round(s.strength[1] * 100)}%`).join(", ") + ", rising with the energy of the song" },
    { label: "Motion", value: r.motion },
    { label: "Environment", value: r.environment },
    { label: "Foreground and background", value: cut.length ? "Background effects go behind the cut-out; foreground elements pass in front of the body with their own focus." : "Effects sit in the lens or the film, over the whole picture." },
    { label: "Depth and occlusion", value: "Each particle and object has its own distance: far ones are hidden by the performer, near ones are larger and out of focus. Effects that stand in the room read its real depth, so walls and furniture hide them too." },
    { label: "Light matching", value: "The shot's light colour, level and side are measured and given to every added element; bright effects light the performer's edge." },
    { label: "Transitions", value: joins.length ? `${list(joins)} on about ${Math.round(r.joinShare * 100)}% of cuts, each built from the end of one shot and the start of the next. The rest are clean cuts.` : "Clean cuts." },
    { label: "Rendering", value: "24 fps at up to 1280 × 720, on this PC: numpy and OpenCV compositing, the graphics card for cut-outs and 3D, ffmpeg for the cut, sound and file." },
    { label: "If a shot cannot carry it", value: fx.filter(({ t }) => t.instead).map(({ t }) => `${t.name} → ${techniqueById(t.instead!)?.name}`).join("; ") || "Every effect here works on any shot." },
  ];
}

/**
 * Two recipes at a ratio, 0 = all `a`, 1 = all `b`, and the ends exact. Shares
 * scale with the ratio, so sliding toward one style fades its effects in
 * instead of switching them on at the halfway mark.
 */
export function mixRecipes(a: VfxRecipe | null, b: VfxRecipe | null, t: number): VfxRecipe | null {
  if (!a && !b) return null;
  if (t <= 0 && a) return a;
  if (t >= 1 && b) return b;
  const lead = (t >= 0.5 ? b ?? a : a ?? b)!;
  const r3 = (n: number) => Math.round(n * 1000) / 1000;
  const steps = new Map<string, RecipeStep>();
  for (const [r, w] of [[a, 1 - t], [b, t]] as const) {
    for (const s of r?.steps ?? []) {
      const key = `${s.technique}:${s.role}`;
      const had = steps.get(key);
      steps.set(key, had ? { ...had, share: r3(had.share + s.share * w), when: [...new Set([...had.when, ...s.when])] } : { ...s, share: r3(s.share * w) });
    }
  }
  const from = (r: VfxRecipe | null, w: number, f: (r: VfxRecipe) => number) => (r ? f(r) * w : 0);
  return {
    ...lead,
    steps: [...steps.values()].filter((s) => s.share >= 0.03),
    joins: [...new Set([...lead.joins, ...(a?.joins ?? []), ...(b?.joins ?? [])])],
    joinShare: r3(from(a, 1 - t, (r) => r.joinShare) + from(b, t, (r) => r.joinShare)),
    clean: r3(from(a, 1 - t, (r) => r.clean) + from(b, t, (r) => r.clean) + (!a ? (1 - t) * 0.5 : 0) + (!b ? t * 0.5 : 0)),
  };
}
