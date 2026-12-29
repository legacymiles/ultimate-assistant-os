// ---------------------------------------------------------------------------
// Where one shot ends and the next begins, on the song's own clock: section
// lines first, then phrases, then bars. Shared by the director and the visual
// plan so both talk about the same stretches of the song.
// ---------------------------------------------------------------------------

import { MAX_SHOT_SEC, MAX_SHOTS, MIN_SHOT_SEC } from "@/lib/studio/storyboard";
import type { MusicMap, StructureSection } from "../audio/music-map";
import type { Line } from "../audio/timeline";

const r3 = (n: number) => Math.round(n * 1000) / 1000;
const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));

// ----- the clock --------------------------------------------------------------

export interface Clock {
  beat: number;
  bar: number;
  bars: number[];
  beats: number[];
  majors: Set<number>;
  phraseStarts: number[];
}

export function clockOf(map: MusicMap): Clock {
  const beat = map.bpm > 0 ? 60 / map.bpm : 0.5;
  const bar = beat * map.meter.beatsPerBar;
  const bars = map.bars.length > 1 ? map.bars : Array.from({ length: Math.ceil(map.durationSec / bar) }, (_, i) => i * bar);
  const beats: number[] = [];
  for (let i = 0; i < bars.length; i++) {
    const end = bars[i + 1] ?? bars[i] + bar;
    const per = (end - bars[i]) / map.meter.beatsPerBar;
    for (let k = 0; k < map.meter.beatsPerBar; k++) beats.push(r3(bars[i] + k * per));
  }
  return {
    beat,
    bar,
    bars,
    beats: beats.filter((t) => t < map.durationSec),
    majors: new Set(map.phrases.filter((p) => p.major).map((p) => r3(p.startSec))),
    phraseStarts: map.phrases.map((p) => r3(p.startSec)),
  };
}

export function nearest(list: number[], t: number): number {
  let best = list[0] ?? t;
  for (const x of list) if (Math.abs(x - t) < Math.abs(best - t)) best = x;
  return best;
}

export function sectionAt(map: MusicMap, t: number): StructureSection {
  return map.sections.find((s) => t >= s.startSec - 0.001 && t < s.endSec) ?? map.sections[map.sections.length - 1];
}

export function vocalShare(lines: Line[] | null | undefined, from: number, to: number): number {
  if (!lines?.length || to <= from) return 0;
  let c = 0;
  for (const l of lines) c += Math.max(0, Math.min(to, l.endSec) - Math.max(from, l.startSec));
  return c / (to - from);
}

/**
 * A sparse vocal still deserves a performance: a slot that holds the start of
 * a sung line and is a fifth sung sings, even under the usual third.
 */
export function singsIn(lines: Line[] | null | undefined, from: number, to: number): boolean {
  const vocals = vocalShare(lines, from, to);
  const lineStarts = (lines ?? []).some((l) => l.startSec >= from && l.startSec < to - 0.5);
  return vocals >= 0.34 || (lineStarts && vocals >= 0.15);
}

/**
 * The end of every shot, 4–15 s apart. Quiet music gets long ones, loud music
 * short ones. `sceneStarts` are places something new begins in the words, if
 * anyone wants those to count.
 */
export function spanEnds(map: MusicMap, sceneStarts: number[] = []): number[] {
  const dur = map.durationSec;
  const clock = clockOf(map);
  const sectionStarts = new Set(map.sections.map((s) => r3(s.startSec)));
  const candidates = [...new Set([...clock.bars.map(r3), ...sectionStarts, r3(dur)])].sort((a, b) => a - b);
  // The board holds MAX_SHOTS; a long song gets longer slots rather than a
  // plan the board cannot show.
  const floorLen = (dur / MAX_SHOTS) * 1.04;

  const ends: number[] = [];
  let start = 0;
  while (start < dur - 0.01) {
    const sec = sectionAt(map, start);
    const target = clamp(Math.max(floorLen, 10.5 - 5 * sec.arousal), MIN_SHOT_SEC + 1, 12);
    const remaining = dur - start;
    if (remaining <= MAX_SHOT_SEC) {
      ends.push(r3(dur));
      break;
    }
    const lo = start + MIN_SHOT_SEC;
    const hi = Math.min(start + MAX_SHOT_SEC, dur);
    const options = candidates.filter((b) => b >= lo && b <= hi && (dur - b >= MIN_SHOT_SEC || dur - b < 0.01));
    let end: number;
    if (options.length) {
      const scored = options.map((b) => ({
        b,
        s: -Math.abs(b - (start + target)) + (sectionStarts.has(b) ? 3 : 0) + (clock.majors.has(b) ? 1.5 : clock.phraseStarts.includes(b) ? 0.7 : 0) + (sceneStarts.some((p) => Math.abs(p - b) < clock.bar * 0.5) ? 1.2 : 0),
      }));
      end = scored.sort((a, b) => b.s - a.s)[0].b;
    } else {
      end = Math.min(start + target, dur - MIN_SHOT_SEC);
    }
    ends.push(r3(end));
    start = end;
  }
  return ends;
}
