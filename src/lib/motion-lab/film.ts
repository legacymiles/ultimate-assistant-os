// ---------------------------------------------------------------------------
// Assembling and EDITING the film.
//
// `buildFilm` is the easy half: choreograph, then put a camera on it, then put
// effects on that. The interesting half is `patchFilm`, which is the owner's
// rule made real:
//
//     "Jarvis must modify the existing project rather than unnecessarily
//      regenerate everything."
//
// A patch names what it touches. Change the lighting of the chorus and only
// that scene's ambient changes — its geometry, its flights, its seeds and the
// other seven scenes come through byte for byte. Change the impact density of
// one section and only that section is re-choreographed; the ball still enters
// it from wherever the previous scene left it, so nothing downstream jumps.
//
// `scope` records what was rebuilt, which is what the chat shows the owner
// ("changed: the chorus, its camera") and what the UI uses to decide whether
// the whole stage has to be reloaded or just re-rendered. Honest reporting of
// a change is half of trusting the tool.
// ---------------------------------------------------------------------------

import { directCamera } from "./camera";
import { choreograph, dialsFor, type DirectionBrief, type Dials, type SceneDirective } from "./choreograph";
import { directEffects } from "./effects";
import { resolveLook } from "./presets";
import { buildWorldFilm } from "./worlds/film";
import { nameFor, type Concept } from "./worlds/grammar";
import type {
  Aspect,
  CameraShot,
  EffectCue,
  FilmScene,
  MotionFilm,
  MusicAnalysis,
  Palette,
  PresetId,
  StyleBlend,
} from "./types";

export interface BuildOptions {
  /** Overrides for the camera director. */
  camera?: { travel?: number; shotSec?: number };
  /** Overrides for the effects director. */
  effects?: { power?: number; maxAtOnce?: number };
}

/** The whole film, from an analysis and a brief. Deterministic. */
export function buildFilm(a: MusicAnalysis, brief: DirectionBrief, o: BuildOptions = {}): MotionFilm {
  const film = choreograph(a, brief);
  const dials = dialsFor(brief.genre ?? a.genre, brief.dials);
  film.camera = directCamera(film, a, {
    travel: o.camera?.travel ?? dials.cameraTravel,
    shotSec: o.camera?.shotSec ?? dials.shotSec,
    seed: brief.seed,
    vertical: brief.aspect === "9:16",
  });
  film.effects = directEffects(film, a, {
    power: o.effects?.power ?? dials.effectPower,
    seed: brief.seed,
    ...(o.effects?.maxAtOnce ? { maxAtOnce: o.effects.maxAtOnce } : {}),
  });
  if (brief.world) {
    film.world = buildWorldFilm(a, brief.world);
    film.concept = brief.world.line;
  }
  return film;
}

// ---------------------------------------------------------------------------
// Patching
// ---------------------------------------------------------------------------

/**
 * A change to a film.
 *
 * Everything is optional, and anything left out is left alone. This is also
 * exactly the shape the director model answers in (`direct.ts` validates it),
 * which is deliberate: the model's whole output is a patch, so it cannot
 * accidentally replace a film it was only asked to adjust.
 */
export interface FilmPatch {
  concept?: string;
  /**
   * A change of world concept: any axis (world, cast, count, camera, palette,
   * turn), or a whole new concept. Rebuilds only the world film — the timeline,
   * the song's reading and every other setting come through untouched.
   */
  world?: Partial<Concept>;
  title?: string;
  /** A whole new style, or one side of the blend. */
  style?: Partial<StyleBlend>;
  aspect?: Aspect;
  seed?: number;
  loopPerfect?: boolean;
  genre?: MotionFilm["genre"];
  /** Global dials. Anything set here re-choreographs every scene. */
  dials?: Partial<Dials>;
  /** Per-scene changes. Only the named scenes are rebuilt. */
  scenes?: SceneDirective[];
  camera?: { travel?: number; shotSec?: number };
  effects?: { power?: number; maxAtOnce?: number };
  /** Colours named by the owner. Rebuilds nothing but the palettes. */
  tint?: Partial<Palette>;
  /** Lighting-only changes, which never touch geometry. */
  ambient?: { sectionId?: string; bloom?: number; fog?: number; exposure?: number };
}

export interface PatchResult {
  film: MotionFilm;
  /** What was rebuilt, in plain words, for the owner. */
  changed: string[];
  /** How much had to be redone. The UI reloads the stage only on "all". */
  scope: "none" | "lighting" | "camera" | "scenes" | "all";
}

/** Fields whose change means the whole film must be re-choreographed. */
const GLOBAL = ["style", "seed", "genre", "dials", "aspect", "loopPerfect", "tint"] as const;

/**
 * Apply a patch.
 *
 * The brief that produced the current film has to be reconstructible, which is
 * why `briefOf` exists: a film carries its own seed, style, concept and
 * per-scene seeds, so the brief is recoverable and a patch is always applied
 * to a known starting point rather than to a guess.
 */
export function patchFilm(film: MotionFilm, a: MusicAnalysis, patch: FilmPatch, o: BuildOptions = {}): PatchResult {
  const changed: string[] = [];

  // --- lighting only: no geometry, no timing, nothing to re-solve ----------
  const lightingOnly =
    patch.ambient &&
    !GLOBAL.some((k) => patch[k] !== undefined) &&
    !patch.scenes?.length &&
    !patch.camera &&
    !patch.effects &&
    patch.concept === undefined;

  if (lightingOnly && patch.ambient) {
    const next = structuredClone(film);
    const amb = patch.ambient;
    for (const scene of next.scenes) {
      if (amb.sectionId && scene.id !== amb.sectionId) continue;
      if (amb.bloom !== undefined) scene.ambient.bloom = clamp(amb.bloom, 0, 1.6);
      if (amb.fog !== undefined) scene.ambient.fog = clamp(amb.fog, 0, 1);
      if (amb.exposure !== undefined) scene.ambient.exposure = clamp(amb.exposure, 0.3, 2);
    }
    changed.push(amb.sectionId ? `lighting on ${label(film, amb.sectionId)}` : "lighting on every scene");
    return { film: next, changed, scope: "lighting" };
  }

  // --- world concept only: rebuild the world film, keep everything else -----
  if (patch.world && !GLOBAL.some((k) => patch[k] !== undefined) && !patch.scenes?.length && !patch.camera && !patch.effects) {
    const base = film.world?.concept;
    // A whole concept (it has a name) replaces the old one outright — merging
    // would carry the old one's turn into a world that never asked for it.
    const merged = (patch.world.name ? { ...patch.world } : { ...(base ?? {}), ...patch.world }) as Concept;
    if (!merged.world || !merged.cast) return { film, changed: [], scope: "none" };
    const named = { ...merged, ...nameFor(merged), seed: merged.seed ?? film.seed };
    const out = { ...film, world: buildWorldFilm(a, named), concept: named.line };
    changed.push(`the world → ${named.name}`);
    return { film: out, changed, scope: "scenes" };
  }

  const brief = briefOf(film);
  const next: DirectionBrief = {
    ...brief,
    ...(patch.concept !== undefined ? { concept: patch.concept } : {}),
    ...(patch.title !== undefined ? { title: patch.title } : {}),
    ...(patch.aspect ? { aspect: patch.aspect } : {}),
    ...(patch.seed !== undefined ? { seed: patch.seed } : {}),
    ...(patch.loopPerfect !== undefined ? { loopPerfect: patch.loopPerfect } : {}),
    ...(patch.genre ? { genre: patch.genre } : {}),
    ...(patch.style ? { style: { ...brief.style, ...patch.style } } : {}),
    ...(patch.tint ? { tint: { ...(brief.tint ?? {}), ...patch.tint } } : {}),
    ...(patch.dials ? { dials: { ...(brief.dials ?? {}), ...patch.dials } } : {}),
  };

  if (patch.concept !== undefined) changed.push("the concept");
  if (patch.style) changed.push(`the look → ${resolveLook(next.style).label}`);
  if (patch.tint) changed.push(`the colours → ${Object.entries(patch.tint).map(([k, v]) => `${k} ${v}`).join(", ")}`);
  if (patch.seed !== undefined) changed.push("the arrangement (new seed)");
  if (patch.genre) changed.push(`the genre read → ${patch.genre}`);
  if (patch.aspect) changed.push(`the frame → ${patch.aspect}`);
  if (patch.loopPerfect !== undefined) changed.push(patch.loopPerfect ? "it now loops seamlessly" : "the loop ending is off");
  if (patch.dials) changed.push(dialWords(patch.dials));

  const globalChange = GLOBAL.some((k) => patch[k] !== undefined);

  // --- scene-local: rebuild only the named scenes ---------------------------
  if (!globalChange && patch.scenes?.length) {
    const touched = new Set<string>();
    for (const d of patch.scenes) {
      const scene = d.sectionId
        ? film.scenes.find((s) => s.id === d.sectionId)
        : typeof d.atSec === "number"
          ? film.scenes.find((s) => d.atSec! >= s.startSec && d.atSec! < s.endSec)
          : undefined;
      if (scene) touched.add(scene.id);
    }
    // Choreography is sequential — a scene starts where the last one ended —
    // so the rebuild runs the whole walk and then keeps only the new versions
    // of the touched scenes. Cheap (it is all arithmetic) and exactly correct.
    const directives = mergeDirectives(brief.scenes, patch.scenes);
    const rebuilt = buildFilm(a, { ...next, scenes: directives }, o);
    const merged = structuredClone(film);
    merged.scenes = film.scenes.map((s) => (touched.has(s.id) ? rebuilt.scenes.find((x) => x.id === s.id) ?? s : s));
    merged.camera = recamera(film.camera, rebuilt.camera, touched);
    merged.effects = reeffect(film.effects, rebuilt.effects, touched);
    for (const id of touched) changed.push(`rebuilt ${label(film, id)}`);
    return { film: merged, changed, scope: "scenes" };
  }

  // --- camera or effects only ----------------------------------------------
  if (!globalChange && !patch.scenes?.length && (patch.camera || patch.effects)) {
    const out = structuredClone(film);
    const base = dialsFor(film.genre, brief.dials);
    if (patch.camera) {
      const travel = patch.camera.travel ?? base.cameraTravel;
      const shotSec = patch.camera.shotSec ?? base.shotSec;
      out.camera = directCamera(out, a, { travel, shotSec, seed: film.seed, vertical: film.aspect === "9:16" });
      // Written back, so a second "a bit slower still" starts from here and
      // not from the value this film was first built with.
      out.dials = { ...out.dials, cameraTravel: travel, shotSec };
      changed.push("the camera");
    }
    if (patch.effects) {
      const power = patch.effects.power ?? base.effectPower;
      out.effects = directEffects(out, a, { power, seed: film.seed, ...(patch.effects.maxAtOnce ? { maxAtOnce: patch.effects.maxAtOnce } : {}) });
      out.dials = { ...out.dials, effectPower: power };
      changed.push("the effects");
    }
    return { film: out, changed, scope: "camera" };
  }

  if (!changed.length && !patch.scenes?.length) return { film, changed: [], scope: "none" };

  const whole = buildFilm(a, { ...next, scenes: mergeDirectives(brief.scenes, patch.scenes) }, o);
  if (patch.scenes?.length) for (const d of patch.scenes) if (d.sectionId) changed.push(`rebuilt ${label(film, d.sectionId)}`);
  return { film: whole, changed, scope: "all" };
}

function mergeDirectives(base: SceneDirective[] | undefined, add: SceneDirective[] | undefined): SceneDirective[] {
  const out = [...(base ?? [])];
  for (const d of add ?? []) {
    const i = out.findIndex((x) => (d.sectionId && x.sectionId === d.sectionId) || (d.atSec !== undefined && x.atSec === d.atSec));
    if (i >= 0) out[i] = { ...out[i], ...d };
    else out.push(d);
  }
  return out;
}

/** Keep every shot except the touched scenes', which come from the rebuild. */
function recamera(current: CameraShot[], rebuilt: CameraShot[], touched: Set<string>): CameraShot[] {
  return [...current.filter((s) => !touched.has(s.sceneId)), ...rebuilt.filter((s) => touched.has(s.sceneId))].sort((a, b) => a.atSec - b.atSec);
}

function reeffect(current: EffectCue[], rebuilt: EffectCue[], touched: Set<string>): EffectCue[] {
  return [...current.filter((c) => !touched.has(c.sceneId)), ...rebuilt.filter((c) => touched.has(c.sceneId))].sort((a, b) => a.atSec - b.atSec);
}

/**
 * The brief that made this film.
 *
 * Recoverable because every field that affects the build is stored on the film
 * itself. Without this a patch would have to guess the original intent, which
 * is how "change the lighting" ends up rerolling the whole video.
 */
export function briefOf(film: MotionFilm): DirectionBrief {
  return {
    concept: film.concept,
    style: film.style,
    seed: film.seed,
    aspect: film.aspect,
    loopPerfect: film.loopPerfect,
    genre: film.genre,
    dials: film.dials,
    title: film.title,
    ...(film.tint ? { tint: film.tint } : {}),
    ...(film.world ? { world: film.world.concept } : {}),
    scenes: film.scenes.map((s) => ({ sectionId: s.id, world: s.world, seed: s.seed, intent: s.intent })),
  };
}

function dialWords(d: Partial<Dials>): string {
  const bits: string[] = [];
  if (d.impactsPerBar !== undefined) bits.push(`${d.impactsPerBar.toFixed(1)} landings a bar`);
  if (d.gravity !== undefined) bits.push(`gravity ${d.gravity.toFixed(0)}`);
  if (d.arcAspect !== undefined) bits.push(d.arcAspect > 2.4 ? "flatter arcs" : "floatier arcs");
  if (d.effectPower !== undefined) bits.push(`effects at ${Math.round(d.effectPower * 100)}%`);
  if (d.extraActors !== undefined) bits.push(`${d.extraActors} extra balls`);
  if (d.melodyShare !== undefined) bits.push(`${Math.round(d.melodyShare * 100)}% of landings on notes`);
  if (d.heroRadius !== undefined) bits.push(`ball ${d.heroRadius.toFixed(2)}`);
  if (d.cameraTravel !== undefined) bits.push(`camera travel ${Math.round(d.cameraTravel * 100)}%`);
  if (d.shotSec !== undefined) bits.push(`${d.shotSec.toFixed(1)}s shots`);
  if (d.worldChurn !== undefined) bits.push(`${Math.round(d.worldChurn * 100)}% world changes`);
  return bits.length ? bits.join(", ") : "the dials";
}

function label(film: MotionFilm, sceneId: string): string {
  const s = film.scenes.find((x) => x.id === sceneId);
  return s ? `the ${s.label} at ${mmss(s.startSec)}` : sceneId;
}

const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));

export const mmss = (sec: number): string =>
  `${Math.floor(Math.max(0, sec) / 60)}:${String(Math.floor(Math.max(0, sec) % 60)).padStart(2, "0")}`;

// ---------------------------------------------------------------------------
// Reading a film
// ---------------------------------------------------------------------------

export function durationOf(film: MotionFilm): number {
  return Math.max(film.durationSec, ...film.scenes.map((s) => s.endSec), 0);
}

/** Pixel size for an aspect and a short edge. Always even — H.264 insists. */
export function sizeFor(film: Pick<MotionFilm, "aspect" | "custom">, short = 720): { width: number; height: number } {
  const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);
  switch (film.aspect) {
    case "9:16":
      return { width: even(short), height: even((short * 16) / 9) };
    case "1:1":
      return { width: even(short), height: even(short) };
    case "custom": {
      const w = film.custom?.w ?? 16;
      const h = film.custom?.h ?? 9;
      return w >= h ? { width: even((short * w) / h), height: even(short) } : { width: even(short), height: even((short * h) / w) };
    }
    default:
      return { width: even((short * 16) / 9), height: even(short) };
  }
}

export function sceneAt(film: MotionFilm, t: number): FilmScene | null {
  return film.scenes.find((s) => t >= s.startSec && t < s.endSec) ?? film.scenes[film.scenes.length - 1] ?? null;
}

/** Every solved impact in the film, time-sorted. What the accuracy meter reads. */
export function impactsOf(film: MotionFilm): { atSec: number; kind: string; strength: number; actorId: string; sceneId: string }[] {
  const out: { atSec: number; kind: string; strength: number; actorId: string; sceneId: string }[] = [];
  for (const scene of film.scenes) {
    for (const f of scene.flights) {
      for (const arc of f.arcs) {
        if (arc.hit) out.push({ atSec: arc.hit.atSec, kind: arc.hit.kind, strength: arc.hit.strength, actorId: f.actorId, sceneId: scene.id });
      }
    }
  }
  return out.sort((a, b) => a.atSec - b.atSec);
}

/**
 * Where to park the playhead when a film first opens.
 *
 * A film opens from black on purpose, so t = 0 is a black rectangle — true to
 * the film and a terrible first impression. This is the first moment the film
 * is actually lit and doing something: the first landing past the opening
 * fade, or a second in if it somehow has none. The clock still reads what is
 * on screen; nothing is faked.
 */
export function posterTime(film: MotionFilm): number {
  const first = impactsOf(film).find((i) => i.atSec > 0.4);
  if (first) return Math.min(film.durationSec, first.atSec + 0.08);
  return Math.min(film.durationSec, 1);
}

/**
 * The film in words, for the director model.
 *
 * Short on purpose. The model gets the shape and the intent, not the geometry:
 * a thousand structure positions would push the music brief out of the window
 * and it cannot usefully act on them anyway.
 */
export function filmBrief(film: MotionFilm): string {
  const look = resolveLook(film.style);
  const lines = [
    `CURRENT FILM: "${film.title}" — ${mmss(durationOf(film))}, ${film.aspect}, look "${look.label}", genre read ${film.genre}, seed ${film.seed}${film.loopPerfect ? ", loops seamlessly" : ""}.`,
    `Concept: ${film.concept}`,
    "SCENES:",
    ...film.scenes.map((s) => {
      const hero = s.flights.find((f) => f.actorId.endsWith("-hero"));
      const landings = hero?.arcs.filter((x) => x.hit).length ?? 0;
      return `  [${s.id}] ${mmss(s.startSec)}–${mmss(s.endSec)} ${s.label} · world ${s.world} · ${landings} landings · ${s.actors.length} balls — ${s.intent}`;
    }),
    `Camera: ${film.camera.length} shots (${countBy(film.camera.map((c) => c.kind))}).`,
    `Effects: ${film.effects.length} cues (${countBy(film.effects.map((c) => c.kind))}).`,
  ];
  return lines.join("\n");
}

function countBy(xs: string[]): string {
  const m = new Map<string, number>();
  for (const x of xs) m.set(x, (m.get(x) ?? 0) + 1);
  return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([k, v]) => `${v} ${k}`).join(", ");
}

/** Every preset id, for the model's closed vocabulary. */
export const PRESET_VOCAB: PresetId[] = [
  "neon-geometry",
  "cosmic-journey",
  "satisfying-physics",
  "chrome-world",
  "liquid-dreams",
  "glass-world",
  "abstract-motion",
  "minimal-luxury",
  "explosive-energy",
  "nature-reimagined",
];
