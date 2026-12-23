// ---------------------------------------------------------------------------
// The choreographer — music in, a whole film out.
//
// This is the core innovation the brief asks for, and it is one idea executed
// strictly:
//
//     THE MUSIC CHOOSES THE TIMES. NOTHING ELSE IS ALLOWED TO.
//
// Everything here follows from that. The section's bars and energy set a
// BUDGET of impacts. The events compete for that budget on strength,
// confidence and what kind of moment they are. The winners' timestamps become
// fixed. A path shape decides which direction the ball travels between them.
// `solver.ts` produces the one parabola that connects each pair at exactly the
// right instants. A step is then built under each landing point, and the world
// is built around the whole path.
//
// Because the arcs are solved rather than integrated, the impacts cannot
// drift — `accuracy.ts` measures the error and it is zero to floating point.
// Because the budget is spent on the strongest events rather than every beat,
// a quiet verse gets four considered landings a bar instead of sixteen, which
// is the difference between choreography and a strobe.
//
// Per-kind behaviour — the table in the owner's brief, in code:
//
//   kick   heavy slab, deep landing, shockwave, camera weight
//   snare  thin plate, sharp crack, flash
//   hat    small satellite spheres, sparks, never the hero's business
//   bass   wide platform that deforms, the biggest pulse
//   note   a TUNED CHIME whose height and colour are the pitch
//   drop   the world changes: new scene, new palette, an explosion
//   build  the path turns upward and the camera pulls back
//   silence  the ball floats, time dilates, nothing is struck
//   chorus everything above, denser, with extra actors
//
// Pure. No THREE, no fetch, no React.
// ---------------------------------------------------------------------------

import type { Concept } from "./worlds/grammar";
import { genreProfile } from "./genres";
import { eventsIn } from "./music";
import { resolveLook, sceneTint, type Look } from "./presets";
import {
  boundsOf,
  buildWorld,
  debrisAround,
  pathFor,
  pathStep,
  targetFor,
  PATH_WORDS,
  WORLD_WORDS,
  type PathKind,
  type PathState,
} from "./scenes";
import {
  G,
  between,
  chain,
  naturalApex,
  naturalGap,
  pick,
  rng,
  v3,
} from "./solver";
import type {
  Actor,
  AnalysisSection,
  Arc,
  Aspect,
  Body,
  FilmScene,
  GenreId,
  MotionEvent,
  MotionEventKind,
  MotionFilm,
  MusicAnalysis,
  Palette,
  Structure,
  StyleBlend,
  Dials,
  Vec3,
  WorldId,
} from "./types";

export type { Dials } from "./types";

export interface SceneDirective {
  /** The section this applies to. */
  sectionId?: string;
  /** Or: any scene containing this second. */
  atSec?: number;
  world?: WorldId;
  path?: PathKind;
  impactsPerBar?: number;
  seed?: number;
  /** The owner's own words for this scene, kept on the scene as its intent. */
  intent?: string;
}

export interface DirectionBrief {
  concept: string;
  style: StyleBlend;
  seed: number;
  aspect: Aspect;
  loopPerfect: boolean;
  genre?: GenreId;
  dials?: Partial<Dials>;
  scenes?: SceneDirective[];
  title?: string;
  /** Colours named by the owner, overriding the preset's palette. */
  tint?: Partial<Palette>;
  /**
   * The world concept — "Fire in Puddles", "Rain on Clouds". When set, the film
   * gets a WorldFilm (worlds/film.ts) and is drawn by the world renderer.
   */
  world?: Concept;
}

/** The brief a fresh project starts from, before anyone has typed anything. */
export function defaultBrief(a: MusicAnalysis, seed = 1): DirectionBrief {
  const g = genreProfile(a.genre);
  return {
    concept: `A ${g.label.toLowerCase()} film: ${g.feel}.`,
    style: { a: g.presets[0], b: g.presets[1] ?? g.presets[0], mix: 0.25 },
    seed,
    aspect: "16:9",
    loopPerfect: false,
    genre: a.genre,
  };
}

export function dialsFor(genre: GenreId, over?: Partial<Dials>): Dials {
  const g = genreProfile(genre);
  return {
    impactsPerBar: g.impactsPerBar,
    energyResponse: g.energyResponse,
    arcAspect: g.arcAspect,
    gravity: g.gravity,
    effectPower: g.effectPower,
    cameraTravel: g.cameraTravel,
    shotSec: g.shotSec,
    extraActors: g.extraActors,
    melodyShare: g.melodyShare,
    worldChurn: g.worldChurn,
    heroRadius: 0.55,
    ...(over ?? {}),
  };
}

// ---------------------------------------------------------------------------
// Choosing the impacts
// ---------------------------------------------------------------------------

/** How much each kind of moment deserves to be a landing. */
const WEIGHT: Partial<Record<MotionEventKind, number>> = {
  drop: 3,
  kick: 1.8,
  snare: 1.45,
  bass: 1.3,
  accent: 1.25,
  note: 1,
  chord: 0.4,
};

/** Kinds the hero can land on at all. Silence and sections are not landings. */
const LANDABLE: MotionEventKind[] = ["kick", "snare", "bass", "note", "accent", "drop"];

export interface Impact {
  atSec: number;
  kind: MotionEventKind;
  strength: number;
  midi?: number;
}

/**
 * Which moments in this stretch of music the ball actually lands on.
 *
 * The three rules that make the result look composed:
 *
 *   BUDGET.  bars × impactsPerBar, scaled by this section's energy. A chorus
 *   gets more landings than a verse because it asked for them.
 *
 *   SPACING.  No two landings closer than a fraction of the average gap. Two
 *   impacts 60 ms apart is not a rhythm, it is a glitch, and the solver would
 *   have to fire the ball sideways to make it.
 *
 *   MELODY SHARE.  A proportion of the budget is reserved for notes, so a
 *   classical track lands on pitches and a trap beat lands on kicks — the
 *   owner's "a slow R&B song should not look like EDM", decided here.
 */
export function chooseImpacts(opts: {
  events: MotionEvent[];
  fromSec: number;
  toSec: number;
  bars: number;
  energy: number;
  dials: Dials;
  r: () => number;
}): Impact[] {
  const { events, fromSec, toSec, bars, energy, dials } = opts;
  const span = Math.max(0.001, toSec - fromSec);
  const perBar = dials.impactsPerBar * (1 + (energy - 0.5) * dials.energyResponse);
  const budget = Math.max(2, Math.round(Math.max(1, bars) * Math.max(0.2, perBar)));
  const minGap = Math.max(0.1, (span / budget) * 0.45);

  const candidates = events
    .filter((e) => LANDABLE.includes(e.kind) && e.atSec >= fromSec && e.atSec < toSec)
    .map((e) => ({
      e,
      score: (WEIGHT[e.kind] ?? 0.5) * (0.35 + e.strength * 0.85) * (0.5 + e.confidence * 0.6),
    }));

  const melodyBudget = Math.round(budget * dials.melodyShare);
  const drumBudget = budget - melodyBudget;

  const takeFrom = (pool: typeof candidates, limit: number, taken: Impact[]) => {
    const sorted = [...pool].sort((x, y) => y.score - x.score);
    for (const c of sorted) {
      if (taken.length >= limit) break;
      if (taken.some((t) => Math.abs(t.atSec - c.e.atSec) < minGap)) continue;
      taken.push({ atSec: c.e.atSec, kind: c.e.kind, strength: c.e.strength, ...(c.e.midi ? { midi: c.e.midi } : {}) });
    }
  };

  const chosen: Impact[] = [];
  // A drop is never optional — it is the moment the whole video exists for.
  takeFrom(candidates.filter((c) => c.e.kind === "drop"), budget, chosen);
  const notes = candidates.filter((c) => c.e.kind === "note" && c.e.confidence > 0.3);
  takeFrom(notes, chosen.length + melodyBudget, chosen);
  takeFrom(candidates.filter((c) => c.e.kind !== "note" && c.e.kind !== "drop"), chosen.length + drumBudget, chosen);
  // Still short — a sparse section, or a track with few confident events. Fill
  // with whatever is left rather than leaving the ball hanging in the air for
  // eight bars, which reads as the app having stopped working.
  if (chosen.length < Math.max(2, budget * 0.5)) takeFrom(candidates, budget, chosen);

  return chosen.sort((a, b) => a.atSec - b.atSec);
}

/** How the melody is moving across a stretch: +1 rising, -1 falling. */
export function melodyTrend(events: MotionEvent[], fromSec: number, toSec: number): number {
  const notes = events.filter((e) => e.kind === "note" && e.midi && e.atSec >= fromSec && e.atSec < toSec && e.confidence > 0.3);
  if (notes.length < 3) return 0;
  const n = notes.length;
  const mx = (n - 1) / 2;
  const my = notes.reduce((s, e) => s + (e.midi ?? 0), 0) / n;
  let num = 0;
  let den = 0;
  notes.forEach((e, i) => {
    num += (i - mx) * ((e.midi ?? 0) - my);
    den += (i - mx) * (i - mx);
  });
  const slope = den > 0 ? num / den : 0;
  // A semitone per note is already a decided direction.
  return Math.max(-1, Math.min(1, slope));
}

// ---------------------------------------------------------------------------
// The whole film
// ---------------------------------------------------------------------------

/**
 * Build the film.
 *
 * Deterministic for a given (analysis, brief): the same inputs give byte-equal
 * output, which is what makes the preview, the export and a PC render the same
 * film, and what makes a reroll a one-field change.
 */
export function choreograph(a: MusicAnalysis, brief: DirectionBrief): MotionFilm {
  const genre = brief.genre ?? a.genre;
  const dials = dialsFor(genre, brief.dials);
  const base = resolveLook(brief.style);
  const look: Look = brief.tint ? { ...base, palette: { ...base.palette, ...brief.tint } } : base;
  const arcAspect = brief.dials?.arcAspect ?? look.arcAspect;
  const gravity = dials.gravity;

  const sections = a.sections.length
    ? a.sections
    : ([{ id: "sec-1", startSec: 0, endSec: a.durationSec, label: "instrumental", confidence: 0.3, energy: 0.5, arousal: 0.5, bars: Math.max(1, Math.round(a.durationSec / 2)), rising: false, why: "no sections measured" }] as AnalysisSection[]);

  const scenes: FilmScene[] = [];
  let carry: { p: Vec3; yaw: number } | null = null;
  let firstPoint: Vec3 | null = null;

  sections.forEach((section, index) => {
    const directive = directiveFor(brief.scenes, section, section.startSec);
    const seed = (directive?.seed ?? brief.seed) + index * 7919;
    const r = rng(seed);
    const sceneDials: Dials = { ...dials, ...(directive?.impactsPerBar ? { impactsPerBar: directive.impactsPerBar } : {}) };

    const events = eventsIn(a, section.startSec, section.endSec);
    const trend = melodyTrend(a.events, section.startSec, section.endSec);
    const path = directive?.path ?? pathFor({ label: section.label, energy: section.energy, rising: section.rising, melodyTrend: trend, r });

    const impacts = chooseImpacts({
      events,
      fromSec: section.startSec,
      toSec: section.endSec,
      bars: section.bars,
      energy: section.energy,
      dials: sceneDials,
      r,
    });

    // Where this scene begins. The first scene starts above the origin; every
    // later one continues from where the last left the ball, unless the world
    // changed — a new world is a cut, and a cut may reposition.
    const world = directive?.world ?? worldFor({ look, index, section, churn: dials.worldChurn, r, previous: scenes[scenes.length - 1]?.world });
    const newWorld = world !== scenes[scenes.length - 1]?.world;
    const start: PathState = {
      p: carry && !newWorld ? carry.p : v3(0, 6 + section.energy * 4, 0),
      yaw: carry && !newWorld ? carry.yaw : between(r, 0, Math.PI * 2),
      i: 0,
      centre: carry && !newWorld ? v3(carry.p.x, carry.p.y, carry.p.z) : v3(0, 4, 0),
    };
    if (!firstPoint) firstPoint = start.p;

    // --- walk the path, one impact at a time -------------------------------
    const points: { atSec: number; p: Vec3; hit?: Arc["hit"] }[] = [];
    const targets: Structure[] = [];
    let state = start;
    let prevSec = section.startSec;

    impacts.forEach((hit, k) => {
      const dt = Math.max(0.08, hit.atSec - prevSec);
      const gap = naturalGap(dt, arcAspect, gravity);
      const energy = section.energy * (0.6 + hit.strength * 0.6);
      state = pathStep(path, { state, dt, gap, energy, melody: trend, r });
      const id = `${section.id}-t${k + 1}`;
      const target = targetFor({
        id,
        p: state.p,
        kind: hit.kind,
        strength: hit.strength,
        midi: hit.midi,
        radius: dials.heroRadius,
        look,
        r,
        yaw: state.yaw,
      });
      target.hitAt = hit.atSec;
      targets.push(target);
      points.push({
        atSec: hit.atSec,
        p: state.p,
        hit: { atSec: hit.atSec, kind: hit.kind, strength: hit.strength, structureId: id, ...(hit.midi ? { midi: hit.midi } : {}) },
      });
      prevSec = hit.atSec;
    });

    // The ball must still be somewhere at the end of the scene, or it would
    // vanish for the gap between the last impact and the section boundary.
    if (points.length && section.endSec - prevSec > 0.12) {
      const dt = section.endSec - prevSec;
      const coast = pathStep(path, { state, dt, gap: naturalGap(dt, arcAspect, gravity), energy: section.energy, melody: trend, r });
      points.push({ atSec: section.endSec, p: coast.p });
      state = coast;
    }

    const arcs = chain(start.p, section.startSec, points, gravity);
    carry = { p: state.p, yaw: state.yaw };

    // --- the cast -----------------------------------------------------------
    const hero: Actor = {
      id: `${section.id}-hero`,
      radius: dials.heroRadius,
      material: look.heroGlow > 0.5 ? "glow" : "chrome",
      color: look.palette.hero,
      glow: look.heroGlow,
      trail: true,
      lane: "hero",
    };
    const extras = extraActors({ section, events, look, dials, r, sceneId: section.id, arcs, gravity });

    // --- the world ----------------------------------------------------------
    const allPoints = [start.p, ...points.map((p) => p.p)];
    const bounds = boundsOf(allPoints, dials.heroRadius * 6);
    const scenery = buildWorld({ world, bounds, look, r, prefix: section.id, density: 0.3 + section.arousal * 0.9 });
    const debris = debrisAround({
      points: allPoints,
      look,
      r,
      prefix: section.id,
      count: Math.round(4 + section.arousal * 14),
      radius: dials.heroRadius,
    });

    scenes.push({
      id: section.id,
      startSec: section.startSec,
      endSec: section.endSec,
      label: section.label,
      intent:
        directive?.intent ??
        `${section.label}: ${PATH_WORDS[path]} through ${WORLD_WORDS[world]} — ${impacts.length} landings over ${section.bars} bars.`,
      world,
      seed,
      palette: index === 0 ? look.palette : sceneTint(look.palette, rng(seed + 31)),
      ambient: {
        ...look.ambient,
        exposure: look.ambient.exposure * (0.86 + section.arousal * 0.28),
        bloom: Math.min(1.4, look.ambient.bloom * (0.75 + section.arousal * 0.6)),
        fog: Math.max(0.05, look.ambient.fog * (1.15 - section.energy * 0.35)),
      },
      structures: [...scenery, ...targets, ...debris],
      actors: [hero, ...extras.actors],
      flights: [{ actorId: hero.id, arcs }, ...extras.flights],
      bodies: bodiesFor({ debris, arcs, look, r, events }),
    });
  });

  // --- loop-perfect outro ----------------------------------------------------
  if (brief.loopPerfect && scenes.length && firstPoint) {
    const last = scenes[scenes.length - 1];
    const flight = last.flights.find((f) => f.actorId.endsWith("-hero"));
    if (flight && flight.arcs.length) {
      const tail = flight.arcs[flight.arcs.length - 1];
      // Re-solve only the final arc so it lands exactly where the film opened.
      // Everything before it is untouched, so no impact moves.
      flight.arcs[flight.arcs.length - 1] = {
        ...tail,
        p1: firstPoint,
        v: solveTo(tail.p0, firstPoint, tail.t0, tail.t1, gravity),
        hit: undefined,
      };
    }
  }

  const film: MotionFilm = {
    version: 2,
    id: `film-${brief.seed}`,
    title: brief.title ?? a.name,
    seed: brief.seed,
    aspect: brief.aspect,
    durationSec: a.durationSec,
    style: brief.style,
    genre,
    dials,
    concept: brief.concept,
    scenes,
    camera: [],
    effects: [],
    loopPerfect: brief.loopPerfect,
    gravity,
    ...(brief.tint ? { tint: brief.tint } : {}),
  };
  return film;
}

/** Re-exported locally so the loop fix does not import the whole solver API. */
function solveTo(p0: Vec3, p1: Vec3, t0: number, t1: number, g: number): Vec3 {
  const dt = t1 - t0;
  if (!(dt > 1e-6)) return v3();
  return v3((p1.x - p0.x) / dt, (p1.y - p0.y) / dt + 0.5 * g * dt, (p1.z - p0.z) / dt);
}

function directiveFor(list: SceneDirective[] | undefined, section: AnalysisSection, atSec: number): SceneDirective | undefined {
  if (!list?.length) return undefined;
  return (
    list.find((d) => d.sectionId === section.id) ??
    list.find((d) => typeof d.atSec === "number" && d.atSec >= section.startSec && d.atSec < section.endSec) ??
    (atSec === 0 ? list.find((d) => d.sectionId === undefined && d.atSec === undefined) : undefined)
  );
}

/**
 * Which world a scene happens in.
 *
 * The owner's rule: "Do not make the ball bounce down the same staircase for
 * an entire three-minute song." So a scene changes world when the music says
 * something changed — a drop, a chorus arriving, a breakdown — and `churn`
 * decides how often it does so anyway. Never the same world twice running
 * unless there is only one in the look's pool.
 */
function worldFor(opts: {
  look: Look;
  index: number;
  section: AnalysisSection;
  churn: number;
  r: () => number;
  previous?: WorldId;
}): WorldId {
  const { look, index, section, churn, r, previous } = opts;
  const pool = look.worlds;
  const changeful = ["drop", "chorus", "breakdown", "bridge", "build"].includes(section.label);
  const wantsNew = index === 0 || changeful || r() < churn;
  if (!wantsNew && previous) return previous;
  const options = pool.filter((w) => w !== previous);
  return pick(r, options.length ? options : pool);
}

// ---------------------------------------------------------------------------
// Extra actors — "50 balls bouncing to different instruments"
// ---------------------------------------------------------------------------

/**
 * The satellite balls, one lane each.
 *
 * They do not travel: each sits over its own pad and bounces in place on its
 * lane's hits, solved the same exact way as the hero. That reads far better
 * than fifty balls wandering the scene, and it is what makes the instrument
 * separation legible — you can watch the hi-hat row and hear it.
 */
function extraActors(opts: {
  section: AnalysisSection;
  events: MotionEvent[];
  look: Look;
  dials: Dials;
  r: () => number;
  sceneId: string;
  arcs: Arc[];
  gravity: number;
}): { actors: Actor[]; flights: { actorId: string; arcs: Arc[] }[] } {
  const { section, events, look, dials, r, sceneId, arcs, gravity } = opts;
  const want = Math.round(dials.extraActors * (0.25 + section.arousal * 0.95));
  if (want < 1 || !arcs.length) return { actors: [], flights: [] };

  const lanes: { lane: Actor["lane"]; kind: MotionEventKind; share: number }[] = [
    { lane: "hat", kind: "hat", share: 0.45 },
    { lane: "snare", kind: "snare", share: 0.3 },
    { lane: "kick", kind: "kick", share: 0.25 },
  ];

  const actors: Actor[] = [];
  const flights: { actorId: string; arcs: Arc[] }[] = [];
  const centre = arcs[Math.floor(arcs.length / 2)]?.p0 ?? v3();

  for (const lane of lanes) {
    const n = Math.max(0, Math.round(want * lane.share));
    const hits = events.filter((e) => e.kind === lane.kind && e.strength > 0.18).sort((x, y) => x.atSec - y.atSec);
    if (!hits.length) continue;
    for (let i = 0; i < n; i += 1) {
      const a = (i / Math.max(1, n)) * Math.PI * 2 + r() * 0.4;
      const d = dials.heroRadius * between(r, 9, 20);
      const pad = v3(centre.x + Math.cos(a) * d, centre.y + between(r, -3, 3), centre.z + Math.sin(a) * d);
      const radius = dials.heroRadius * between(r, 0.3, 0.6);
      const id = `${sceneId}-${lane.lane}${i + 1}`;
      actors.push({
        id,
        radius,
        material: look.heroGlow > 0.4 ? "glow" : pick(r, look.materials),
        color: i % 2 ? look.palette.accent : look.palette.accent2,
        glow: 0.3 + r() * 0.5,
        trail: false,
        lane: lane.lane,
      });
      // Every other hit, offset per actor, so a row of satellites ripples
      // rather than moving as one block.
      const mine = hits.filter((_, k) => (k + i) % Math.max(1, Math.round(hits.length / Math.max(2, Math.round(section.bars * 1.5)))) === 0);
      const seq = (mine.length ? mine : hits).slice(0, 220);
      const points = seq.map((h) => ({
        atSec: h.atSec,
        p: pad,
        hit: { atSec: h.atSec, kind: lane.kind, strength: h.strength },
      }));
      // Start above the pad so the first landing is a fall, not a jump.
      const first = points[0];
      const lift = naturalApex(Math.min(1.2, Math.max(0.2, (first?.atSec ?? section.startSec) - section.startSec)), gravity);
      const startP = v3(pad.x, pad.y + Math.max(1.2, lift), pad.z);
      flights.push({ actorId: id, arcs: chain(startP, section.startSec, points, gravity) });
    }
  }
  return { actors, flights };
}

// ---------------------------------------------------------------------------
// Rigid bodies
// ---------------------------------------------------------------------------

/**
 * Impulses for the loose geometry.
 *
 * A debris piece near a landing is shoved when the ball arrives. The impulse
 * is recorded on the body rather than applied here, so `sim.ts` can integrate
 * it deterministically and seeking still works.
 */
function bodiesFor(opts: {
  debris: Structure[];
  arcs: Arc[];
  look: Look;
  r: () => number;
  events: MotionEvent[];
}): Body[] {
  const { debris, arcs, r } = opts;
  const impactsAt = arcs.filter((x) => x.hit).map((x) => ({ at: x.t1, p: x.p1, strength: x.hit!.strength }));
  if (!impactsAt.length) return [];

  return debris.map((d) => {
    const hits = impactsAt
      .filter((i) => Math.hypot(i.p.x - d.p.x, i.p.y - d.p.y, i.p.z - d.p.z) < Math.max(2.5, d.s.y * 3.5))
      .slice(0, 8);
    return {
      id: `${d.id}-body`,
      structureId: d.id,
      mass: Math.max(0.2, d.s.x * d.s.y * d.s.z * 8),
      restitution: between(r, 0.18, 0.55),
      friction: between(r, 0.3, 0.8),
      impulses: hits.map((h) => {
        const dx = d.p.x - h.p.x;
        const dz = d.p.z - h.p.z;
        const m = Math.hypot(dx, dz) || 1;
        const power = 3 + h.strength * 9;
        return {
          atSec: h.at,
          v: v3((dx / m) * power, 1.5 + h.strength * 4.5, (dz / m) * power),
          spin: v3(between(r, -6, 6), between(r, -6, 6), between(r, -6, 6)),
        };
      }),
      sleeping: hits.length === 0,
    };
  }).filter((b) => b.impulses.length > 0);
}

/** Film gravity, exported so the UI can show it. */
export { G as DEFAULT_GRAVITY };
