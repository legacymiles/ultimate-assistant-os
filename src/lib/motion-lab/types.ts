// ---------------------------------------------------------------------------
// Motion Lab — the contract.
//
// One idea runs through this whole app: THE FILM IS A DOCUMENT. Not a render,
// not a stream of frames, not a bag of React state — a plain JSON value that
// fully determines every frame. `render(t)` is a pure function of (film, t).
//
// Three things fall out of that, and all three are features the owner asked
// for by name:
//
//   1  The live preview, the MP4 export and a headless render on the PC are
//      frame-for-frame the same film. Nothing is "approximately what you saw".
//   2  A revision is a PATCH. Jarvis changes two fields of one scene; the
//      other eight scenes are untouched, byte for byte. That is what "modify
//      the existing project rather than regenerate everything" means in code.
//   3  Synchronisation is provable. Every impact in the document carries the
//      music event it was planned against, so `accuracy.ts` can MEASURE the
//      error in milliseconds instead of anybody having an opinion about it.
//
// The second idea is the one that makes the videos work at all: PHYSICS NEVER
// DECIDES WHEN. A bounce that happens when the solver feels like it will drift
// off the beat within four bars, and no amount of tuning elasticity fixes
// that. So the choreographer picks the impact TIMES from the music first, and
// `solver.ts` works the launch velocity backwards from them. The geometry is
// then placed where the ball is going to be. Music → time → trajectory →
// architecture, in that order, always.
// ---------------------------------------------------------------------------

import type { StructureLabel } from "@/lib/seedance/audio/music-map";

/** Re-exported: a section label is part of this app's contract too. */
import type { WorldFilm } from "./worlds/film";

export type { StructureLabel };

// --- the music, as the animation engine consumes it -------------------------

/**
 * What kind of musical moment this is.
 *
 * Deliberately wider than the drum lanes: the choreographer treats a melody
 * note and a kick as completely different invitations, and a section boundary
 * is not an event you bounce on at all — it is a place the world changes.
 */
export type MotionEventKind =
  | "kick"
  | "snare"
  | "hat"
  | "bass"
  | "note"
  | "chord"
  | "accent"
  | "drop"
  | "build"
  | "vocal"
  | "silence"
  | "section";

/**
 * One timestamped musical event.
 *
 * Every field the owner's spec asks for, and `confidence` is load-bearing: the
 * choreographer spends its best objects on the events it is most sure about,
 * so a shaky pitch reading becomes a small spark rather than a missed piano
 * key that everyone can see is wrong.
 */
export interface MotionEvent {
  /** Seconds from the start of the track. */
  atSec: number;
  kind: MotionEventKind;
  /** 0–1, relative to other events of the same kind. */
  strength: number;
  /** Seconds, where the event has a length (a note, a silence, a section). */
  durationSec?: number;
  /** MIDI note number, for "note" and "chord". 21–108. */
  midi?: number;
  /** Dominant frequency in Hz, where one was measured. */
  hz?: number;
  /** 0–1. How sure the detector is. */
  confidence: number;
  /** For "section": the structure label starting here. */
  label?: StructureLabel;
  /** For "chord": the root pitch class 0–11 and whether it read minor. */
  chord?: { root: number; minor: boolean };
}

/** A detected note, before it becomes a MotionEvent. */
export interface NoteEvent {
  atSec: number;
  endSec: number;
  midi: number;
  hz: number;
  /** 0–1 loudness of the note relative to the track. */
  strength: number;
  confidence: number;
}

/** A detected chord span. */
export interface ChordEvent {
  atSec: number;
  endSec: number;
  root: number;
  minor: boolean;
  confidence: number;
}

/** Which instrument regions are active across the track, per bar. */
export interface InstrumentActivity {
  /** One value 0–1 per bar. */
  low: number[];
  mid: number[];
  high: number[];
  /** 0–1 per bar: how likely a voice is singing over it. */
  vocal: number[];
}

/**
 * Everything measured about one track, on one clock.
 *
 * This is the whole input to the choreographer. It is serialisable and cached,
 * because analysing a four-minute song takes a few seconds and doing it again
 * on every revision would make the chat feel broken.
 */
export interface MusicAnalysis {
  version: 2;
  name: string;
  durationSec: number;
  bpm: number;
  bpmConfidence: number;
  key: string;
  keyConfidence: number;
  meter: { beatsPerBar: 3 | 4; confidence: number };
  /** Bar start times, downbeat-corrected. */
  bars: number[];
  /** Beat times. */
  beats: number[];
  sections: AnalysisSection[];
  /** Every event, time-sorted. The animation engine reads only this and `sections`. */
  events: MotionEvent[];
  notes: NoteEvent[];
  chords: ChordEvent[];
  instruments: InstrumentActivity;
  /** One value per bar, 0–1. */
  energyCurve: number[];
  /** Quiet stretches worth a dramatic pause. */
  silences: { startSec: number; endSec: number }[];
  /** Tempo readings across the track, so a rubato passage is visible. */
  tempoWindows: { atSec: number; bpm: number }[];
  /** The emotional shape in one measured line. */
  arc: string;
  /** What kind of music this reads as — the choreographer's biggest single switch. */
  genre: GenreId;
  /** ~800 min/max pairs for drawing the waveform. */
  peaks: number[];
}

export interface AnalysisSection {
  id: string;
  startSec: number;
  endSec: number;
  label: StructureLabel;
  confidence: number;
  /** 0–1, normalised to the track. */
  energy: number;
  /** 0–1: energy + drum density + brightness. */
  arousal: number;
  bars: number;
  rising: boolean;
  why: string;
}

/**
 * The genres the choreographer behaves differently for.
 *
 * The owner's rule, verbatim: "A slow R&B song should not look like a
 * high-energy EDM track." `genres.ts` turns each of these into real numbers —
 * how many impacts per bar, how far the camera travels, how hard the flashes
 * hit — rather than a mood word nothing reads.
 */
export type GenreId =
  | "hip-hop"
  | "rnb"
  | "edm"
  | "classical"
  | "rock"
  | "ambient"
  | "orchestral"
  | "instrumental";

// --- the visual language ----------------------------------------------------

export type PresetId =
  | "neon-geometry"
  | "cosmic-journey"
  | "satisfying-physics"
  | "chrome-world"
  | "liquid-dreams"
  | "glass-world"
  | "abstract-motion"
  | "minimal-luxury"
  | "explosive-energy"
  | "nature-reimagined";

/**
 * Two presets and a mix, rather than one preset.
 *
 * The owner asked for a blend slider and they were right to: ten fixed looks
 * is ten videos, and the interesting ones live between them. `presets.ts`
 * interpolates the palette and the numbers; the structure kits are chosen by
 * weight, so a 0.3 mix really does mostly build the first look with the
 * second one's furniture turning up.
 */
export interface StyleBlend {
  a: PresetId;
  b: PresetId;
  /** 0 = all of `a`, 1 = all of `b`. */
  mix: number;
}

export interface Palette {
  /** Deepest background colour. */
  void: string;
  /** The environment's own colour. */
  ground: string;
  /** The hero object. */
  hero: string;
  /** Impacts, flashes, the thing your eye follows. */
  accent: string;
  /** The second accent, for melody and highlights. */
  accent2: string;
  /** Fog / atmosphere. */
  haze: string;
}

export type MaterialId =
  | "chrome"
  | "glass"
  | "glow"
  | "matte"
  | "metal-brushed"
  | "liquid"
  | "crystal"
  | "stone"
  | "neon-wire";

// --- the world --------------------------------------------------------------

/**
 * A placed piece of architecture.
 *
 * `role` is what it is FOR, which the player needs to animate it and the
 * camera director needs to frame it. A step the hero lands on reacts to the
 * impact; a pillar in the background never does.
 */
export interface Structure {
  id: string;
  kind: StructureKind;
  /** World position. */
  p: Vec3;
  /** Size, meaning depends on kind (radius, half-extents, length). */
  s: Vec3;
  /** Euler rotation in radians. */
  r?: Vec3;
  material: MaterialId;
  /** Hex. Omitted means "take the palette's ground colour". */
  color?: string;
  /** 0–1 emissive strength. */
  glow?: number;
  /**
   * The music event this piece exists to be struck on, when it is an impact
   * target. The accuracy meter reads these.
   */
  hitAt?: number;
  /** For a tuned object: the MIDI note it represents. */
  midi?: number;
  role: "step" | "target" | "chime" | "scenery" | "obstacle" | "debris" | "portal";
}

export type StructureKind =
  | "slab"
  | "step"
  | "platform"
  | "ring"
  | "tube"
  | "pillar"
  | "chime"
  | "cube"
  | "domino"
  | "pendulum"
  | "sphere"
  | "cone"
  | "torus-knot"
  | "panel"
  | "spiral-step"
  | "arch"
  | "blade"
  | "petal"
  | "shard";

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

/** A ball. The main character, or one of fifty. */
export interface Actor {
  id: string;
  /** Radius in world units. */
  radius: number;
  material: MaterialId;
  color?: string;
  glow?: number;
  /** Leaves a motion trail behind it. */
  trail?: boolean;
  /** Which music lane this actor answers to — "hero" takes the main flight. */
  lane: "hero" | "kick" | "snare" | "hat" | "bass" | "note";
}

// --- the solved motion ------------------------------------------------------

/**
 * One parabolic arc, fully determined.
 *
 * `v` is the solved launch velocity: given p0, p1, t0, t1 and gravity there is
 * exactly one parabola, and `solver.ts` computes it in closed form. Nothing
 * here is integrated, so `at(t)` is exact at any t and seeking is free.
 */
export interface Arc {
  t0: number;
  t1: number;
  p0: Vec3;
  p1: Vec3;
  /** Solved launch velocity. */
  v: Vec3;
  /** Gravity used for this arc (positive = downward pull on y). */
  g: number;
  /** The music event this arc ENDS on. The impact. */
  hit?: ArcHit;
  /** Spin, radians per second, for a ball that rolls as it flies. */
  spin?: Vec3;
}

export interface ArcHit {
  atSec: number;
  kind: MotionEventKind;
  strength: number;
  midi?: number;
  /** The structure struck, when there is one. */
  structureId?: string;
}

/** One actor's whole journey through one scene. */
export interface Flight {
  actorId: string;
  arcs: Arc[];
}

// --- camera -----------------------------------------------------------------

export type ShotKind =
  | "follow"
  | "orbit"
  | "wide"
  | "close"
  | "impact"
  | "dolly"
  | "reveal"
  | "track"
  | "crane"
  | "topdown";

export interface CameraShot {
  id: string;
  atSec: number;
  endSec: number;
  kind: ShotKind;
  /** Field of view in degrees at the start and end of the shot. */
  fov: [number, number];
  /** How far from its subject the camera sits, start → end. */
  dist: [number, number];
  /** Height above the subject, start → end. */
  height: [number, number];
  /** Orbit angle in radians, start → end. */
  yaw: [number, number];
  /** What it looks at: the hero actor, or a fixed point. */
  target: { actorId: string } | { p: Vec3 };
  /** 0–1. How hard the cut into this shot is: 0 blends, 1 cuts. */
  cut: number;
  /** Slow motion for this shot: 1 is real time, 0.3 is dramatic. */
  timeScale?: number;
  /** Which scene it belongs to, so a scene edit takes its camera with it. */
  sceneId: string;
}

// --- effects ----------------------------------------------------------------

export type EffectKind =
  | "flash"
  | "shockwave"
  | "sparks"
  | "burst"
  | "ripple"
  | "trail"
  | "ring"
  | "smoke"
  | "bloom-pulse"
  | "color-shift"
  | "slowmo";

export interface EffectCue {
  id: string;
  atSec: number;
  /** How long it lives. */
  durationSec: number;
  kind: EffectKind;
  /** 0–1 how big. */
  power: number;
  color?: string;
  /** Where it happens. Omitted = at the hero. */
  p?: Vec3;
  /** The lane that triggered it, so each instrument keeps its visual identity. */
  lane: MotionEventKind;
  sceneId: string;
}

// --- scenes and the film ----------------------------------------------------

export type WorldId =
  | "void-stage"
  | "spiral-tower"
  | "floating-islands"
  | "tunnel"
  | "cathedral"
  | "grid-plane"
  | "canyon"
  | "orbital"
  | "garden"
  | "machine-room"
  | "glass-sea"
  | "city";

export interface AmbientPlan {
  /** 0–1 fog thickness. */
  fog: number;
  /** 0–1 overall exposure. */
  exposure: number;
  /** 0–1 bloom. */
  bloom: number;
  /** Key light colour. */
  key: string;
  /** Rim / fill colour. */
  rim: string;
  /** 0–1 how much the floor reflects. */
  reflect: number;
  /** Background stars / dust density, 0–1. */
  dust: number;
}

/**
 * One chapter of the video.
 *
 * A scene owns a stretch of the song, a world, its architecture, its actors
 * and the solved flights through it. Scene evolution (`evolve.ts`) is simply:
 * the song's sections become scenes, and a section that is musically unlike
 * its neighbour gets a different world.
 */
export interface FilmScene {
  id: string;
  startSec: number;
  endSec: number;
  label: StructureLabel;
  /** Why this scene looks the way it does, in one plain line, for the owner. */
  intent: string;
  world: WorldId;
  seed: number;
  palette: Palette;
  ambient: AmbientPlan;
  structures: Structure[];
  actors: Actor[];
  flights: Flight[];
  /** Deterministic rigid bodies: dominos, loose cubes, pendulums. */
  bodies: Body[];
}

/**
 * A real rigid body, stepped at a fixed dt from the scene's start.
 *
 * These are the "satisfying physics" half: dominos that topple, cubes that
 * scatter. They are genuinely simulated — `sim.ts` integrates them — and they
 * are still frame-exact, because a fixed step from a fixed seed is
 * deterministic and seeking replays from a cached keyframe. What they never
 * do is carry a planned impact: nothing the music depends on is left to a
 * solver's mercy.
 */
export interface Body {
  id: string;
  structureId: string;
  /** Kilograms. */
  mass: number;
  /** 0–1 bounciness. */
  restitution: number;
  /** 0–1 surface friction. */
  friction: number;
  /** Impulses applied to it, each tied to a musical moment. */
  impulses: { atSec: number; v: Vec3; spin?: Vec3 }[];
  /** Starts asleep until its first impulse — most do. */
  sleeping: boolean;
}

export type Aspect = "16:9" | "9:16" | "1:1" | "custom";

/**
 * The dials a chat turn can nudge without rebuilding the concept.
 *
 * These live ON the film, not beside it. "Make the flashes stronger" has to
 * mean "0.7 → 0.9", and the only way to know the film was built at 0.7 is to
 * have written it down: a cue's rendered power is the dial times the hit's own
 * strength times its lane's identity, so averaging the cues back recovers
 * roughly half the dial and every relative instruction drifts downwards.
 */
export interface Dials {
  impactsPerBar: number;
  energyResponse: number;
  arcAspect: number;
  gravity: number;
  effectPower: number;
  cameraTravel: number;
  shotSec: number;
  extraActors: number;
  melodyShare: number;
  worldChurn: number;
  /** Ball size in world units. */
  heroRadius: number;
}

export interface MotionFilm {
  version: 2;
  id: string;
  title: string;
  /** The whole film's seed. Reroll changes this and nothing else. */
  seed: number;
  aspect: Aspect;
  custom?: { w: number; h: number };
  durationSec: number;
  style: StyleBlend;
  genre: GenreId;
  /** What it was built with, so a relative instruction has a real starting point. */
  dials: Dials;
  /** The director's concept, in one line. Shown to the owner, sent to the model. */
  concept: string;
  scenes: FilmScene[];
  camera: CameraShot[];
  effects: EffectCue[];
  /** End exactly where it began, so the clip loops. */
  loopPerfect: boolean;
  /**
   * Colours the owner asked for by name, overriding the preset's.
   *
   * "Make the environment dark with gold and purple lighting" is in the
   * owner's own example prompt, so it has to be expressible. Kept on the film
   * rather than folded into the palette, so a later look change keeps the
   * colours they asked for instead of silently throwing them away.
   */
  tint?: Partial<Palette>;
  /** Gravity for the film, m/s². Lower feels dreamier. */
  gravity: number;
  /**
   * The world film: a concept (world, cast, count, camera, palette) and every
   * landing placed by pitch. When present, this is what the player draws.
   */
  world?: WorldFilm;
}

// --- projects ---------------------------------------------------------------

export type RenderStatus = "idle" | "queued" | "rendering" | "done" | "failed";

export interface RenderJob {
  id: string;
  createdAt: string;
  /** Short edge in pixels. */
  short: number;
  fps: number;
  aspect: Aspect;
  format: "mp4" | "webm";
  where: "browser" | "pc";
  status: RenderStatus;
  /** 0–1. */
  progress: number;
  stage: string;
  /** Where the finished file lives, once it does. */
  url?: string;
  bytes?: number;
  seconds?: number;
  error?: string;
}

export interface SavedStyle {
  id: string;
  name: string;
  style: StyleBlend;
  /** The palette as the owner last tuned it, when they tuned it. */
  palette?: Palette;
  createdAt: string;
}

export interface SavedPrompt {
  id: string;
  text: string;
  createdAt: string;
  /** How many times it has been used — the owner's own best-of list, measured. */
  uses: number;
}

export interface DirectorTurn {
  id: string;
  at: string;
  role: "owner" | "jarvis";
  text: string;
  /** What this turn changed, in plain words, when it changed something. */
  changed?: string[];
  /** Which brain answered, for honesty about the step-down. */
  brain?: string;
  /** Set when the turn failed, so the pane can offer the next move. */
  error?: string;
}

/** The audio, as the project remembers it. */
export interface TrackRef {
  name: string;
  durationSec: number;
  bytes: number;
  type: string;
  /** Storage key, once uploaded. Empty means "this device only". */
  key: string;
  /** A stable hash of the file, so the analysis cache survives a re-upload. */
  hash: string;
}

export interface MotionProject {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  track: TrackRef | null;
  analysis: MusicAnalysis | null;
  film: MotionFilm | null;
  /** The previous film, kept for Compare. One deep, on purpose. */
  previous: MotionFilm | null;
  turns: DirectorTurn[];
  renders: RenderJob[];
  styles: SavedStyle[];
  prompts: SavedPrompt[];
  /** Preview quality the owner last chose on this project. */
  quality: "low" | "medium" | "high";
  /** A data-URL thumbnail of the stage, for the project list. */
  thumb?: string;
  status: "new" | "analyzing" | "ready" | "directing" | "rendering";
}

export interface ProjectSummary {
  id: string;
  title: string;
  updatedAt: string;
  durationSec: number;
  trackName: string;
  scenes: number;
  renders: number;
  status: MotionProject["status"];
  thumb?: string;
}
