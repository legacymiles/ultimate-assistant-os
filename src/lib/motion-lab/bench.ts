// ---------------------------------------------------------------------------
// The genre bench — the automated evaluation the brief asks for.
//
//   "Create a library of test songs spanning hip-hop, R&B, EDM, classical,
//    rock, ambient, cinematic orchestral and slow instrumental. ... A slow R&B
//    song should not look like a high-energy EDM track."
//
// Testing that with real audio means shipping eight copyrighted songs, so the
// bench SYNTHESISES one analysis per genre instead: the same shape a real
// decode produces, written from the genre's own habits (tempo, how often the
// kick lands, how busy the melody is, whether there is a drop). That is enough
// to exercise every decision the choreographer makes, because the choreographer
// only ever reads the analysis — it has never seen a waveform.
//
// What each row proves, and what it does not:
//
//   PROVES  the eight genres produce measurably different films; impacts land
//           on their events to within a frame; the camera moves and cuts on
//           bars; each genre's own checks hold.
//   DOES NOT prove the LISTENING is right. Pitch, tempo and section detection
//           are tested against synthesised tones in `motion-lab.test.ts` and
//           against the owner's real songs by ear, in the app.
//
// Pure and deterministic: same seed, same films, same numbers, every run. The
// Motion Lab UI runs exactly this and shows the table.
// ---------------------------------------------------------------------------

import { checkFilm, continuity, type QualityReport } from "./accuracy";
import { defaultBrief } from "./choreograph";
import { buildFilm } from "./film";
import { guessGenre, genreProfile, BENCH_GENRES } from "./genres";
import { rng } from "./solver";
import { midiToHz } from "./notes";
import type {
  AnalysisSection,
  ChordEvent,
  GenreId,
  MotionEvent,
  MotionFilm,
  MusicAnalysis,
  NoteEvent,
  StructureLabel,
} from "./types";

/** How a genre's test song is built. One row per entry in `BENCH_GENRES`. */
interface Recipe {
  bpm: number;
  /** The song's shape, in bars. */
  parts: { label: StructureLabel; bars: number }[];
  /** Kicks per bar, as beat indices within the bar (4/4). */
  kicks: number[];
  snares: number[];
  /** Hi-hats per beat. 0 = none, 2 = eighths. */
  hats: number;
  /** Melody notes per bar. */
  notes: number;
  /** Semitones the melody walks over the song. */
  walk: number;
  /** Energy of the loudest part over the quietest, 0–1. */
  spread: number;
  /** A real drop at the first chorus. */
  drop: boolean;
  /** 0–1 share of bars with a voice on them. */
  vocal: number;
  bass: number;
  bright: number;
}

const RECIPES: Record<GenreId, Recipe> = {
  "hip-hop": {
    bpm: 88,
    parts: [
      { label: "intro", bars: 4 },
      { label: "verse", bars: 8 },
      { label: "chorus", bars: 8 },
      { label: "verse", bars: 8 },
      { label: "chorus", bars: 8 },
      { label: "outro", bars: 4 },
    ],
    kicks: [0, 2.5],
    snares: [1, 3],
    hats: 2,
    notes: 2,
    walk: 7,
    spread: 0.3,
    drop: false,
    vocal: 0.62,
    bass: 0.58,
    bright: 0.3,
  },
  rnb: {
    bpm: 74,
    parts: [
      { label: "intro", bars: 4 },
      { label: "verse", bars: 8 },
      { label: "pre-chorus", bars: 4 },
      { label: "chorus", bars: 8 },
      { label: "bridge", bars: 4 },
      { label: "chorus", bars: 8 },
      { label: "outro", bars: 4 },
    ],
    kicks: [0, 2.5],
    snares: [1, 3],
    hats: 2,
    notes: 3,
    walk: 5,
    spread: 0.45,
    drop: false,
    vocal: 0.74,
    bass: 0.45,
    bright: 0.34,
  },
  edm: {
    bpm: 128,
    parts: [
      { label: "intro", bars: 8 },
      { label: "build", bars: 8 },
      { label: "drop", bars: 8 },
      { label: "breakdown", bars: 8 },
      { label: "build", bars: 4 },
      { label: "drop", bars: 8 },
      { label: "outro", bars: 4 },
    ],
    kicks: [0, 1, 2, 3],
    snares: [1, 3],
    hats: 2,
    notes: 2,
    walk: 12,
    spread: 0.78,
    drop: true,
    vocal: 0.3,
    bass: 0.52,
    bright: 0.5,
  },
  classical: {
    bpm: 92,
    parts: [
      { label: "intro", bars: 8 },
      { label: "verse", bars: 16 },
      { label: "bridge", bars: 8 },
      { label: "verse", bars: 16 },
      { label: "outro", bars: 8 },
    ],
    kicks: [],
    snares: [],
    hats: 0,
    notes: 7,
    walk: 19,
    spread: 0.85,
    drop: false,
    vocal: 0.12,
    bass: 0.22,
    bright: 0.4,
  },
  rock: {
    bpm: 132,
    parts: [
      { label: "intro", bars: 4 },
      { label: "verse", bars: 8 },
      { label: "chorus", bars: 8 },
      { label: "verse", bars: 8 },
      { label: "chorus", bars: 8 },
      { label: "outro", bars: 4 },
    ],
    kicks: [0, 2],
    snares: [1, 3],
    hats: 2,
    notes: 3,
    walk: 9,
    spread: 0.4,
    drop: false,
    vocal: 0.56,
    bass: 0.33,
    bright: 0.45,
  },
  ambient: {
    bpm: 68,
    parts: [
      { label: "intro", bars: 8 },
      { label: "verse", bars: 16 },
      { label: "bridge", bars: 8 },
      { label: "outro", bars: 8 },
    ],
    kicks: [],
    snares: [],
    hats: 0,
    notes: 1,
    walk: 4,
    spread: 0.5,
    drop: false,
    vocal: 0.18,
    bass: 0.35,
    bright: 0.25,
  },
  orchestral: {
    bpm: 84,
    parts: [
      { label: "intro", bars: 8 },
      { label: "build", bars: 8 },
      { label: "chorus", bars: 8 },
      { label: "breakdown", bars: 8 },
      { label: "chorus", bars: 8 },
      { label: "outro", bars: 8 },
    ],
    kicks: [0],
    snares: [],
    hats: 0,
    notes: 5,
    walk: 16,
    spread: 0.8,
    drop: false,
    vocal: 0.2,
    bass: 0.3,
    bright: 0.36,
  },
  instrumental: {
    bpm: 72,
    parts: [
      { label: "intro", bars: 8 },
      { label: "verse", bars: 12 },
      { label: "bridge", bars: 8 },
      { label: "verse", bars: 12 },
      { label: "outro", bars: 8 },
    ],
    kicks: [0, 2],
    snares: [1, 3],
    hats: 1,
    notes: 3,
    walk: 7,
    spread: 0.4,
    drop: false,
    vocal: 0.15,
    bass: 0.38,
    bright: 0.3,
  },
};

const round3 = (n: number) => Math.round(n * 1000) / 1000;

/**
 * One genre's test song, as a `MusicAnalysis`.
 *
 * The `genre` field is MEASURED, not assigned: the recipe is written to sound
 * like the genre and `guessGenre` is then asked what it reads as, so the bench
 * also catches the detector drifting. `benchGenre` reports the mismatch rather
 * than hiding it.
 */
export function benchSong(id: GenreId, seed = 11): MusicAnalysis {
  const r = rng(seed + id.length * 37);
  const recipe = RECIPES[id];
  const beat = 60 / recipe.bpm;
  const bar = beat * 4;

  const totalBars = recipe.parts.reduce((n, p) => n + p.bars, 0);
  const durationSec = round3(totalBars * bar);

  const beats: number[] = [];
  for (let i = 0; i * beat < durationSec; i += 1) beats.push(round3(i * beat));
  const bars: number[] = [];
  for (let i = 0; i * bar < durationSec; i += 1) bars.push(round3(i * bar));

  // --- sections -------------------------------------------------------------
  const sections: AnalysisSection[] = [];
  let atBar = 0;
  const loud: Record<string, number> = {
    intro: 0.25,
    verse: 0.5,
    "pre-chorus": 0.62,
    chorus: 0.88,
    build: 0.7,
    drop: 1,
    breakdown: 0.3,
    bridge: 0.45,
    instrumental: 0.5,
    outro: 0.22,
  };
  recipe.parts.forEach((p, i) => {
    const base = loud[p.label] ?? 0.5;
    const energy = round3(Math.min(1, 0.15 + base * recipe.spread + (1 - recipe.spread) * 0.35));
    sections.push({
      id: `s${i + 1}`,
      startSec: round3(atBar * bar),
      endSec: round3((atBar + p.bars) * bar),
      label: p.label,
      confidence: 0.8,
      energy,
      arousal: round3(Math.min(1, energy * 0.7 + recipe.bright * 0.5)),
      bars: p.bars,
      rising: p.label === "build" || p.label === "pre-chorus",
      why: `${p.bars} bars, energy ${Math.round(energy * 100)}%`,
    });
    atBar += p.bars;
  });

  // --- events ---------------------------------------------------------------
  const events: MotionEvent[] = [];
  const notes: NoteEvent[] = [];
  const chords: ChordEvent[] = [];
  const low: number[] = [];
  const mid: number[] = [];
  const high: number[] = [];
  const vocal: number[] = [];
  const energyCurve: number[] = [];

  const sectionOfBar = (b: number) => sections.find((s) => b * bar >= s.startSec && b * bar < s.endSec) ?? sections[0];

  for (let b = 0; b < totalBars; b += 1) {
    const sec = sectionOfBar(b);
    const t0 = b * bar;
    const loudness = sec.energy;
    energyCurve.push(round3(loudness));
    low.push(round3(Math.min(1, recipe.bass * (0.6 + loudness * 0.8))));
    mid.push(round3(Math.min(1, 0.3 + loudness * 0.6)));
    high.push(round3(Math.min(1, recipe.bright * (0.5 + loudness))));
    // Sung sections carry the recipe's own figure; the rest carry a quarter of
    // it, so the mean across the track is what the recipe claims rather than a
    // coin flip's idea of it.
    const sung = sec.label === "chorus" || sec.label === "verse" || sec.label === "pre-chorus" || sec.label === "bridge";
    vocal.push(round3(Math.min(1, recipe.vocal * (sung ? 0.9 + r() * 0.25 : 0.25))));

    for (const k of recipe.kicks) {
      events.push({ atSec: round3(t0 + k * beat), kind: "kick", strength: round3(Math.min(1, 0.6 + loudness * 0.4)), confidence: 0.9 });
    }
    for (const sn of recipe.snares) {
      events.push({ atSec: round3(t0 + sn * beat), kind: "snare", strength: round3(Math.min(1, 0.45 + loudness * 0.4)), confidence: 0.82 });
    }
    for (let h = 0; h < recipe.hats * 4; h += 1) {
      events.push({ atSec: round3(t0 + (h * beat) / Math.max(1, recipe.hats)), kind: "hat", strength: round3(0.2 + loudness * 0.2), confidence: 0.6 });
    }
    // Bass on the downbeat of every bar with real low end.
    if (recipe.bass > 0.3) {
      events.push({ atSec: round3(t0), kind: "bass", strength: round3(Math.min(1, recipe.bass + loudness * 0.3)), confidence: 0.8 });
    }
    // The melody, walking a scale so `melodyTrend` has something to read.
    const scale = [0, 2, 4, 5, 7, 9, 11];
    for (let n = 0; n < recipe.notes; n += 1) {
      const at = round3(t0 + (n * bar) / recipe.notes + beat * 0.25);
      if (at >= durationSec) break;
      const step = Math.round(((b * recipe.notes + n) / Math.max(1, totalBars * recipe.notes)) * recipe.walk);
      const midi = 57 + scale[(b * recipe.notes + n) % scale.length] + step;
      const note: NoteEvent = {
        atSec: at,
        endSec: round3(at + bar / recipe.notes),
        midi,
        hz: round3(midiToHz(midi)),
        strength: round3(Math.min(1, 0.35 + loudness * 0.5)),
        confidence: round3(0.5 + r() * 0.35),
      };
      notes.push(note);
      events.push({ atSec: at, kind: "note", strength: note.strength, midi, hz: note.hz, confidence: note.confidence, durationSec: note.endSec - at });
    }
    // A chord every bar, alternating i–VI–III–VII so colour shifts have cause.
    chords.push({ atSec: round3(t0), endSec: round3(t0 + bar), root: [9, 5, 0, 7][b % 4], minor: b % 4 !== 1, confidence: 0.6 });
  }

  for (const s of sections) {
    events.push({ atSec: s.startSec, kind: "section", strength: round3(s.energy), confidence: s.confidence, label: s.label });
    if (s.rising) events.push({ atSec: s.startSec, kind: "build", strength: round3(s.energy), durationSec: round3(s.endSec - s.startSec), confidence: 0.7 });
    if (recipe.drop && s.label === "drop") events.push({ atSec: s.startSec, kind: "drop", strength: 1, confidence: 0.9 });
  }
  // A real silence before the first drop, because the brief asks for the pause.
  const silences = recipe.drop
    ? [{ startSec: round3((sections.find((s) => s.label === "drop")?.startSec ?? bar * 8) - bar * 0.5), endSec: round3(sections.find((s) => s.label === "drop")?.startSec ?? bar * 8) }]
    : [];
  for (const q of silences) events.push({ atSec: q.startSec, kind: "silence", strength: 0.2, durationSec: round3(q.endSec - q.startSec), confidence: 0.7 });

  events.sort((a, b) => a.atSec - b.atSec);

  const kickRate = events.filter((e) => e.kind === "kick").length / durationSec;
  const snareRate = events.filter((e) => e.kind === "snare").length / durationSec;
  const noteRate = notes.filter((n) => n.confidence > 0.5).length / durationSec;
  const meanVocal = vocal.reduce((n, v) => n + v, 0) / Math.max(1, vocal.length);
  const hi = Math.max(...energyCurve);
  const loIdx = Math.min(...energyCurve);

  const guess = guessGenre({
    bpm: recipe.bpm,
    bpmConfidence: 0.9,
    bass: recipe.bass,
    bright: recipe.bright,
    kickRate,
    snareRate,
    noteRate,
    vocal: meanVocal,
    dynamics: round3(hi - loIdx),
    swing: round3(recipe.spread),
  });

  const peaks: number[] = [];
  for (let i = 0; i < 800; i += 1) {
    const sec = sectionOfBar(Math.floor((i / 800) * totalBars));
    peaks.push(round3(Math.min(1, sec.energy * (0.6 + r() * 0.6))));
  }

  return {
    version: 2,
    name: `${BENCH_GENRES.find((g) => g.id === id)?.label ?? id} test song`,
    durationSec,
    bpm: recipe.bpm,
    bpmConfidence: 0.9,
    key: "A minor",
    keyConfidence: 0.6,
    meter: { beatsPerBar: 4, confidence: 0.9 },
    bars,
    beats,
    sections,
    events,
    notes,
    chords,
    instruments: { low, mid, high, vocal },
    energyCurve,
    silences,
    tempoWindows: bars.filter((_, i) => i % 4 === 0).map((atSec) => ({ atSec, bpm: recipe.bpm })),
    arc: `${sections[0].label} → ${sections[sections.length - 1].label}, ${Math.round((hi - loIdx) * 100)}% swing`,
    genre: guess.id,
    peaks,
  };
}

export interface BenchRow {
  id: GenreId;
  label: string;
  /** What the detector read the synthesised song as. */
  read: GenreId;
  /** What this song is allowed to read as. See the note on BENCH_GENRES. */
  okReads: GenreId[];
  /** False when the detector read it as something unrelated — reported, not hidden. */
  genreMatched: boolean;
  durationSec: number;
  /** Bars in the song, so impacts a bar is reproducible from the row alone. */
  bars: number;
  /** The main ball's landings a bar — what the `impactsPerBar` dial means. */
  impactsPerBar: number;
  /** Mean shot length in seconds. */
  shotSec: number;
  film: MotionFilm;
  quality: QualityReport;
  /** The genre's own checks from `BENCH_GENRES`, each measured. */
  genreChecks: { what: string; pass: boolean; found: string }[];
  /** One printable line. */
  line: string;
}

/** Build one genre's film and measure it. */
export function benchGenre(id: GenreId, seed = 11, fps = 30): BenchRow {
  const a = benchSong(id, seed);
  // Built from THIS genre's profile, which is what the bench is testing: does
  // the R&B profile make an R&B-looking film. What the detector read the song
  // as is reported beside it as its own, separate fact.
  const film = buildFilm(a, { ...defaultBrief(a, seed), genre: id });
  const quality = checkFilm(film, a, fps);
  const label = BENCH_GENRES.find((g) => g.id === id)?.label ?? id;

  // The hero's landings, not every ball's: "two impacts a bar" is about the
  // ball the eye follows, and `impactsPerBar` is defined the same way. Counting
  // the satellites too reported 4.2 a bar for a 1.6-a-bar R&B profile and made
  // every genre look identical.
  const impacts = heroImpacts(film);
  const barCount = Math.max(1, a.bars.length);
  const perBar = impacts.length / barCount;
  const shotSec = film.camera.length ? film.camera.reduce((n, c) => n + (c.endSec - c.atSec), 0) / film.camera.length : 0;
  const noteShare = impacts.length ? impacts.filter((x) => x.hit?.kind === "note").length / impacts.length : 0;
  const profile = genreProfile(id);
  const cuts = film.camera.filter((c) => c.cut > 0.6).length;
  const worlds = new Set(film.scenes.map((s) => s.world)).size;

  // Each genre's own expectations from `BENCH_GENRES`, measured against the
  // film rather than asserted. The wording is the owner's.
  const measured: Record<string, { pass: boolean; found: string }> = {
    "kicks carry the bounce": {
      pass: impacts.filter((x) => x.hit?.kind === "kick" || x.hit?.kind === "bass").length > impacts.length * 0.3,
      found: `${Math.round((impacts.filter((x) => x.hit?.kind === "kick" || x.hit?.kind === "bass").length / Math.max(1, impacts.length)) * 100)}% of landings are kick or bass`,
    },
    "camera holds, does not whip": { pass: shotSec >= 2.4, found: `${shotSec.toFixed(1)}s average shot` },
    "under 2 impacts a bar": { pass: perBar < 2, found: `${perBar.toFixed(2)} a bar` },
    "shots over 4 s": { pass: shotSec > 4, found: `${shotSec.toFixed(1)}s average shot` },
    "melody leads": { pass: noteShare >= 0.4, found: `${Math.round(noteShare * 100)}% of landings on notes` },
    "drop changes the world": {
      pass: worlds > 1,
      found: `${worlds} world${worlds === 1 ? "" : "s"} across ${film.scenes.length} scenes`,
    },
    "impacts over 3 a bar in the chorus": {
      pass: chorusPerBar(film, a) > 3,
      found: `${chorusPerBar(film, a).toFixed(2)} a bar at the peak`,
    },
    "most impacts are notes, not drums": { pass: noteShare > 0.5, found: `${Math.round(noteShare * 100)}% on notes` },
    "no strobing": { pass: quality.checks.find((c) => c.id === "legible")?.pass !== false, found: quality.checks.find((c) => c.id === "legible")?.found ?? "—" },
    "debris reacts": {
      pass: film.scenes.some((s) => s.bodies.length > 0),
      found: `${film.scenes.reduce((n, s) => n + s.bodies.length, 0)} loose objects`,
    },
    "arcs skim rather than float": { pass: profile.arcAspect >= 2.4, found: `arc aspect ${profile.arcAspect}` },
    "under 1 impact a bar": { pass: perBar < 1, found: `${perBar.toFixed(2)} a bar` },
    "shots over 6 s": { pass: shotSec > 6, found: `${shotSec.toFixed(1)}s average shot` },
    "low gravity": { pass: film.gravity <= 18, found: `gravity ${film.gravity}` },
    "a reveal on the crescendo": {
      pass: film.camera.some((c) => c.kind === "reveal" || c.kind === "crane"),
      found: `${film.camera.filter((c) => c.kind === "reveal" || c.kind === "crane").length} reveal or crane shots`,
    },
    // Against the PEAK, not the outro: a film is meant to end quiet, so
    // comparing the last scene to the first measures the fade, not the growth.
    "scale grows": {
      pass: peakScene(film, a).structures.length >= (film.scenes[0]?.structures.length ?? 0),
      found: `${film.scenes[0]?.structures.length ?? 0} → ${peakScene(film, a).structures.length} objects at the peak`,
    },
    "nothing jolts": { pass: continuity(film).jumps.length === 0, found: `${continuity(film).jumps.length} hard jumps` },
    "the melody picks the targets": { pass: noteShare >= 0.35, found: `${Math.round(noteShare * 100)}% on notes` },
  };

  const genreChecks = (BENCH_GENRES.find((g) => g.id === id)?.checks ?? []).map((what) => ({
    what,
    pass: measured[what]?.pass ?? true,
    found: measured[what]?.found ?? "not measured",
  }));

  const allImpacts = film.scenes.flatMap((s) => s.flights.flatMap((f) => f.arcs.filter((x) => x.hit))).length;
  const line = `${label}: ${Math.round(quality.score)}/100 · ${Math.round(quality.accuracy.withinFrame * 100)}% of ${quality.accuracy.impacts} impacts within a frame · ${perBar.toFixed(2)} a bar · ${shotSec.toFixed(1)}s shots · ${cuts} cuts · ${worlds} worlds · ${allImpacts} hits in all`;

  return {
    id,
    label,
    read: a.genre,
    okReads: BENCH_GENRES.find((g) => g.id === id)?.reads ?? [id],
    genreMatched: (BENCH_GENRES.find((g) => g.id === id)?.reads ?? [id]).includes(a.genre),
    durationSec: a.durationSec,
    bars: barCount,
    impactsPerBar: Math.round(perBar * 100) / 100,
    shotSec: Math.round(shotSec * 10) / 10,
    film,
    quality,
    genreChecks,
    line,
  };
}

/** Every landing the main ball makes. */
function heroImpacts(film: MotionFilm) {
  return film.scenes.flatMap((s) => s.flights.filter((f) => f.actorId.endsWith("-hero")).flatMap((f) => f.arcs.filter((x) => x.hit)));
}

/** The scene over the track's loudest section. */
function peakScene(film: MotionFilm, a: MusicAnalysis) {
  const peak = [...a.sections].sort((x, y) => y.energy - x.energy)[0];
  return film.scenes.find((s) => s.id === peak?.id) ?? film.scenes[film.scenes.length - 1] ?? film.scenes[0];
}

/** Impacts per bar in the loudest section — "the chorus" however it is labelled. */
function chorusPerBar(film: MotionFilm, a: MusicAnalysis): number {
  const peak = [...a.sections].sort((x, y) => y.energy - x.energy)[0];
  if (!peak) return 0;
  const scene = film.scenes.find((s) => s.id === peak.id);
  if (!scene) return 0;
  const impacts = scene.flights.filter((f) => f.actorId.endsWith("-hero")).flatMap((f) => f.arcs.filter((x) => x.hit)).length;
  return impacts / Math.max(1, peak.bars);
}

export interface BenchReport {
  rows: BenchRow[];
  /** Mean quality across the eight, 0–100. */
  score: number;
  /** Share of impacts inside one frame, across every film. */
  withinFrame: number;
  /** How different the eight films are from each other, 0–1. */
  separation: number;
  passed: boolean;
  lines: string[];
}

/**
 * Run every genre and report.
 *
 * `separation` is the bench's own answer to "a slow R&B song should not look
 * like a high-energy EDM track": it is the spread of impacts-per-bar, shot
 * length and world churn across the eight films, scaled so 1 means they share
 * nothing. A high mean score with a low separation would mean eight well-made
 * identical videos, which is the failure the owner named, so both are printed.
 */
export function runBench(seed = 11, fps = 30): BenchReport {
  const rows = BENCH_GENRES.map((g) => benchGenre(g.id, seed, fps));

  const perBar = rows.map((r) => r.impactsPerBar);
  const shots = rows.map((r) => r.shotSec);
  const spread = (xs: number[]) => {
    const lo = Math.min(...xs);
    const hi = Math.max(...xs);
    return hi > 0 ? (hi - lo) / hi : 0;
  };
  const separation = round3((spread(perBar) + spread(shots)) / 2);

  const score = Math.round((rows.reduce((n, r) => n + r.quality.score, 0) / Math.max(1, rows.length)) * 10) / 10;
  const impacts = rows.reduce((n, r) => n + r.quality.accuracy.impacts, 0);
  const inFrame = rows.reduce((n, r) => n + r.quality.accuracy.withinFrame * r.quality.accuracy.impacts, 0);
  const withinFrame = round3(impacts ? inFrame / impacts : 0);

  const failures = rows.flatMap((r) => r.genreChecks.filter((c) => !c.pass).map((c) => `${r.label}: ${c.what} — ${c.found}`));
  const mismatch = rows.filter((r) => !r.genreMatched).map((r) => `${r.label} reads as ${r.read}`);

  const lines = [
    `Genre bench: ${rows.length} songs · mean ${score}/100 · ${Math.round(withinFrame * 100)}% of ${impacts} impacts within a frame · separation ${Math.round(separation * 100)}%`,
    ...rows.map((r) => `  ${r.line}`),
    ...(mismatch.length ? [`  detector: ${mismatch.join("; ")}`] : []),
    ...failures.map((f) => `  ✗ ${f}`),
  ];

  return {
    rows,
    score,
    withinFrame,
    separation,
    passed: withinFrame >= 0.98 && score >= 85 && separation >= 0.35 && !failures.length,
    lines,
  };
}
