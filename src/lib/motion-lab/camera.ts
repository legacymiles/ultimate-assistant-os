// ---------------------------------------------------------------------------
// The camera director.
//
// A camera that sits still makes any choreography look like a test render, and
// a camera that never stops moving makes it unwatchable. The brief says both:
// "The camera must not remain stationary throughout the video" and "Avoid
// excessive camera shaking and disorienting movement." The resolution is that
// the camera should be DOING something specific at every moment, chosen for the
// music, and then be allowed to finish it.
//
// So shots are planned on musical boundaries, never on a timer:
//
//   - a shot starts on a phrase or a section boundary, so a cut never lands
//     in the middle of a bar
//   - its length comes from the genre, shortened by energy — EDM cuts every
//     two seconds, ambient holds for seven
//   - the KIND is chosen from what is about to happen: the biggest impact in
//     the next few seconds gets an impact shot that anticipates it; a rising
//     section gets a crane that pulls back as the architecture climbs; a
//     silence gets a slow push with time dilated
//   - a hard cut is reserved for a drop or a section change. Everywhere else
//     the shot blends, which is what stops the result feeling chopped
//
// Every shot is a small set of interpolated numbers (distance, height, yaw,
// fov) around a target, rather than a baked path. That keeps the whole film
// seekable and keeps the camera honest: it is always framing the subject, so
// it cannot lose the ball.
//
// Pure.
// ---------------------------------------------------------------------------

import { genreProfile } from "./genres";
import { flightAt } from "./solver";
import type { CameraShot, FilmScene, MotionFilm, MusicAnalysis, ShotKind, Vec3 } from "./types";
import { between, pick, rng, v3 } from "./solver";

export interface CameraOptions {
  /** 0–1 how much the camera moves inside a shot. */
  travel: number;
  /** Base shot length in seconds, before energy shortens it. */
  shotSec: number;
  seed: number;
  /** Vertical video wants a tighter lens and more height. */
  vertical: boolean;
}

/** How far the camera sits and how high, per kind, as a multiple of the ball. */
const FRAMING: Record<ShotKind, { dist: [number, number]; height: [number, number]; fov: [number, number] }> = {
  follow: { dist: [9, 11], height: [2.4, 3.2], fov: [44, 42] },
  orbit: { dist: [13, 15], height: [4, 5.5], fov: [40, 38] },
  wide: { dist: [26, 32], height: [9, 12], fov: [36, 34] },
  close: { dist: [3.6, 4.6], height: [0.9, 1.4], fov: [52, 48] },
  impact: { dist: [4.4, 3.2], height: [1.1, 0.7], fov: [56, 64] },
  dolly: { dist: [18, 8], height: [5, 2.4], fov: [38, 48] },
  reveal: { dist: [7, 34], height: [1.2, 14], fov: [50, 32] },
  track: { dist: [11, 11], height: [2, 2], fov: [42, 42] },
  crane: { dist: [10, 24], height: [2, 16], fov: [46, 34] },
  topdown: { dist: [16, 20], height: [20, 26], fov: [38, 36] },
};

/**
 * The shot list for a whole film.
 *
 * Called after `choreograph`, because the camera needs to know where the ball
 * actually goes — a camera plan made before the trajectories would be framing
 * guesses.
 */
export function directCamera(film: MotionFilm, a: MusicAnalysis, opts?: Partial<CameraOptions>): CameraShot[] {
  const g = genreProfile(film.genre);
  const o: CameraOptions = {
    travel: opts?.travel ?? g.cameraTravel,
    shotSec: opts?.shotSec ?? g.shotSec,
    seed: opts?.seed ?? film.seed,
    vertical: opts?.vertical ?? film.aspect === "9:16",
  };
  const r = rng(o.seed + 104729);
  const shots: CameraShot[] = [];

  for (const scene of film.scenes) {
    shots.push(...shotsForScene(scene, film, a, o, r));
  }
  // An empty list would leave the player with no camera at all; one wide shot
  // over the whole film is a worse video but never a black screen.
  if (!shots.length && film.scenes.length) {
    const s = film.scenes[0];
    shots.push(makeShot({ id: "cam-1", scene: s, atSec: 0, endSec: film.durationSec, kind: "orbit", o, r, hero: heroId(s), cut: 1 }));
  }
  return shots.sort((x, y) => x.atSec - y.atSec);
}

const heroId = (scene: FilmScene): string => scene.actors.find((x) => x.lane === "hero")?.id ?? scene.actors[0]?.id ?? "";

function shotsForScene(
  scene: FilmScene,
  film: MotionFilm,
  a: MusicAnalysis,
  o: CameraOptions,
  r: () => number,
): CameraShot[] {
  const hero = heroId(scene);
  const flight = scene.flights.find((f) => f.actorId === hero);
  const section = a.sections.find((s) => s.id === scene.id);
  const energy = section?.energy ?? 0.5;
  const arousal = section?.arousal ?? 0.5;

  // Energy shortens shots. The 0.45 floor stops a peak section cutting so fast
  // that nothing is legible — that is the "disorienting" the brief warns about.
  const base = Math.max(1.3, o.shotSec * (1 - arousal * 0.45));
  // Cut only on bar lines inside this scene, so no cut lands mid-bar.
  const barsIn = a.bars.filter((b) => b > scene.startSec + 0.15 && b < scene.endSec - 0.4);
  const boundaries = [scene.startSec, ...barsIn, scene.endSec];

  const edges: number[] = [scene.startSec];
  for (const b of boundaries) {
    if (b - edges[edges.length - 1] >= base) edges.push(b);
  }
  if (edges[edges.length - 1] < scene.endSec - 0.3) edges.push(scene.endSec);
  else edges[edges.length - 1] = scene.endSec;

  const out: CameraShot[] = [];
  for (let i = 0; i < edges.length - 1; i += 1) {
    const atSec = edges[i];
    const endSec = edges[i + 1];
    const biggest = flight
      ? flight.arcs
          .filter((x) => x.hit && x.t1 >= atSec && x.t1 < endSec)
          .sort((p, q) => (q.hit?.strength ?? 0) - (p.hit?.strength ?? 0))[0]
      : undefined;

    const kind = chooseShot({
      index: i,
      first: i === 0,
      last: i === edges.length - 2,
      label: scene.label,
      energy,
      rising: section?.rising ?? false,
      bigHit: biggest?.hit?.strength ?? 0,
      silent: isSilent(a, atSec, endSec),
      vertical: o.vertical,
      previous: out[out.length - 1]?.kind,
      r,
    });

    // A hard cut only where the music genuinely changes. Everywhere else the
    // player blends between shots, which is what keeps this watchable.
    const isSectionStart = i === 0;
    const onDrop = a.events.some((e) => e.kind === "drop" && Math.abs(e.atSec - atSec) < 0.25);
    const cut = onDrop ? 1 : isSectionStart ? 0.85 : kind === "impact" ? 0.6 : 0.2;

    out.push(
      makeShot({
        id: `cam-${scene.id}-${i + 1}`,
        scene,
        atSec,
        endSec,
        kind,
        o,
        r,
        hero,
        cut,
        // Slow motion on a huge impact or a silence, never for long.
        timeScale: kind === "impact" && (biggest?.hit?.strength ?? 0) > 0.82 ? 0.45 : isSilent(a, atSec, endSec) ? 0.6 : 1,
        focus: biggest ? biggest.p1 : undefined,
      }),
    );
  }
  void film;
  return out;
}

function isSilent(a: MusicAnalysis, fromSec: number, toSec: number): boolean {
  return a.silences.some((s) => s.startSec < toSec && s.endSec > fromSec && s.endSec - s.startSec > 0.35);
}

function chooseShot(opts: {
  index: number;
  first: boolean;
  last: boolean;
  label: string;
  energy: number;
  rising: boolean;
  bigHit: number;
  silent: boolean;
  vertical: boolean;
  previous?: ShotKind;
  r: () => number;
}): ShotKind {
  const { first, last, label, energy, rising, bigHit, silent, vertical, previous, r } = opts;

  // The ones the music decides outright.
  if (silent) return "close";
  if (rising && r() < 0.6) return "crane";
  if (label === "intro" && first) return "reveal";
  if (label === "outro" && last) return r() < 0.5 ? "crane" : "wide";
  if ((label === "drop" || label === "chorus") && first) return "wide";
  if (bigHit > 0.8 && previous !== "impact") return "impact";

  // Vertical frames cannot hold a wide shot — the subject becomes four pixels
  // — so the pool changes rather than the framing being fudged later.
  const pool: ShotKind[] = vertical
    ? energy > 0.65
      ? ["follow", "track", "impact", "close", "dolly"]
      : ["follow", "orbit", "close", "dolly", "track"]
    : energy > 0.65
      ? ["follow", "track", "impact", "dolly", "orbit", "wide"]
      : ["orbit", "follow", "dolly", "wide", "close", "topdown"];

  const options = pool.filter((k) => k !== previous);
  return pick(r, options.length ? options : pool);
}

function makeShot(opts: {
  id: string;
  scene: FilmScene;
  atSec: number;
  endSec: number;
  kind: ShotKind;
  o: CameraOptions;
  r: () => number;
  hero: string;
  cut: number;
  timeScale?: number;
  focus?: Vec3;
}): CameraShot {
  const { id, scene, atSec, endSec, kind, o, r, hero, cut, timeScale, focus } = opts;
  const f = FRAMING[kind];
  // `travel` scales how much the numbers move across the shot. At 0 the camera
  // holds its framing; at 1 it does the whole move.
  const t = Math.max(0.1, Math.min(1, o.travel));
  const span = (pair: [number, number]): [number, number] => [pair[0], pair[0] + (pair[1] - pair[0]) * t];

  const yaw0 = between(r, 0, Math.PI * 2);
  const sweep =
    kind === "orbit" ? between(r, 0.9, 1.9) * t * (r() < 0.5 ? -1 : 1)
    : kind === "topdown" ? between(r, 0.4, 0.9) * t
    : between(r, 0.12, 0.5) * t * (r() < 0.5 ? -1 : 1);

  const heightScale = o.vertical ? 1.25 : 1;
  const distScale = o.vertical ? 0.82 : 1;
  const [d0, d1] = span(f.dist);
  const [h0, h1] = span(f.height);

  return {
    id,
    atSec: Math.round(atSec * 1000) / 1000,
    endSec: Math.round(endSec * 1000) / 1000,
    kind,
    fov: span(f.fov),
    dist: [d0 * distScale, d1 * distScale],
    height: [h0 * heightScale, h1 * heightScale],
    yaw: [yaw0, yaw0 + sweep],
    target: kind === "wide" || kind === "reveal" || kind === "topdown" ? { p: focus ?? sceneCentre(scene) } : { actorId: hero },
    cut,
    ...(timeScale && timeScale !== 1 ? { timeScale } : {}),
    sceneId: scene.id,
  };
}

function sceneCentre(scene: FilmScene): Vec3 {
  const hero = scene.flights.find((f) => f.actorId.endsWith("-hero"));
  if (hero?.arcs.length) {
    const mid = hero.arcs[Math.floor(hero.arcs.length / 2)];
    return v3(mid.p0.x, mid.p0.y, mid.p0.z);
  }
  return v3(0, 4, 0);
}

// ---------------------------------------------------------------------------
// Reading the plan back
// ---------------------------------------------------------------------------

export function shotAt(shots: CameraShot[], t: number): CameraShot | null {
  for (const s of shots) if (t >= s.atSec && t < s.endSec) return s;
  return shots.length ? shots[shots.length - 1] : null;
}

/** Where the camera is, and what it is looking at, at time `t`. */
export interface CameraPose {
  eye: Vec3;
  look: Vec3;
  fov: number;
  /** Time multiplier in force, for slow motion. */
  timeScale: number;
}

const ease = (x: number) => (x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2);
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/**
 * The camera pose at one instant.
 *
 * Blending between consecutive shots happens here rather than in the plan: a
 * shot with a low `cut` eases out of the previous one over the first fraction
 * of its length, so the plan stays readable and the motion stays smooth.
 */
export function poseAt(
  shots: CameraShot[],
  t: number,
  positionOf: (ref: CameraShot["target"], at: number) => Vec3,
): CameraPose {
  const s = shotAt(shots, t) ?? null;
  if (!s) return { eye: v3(0, 6, 18), look: v3(0, 2, 0), fov: 42, timeScale: 1 };

  const pose = (shot: CameraShot, at: number): CameraPose => {
    const raw = (at - shot.atSec) / Math.max(0.0001, shot.endSec - shot.atSec);
    const k = ease(Math.max(0, Math.min(1, raw)));
    const target = positionOf(shot.target, at);
    const yaw = mix(shot.yaw[0], shot.yaw[1], k);
    const dist = mix(shot.dist[0], shot.dist[1], k);
    const height = mix(shot.height[0], shot.height[1], k);
    return {
      eye: v3(target.x + Math.cos(yaw) * dist, target.y + height, target.z + Math.sin(yaw) * dist),
      look: target,
      fov: mix(shot.fov[0], shot.fov[1], k),
      timeScale: shot.timeScale ?? 1,
    };
  };

  const now = pose(s, t);
  const blendFor = (1 - s.cut) * Math.min(0.8, (s.endSec - s.atSec) * 0.4);
  if (blendFor <= 0.01) return now;
  const into = (t - s.atSec) / blendFor;
  if (into >= 1) return now;

  const i = shots.indexOf(s);
  const prev = i > 0 ? shots[i - 1] : null;
  if (!prev) return now;
  const before = pose(prev, prev.endSec);
  const k = ease(Math.max(0, Math.min(1, into)));
  return {
    eye: v3(mix(before.eye.x, now.eye.x, k), mix(before.eye.y, now.eye.y, k), mix(before.eye.z, now.eye.z, k)),
    look: v3(mix(before.look.x, now.look.x, k), mix(before.look.y, now.look.y, k), mix(before.look.z, now.look.z, k)),
    fov: mix(before.fov, now.fov, k),
    timeScale: mix(before.timeScale, now.timeScale, k),
  };
}

/** Resolve a shot target to a world position at a moment. */
export function targetResolver(film: MotionFilm) {
  return (ref: CameraShot["target"], at: number): Vec3 => {
    if ("p" in ref) return ref.p;
    for (const scene of film.scenes) {
      const f = scene.flights.find((x) => x.actorId === ref.actorId);
      if (f) return flightAt(f.arcs, at);
    }
    return v3(0, 2, 0);
  };
}
