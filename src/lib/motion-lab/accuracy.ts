// ---------------------------------------------------------------------------
// The accuracy meter and the quality gate.
//
// The brief ends with a list of things that must be true, and most of them are
// the kind of claim that normally gets made by eye and believed. This module
// measures them instead, so "the impacts are in sync" is a number in
// milliseconds that anyone can check, and a change to the choreographer that
// quietly breaks it fails rather than ships.
//
// What is measured, and why each one:
//
//   TIMING ERROR — for every solved impact, how far the ball's own trajectory
//   puts it from the target at the planned instant, and how far that instant
//   is from the music event it was planned against. Both should be zero; the
//   solver makes them zero by construction, and measuring them is what proves
//   the construction is still intact after a refactor.
//
//   FRAME ERROR — the same error expressed in frames at the export rate, which
//   is the only unit that matters to a viewer. Under half a frame is
//   invisible.
//
//   COVERAGE — of the strong musical events, what share got a visible
//   response. Low coverage is the "it ignores the music" failure.
//
//   VARIATION — how different consecutive scenes are. This is the owner's
//   "do not bounce down the same staircase for three minutes", as a score.
//
//   LEGIBILITY — whether anything is so dense it cannot be read: impacts per
//   second, simultaneous effects, shots per minute.
//
// Pure. Every check names what to do about a failure, because a report that
// only says "7.2" teaches nobody anything.
// ---------------------------------------------------------------------------

import type { WorldFilm } from "./worlds/film";
import { arcAt, flightAt } from "./solver";
import { genreProfile } from "./genres";
import { durationOf, impactsOf, mmss } from "./film";
import type { MotionEvent, MotionFilm, MusicAnalysis } from "./types";

export interface AccuracyReport {
  /** How many solved impacts the film has. */
  impacts: number;
  /** Mean |ball position − target| at the planned instant, in world units. */
  meanPositionError: number;
  worstPositionError: number;
  /** Mean |planned instant − music event|, in milliseconds. */
  meanTimingErrorMs: number;
  worstTimingErrorMs: number;
  /** Share of impacts within half a frame of their event, at `fps`. */
  withinHalfFrame: number;
  /** Share within one frame. The headline number. */
  withinFrame: number;
  fps: number;
}

/**
 * Measure how well the film lands on the music.
 *
 * Two different errors on purpose. The position error catches a solver bug —
 * an arc whose algebra no longer puts the ball where it claims. The timing
 * error catches a choreography bug — an impact planned against a time no
 * event occupies. They fail independently and mean different things.
 */
export function measureAccuracy(film: MotionFilm, a: MusicAnalysis, fps = 30): AccuracyReport {
  if (film.world) return measureWorld(film.world, a, fps);
  const frame = 1 / fps;
  let posSum = 0;
  let posWorst = 0;
  let timeSum = 0;
  let timeWorst = 0;
  let half = 0;
  let one = 0;
  let n = 0;

  for (const scene of film.scenes) {
    for (const flight of scene.flights) {
      for (const arc of flight.arcs) {
        if (!arc.hit) continue;
        n += 1;

        // Where the ball really is at the instant it claims to land.
        const at = arcAt(arc, arc.t1);
        const posErr = Math.hypot(at.x - arc.p1.x, at.y - arc.p1.y, at.z - arc.p1.z);
        posSum += posErr;
        posWorst = Math.max(posWorst, posErr);

        // How far the claimed instant is from a real measured event.
        const err = nearestEventError(a.events, arc.hit.atSec, arc.hit.kind);
        timeSum += err;
        timeWorst = Math.max(timeWorst, err);
        if (err <= frame / 2) half += 1;
        if (err <= frame) one += 1;
      }
    }
  }

  return {
    impacts: n,
    meanPositionError: n ? round(posSum / n, 6) : 0,
    worstPositionError: round(posWorst, 6),
    meanTimingErrorMs: n ? round((timeSum / n) * 1000, 3) : 0,
    worstTimingErrorMs: round(timeWorst * 1000, 3),
    withinHalfFrame: n ? round(half / n, 4) : 1,
    withinFrame: n ? round(one / n, 4) : 1,
    fps,
  };
}

/** Distance from `at` to the nearest event of this kind, in seconds. */
function nearestEventError(events: MotionEvent[], at: number, kind: string): number {
  let best = Infinity;
  for (const e of events) {
    if (e.kind !== kind) continue;
    const d = Math.abs(e.atSec - at);
    if (d < best) best = d;
    if (e.atSec > at + 1) break;
  }
  return Number.isFinite(best) ? best : 0;
}

// ---------------------------------------------------------------------------
// The quality gate
// ---------------------------------------------------------------------------

export interface Check {
  id: string;
  /** What is being checked, in the owner's words. */
  what: string;
  pass: boolean;
  /** The measurement, as a sentence with its number in it. */
  found: string;
  /** What to do about it. Only set when it fails. */
  fix?: string;
  /** A failed check that only costs quality, not correctness. */
  soft?: boolean;
}

export interface QualityReport {
  /** 0–100, as printed. Not a fraction. */
  score: number;
  checks: Check[];
  accuracy: AccuracyReport;
  /** The headline, ready to print. */
  line: string;
}

/**
 * Every acceptance criterion from the brief, measured.
 *
 * `score` is the share of checks that pass, weighted so a hard failure (the
 * film is out of sync, nothing moves) costs more than a soft one (a scene
 * could be more varied).
 */
export function checkFilm(film: MotionFilm, a: MusicAnalysis, fps = 30): QualityReport {
  const accuracy = measureAccuracy(film, a, fps);
  const checks: Check[] = [];
  const g = genreProfile(film.genre);
  const dur = Math.max(1, durationOf(film));
  const impacts = impactsOf(film);
  const heroImpacts = impacts.filter((i) => i.actorId.endsWith("-hero"));

  // --- synchronisation ------------------------------------------------------
  checks.push({
    id: "sync-frame",
    what: "Impacts land on their note or beat",
    pass: accuracy.withinFrame >= 0.99,
    found: `${Math.round(accuracy.withinFrame * 1000) / 10}% of ${accuracy.impacts} impacts are within one frame; worst error ${accuracy.worstTimingErrorMs} ms`,
    fix: "An impact is planned against a time no measured event occupies — check chooseImpacts is reading events and not inventing times.",
  });
  checks.push({
    id: "sync-position",
    what: "The ball is really at the object when it lands",
    pass: accuracy.worstPositionError < 1e-3,
    found: `worst position error ${accuracy.worstPositionError} world units across ${accuracy.impacts} impacts`,
    fix: "The arc algebra and the renderer disagree — solver.arcAt no longer matches solveLaunch.",
  });

  // --- the music is actually followed ---------------------------------------
  const strong = a.events.filter((e) => ["kick", "snare", "bass", "note", "drop", "accent"].includes(e.kind) && e.strength > 0.55);
  const answered = strong.filter((e) => impacts.some((i) => Math.abs(i.atSec - e.atSec) < 0.06) || film.effects.some((c) => Math.abs(c.atSec - e.atSec) < 0.06));
  const coverage = strong.length ? answered.length / strong.length : 1;
  checks.push({
    id: "coverage",
    what: "The strong moments in the track get a visible response",
    pass: coverage >= 0.6,
    found: `${Math.round(coverage * 100)}% of ${strong.length} strong events have an impact or an effect on them`,
    fix: "Raise impactsPerBar, or raise effect power so unspent events still flash.",
    soft: true,
  });

  // --- notes, specifically ---------------------------------------------------
  const noteImpacts = heroImpacts.filter((i) => i.kind === "note");
  const notesAvailable = a.events.filter((e) => e.kind === "note" && e.confidence > 0.3).length;
  checks.push({
    id: "notes",
    what: "Individual notes trigger individual objects",
    pass: notesAvailable < 8 || noteImpacts.length > 0,
    found: notesAvailable < 8
      ? `only ${notesAvailable} confident notes in this track — percussion carries it, which is correct here`
      : `${noteImpacts.length} of ${heroImpacts.length} hero landings are on detected notes`,
    fix: "melodyShare is zero, or the pitch detector found nothing confident — check notes.ts against this track.",
    soft: true,
  });

  // --- it is not one staircase for three minutes ----------------------------
  const worlds = new Set(film.scenes.map((s) => s.world));
  const repeats = film.scenes.filter((s, i) => i > 0 && film.scenes[i - 1].world === s.world).length;
  checks.push({
    id: "variation",
    what: "The environment evolves through the song",
    pass: film.scenes.length < 3 || (worlds.size >= Math.min(3, film.scenes.length) && repeats <= Math.floor(film.scenes.length / 3)),
    found: `${film.scenes.length} scenes across ${worlds.size} different worlds, ${repeats} back-to-back repeats`,
    fix: "Raise worldChurn, or the look's world pool is too small — blend in a second preset.",
  });

  // --- the camera is doing something ----------------------------------------
  const shotsPerMin = (film.camera.length / dur) * 60;
  const kinds = new Set(film.camera.map((c) => c.kind));
  checks.push({
    id: "camera-intent",
    what: "The camera moves with intent and is never static",
    pass: film.camera.length >= 2 && kinds.size >= 2,
    found: `${film.camera.length} shots, ${kinds.size} kinds, ${shotsPerMin.toFixed(1)} per minute`,
    fix: "directCamera produced one shot — check the scene boundaries are longer than the shot length.",
  });
  checks.push({
    id: "camera-calm",
    what: "The camera is not disorienting",
    pass: shotsPerMin <= 34,
    found: `${shotsPerMin.toFixed(1)} shots per minute (over 34 reads as chopped)`,
    fix: "Raise shotSec, or lower the genre's energy response.",
    soft: true,
  });

  // --- legibility -------------------------------------------------------------
  const perSec = heroImpacts.length / dur;
  checks.push({
    id: "legible",
    what: "The choreography can be read, not just felt",
    pass: perSec <= 7,
    found: `${perSec.toFixed(1)} hero landings a second`,
    fix: "Lower impactsPerBar — over about seven a second the eye stops separating them.",
    soft: true,
  });

  // --- genre behaviour ---------------------------------------------------------
  const bars = Math.max(1, a.bars.length);
  const perBar = heroImpacts.length / bars;
  const want = g.impactsPerBar;
  checks.push({
    id: "genre",
    what: `It behaves like ${g.label.toLowerCase()}, not like something else`,
    pass: perBar <= want * 2.2 && perBar >= want * 0.3,
    found: `${perBar.toFixed(2)} landings a bar against ${want.toFixed(1)} expected for ${film.genre}`,
    fix: "The genre read may be wrong — set it by hand in the panel, or adjust the profile in genres.ts.",
    soft: true,
  });

  // --- something is actually happening -----------------------------------------
  const interacting = film.scenes.filter((s) => s.flights.some((f) => f.arcs.some((x) => x.hit))).length;
  checks.push({
    id: "interaction",
    what: "Objects visibly interact in every scene",
    pass: interacting === film.scenes.length,
    found: `${interacting} of ${film.scenes.length} scenes contain solved impacts`,
    fix: "A scene found no landable events — it is probably silence; give it a float-and-drift treatment rather than nothing.",
  });

  // --- effects are tied to their cause -------------------------------------------
  const orphan = film.effects.filter(
    (c) => !["section", "chord", "build", "silence", "drop"].includes(c.lane) && !impacts.some((i) => Math.abs(i.atSec - c.atSec) < 0.03),
  ).length;
  checks.push({
    id: "effects-tied",
    what: "Every effect is triggered by a real audio event",
    pass: orphan === 0,
    found: orphan ? `${orphan} of ${film.effects.length} cues have no impact within 30 ms` : `all ${film.effects.length} cues sit on an impact or a structural moment`,
    fix: "directEffects is emitting cues from the analysis rather than from solved impacts.",
  });

  const hard = checks.filter((c) => !c.soft);
  const soft = checks.filter((c) => c.soft);
  const hardScore = hard.length ? hard.filter((c) => c.pass).length / hard.length : 1;
  const softScore = soft.length ? soft.filter((c) => c.pass).length / soft.length : 1;
  const score = Math.round((hardScore * 0.75 + softScore * 0.25) * 1000) / 10;

  return {
    score,
    checks,
    accuracy,
    line: `Sync ${Math.round(accuracy.withinFrame * 1000) / 10}% within one frame (worst ${accuracy.worstTimingErrorMs} ms) · ${accuracy.impacts} impacts · ${film.scenes.length} scenes / ${new Set(film.scenes.map((s) => s.world)).size} worlds · ${film.camera.length} shots · ${film.effects.length} cues · quality ${score}/100 (${checks.filter((c) => !c.pass).length} failing)`,
  };
}

// ---------------------------------------------------------------------------
// Continuity
// ---------------------------------------------------------------------------

/**
 * Does the ball ever teleport?
 *
 * A scene boundary that moves the hero more than it could have travelled is a
 * jump cut. Sometimes that is wanted — a new world IS a cut — so this reports
 * rather than fails, and names where each one is so a person can look.
 */
export function continuity(film: MotionFilm): { jumps: { atSec: number; metres: number; across: string }[]; worst: number } {
  const jumps: { atSec: number; metres: number; across: string }[] = [];
  for (let i = 1; i < film.scenes.length; i += 1) {
    const prev = film.scenes[i - 1];
    const next = film.scenes[i];
    const a = prev.flights.find((f) => f.actorId.endsWith("-hero"));
    const b = next.flights.find((f) => f.actorId.endsWith("-hero"));
    if (!a?.arcs.length || !b?.arcs.length) continue;
    const end = flightAt(a.arcs, prev.endSec);
    const start = b.arcs[0].p0;
    const d = Math.hypot(end.x - start.x, end.y - start.y, end.z - start.z);
    if (d > 2) jumps.push({ atSec: next.startSec, metres: round(d, 2), across: `${prev.world} → ${next.world}` });
  }
  return { jumps, worst: jumps.reduce((m, j) => Math.max(m, j.metres), 0) };
}

/** The report as plain lines, for the chat and for a commit message. */
export function reportLines(q: QualityReport, film: MotionFilm): string[] {
  const out = [q.line];
  for (const c of q.checks.filter((x) => !x.pass)) out.push(`  ✗ ${c.what} — ${c.found}${c.fix ? `. ${c.fix}` : ""}`);
  const cont = continuity(film);
  if (cont.jumps.length) out.push(`  cuts: ${cont.jumps.map((j) => `${mmss(j.atSec)} (${j.metres}m, ${j.across})`).join(", ")}`);
  return out;
}

const round = (n: number, places: number) => {
  const k = Math.pow(10, places);
  return Math.round(n * k) / k;
};

/**
 * The same two errors for a world film: where each body is at its landing's
 * instant versus where the landing is (solver), and how far the landing's
 * instant is from the nearest thing the song actually did (choreography).
 */
function measureWorld(wf: WorldFilm, a: MusicAnalysis, fps: number): AccuracyReport {
  const frame = 1 / fps;
  const times = [...a.notes.map((n) => n.atSec), ...a.events.map((e) => e.atSec), ...a.chords.map((c) => c.atSec)].sort((x, y) => x - y);
  const nearest = (t: number) => {
    let lo = 0;
    let hi = times.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (times[mid] < t) lo = mid + 1;
      else hi = mid;
    }
    const c = [times[lo], times[lo - 1]].filter((x) => x !== undefined) as number[];
    return c.length ? Math.min(...c.map((x) => Math.abs(x - t))) : 0;
  };
  let posSum = 0;
  let posWorst = 0;
  let timeSum = 0;
  let timeWorst = 0;
  let half = 0;
  let one = 0;
  for (const l of wf.landings) {
    const fl = l.chordTone ? wf.flights.find((x) => x.id === l.id) : wf.flights.find((x) => x.voice === l.voice && !x.fan);
    if (!fl) continue;
    const p = flightAt(fl.arcs, l.atSec);
    const d = Math.hypot(p.x - l.pos.x, p.y - l.pos.y, p.z - l.pos.z);
    const dt = nearest(l.atSec);
    posSum += d;
    posWorst = Math.max(posWorst, d);
    timeSum += dt;
    timeWorst = Math.max(timeWorst, dt);
    if (d < 1e-3 && dt <= frame / 2) half += 1;
    if (d < 1e-3 && dt <= frame) one += 1;
  }
  const n = Math.max(1, wf.landings.length);
  return {
    impacts: wf.landings.length,
    meanPositionError: posSum / n,
    worstPositionError: posWorst,
    meanTimingErrorMs: Math.round((timeSum / n) * 1000 * 10) / 10,
    worstTimingErrorMs: Math.round(timeWorst * 1000 * 10) / 10,
    withinHalfFrame: half / n,
    withinFrame: one / n,
    fps,
  };
}
