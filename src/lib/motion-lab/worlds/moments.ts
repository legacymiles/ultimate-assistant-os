// ---------------------------------------------------------------------------
// The moments director — the surprises.
//
// The owner, 2026-12-23: "theres not enough dynamic or changes or suprise its
// literally just bouncing exactly to the beat … people falling cause thats
// more unexpected … i need the same mesmerizing effect."
//
// Landing on the note is the floor, not the show. The show is what the
// genre's best loops do between the notes: a marble bursts into five at the
// drop, the camera whips round a body in slow motion through a silence, a
// line of dominoes topples into the next note, the world flips upside down
// for a section, the lens dives in to a macro close-up, and the glass world
// shatters on the last hit.
//
// A film gets 5–9 of these, placed where the SONG makes room for them —
// section changes, the biggest energy jump, the silences, dense runs of
// melody — and chosen by a seed mixed with the concept's fingerprint, so two
// films never get the same sequence.
//
// Hard rule: a moment never moves a landing. The camera and the clock of the
// picture may bend, the world may react, but every body is on its target at
// its note. Slow motion only bends time inside a window that holds NO landing
// (`warpAt` is the identity at both ends), and a split's extra bodies are
// solved onto real notes like every other flight.
//
// Pure. No THREE, no DOM.
// ---------------------------------------------------------------------------

import { arcTo, rng } from "../solver";
import type { Vec3 } from "../types";
import type { CastKind, Concept, WorldKind } from "./grammar";
import type { CastFlight, ContactMaterial, FilmSection, Landing } from "./film";

export type MomentKind = "split" | "slowmo-orbit" | "chain" | "gravity-flip" | "macro" | "shatter" | "morph";

export const MOMENT_KINDS: MomentKind[] = ["split", "slowmo-orbit", "chain", "gravity-flip", "macro", "shatter", "morph"];

/** What each moment is, in the owner's words. */
export const MOMENT_LABEL: Record<MomentKind, string> = {
  split: "one body bursts into many at the drop",
  "slowmo-orbit": "slow-motion camera whip round the bodies",
  chain: "a domino cascade topples into the notes",
  "gravity-flip": "gravity flips — the world turns upside down",
  macro: "extreme macro close-up on one body",
  shatter: "the glass world shatters on the last hit",
  morph: "the bodies turn into something else for a section — glass to water, water to fire",
};

/**
 * What each cast can morph into. Never into a person: a ball turning into a
 * figure would leave its feet off the note, while a figure curling into a
 * glass ball keeps the contact point exactly where it was.
 */
export const MORPH_TO: Record<CastKind, CastKind[]> = {
  marble: ["raindrop", "fireball"],
  raindrop: ["marble", "fireball"],
  fireball: ["raindrop", "marble"],
  comet: ["fireball", "marble"],
  person: ["marble"],
};

export interface Moment {
  kind: MomentKind;
  startSec: number;
  endSec: number;
  /** The instant it peaks (the split, the whip's half-way, the last hit). */
  peakSec: number;
  /** Slow motion: the window where the whole picture's clock may bend — it holds no landing. */
  warpFrom?: number;
  warpTo?: number;
  /** chain: the landing ids the cascade runs through, in order. */
  run?: string[];
  /** split: how many extra bodies. */
  n?: number;
  /** macro: whose close-up. */
  voice?: number;
  /** Orbit / roll direction. */
  dir: 1 | -1;
  /** morph: what the bodies become. */
  to?: CastKind;
}

export interface MomentInput {
  durationSec: number;
  sections: FilmSection[];
  landings: Landing[];
  beats: number[];
  flights: CastFlight[];
  /** The film's cast — what a morph turns it into depends on it. */
  cast?: CastKind;
}

/** Caps per kind: one split, one flip, one finale; the rest can recur. */
const MAX: Record<MomentKind, number> = { split: 1, "slowmo-orbit": 2, chain: 3, "gravity-flip": 1, macro: 3, shatter: 1, morph: 1 };

function barLength(beats: number[]): number {
  if (beats.length < 3) return 2;
  const d: number[] = [];
  for (let i = 1; i < beats.length; i += 1) d.push(beats[i] - beats[i - 1]);
  d.sort((a, b) => a - b);
  return Math.max(0.8, Math.min(4, d[Math.floor(d.length / 2)] * 4));
}

const overlaps = (a: { startSec: number; endSec: number }, b: { startSec: number; endSec: number }, pad = 0.6) =>
  a.startSec < b.endSec + pad && b.startSec < a.endSec + pad;

/** Plan the film's surprises. Deterministic in (film, seed). */
export function planMoments(f: MomentInput, seed: number): Moment[] {
  const r = rng(seed >>> 0);
  const D = f.durationSec;
  const bar = barLength(f.beats);
  const all = [...f.landings].sort((a, b) => a.atSec - b.atSec);
  const main = all.filter((l) => !l.chordTone);
  const melody = main.filter((l) => l.voice === 0);
  const dir = (): 1 | -1 => (r() < 0.5 ? 1 : -1);
  const cands: Moment[] = [];

  // 1. Split: at the song's biggest lift (the drop), with melody notes after it to land.
  {
    let best: FilmSection | null = null;
    let jump = -Infinity;
    for (let i = 1; i < f.sections.length; i += 1) {
      const s = f.sections[i];
      if (s.startSec < D * 0.12 || s.startSec > D * 0.82) continue;
      const j = s.arousal - f.sections[i - 1].arousal + (/(drop|chorus)/i.test(s.label) ? 0.25 : 0);
      if (j > jump) {
        jump = j;
        best = s;
      }
    }
    const at = best?.startSec ?? D * 0.45;
    const after = melody.filter((l) => l.atSec > at + 0.12 && l.atSec < at + bar * 2.2);
    if (after.length >= 3) {
      cands.push({ kind: "split", startSec: at - 0.1, endSec: after[Math.min(after.length - 1, 7)].atSec + 0.4, peakSec: at, n: 3 + Math.floor(r() * 2), dir: dir() });
    }
  }

  // 2. Slow-motion orbits: in the silences (no landing at all), the whole picture slows.
  {
    const gaps: { a: number; b: number }[] = [];
    for (let i = 1; i < all.length; i += 1) {
      const a = all[i - 1].atSec;
      const b = all[i].atSec;
      if (b - a >= 0.9 && a > 1.5 && b < D - 2) gaps.push({ a, b });
    }
    gaps.sort((x, y) => y.b - y.a - (x.b - x.a));
    for (const g of gaps.slice(0, 3)) {
      const from = g.a + 0.04;
      const to = g.b - 0.04;
      cands.push({ kind: "slowmo-orbit", startSec: from, endSec: to, peakSec: (from + to) / 2, warpFrom: from, warpTo: to, dir: dir() });
    }
    // No silence long enough: the camera still whips round at a section change, at full speed.
    for (const s of f.sections.slice(1, -1)) {
      if (s.startSec < 2 || s.startSec > D - 3) continue;
      cands.push({ kind: "slowmo-orbit", startSec: s.startSec - 1.1, endSec: s.startSec + 1.3, peakSec: s.startSec, dir: dir() });
    }
  }

  // 3. Chains: dense runs of melody — dominoes topple from note to note.
  {
    const runs: Landing[][] = [];
    let cur: Landing[] = [];
    for (const l of melody) {
      const prev = cur[cur.length - 1];
      if (prev && l.atSec - prev.atSec >= 0.12 && l.atSec - prev.atSec <= 0.75) cur.push(l);
      else {
        if (cur.length >= 6) runs.push(cur);
        cur = [l];
      }
    }
    if (cur.length >= 6) runs.push(cur);
    for (const run of runs) {
      // Long runs offer several cascades.
      for (let s = 0; s + 6 <= run.length; s += 12) {
        const take = run.slice(s, s + 6 + Math.floor(r() * 5));
        if (take[0].atSec < 1.5 || take[take.length - 1].atSec > D - 1) continue;
        cands.push({ kind: "chain", startSec: take[0].atSec - 1.2, endSec: take[take.length - 1].atSec + 1.4, peakSec: take[0].atSec, run: take.map((l) => l.id), dir: dir() });
      }
    }
  }

  // 4. Gravity flip: a middle section turns upside down.
  for (let i = 1; i < f.sections.length - 1; i += 1) {
    const s = f.sections[i];
    const len = s.endSec - s.startSec;
    if (len < 3.5 || s.startSec < D * 0.15 || s.endSec > D * 0.92) continue;
    const end = s.startSec + Math.min(len, 9);
    cands.push({ kind: "gravity-flip", startSec: s.startSec, endSec: end, peakSec: s.startSec + 0.8, dir: dir() });
  }

  // 5. Macro close-ups: two bars right on one body.
  {
    const voices = [...new Set(main.map((l) => l.voice))];
    for (let t = 3; t + bar * 2 < D - 3; t += bar * 2) {
      const inWin = main.filter((l) => l.atSec >= t && l.atSec < t + bar * 2);
      if (inWin.length < 2) continue;
      const voice = voices.length ? voices[Math.floor(r() * voices.length)] : 0;
      cands.push({ kind: "macro", startSec: t, endSec: t + bar * 2, peakSec: t + bar, voice, dir: dir() });
    }
  }

  // 6. Shatter: the finale, on the last hit.
  {
    const last = main[main.length - 1];
    if (last && last.atSec > D * 0.6) {
      const later = all.some((l) => l.atSec > last.atSec + 1e-6);
      cands.push({
        kind: "shatter",
        startSec: last.atSec - 0.3,
        endSec: D + 3,
        peakSec: last.atSec,
        ...(later ? {} : { warpFrom: last.atSec + 0.02, warpTo: D + 3 }),
        dir: dir(),
      });
    }
  }

  // 7. Morph: a section where every body becomes something else, then comes back.
  {
    const into = MORPH_TO[f.cast ?? "marble"];
    for (let i = 1; i < f.sections.length; i += 1) {
      const s = f.sections[i];
      const len = s.endSec - s.startSec;
      if (len < 4 || s.startSec < D * 0.12 || s.startSec > D * 0.88) continue;
      const end = s.startSec + Math.min(len, 10);
      cands.push({ kind: "morph", startSec: s.startSec - 0.3, endSec: end, peakSec: s.startSec, to: into[Math.floor(r() * into.length)], dir: dir() });
    }
  }

  // Seeded shuffle, then: one of each kind first (so every film shows its range), then fill.
  const order = cands.map((c) => ({ c, k: r() })).sort((a, b) => a.k - b.k).map((x) => x.c);
  const want = Math.min(9, 5 + Math.floor(r() * 5));
  const chosen: Moment[] = [];
  const count = (k: MomentKind) => chosen.filter((m) => m.kind === k).length;
  const fits = (c: Moment) => count(c.kind) < MAX[c.kind] && chosen.every((m) => !overlaps(m, c));
  const kinds = MOMENT_KINDS.map((k) => ({ k, w: r() })).sort((a, b) => a.w - b.w).map((x) => x.k);
  for (const k of kinds) {
    if (chosen.length >= want) break;
    if (k === "shatter" && r() < 0.25) continue; // not every film ends in glass
    const c = order.find((x) => x.kind === k && fits(x));
    if (c) chosen.push(c);
  }
  for (const c of order) {
    if (chosen.length >= want) break;
    if (!chosen.includes(c) && fits(c)) chosen.push(c);
  }
  // Short songs: allow tighter packing rather than fewer than five.
  if (chosen.length < 5) {
    for (const c of order) {
      if (chosen.length >= 5) break;
      if (!chosen.includes(c) && count(c.kind) < MAX[c.kind] + 2 && chosen.every((m) => !overlaps(m, c, 0))) chosen.push(c);
    }
  }
  return chosen.sort((a, b) => a.startSec - b.startSec);
}

/** The sequence's identity: "macro·split·chain·…". */
export function momentsKey(ms: Moment[]): string {
  return ms.map((m) => m.kind).join("·");
}

/** Every moment live at t. */
export function momentsAt(ms: Moment[], t: number): Moment[] {
  return ms.filter((m) => t >= m.startSec && t <= m.endSec);
}

/**
 * The picture's clock. Inside a slow-motion window it runs at a third of
 * real speed in the middle and catches up smoothly at the edges; everywhere
 * else it IS real time. W(k) = k + c·(sin 2πk / 2π − sin 4πk / 4π): W(0)=0,
 * W(1)=1, W′(0)=W′(1)=1, W′(½)=1−2c — continuous, monotonic, exact at both
 * ends. Only applied where no landing falls, so no note is ever moved.
 */
export function warpAt(ms: Moment[], t: number): number {
  for (const m of ms) {
    if (m.warpFrom === undefined || m.warpTo === undefined) continue;
    if (t <= m.warpFrom || t >= m.warpTo) continue;
    const a = m.warpFrom;
    const b = m.warpTo;
    const k = (t - a) / (b - a);
    const c = 0.33;
    const w = k + c * (Math.sin(2 * Math.PI * k) / (2 * Math.PI) - Math.sin(4 * Math.PI * k) / (4 * Math.PI));
    return a + (b - a) * w;
  }
  return t;
}

/** How slowed the picture is at t, 1 = real time (for motion blur, sound, UI). */
export function timeScaleAt(ms: Moment[], t: number): number {
  const e = 1e-3;
  return (warpAt(ms, t + e) - warpAt(ms, t - e)) / (2 * e);
}

// ---------------------------------------------------------------------------
// Split — the bodies it adds
// ---------------------------------------------------------------------------

export interface SplitCtx {
  landings: Landing[];
  flights: CastFlight[];
  worldAt: (t: number) => WorldKind;
  speed: number;
  count: number;
  concept: Concept;
  colors: string[];
  placeOn: (world: WorldKind, o: { midi: number; voice: number; count: number; x: number; trebleVoice: boolean }) => Vec3;
  gravityFor: (world: WorldKind, dt: number) => number;
  bodyAt: (fl: CastFlight, t: number) => Vec3;
  material: (world: WorldKind, midi: number) => ContactMaterial;
}

/** The intervals the new bodies take off the melody: a chord blooming out of one note. */
const SPLIT_STEPS = [4, 7, 12, -5, 16];

/**
 * A split: the hero body bursts into `n` bodies at the drop. Each new body
 * lands on the melody's next notes — the same instants, a chord tone away —
 * so the count multiplies and every one is still on a note. One flight per
 * hop (the accuracy check finds a chord-tone landing's flight by id), joined
 * into one visible body by `group`.
 */
export function applySplits(ms: Moment[], ctx: SplitCtx): { landings: Landing[]; flights: CastFlight[] } {
  const landings: Landing[] = [];
  const flights: CastFlight[] = [];
  const hero = ctx.flights.find((f) => f.voice === 0 && !f.fan);
  if (!hero) return { landings, flights };
  ms.forEach((m, k) => {
    if (m.kind !== "split") return;
    const notes = ctx.landings
      .filter((l) => l.voice === 0 && !l.chordTone && l.atSec > m.peakSec + 0.12 && l.atSec <= m.endSec)
      .sort((a, b) => a.atSec - b.atSec);
    if (notes.length < 2) return;
    const n = Math.max(2, Math.min(5, m.n ?? 3));
    for (let c = 0; c < n; c += 1) {
      const group = `split-${k}-${c}`;
      let from = ctx.bodyAt(hero, m.peakSec);
      let t0 = m.peakSec;
      notes.forEach((note, i) => {
        const midi = note.midi + SPLIT_STEPS[c % SPLIT_STEPS.length];
        const world = ctx.worldAt(note.atSec);
        const base = ctx.placeOn(world, { midi, voice: 0, count: ctx.count, x: note.atSec * ctx.speed, trebleVoice: true });
        // Fan out across the world a little, so the many read as many.
        const spread = (c - (n - 1) / 2) * 0.38;
        const pos = world === "clouds" ? { ...base, z: base.z + spread } : world === "score" ? base : { ...base, z: base.z + spread * 0.5 };
        const id = `${group}-${i}`;
        const land: Landing = {
          id,
          voice: 0,
          atSec: note.atSec,
          midi,
          strength: note.strength * 0.85,
          pos,
          world,
          chordTone: true,
          split: true,
          material: ctx.material(world, midi),
        };
        landings.push(land);
        const dt = note.atSec - t0;
        const last = i === notes.length - 1;
        flights.push({
          id,
          voice: 0,
          color: ctx.colors[(c + 1) % ctx.colors.length],
          arcs: [arcTo(from, pos, t0, note.atSec, { atSec: note.atSec, kind: "note", strength: land.strength, midi }, ctx.gravityFor(world, dt) * (i === 0 ? 0.8 : 1))],
          enterSec: t0,
          exitSec: note.atSec + (last ? 0.45 : 0),
          fan: true,
          split: true,
          group,
        });
        from = pos;
        t0 = note.atSec;
      });
    }
  });
  return { landings, flights };
}
