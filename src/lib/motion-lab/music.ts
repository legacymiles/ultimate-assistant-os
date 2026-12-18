// ---------------------------------------------------------------------------
// One song, one clock, one event stream.
//
// The choreographer must not know where a measurement came from. It reads
// `MusicAnalysis.events` and nothing else, so the drum lanes from
// `seedance/audio/bands.ts`, the structure from `music-map.ts` and the notes
// from this app's own `notes.ts` all have to arrive as the same shape, on the
// same clock, with comparable strengths. That merge is this file's whole job.
//
// Two decisions worth naming, because both were learned the hard way in the
// sibling studios:
//
//   STRENGTH IS NORMALISED PER KIND. A hi-hat is never as loud as a kick, so
//   comparing their raw energies would mean the hats never get chosen for
//   anything. Each kind is normalised against its own distribution, which is
//   what makes "the strongest hat in this bar" a meaningful phrase.
//
//   NEAR-SIMULTANEOUS EVENTS ARE COLLAPSED. A kick and a bass note 12 ms apart
//   are one moment to a viewer, and treating them as two produces a double
//   impact that reads as a mistake. Inside one frame at 30 fps (33 ms) the
//   louder one wins and the other is dropped, because the eye cannot see two
//   things that close and the ear does not hear two either.
//
// Pure: samples never reach here. `analyze.client.ts` does the decoding and
// hands this module the measurements.
// ---------------------------------------------------------------------------

import type { MusicMap } from "@/lib/seedance/audio/music-map";
import type { BandHit } from "@/lib/seedance/audio/bands";
import { guessGenre, type GenreSignals } from "./genres";
import type {
  AnalysisSection,
  ChordEvent,
  GenreId,
  InstrumentActivity,
  MotionEvent,
  MotionEventKind,
  MusicAnalysis,
  NoteEvent,
} from "./types";

/** One video frame at 30 fps. Two events closer than this are one moment. */
export const FRAME_SEC = 1 / 30;

const round3 = (n: number) => Math.round(n * 1000) / 1000;
const clamp01 = (n: number) => Math.max(0, Math.min(1, n));

/**
 * Normalise a list of strengths against its own 90th percentile.
 *
 * Not the maximum: one clipped transient at 0:03 would push every other hit in
 * the song down to 0.2 and the whole track would read as limp. The 90th
 * percentile is robust to that and still saturates the genuinely big hits.
 */
export function normalise(values: number[]): number[] {
  if (!values.length) return [];
  const sorted = [...values].sort((a, b) => a - b);
  // Index, not count: with ten values the 90th percentile is the 9th of them
  // (index 8), never the 10th. Using length * 0.9 picks the maximum on short
  // lists, which is the exact failure this function exists to avoid.
  const p90 = sorted[Math.floor((sorted.length - 1) * 0.9)] || sorted[sorted.length - 1] || 1;
  return values.map((v) => clamp01(v / p90));
}

export interface MergeInput {
  name: string;
  durationSec: number;
  map: MusicMap;
  key: string;
  keyConfidence: number;
  bpmConfidence: number;
  /** Raw band hits, per lane, straight from bands.ts. */
  lanes: { kick: BandHit[]; snare: BandHit[]; hat: BandHit[]; bass: BandHit[] };
  notes: NoteEvent[];
  chords: ChordEvent[];
  instruments: InstrumentActivity;
  peaks: number[];
  /** The owner's override. Nothing beats this. */
  genre?: GenreId;
}

/**
 * Everything measured, assembled.
 *
 * The result is what gets cached and saved on the project: a few hundred KB
 * for a four-minute song, which is why a revision never re-analyses.
 */
export function buildAnalysis(input: MergeInput): MusicAnalysis {
  const { map, notes, chords } = input;

  const sections: AnalysisSection[] = map.sections.map((s) => ({
    id: s.id,
    startSec: round3(s.startSec),
    endSec: round3(s.endSec),
    label: s.label,
    confidence: s.confidence,
    energy: s.energy,
    arousal: s.arousal,
    bars: s.bars,
    rising: s.rising,
    why: s.why,
  }));

  const events = mergeEvents(input);
  const genre = input.genre ?? guessGenre(signalsFor(input, events)).id;

  return {
    version: 2,
    name: input.name,
    durationSec: round3(input.durationSec),
    bpm: Math.round(map.bpm * 10) / 10,
    bpmConfidence: input.bpmConfidence,
    key: input.key,
    keyConfidence: input.keyConfidence,
    meter: map.meter,
    bars: map.bars.map(round3),
    beats: beatsFrom(map),
    sections,
    events,
    notes,
    chords,
    instruments: input.instruments,
    energyCurve: map.energyCurve,
    silences: map.silences.map((s) => ({ startSec: round3(s.startSec), endSec: round3(s.endSec) })),
    tempoWindows: map.tempo.windows.map((w) => ({ atSec: round3(w.atSec), bpm: Math.round(w.bpm) })),
    arc: map.arc,
    genre,
    peaks: input.peaks,
  };
}

/** Beat times derived from the bar grid, so the timeline can draw every beat. */
function beatsFrom(map: MusicMap): number[] {
  const out: number[] = [];
  const per = map.meter.beatsPerBar;
  for (let i = 0; i < map.bars.length; i += 1) {
    const start = map.bars[i];
    const end = map.bars[i + 1] ?? start + (60 / Math.max(1, map.bpm)) * per;
    const step = (end - start) / per;
    for (let b = 0; b < per; b += 1) out.push(round3(start + step * b));
  }
  return out;
}

// ---------------------------------------------------------------------------
// The merge
// ---------------------------------------------------------------------------

/**
 * Every measurement, as one time-sorted, de-duplicated event list.
 *
 * Order of precedence when two events collide inside a frame is deliberate and
 * is not simply "loudest": a `section` or a `drop` is a structural fact the
 * choreographer builds around, so it never loses to a snare that happened to
 * be 8 ms away.
 */
export function mergeEvents(input: MergeInput): MotionEvent[] {
  const out: MotionEvent[] = [];

  // --- drums, each lane normalised against itself ---------------------------
  const laneKinds: [keyof MergeInput["lanes"], MotionEventKind][] = [
    ["kick", "kick"],
    ["snare", "snare"],
    ["hat", "hat"],
    ["bass", "bass"],
  ];
  for (const [laneId, kind] of laneKinds) {
    const hits = input.lanes[laneId] ?? [];
    const strengths = normalise(hits.map((h) => h.strength));
    hits.forEach((h, i) => {
      // Below this a hit is detector noise rather than something a viewer
      // could point at, and choreographing it makes the video look twitchy.
      if (strengths[i] < 0.12) return;
      out.push({
        atSec: round3(h.atSec),
        kind,
        strength: round3(strengths[i]),
        confidence: round3(clamp01(0.45 + strengths[i] * 0.5)),
      });
    });
  }

  // --- notes ----------------------------------------------------------------
  const noteStrengths = normalise(input.notes.map((n) => n.strength));
  input.notes.forEach((n, i) => {
    out.push({
      atSec: n.atSec,
      kind: "note",
      strength: round3(noteStrengths[i]),
      durationSec: round3(n.endSec - n.atSec),
      midi: n.midi,
      hz: n.hz,
      confidence: n.confidence,
    });
  });

  // --- chord changes --------------------------------------------------------
  // The change is the event, not the chord: a chord held for eight bars is one
  // lighting state, and its arrival is the moment worth marking.
  input.chords.forEach((c, i) => {
    if (i === 0 && c.atSec < 0.2) return;
    out.push({
      atSec: c.atSec,
      kind: "chord",
      strength: round3(clamp01(c.confidence)),
      durationSec: round3(c.endSec - c.atSec),
      midi: 60 + c.root,
      confidence: c.confidence,
      chord: { root: c.root, minor: c.minor },
    });
  });

  // --- structure, accents, drops, vocals, silence --------------------------
  for (const e of input.map.events) {
    if (e.kind === "kick" || e.kind === "snare" || e.kind === "hat") continue; // already have them, per-lane
    const kind: MotionEventKind =
      e.kind === "section"
        ? "section"
        : e.kind === "drop"
          ? "drop"
          : e.kind === "silence"
            ? "silence"
            : e.kind === "vocal-in" || e.kind === "adlib"
              ? "vocal"
              : "accent";
    out.push({
      atSec: round3(e.atSec),
      kind,
      strength: round3(clamp01(e.strength)),
      confidence: kind === "section" || kind === "drop" ? 0.9 : 0.6,
      ...(e.label ? { label: e.label as MotionEvent["label"] } : {}),
    });
  }

  // --- builds ---------------------------------------------------------------
  // A rising section is a promise the visuals should keep: the build event
  // marks where the architecture starts reaching upward.
  for (const s of input.map.sections) {
    if (s.rising && s.endSec - s.startSec > 2) {
      out.push({ atSec: round3(s.startSec), kind: "build", strength: round3(clamp01(s.energy)), durationSec: round3(s.endSec - s.startSec), confidence: s.confidence });
    }
  }

  // --- silences -------------------------------------------------------------
  for (const s of input.map.silences) {
    out.push({ atSec: round3(s.startSec), kind: "silence", strength: 0.2, durationSec: round3(s.endSec - s.startSec), confidence: 0.8 });
  }

  return collapse(out.sort((a, b) => a.atSec - b.atSec || RANK[b.kind] - RANK[a.kind]));
}

/**
 * How much a kind deserves to survive a collision.
 *
 * Structure beats percussion beats texture. A section boundary is where the
 * world changes; losing it to a hi-hat would be absurd.
 */
const RANK: Record<MotionEventKind, number> = {
  section: 100,
  drop: 90,
  build: 80,
  silence: 70,
  kick: 60,
  snare: 55,
  bass: 50,
  note: 45,
  chord: 40,
  accent: 35,
  vocal: 30,
  hat: 20,
};

/**
 * Collapse events the eye would see as one.
 *
 * Only within a kind-group that competes for the same moment: a `section` and
 * a `kick` on the same frame are both kept, because one changes the world and
 * the other is a bounce, and they are not alternatives. Two kicks 10 ms apart
 * ARE alternatives, and so are a kick and a bass note.
 */
export function collapse(events: MotionEvent[], window = FRAME_SEC): MotionEvent[] {
  /** Kinds that fight for the same visual moment — one impact each. */
  const PERCUSSIVE = new Set<MotionEventKind>(["kick", "snare", "bass", "note", "accent"]);
  const out: MotionEvent[] = [];
  for (const e of events) {
    if (!PERCUSSIVE.has(e.kind)) {
      out.push(e);
      continue;
    }
    const clash = out.find((o) => PERCUSSIVE.has(o.kind) && Math.abs(o.atSec - e.atSec) < window);
    if (!clash) {
      out.push(e);
      continue;
    }
    // Keep the one that will look better: rank first, then strength. A note
    // losing to a kick is correct — the kick is what you feel.
    const better = RANK[e.kind] > RANK[clash.kind] || (RANK[e.kind] === RANK[clash.kind] && e.strength > clash.strength);
    if (better) {
      // The loser's pitch is worth keeping: a kick that happens to land on a
      // melody note can still ring the right chime.
      if (e.kind !== "note" && clash.kind === "note" && clash.midi) e.midi = clash.midi;
      out[out.indexOf(clash)] = e;
    } else if (e.kind === "note" && e.midi && !clash.midi) {
      clash.midi = e.midi;
    }
  }
  return out.sort((a, b) => a.atSec - b.atSec);
}

// ---------------------------------------------------------------------------
// Reading the track
// ---------------------------------------------------------------------------

function signalsFor(input: MergeInput, events: MotionEvent[]): GenreSignals {
  const dur = Math.max(1, input.durationSec);
  const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
  const curve = input.map.energyCurve;
  const sorted = [...curve].sort((a, b) => a - b);
  const lo = sorted[Math.floor(sorted.length * 0.1)] ?? 0;
  const hi = sorted[Math.floor(sorted.length * 0.9)] ?? 1;

  return {
    bpm: input.map.bpm,
    bpmConfidence: input.bpmConfidence,
    bass: mean(input.instruments.low),
    bright: mean(input.instruments.high),
    kickRate: input.lanes.kick.filter((h) => h.strength > 0.25).length / dur,
    snareRate: input.lanes.snare.filter((h) => h.strength > 0.25).length / dur,
    noteRate: events.filter((e) => e.kind === "note" && e.confidence > 0.35).length / dur,
    vocal: mean(input.instruments.vocal),
    dynamics: clamp01(hi - lo),
    swing: clamp01((hi - lo) * 1.4),
  };
}

// ---------------------------------------------------------------------------
// Queries the engine and the UI both need
// ---------------------------------------------------------------------------

/** Events inside a window, optionally only of some kinds. */
export function eventsIn(
  a: MusicAnalysis,
  fromSec: number,
  toSec: number,
  kinds?: MotionEventKind[],
): MotionEvent[] {
  const want = kinds ? new Set(kinds) : null;
  return a.events.filter((e) => e.atSec >= fromSec && e.atSec < toSec && (!want || want.has(e.kind)));
}

/** The section covering a moment, or null past the end. */
export function sectionAt(a: MusicAnalysis, sec: number): AnalysisSection | null {
  return a.sections.find((s) => sec >= s.startSec && sec < s.endSec) ?? null;
}

/** The nearest bar line — what beat-locked scrubbing snaps to. */
export function snapToBar(a: MusicAnalysis, sec: number): number {
  return nearest(a.bars, sec);
}

/** The nearest beat. */
export function snapToBeat(a: MusicAnalysis, sec: number): number {
  return nearest(a.beats, sec);
}

function nearest(times: number[], sec: number): number {
  if (!times.length) return sec;
  let best = times[0];
  let bestD = Math.abs(sec - best);
  for (const t of times) {
    const d = Math.abs(sec - t);
    if (d < bestD) {
      best = t;
      bestD = d;
    }
  }
  return best;
}

/** 0–1 energy at a moment, read off the per-bar curve. */
export function energyAt(a: MusicAnalysis, sec: number): number {
  if (!a.energyCurve.length) return 0.5;
  const i = a.bars.findIndex((b, k) => sec >= b && sec < (a.bars[k + 1] ?? a.durationSec));
  return a.energyCurve[Math.max(0, Math.min(a.energyCurve.length - 1, i < 0 ? 0 : i))] ?? 0.5;
}

/**
 * The analysis in a few lines, for a model that cannot hear the track.
 *
 * This is the ONLY thing the director model is told about the music. It is
 * measured fact, which is the point: the model never guesses at a song it has
 * not heard, it directs against numbers somebody else measured.
 */
export function musicBrief(a: MusicAnalysis): string {
  const mm = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
  const count = (k: MotionEventKind) => a.events.filter((e) => e.kind === k).length;
  const lines = [
    `TRACK: "${a.name}" — ${mm(a.durationSec)}, ${Math.round(a.bpm)} BPM (${Math.round(a.bpmConfidence * 100)}% sure), key ${a.key}, ${a.meter.beatsPerBar}/4.`,
    `Reads as: ${a.genre}. Shape: ${a.arc}.`,
    `Events measured: ${count("kick")} kicks, ${count("snare")} snares, ${count("hat")} hats, ${count("note")} notes, ${count("chord")} chord changes, ${count("drop")} drops, ${count("accent")} accents, ${a.silences.length} silences.`,
    "SECTIONS:",
    ...a.sections.map(
      (s) =>
        `  ${mm(s.startSec)}–${mm(s.endSec)} ${s.label} · ${s.bars} bars · energy ${Math.round(s.energy * 100)}% · arousal ${Math.round(s.arousal * 100)}%${s.rising ? " · RISING" : ""}`,
    ),
  ];
  const drops = a.events.filter((e) => e.kind === "drop");
  if (drops.length) lines.push(`DROPS at: ${drops.map((d) => mm(d.atSec)).join(", ")}`);
  const quiet = a.silences.filter((s) => s.endSec - s.startSec > 0.4);
  if (quiet.length) lines.push(`QUIET at: ${quiet.map((s) => `${mm(s.startSec)} (${(s.endSec - s.startSec).toFixed(1)}s)`).join(", ")}`);
  return lines.join("\n");
}
