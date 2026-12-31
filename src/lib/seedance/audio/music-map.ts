// ---------------------------------------------------------------------------
// The music map — everything an editor needs to know about a song, on one clock.
//
// The AudioTimeline (timeline.ts) answers "where are the bars, sections and big
// moments". The map adds what a director actually plans against:
//
//   - drum lanes (kick / snare / hat) and the bass level, from bands.ts
//   - the meter and which beat is ONE
//   - PHRASES: 4-bar units, with the 8-bar lines marked major, aligned to the
//     section starts — the level most big changes belong on
//   - a STRUCTURE with real names: intro, verse, pre-chorus, chorus/hook,
//     bridge, breakdown, build-up, drop, outro, instrumental
//   - vocal entrances and ad-libs (from the timed words), silences, tempo drift
//   - an energy curve per bar and an arousal value per section — the emotional
//     shape, measured (what the words MEAN is direction/lyrics.ts's job)
//
// Every label is a reasoned guess and carries a confidence. The rules are the
// ones a working editor uses by ear, written down: the repeated lyric is the
// hook; the loud section after a riser that arrives on a drop is the drop; a
// sudden fall in energy mid-song with the kick gone is a breakdown.
//
// Pure. The browser stage (analyze.client.ts) hands it the decoded samples.
// ---------------------------------------------------------------------------

import { bandEnvelope, bandHits, downbeatPhase, fitGrid, meterFromKicks, silences, windowTempo, type BandHit, type Silence } from "./bands";
import type { AudioTimeline, Line } from "./timeline";

export type StructureLabel =
  | "intro"
  | "verse"
  | "pre-chorus"
  | "chorus"
  | "bridge"
  | "breakdown"
  | "build"
  | "drop"
  | "instrumental"
  | "outro";

export type MusicEventKind =
  | "kick"
  | "snare"
  | "hat"
  | "accent"
  | "drop"
  | "vocal-in"
  | "adlib"
  | "silence"
  | "section";

export interface MusicEvent {
  atSec: number;
  kind: MusicEventKind;
  /** 0–1. How hard this moment hits relative to others of its kind. */
  strength: number;
  /** For "section": the label of the section starting here. */
  label?: string;
}

export interface Phrase {
  startSec: number;
  endSec: number;
  bars: number;
  /** True on an 8-bar line (or a section start) — where big changes go. */
  major: boolean;
  sectionId: string;
}

export interface StructureSection {
  id: string;
  startSec: number;
  endSec: number;
  label: StructureLabel;
  /** 0–1: how sure the labeller is. The reasons are in `why`. */
  confidence: number;
  why: string;
  bars: number;
  /** 0–1, normalised to the track. */
  energy: number;
  /** 0–1: how intense it feels — energy, drum density, brightness. */
  arousal: number;
  /** Fraction of the section with words over it. */
  vocals: number;
  /** Kicks per bar, snares per bar. Density is pace. */
  kickDensity: number;
  snareDensity: number;
  /** True when the energy climbs steadily across it — a riser. */
  rising: boolean;
}

export interface MusicMap {
  durationSec: number;
  bpm: number;
  meter: { beatsPerBar: 3 | 4; confidence: number };
  tempo: { stable: boolean; windows: { atSec: number; bpm: number }[] };
  /** Bar start times, downbeat-corrected. */
  bars: number[];
  phrases: Phrase[];
  sections: StructureSection[];
  /** Every event, time-sorted. Drum lanes are thinned to their meaningful hits. */
  events: MusicEvent[];
  /** One value per bar, 0–1. */
  energyCurve: number[];
  silences: Silence[];
  /** The emotional shape in one line, measured: "slow burn → peak at 2:41 → fade". */
  arc: string;
}

export interface MapInput {
  timeline: AudioTimeline;
  samples: Float32Array;
  sampleRate: number;
  /** Optional per-section brightness 0–1 (from Soundprint), same order as timeline.sections. */
  brightness?: number[];
}

const r3 = (n: number) => Math.round(n * 1000) / 1000;
const clamp01 = (n: number) => Math.max(0, Math.min(1, n));
const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

function countIn(hits: BandHit[], from: number, to: number, minStrength = 0.25): number {
  let n = 0;
  for (const h of hits) if (h.atSec >= from && h.atSec < to && h.strength >= minStrength) n++;
  return n;
}

/** Normalised text of a lyric line, for spotting repeats. */
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9' ]+/g, " ").replace(/\s+/g, " ").trim();

/**
 * Lines that come back — the hook. A line sung three times is the chorus far
 * more reliably than any energy measurement, because energy cannot tell a loud
 * verse from a chorus and repetition can.
 */
export function hookLines(lines: Line[] | null): Set<string> {
  const counts = new Map<string, number>();
  for (const l of lines ?? []) {
    const k = norm(l.text);
    if (k.split(" ").length < 2) continue;
    counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  // The hook is what repeats MOST, not anything sung twice: a pre-chorus
  // "hold on, hold on" repeats too, and is not the chorus.
  const top = [...counts.values()].reduce((a, b) => Math.max(a, b), 0);
  const floor = Math.max(2, Math.ceil(top * 0.6));
  return new Set([...counts].filter(([, n]) => n >= floor).map(([k]) => k));
}

/**
 * Where a voice comes in after a rest, and the short interjections between
 * lines. Both are invitations: an entrance is a natural cut to the performer,
 * an ad-lib a natural accent.
 */
export function vocalEvents(lines: Line[] | null): MusicEvent[] {
  const out: MusicEvent[] = [];
  const sorted = [...(lines ?? [])].sort((a, b) => a.startSec - b.startSec);
  let lastEnd = -Infinity;
  for (const l of sorted) {
    const words = l.text.trim().split(/\s+/).filter(Boolean).length;
    const bracketed = /^\s*[([].*[)\]]\s*$/.test(l.text);
    if (bracketed || (words <= 3 && l.endSec - l.startSec < 1.6 && l.startSec - lastEnd < 2)) {
      out.push({ atSec: r3(l.startSec), kind: "adlib", strength: 0.5 });
    } else if (l.startSec - lastEnd >= 1.5) {
      const rest = l.startSec - lastEnd;
      out.push({ atSec: r3(l.startSec), kind: "vocal-in", strength: clamp01(rest / 8 + 0.4) });
    }
    lastEnd = Math.max(lastEnd, l.endSec);
  }
  return out;
}

function vocalShare(lines: Line[] | null, from: number, to: number): number {
  if (!lines?.length || to <= from) return 0;
  let covered = 0;
  for (const l of lines) covered += Math.max(0, Math.min(to, l.endSec) - Math.max(from, l.startSec));
  return clamp01(covered / (to - from));
}

function slope(values: number[]): number {
  const n = values.length;
  if (n < 2) return 0;
  const mx = (n - 1) / 2;
  const my = values.reduce((a, b) => a + b, 0) / n;
  let num = 0, den = 0;
  values.forEach((v, i) => {
    num += (i - mx) * (v - my);
    den += (i - mx) ** 2;
  });
  return den ? num / den : 0;
}

interface Raw {
  id: string;
  startSec: number;
  endSec: number;
  bars: number;
  energy: number;
  barEnergies: number[];
  vocals: number;
  hook: boolean;
  kickDensity: number;
  snareDensity: number;
  dropAtStart: boolean;
  /** Everything stopped just before this and came back here. */
  returns?: boolean;
  brightness: number;
}

/**
 * Name every section. The rules, in the order they are tried:
 *
 *   everything stops just before it       drop
 *   first + quiet or wordless            intro
 *   last + falling or wordless            outro
 *   contains a repeated line              chorus (the hook)
 *   high/peak, starts on a drop, few words  drop
 *   jumps to the top of a song with no hook    drop
 *   energy climbing across it, leads into louder  build
 *   sudden fall after a loud section, kick thinned, mid-song  breakdown
 *   short, sung, right before a chorus    pre-chorus
 *   sung, past the middle, unlike the rest, after a chorus  bridge
 *   sung                                  verse
 *   otherwise                             instrumental
 */
export function labelStructure(raw: Raw[], peakEnergy: number): { label: StructureLabel; confidence: number; why: string }[] {
  const out = raw.map(() => ({ label: "instrumental" as StructureLabel, confidence: 0.3, why: "no stronger rule matched" }));
  const n = raw.length;
  const rel = (e: number) => (peakEnergy > 0 ? e / peakEnergy : 0);
  const anyVocals = raw.some((s) => s.vocals > 0.08);
  // "Sung" is relative to how much this song sings at all: a sparse rap or a
  // breathy ballad never covers a fifth of a section, and still has verses.
  const densest = raw.reduce((a, s) => Math.max(a, s.vocals), 0);
  const sungAt = Math.min(0.2, Math.max(0.06, densest * 0.35));

  raw.forEach((s, i) => {
    const prev = raw[i - 1];
    const next = raw[i + 1];
    const e = rel(s.energy);
    const sung = s.vocals > sungAt;
    const rising = slope(s.barEnergies) > 0.015 && s.bars >= 2;
    const set = (label: StructureLabel, confidence: number, why: string) => (out[i] = { label, confidence, why });

    if (s.hook) return set("chorus", 0.85, "contains a lyric that repeats elsewhere — the hook");
    if (s.returns && s.vocals < 0.5) return set("drop", 0.85, "the music stops, and comes back here on the one");
    if (next?.returns && i > 0 && s.bars <= 8 && !sung) return set("build", 0.7, "runs up to the moment everything stops");
    if (i === 0 && (e < 0.6 || !sung) && n > 1) return set("intro", 0.75, "first section, quieter or without vocals");
    if (i === n - 1 && n > 2 && (e < rel(prev?.energy ?? 0) || !sung)) return set("outro", 0.7, "last section, energy falling");
    const lastSung = raw.reduce((a, x, k) => (x.vocals > sungAt || x.hook ? k : a), -1);
    if (lastSung >= 0 && i > lastSung && !sung && i >= n - 3 && e < 0.75) return set("outro", 0.6, "wordless, after the last sung section, near the end");
    if (e >= 0.8 && s.dropAtStart && s.vocals < 0.35) return set("drop", 0.8, "loudest stretch, arrives on a measured drop, few words");
    // A dance drop often has a chopped voice over it, and a listener finds words in
    // one. The music decides: a jump to the top of the track, with no hook anywhere.
    if (e >= 0.85 && prev && s.energy >= prev.energy * 1.3 && !raw.some((x) => x.hook)) return set("drop", 0.6, "jumps to the loudest part of a track with no repeating hook");
    if (rising && next && next.energy > s.energy * 1.1) return set("build", 0.7, "energy climbs across it into a louder section");
    if (prev && rel(prev.energy) >= 0.65 && e < rel(prev.energy) * 0.6 && s.kickDensity < Math.max(0.5, prev.kickDensity * 0.5) && i > 0 && i < n - 1) {
      return set("breakdown", 0.7, "energy falls away after a loud section and the kick thins out");
    }
    if (prev && next && i < n - 1 && s.bars <= 4 && e < rel(prev.energy) * 0.6 && !sung) {
      return set("breakdown", 0.55, "a short drop in energy between two louder sections — a break");
    }
    if (e >= 0.82 && !anyVocals) return set("drop", 0.6, "peak-energy section in a track without vocals");
    if (sung) return set("verse", 0.5, "sung, no repeating hook");
    return set("instrumental", 0.45, "no vocals over it");
  });

  // Second pass: things that depend on neighbours' final names.
  raw.forEach((s, i) => {
    const prev = raw[i - 1];
    if (out[i].label !== "instrumental") return;
    if (prev && out[i - 1].label === "drop" && s.energy >= prev.energy * 0.88 && rel(s.energy) >= 0.7) out[i] = { label: "drop", confidence: 0.55, why: "the drop, still going" };
    else if (i === n - 2 && rel(raw[n - 1].energy) < 0.05 && prev && s.energy < prev.energy * 0.8) out[i] = { label: "outro", confidence: 0.6, why: "the music thins out for the last time before the silence" };
  });
  raw.forEach((s, i) => {
    const next = out[i + 1];
    if (out[i].label === "verse" && next?.label === "chorus" && s.bars <= 8 && i > 0 && out[i - 1].label !== "chorus") {
      out[i] = { label: "pre-chorus", confidence: 0.55, why: "short sung section leading straight into the hook" };
    }
  });
  const firstChorus = out.findIndex((o) => o.label === "chorus");
  raw.forEach((s, i) => {
    if (out[i].label !== "verse" || firstChorus < 0 || i < firstChorus) return;
    const late = s.startSec > (raw[n - 1]?.endSec ?? 0) * 0.55;
    const verses = raw.filter((_, k) => out[k].label === "verse" && k !== i);
    const distinct = verses.length ? verses.every((v) => Math.abs(v.energy - s.energy) > 0.12 * (peakEnergy || 1)) : true;
    if (late && distinct) out[i] = { label: "bridge", confidence: 0.5, why: "late, sung, after a chorus and unlike the verses" };
  });
  return out;
}

/** 4-bar phrases inside each section, 8-bar lines (and section starts) marked major. */
export function phrasesFrom(bars: number[], sections: { id: string; startSec: number; endSec: number }[], beatsPerBar: number): Phrase[] {
  const out: Phrase[] = [];
  const size = beatsPerBar === 3 ? 4 : 4;
  for (const s of sections) {
    const inside = bars.filter((t) => t >= s.startSec - 0.05 && t < s.endSec - 0.05);
    const starts = inside.length ? inside : [s.startSec];
    for (let k = 0; k < starts.length; k += size) {
      const startSec = k === 0 ? s.startSec : starts[k];
      const endSec = k + size < starts.length ? starts[k + size] : s.endSec;
      out.push({ startSec: r3(startSec), endSec: r3(endSec), bars: Math.min(size, starts.length - k), major: k % 8 === 0, sectionId: s.id });
    }
  }
  return out;
}

/**
 * Where the sections really change.
 *
 * The timeline's sections come from onset FLUX, which hears the drums change
 * but not the arrangement — a verse that keeps the same beat as its intro reads
 * as one section. Two more signals find what an editor hears:
 *
 *   - LOUDNESS steps: the bar energy smoothed over two bars, compared either
 *     side of each bar line. A step of a fifth of the track's range is a new
 *     section (a break, a drop, an outro).
 *   - VOICE after a rest: a vocal entrance after six seconds of no singing,
 *     snapped to its bar line, is the verse or the chorus starting.
 *
 * Merged with the original boundaries; nothing shorter than two bars survives.
 */
export function refineBoundaries(
  bars: number[],
  energy: number[],
  entrances: { atSec: number; restSec: number }[],
  original: number[],
  durationSec: number,
  /** Bar lines where the music comes back after stopping: always a new section. */
  returns: number[] = [],
): number[] {
  const n = bars.length;
  const barLen = n > 1 ? (bars[n - 1] - bars[0]) / (n - 1) : 2;
  const snap = (t: number) => bars.reduce((a, b) => (Math.abs(b - t) < Math.abs(a - t) ? b : a), bars[0] ?? t);
  // The original boundaries came from the unfitted grid; move each onto the
  // nearest fitted bar line, or it carries the old grid's drift with it.
  const cands: { at: number; weight: number }[] = original.map((t) => ({ at: snap(t), weight: 2 }));
  for (const at of returns) cands.push({ at, weight: 3 });
  const mean = (a: number, b: number) => {
    const xs = energy.slice(Math.max(0, a), Math.min(n, b));
    return xs.length ? xs.reduce((x, y) => x + y, 0) / xs.length : 0;
  };
  const steps: { k: number; mag: number }[] = [];
  for (let k = 2; k < n - 1; k++) {
    const mag = Math.abs(mean(k, k + 2) - mean(k - 2, k));
    if (mag >= 0.2) steps.push({ k, mag });
  }
  // Keep only the biggest step in any three-bar neighbourhood.
  for (const st of steps) {
    if (steps.some((o) => o !== st && Math.abs(o.k - st.k) <= 1 && o.mag > st.mag)) continue;
    cands.push({ at: bars[st.k], weight: 1 + st.mag });
  }
  for (const e of entrances) {
    if (e.restSec < 6) continue;
    const near = bars.reduce((a, b) => (Math.abs(b - e.atSec) < Math.abs(a - e.atSec) ? b : a), bars[0] ?? 0);
    if (Math.abs(near - e.atSec) <= barLen * 0.5) cands.push({ at: near, weight: 1.8 });
  }
  const sorted = cands.filter((c) => c.at > 0.05 && c.at < durationSec - barLen).sort((a, b) => b.weight - a.weight);
  const kept: number[] = [0];
  for (const c of sorted) {
    if (kept.some((k) => Math.abs(k - c.at) < barLen * 1.9)) continue;
    kept.push(c.at);
  }
  return kept.sort((a, b) => a - b).map(r3);
}

/**
 * Build the map. Heavy work (four band filters over the whole track) happens
 * once here; everything downstream reads the result.
 */
export function buildMusicMap({ timeline, samples, sampleRate, brightness }: MapInput): MusicMap {
  const duration = timeline.durationSec;
  const kick = bandEnvelope(samples, sampleRate, "kick");
  const snare = bandEnvelope(samples, sampleRate, "snare");
  const hat = bandEnvelope(samples, sampleRate, "hat");
  const bass = bandEnvelope(samples, sampleRate, "bass");
  const kicks = bandHits(kick);
  // A snare is a mid-band onset that is not the kick's own click.
  const snares = bandHits(snare).filter((s) => !kicks.some((k) => Math.abs(k.atSec - s.atSec) < 0.035 && k.strength > 0.3));
  const hats = bandHits(hat, { sigma: 1.0 });

  // The grid, fitted to the drums to a hundredth of a BPM (see fitGrid), then
  // the meter from the kicks and the downbeat from kicks AND arrangement steps.
  const grid = timeline.grid;
  const drumFlux = kick.flux.map((v, i) => v + (snare.flux[i] ?? 0) * 0.7 + (hat.flux[i] ?? 0) * 0.3);
  const fitted = timeline.bpm > 0 && grid.confidence >= 0.2 ? fitGrid(drumFlux, kick.frameRate, timeline.bpm, duration) : null;
  const beats = fitted?.beats.length ? fitted.beats : grid.beats;
  const bpm = fitted?.beats.length ? fitted.bpm : timeline.bpm;
  const meter = meterFromKicks(beats, kick);
  const loud = kick.level.map((v, i) => v + (snare.level[i] ?? 0) + (bass.level[i] ?? 0) + (hat.level[i] ?? 0) * 0.5);
  const phase = beats.length >= 16 ? downbeatPhase(beats, loud, kick.frameRate, meter.beatsPerBar, meter.ratios) : 0;
  let bars = beats.length >= 16
    ? beats.filter((_, i) => i >= phase && (i - phase) % meter.beatsPerBar === 0)
    : grid.downbeats.map((i) => grid.beats[i]).filter((t) => t < duration);
  // The first bar line may sit after the song's first second; the bar before
  // it starts at zero for planning purposes.
  if (!bars.length) bars = [0];

  // Energy per bar. Each lane is measured against its own loudest bars before they
  // are added: raw, the sub-bass outweighs everything, and a quiet intro with a deep
  // bass note read as loud as the drop. What a listener hears as "bigger" is drums
  // and top end arriving, so the hats and the air above them count the most.
  const lanes = ([[kick, 0.25], [snare, 0.2], [hat, 0.4], [bass, 0.15]] as const).map(([e, w]) => {
    const sorted = Float32Array.from(e.level).sort();
    return { level: e.level, k: w / (sorted[Math.floor(sorted.length * 0.95)] || 1) };
  });
  const levelAt = (from: number, to: number) => {
    const a = Math.floor(from * kick.frameRate);
    const b = Math.max(a + 1, Math.floor(to * kick.frameRate));
    let s = 0;
    for (const l of lanes) for (let i = a; i < b; i++) s += (l.level[i] ?? 0) * l.k;
    return s / (b - a);
  };
  const barEdges = [...bars, duration];
  const rawCurve = bars.map((t, i) => levelAt(t, barEdges[i + 1]));
  const curveMax = rawCurve.reduce((a, b) => Math.max(a, b), 0) || 1;
  const energyCurve = rawCurve.map((v) => r3(v / curveMax));

  const hooks = hookLines(timeline.lines);
  // A drop is where the music comes in bigger than it just was, and big for this song. The
  // hit finder hears one wherever the drums change, also in the middle of a quiet part.
  const loudBar = [...energyCurve].sort((a, b) => a - b)[Math.floor(energyCurve.length * 0.9)] ?? 1;
  const near = (from: number, n: number) => { const x = energyCurve.slice(Math.max(0, from), Math.max(0, from + n)); return x.length ? x.reduce((a, b) => a + b, 0) / x.length : 0; };
  const barAt = (t: number) => bars.reduce((a, b, i) => (Math.abs(b - t) < Math.abs(bars[a] - t) ? i : a), 0);
  const isDrop = (t: number) => { const k = barAt(t); return near(k, 2) >= loudBar * 0.72 && near(k, 2) >= near(k - 2, 2) * 1.12; };
  const quiet = silences(samples, sampleRate);
  // The oldest drop there is: everything stops for a breath and comes back on the one.
  const barLen = bars.length > 1 ? (bars[bars.length - 1] - bars[0]) / (bars.length - 1) : 2;
  const returns = quiet.flatMap((q) => {
    const k = bars.findIndex((t) => t >= q.endSec - 0.12);
    if (k < 1 || bars[k] - q.endSec > barLen * 1.05 || q.startSec < barLen) return [];
    return near(k, 2) >= loudBar * 0.65 && energyCurve[k - 1] < near(k, 2) * 0.6 ? [bars[k]] : [];
  });
  const drops = [...timeline.hits.filter((h) => h.drop && isDrop(h.atSec)).map((h) => h.atSec), ...returns];
  // Entrances with the rest before them, for the boundary refiner.
  const entrances: { atSec: number; restSec: number }[] = [];
  {
    let lastEnd = -Infinity;
    for (const l of [...(timeline.lines ?? [])].sort((a, b) => a.startSec - b.startSec)) {
      entrances.push({ atSec: l.startSec, restSec: l.startSec - Math.max(0, lastEnd) });
      lastEnd = Math.max(lastEnd, l.endSec);
    }
  }
  const starts = refineBoundaries(bars, energyCurve, entrances, timeline.sections.map((s) => s.startSec), duration, returns);
  const baseSections = starts.map((startSec, i) => ({ id: `sec-${i + 1}`, startSec, endSec: starts[i + 1] ?? duration, bars: 0, energy: 0 }));
  const raws: Raw[] = baseSections.map((s, i) => {
    const barIdx = bars.map((t, k) => (t >= s.startSec - 0.05 && t < s.endSec - 0.05 ? k : -1)).filter((k) => k >= 0);
    const barEnergies = barIdx.map((k) => energyCurve[k]);
    const barCount = Math.max(1, barIdx.length || s.bars);
    // A line belongs to the section it STARTS in; one spilling half a second
    // past a boundary must not turn the next section into a chorus.
    const linesIn = (timeline.lines ?? []).filter((l) => l.startSec >= s.startSec - 0.25 && l.startSec < s.endSec - 0.25);
    return {
      id: s.id,
      startSec: s.startSec,
      endSec: s.endSec,
      bars: barCount,
      energy: barEnergies.length ? barEnergies.reduce((a, b) => a + b, 0) / barEnergies.length : s.energy,
      barEnergies,
      vocals: vocalShare(timeline.lines, s.startSec, s.endSec),
      hook: linesIn.some((l) => hooks.has(norm(l.text))),
      kickDensity: countIn(kicks, s.startSec, s.endSec) / barCount,
      snareDensity: countIn(snares, s.startSec, s.endSec) / barCount,
      dropAtStart: drops.some((d) => Math.abs(d - s.startSec) < Math.max(1, grid.period * 2)),
      returns: returns.some((t) => Math.abs(t - s.startSec) < 0.1),
      brightness: brightness?.[Math.min(i, (brightness?.length ?? 1) - 1)] ?? 0.5,
    };
  });
  const peak = raws.reduce((a, s) => Math.max(a, s.energy), 0);
  const labels = labelStructure(raws, peak);
  const maxKick = raws.reduce((a, s) => Math.max(a, s.kickDensity + s.snareDensity), 0) || 1;
  const sections: StructureSection[] = raws.map((s, i) => ({
    id: s.id,
    startSec: r3(s.startSec),
    endSec: r3(s.endSec),
    label: labels[i].label,
    confidence: labels[i].confidence,
    why: labels[i].why,
    bars: s.bars,
    energy: r3(peak ? s.energy / peak : 0),
    arousal: r3(clamp01(0.55 * (peak ? s.energy / peak : 0) + 0.3 * ((s.kickDensity + s.snareDensity) / maxKick) + 0.15 * s.brightness)),
    vocals: r3(s.vocals),
    kickDensity: r3(s.kickDensity),
    snareDensity: r3(s.snareDensity),
    rising: slope(s.barEnergies) > 0.015,
  }));

  // Tempo drift: autocorrelation in 16 s windows, 8 s apart.
  const windows: { atSec: number; bpm: number }[] = [];
  const fr = kick.frameRate;
  const combined = kick.flux.map((v, i) => v + (snare.flux[i] ?? 0));
  for (let t = 0; t + 16 <= duration; t += 8) {
    const slice = combined.slice(Math.floor(t * fr), Math.floor((t + 16) * fr));
    const local = windowTempo(slice, fr, bpm);
    if (local) windows.push({ atSec: t, bpm: local });
  }
  const stable = windows.every((w) => !bpm || Math.abs(w.bpm - bpm) / bpm < 0.04);

  // Thin the drum lanes to what a director might use: strong hits only, plus a
  // light sampling of hats (they are texture, not cue points).
  const events: MusicEvent[] = [
    ...kicks.filter((k) => k.strength >= 0.45).map((k) => ({ atSec: k.atSec, kind: "kick" as const, strength: k.strength })),
    ...snares.filter((s) => s.strength >= 0.45).map((s) => ({ atSec: s.atSec, kind: "snare" as const, strength: s.strength })),
    ...hats.filter((h) => h.strength >= 0.7).map((h) => ({ atSec: h.atSec, kind: "hat" as const, strength: h.strength })),
    ...timeline.hits.filter((h) => !returns.some((t) => Math.abs(t - h.atSec) < 0.2)).map((h) => ({ atSec: r3(h.atSec), kind: (h.drop && isDrop(h.atSec) ? "drop" : "accent") as MusicEventKind, strength: clamp01(h.strength / 4) })),
    ...returns.map((t) => ({ atSec: r3(t), kind: "drop" as const, strength: 1 })),
    ...vocalEvents(timeline.lines),
    ...quiet.map((s) => ({ atSec: s.startSec, kind: "silence" as const, strength: clamp01((s.endSec - s.startSec) / 1.5) })),
    ...sections.map((s) => ({ atSec: s.startSec, kind: "section" as const, strength: s.energy, label: s.label })),
  ].sort((a, b) => a.atSec - b.atSec);

  const phrases = phrasesFrom(bars, sections, meter.beatsPerBar);

  const peakSec = sections.reduce((a, s) => (s.arousal > a.arousal ? s : a), sections[0] ?? { arousal: 0, startSec: 0 } as StructureSection);
  const opening = sections[0]?.arousal ?? 0;
  const closing = sections[sections.length - 1]?.arousal ?? 0;
  const arc = sections.length
    ? `${opening < 0.4 ? "quiet open" : opening < 0.7 ? "mid-energy open" : "hits from the first bar"} → peak at ${fmt(peakSec.startSec)} (${peakSec.label}) → ${
        closing < opening ? "fades out" : closing > 0.7 ? "ends at full tilt" : "settles"
      }`
    : "one continuous stretch";

  return {
    durationSec: duration,
    bpm,
    meter: { beatsPerBar: meter.beatsPerBar, confidence: meter.confidence },
    tempo: { stable, windows },
    bars: bars.map(r3),
    phrases,
    sections,
    events,
    energyCurve,
    silences: quiet,
    arc,
  };
}

/** The map as a compact brief for a language model director. */
export function mapBrief(m: MusicMap): string {
  const lines = [
    `MUSIC MAP — ${m.bpm.toFixed(1)} BPM, ${m.meter.beatsPerBar}/4 (confidence ${m.meter.confidence}), tempo ${m.tempo.stable ? "steady" : "drifts"}. Arc: ${m.arc}.`,
    "Structure:",
    ...m.sections.map(
      (s) => `- ${fmt(s.startSec)}–${fmt(s.endSec)} ${s.label.toUpperCase()} (${s.bars} bars, energy ${s.energy.toFixed(2)}, arousal ${s.arousal.toFixed(2)}, vocals ${Math.round(s.vocals * 100)}%${s.rising ? ", rising" : ""}) — ${s.why}`,
    ),
    `Major phrase lines: ${m.phrases.filter((p) => p.major).map((p) => p.startSec.toFixed(2)).join(", ")}`,
    `Drops: ${m.events.filter((e) => e.kind === "drop").map((e) => e.atSec.toFixed(2)).join(", ") || "none"}`,
    `Vocal entrances: ${m.events.filter((e) => e.kind === "vocal-in").map((e) => e.atSec.toFixed(2)).join(", ") || "none"}`,
    `Silences: ${m.silences.map((s) => `${s.startSec.toFixed(2)}–${s.endSec.toFixed(2)}`).join(", ") || "none"}`,
  ];
  return lines.join("\n");
}
