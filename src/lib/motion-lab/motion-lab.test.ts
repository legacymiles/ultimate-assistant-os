import { describe, expect, it } from "vitest";

import { chordsFrom, chromagram, hzToMidi, midiToHz, noteName, notesFrom, pitchTrack } from "./notes";
import { arcAt, arcTo, apexOf, chain, flightAt, naturalApex, naturalGap, rng, seedFrom, solveLaunch, v3 } from "./solver";
import { collapse, buildAnalysis, energyAt, mergeEvents, musicBrief, normalise, snapToBar } from "./music";
import { chooseImpacts, dialsFor, melodyTrend, defaultBrief } from "./choreograph";
import { buildFilm, briefOf, impactsOf, patchFilm, sizeFor } from "./film";
import { checkFilm, continuity, measureAccuracy } from "./accuracy";
import { extractJson, offlinePatch, parseAnswer, SYSTEM } from "./direct";
import { mixHex, resolveLook, PRESETS } from "./presets";
import { guessGenre, genreProfile, BENCH_GENRES } from "./genres";
import { SceneSim } from "./sim";
import { runBench } from "./bench";
import { pathStep, targetFor, boundsOf } from "./scenes";
import type { MotionEvent, MusicAnalysis, NoteEvent } from "./types";

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

/** A sine at `hz`, long enough for several pitch frames. */
function tone(hz: number, seconds: number, rate = 22050, harmonics = 3): Float32Array {
  const n = Math.floor(seconds * rate);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i += 1) {
    let v = 0;
    for (let k = 1; k <= harmonics; k += 1) v += Math.sin((2 * Math.PI * hz * k * i) / rate) / k;
    out[i] = v * 0.3;
  }
  return out;
}

function mixSignals(...parts: Float32Array[]): Float32Array {
  const n = Math.max(...parts.map((p) => p.length));
  const out = new Float32Array(n);
  for (const p of parts) for (let i = 0; i < p.length; i += 1) out[i] += p[i];
  return out;
}

/** A believable analysis, built by hand so the engine tests are deterministic. */
function fakeAnalysis(over: Partial<MusicAnalysis> = {}): MusicAnalysis {
  const bpm = over.bpm ?? 120;
  const dur = over.durationSec ?? 48;
  const beat = 60 / bpm;
  const beats: number[] = [];
  for (let t = 0; t < dur; t += beat) beats.push(Math.round(t * 1000) / 1000);
  const bars = beats.filter((_, i) => i % 4 === 0);

  const events: MotionEvent[] = [];
  beats.forEach((t, i) => {
    if (i % 4 === 0) events.push({ atSec: t, kind: "kick", strength: 0.9, confidence: 0.9 });
    else if (i % 4 === 2) events.push({ atSec: t, kind: "snare", strength: 0.75, confidence: 0.8 });
    else events.push({ atSec: t, kind: "hat", strength: 0.3, confidence: 0.6 });
    // A melody note on every off-beat, walking up a scale.
    events.push({ atSec: Math.round((t + beat / 2) * 1000) / 1000, kind: "note", strength: 0.5, midi: 60 + (i % 8), hz: midiToHz(60 + (i % 8)), confidence: 0.6, durationSec: beat / 2 });
  });
  events.push({ atSec: 24, kind: "drop", strength: 1, confidence: 0.9 });
  events.sort((a, b) => a.atSec - b.atSec);

  const notes: NoteEvent[] = events.filter((e) => e.kind === "note").map((e) => ({ atSec: e.atSec, endSec: e.atSec + 0.25, midi: e.midi!, hz: e.hz!, strength: e.strength, confidence: e.confidence }));

  return {
    version: 2,
    name: "Test Track",
    durationSec: dur,
    bpm,
    bpmConfidence: 0.85,
    key: "C major",
    keyConfidence: 0.7,
    meter: { beatsPerBar: 4, confidence: 0.9 },
    bars,
    beats,
    sections: [
      { id: "sec-1", startSec: 0, endSec: 12, label: "intro", confidence: 0.7, energy: 0.3, arousal: 0.25, bars: 6, rising: false, why: "quiet opening" },
      { id: "sec-2", startSec: 12, endSec: 24, label: "verse", confidence: 0.7, energy: 0.5, arousal: 0.45, bars: 6, rising: false, why: "steady" },
      { id: "sec-3", startSec: 24, endSec: 36, label: "chorus", confidence: 0.8, energy: 0.9, arousal: 0.9, bars: 6, rising: false, why: "loudest" },
      { id: "sec-4", startSec: 36, endSec: dur, label: "outro", confidence: 0.6, energy: 0.35, arousal: 0.3, bars: 6, rising: false, why: "fades" },
    ],
    events,
    notes,
    chords: [{ atSec: 0, endSec: 12, root: 0, minor: false, confidence: 0.6 }],
    instruments: { low: [0.5, 0.5, 0.5], mid: [0.3, 0.3, 0.3], high: [0.2, 0.2, 0.2], vocal: [0.4, 0.4, 0.4] },
    energyCurve: bars.map((_, i) => 0.3 + (i / bars.length) * 0.5),
    silences: [{ startSec: 23.4, endSec: 24 }],
    tempoWindows: [{ atSec: 0, bpm }],
    arc: "builds to a peak at 0:24",
    genre: "edm",
    peaks: new Array(40).fill(0.5),
    ...over,
  };
}

// ---------------------------------------------------------------------------
// solver — the promise the whole app rests on
// ---------------------------------------------------------------------------

describe("solver", () => {
  it("puts the body exactly at the target at exactly the target time", () => {
    const cases: [number, number, number, number][] = [
      [0, 1, 24, 5],
      [3.25, 3.8, 9.81, -2],
      [10, 10.12, 34, 0.4],
      [0, 6, 11, 18],
    ];
    for (const [t0, t1, g, rise] of cases) {
      const p0 = v3(1, 7, -3);
      const p1 = v3(1 + rise * 1.3, 7 + rise, -3 - rise * 0.7);
      const arc = arcTo(p0, p1, t0, t1, undefined, g);
      const at = arcAt(arc, t1);
      expect(Math.hypot(at.x - p1.x, at.y - p1.y, at.z - p1.z)).toBeLessThan(1e-9);
      // And it is still at the start at t0.
      const start = arcAt(arc, t0);
      expect(Math.hypot(start.x - p0.x, start.y - p0.y, start.z - p0.z)).toBeLessThan(1e-9);
    }
  });

  it("matches the closed form for a plain vertical throw", () => {
    // Straight up and back down over 2 s under g=20: v.y must be g·dt/2.
    const v = solveLaunch(v3(0, 0, 0), v3(0, 0, 0), 0, 2, 20);
    expect(v.y).toBeCloseTo(20, 9);
    expect(v.x).toBe(0);
    expect(v.z).toBe(0);
  });

  it("refuses to divide by zero when two impacts share an instant", () => {
    const v = solveLaunch(v3(0, 0, 0), v3(5, 5, 5), 4, 4);
    expect(v).toEqual(v3());
  });

  it("reports the apex of an arc", () => {
    const arc = arcTo(v3(0, 0, 0), v3(0, 0, 0), 0, 2, undefined, 20);
    // Up at 20 m/s under g=20 reaches 10 m.
    expect(apexOf(arc)).toBeCloseTo(10, 6);
  });

  it("chains arcs through timed points and keeps every hit", () => {
    const arcs = chain(v3(0, 5, 0), 0, [
      { atSec: 0.5, p: v3(2, 4, 0), hit: { atSec: 0.5, kind: "kick", strength: 1 } },
      { atSec: 1.1, p: v3(4, 3, 1), hit: { atSec: 1.1, kind: "snare", strength: 0.6 } },
      { atSec: 1.9, p: v3(6, 2, 2) },
    ]);
    expect(arcs).toHaveLength(3);
    expect(arcs.filter((a) => a.hit)).toHaveLength(2);
    const mid = flightAt(arcs, 1.1);
    expect(mid.x).toBeCloseTo(4, 6);
    expect(mid.y).toBeCloseTo(3, 6);
    expect(mid.z).toBeCloseTo(1, 6);
    // Before and after the flight it clamps rather than extrapolating.
    expect(flightAt(arcs, -4)).toEqual(v3(0, 5, 0));
    expect(flightAt(arcs, 99)).toEqual(v3(6, 2, 2));
  });

  it("drops a point that would need a zero-length arc", () => {
    const arcs = chain(v3(0, 0, 0), 1, [{ atSec: 1, p: v3(1, 1, 1) }, { atSec: 2, p: v3(2, 2, 2) }]);
    expect(arcs).toHaveLength(1);
  });

  it("derives a natural apex and gap from the time available", () => {
    // A 1 s bounce at g=24 rises g·(dt/2)²/2 = 3 m.
    expect(naturalApex(1, 24)).toBeCloseTo(3, 6);
    expect(naturalGap(1, 2, 24)).toBeCloseTo(12, 6);
  });

  it("is reproducible from a seed", () => {
    const a = rng(42);
    const b = rng(42);
    const first = [a(), a(), a()];
    const second = [b(), b(), b()];
    expect(first).toEqual(second);
    expect(rng(43)()).not.toBe(first[0]);
    expect(seedFrom("chorus")).toBe(seedFrom("chorus"));
    expect(seedFrom("chorus")).not.toBe(seedFrom("verse"));
  });
});

// ---------------------------------------------------------------------------
// notes — the new listening
// ---------------------------------------------------------------------------

describe("pitch detection", () => {
  it("finds a known frequency within a quarter-tone", () => {
    for (const hz of [110, 220, 440, 880]) {
      const frames = pitchTrack(tone(hz, 1.2), 22050).filter((f) => f.hz > 0);
      expect(frames.length).toBeGreaterThan(10);
      const mid = frames[Math.floor(frames.length / 2)];
      expect(Math.abs(hzToMidi(mid.hz) - hzToMidi(hz))).toBeLessThan(0.5);
    }
  });

  it("reports no pitch for noise", () => {
    const r = rng(7);
    const noise = new Float32Array(22050);
    for (let i = 0; i < noise.length; i += 1) noise[i] = (r() - 0.5) * 0.4;
    const frames = pitchTrack(noise, 22050);
    const voiced = frames.filter((f) => f.hz > 0 && f.confidence > 0.4).length;
    expect(voiced / frames.length).toBeLessThan(0.45);
  });

  it("groups stable frames into one note and splits on a real change", () => {
    const signal = mixSignals(tone(440, 0.5), shift(tone(587.33, 0.5), 0.5 * 22050));
    const notes = notesFrom(pitchTrack(signal, 22050));
    expect(notes.length).toBeGreaterThanOrEqual(2);
    expect(noteName(notes[0].midi)).toBe("A4");
    const second = notes.find((n) => n.atSec > 0.45);
    expect(second && noteName(second.midi)).toBe("D5");
  });

  it("names notes the way a musician would", () => {
    expect(noteName(60)).toBe("C4");
    expect(noteName(69)).toBe("A4");
    expect(noteName(61)).toBe("C#4");
  });

  it("reads a major triad out of a chromagram", () => {
    // C-E-G together for two seconds.
    const triad = mixSignals(tone(261.63, 2), tone(329.63, 2), tone(392.0, 2));
    const chords = chordsFrom(chromagram(triad, 22050, 0.5), 0.5);
    expect(chords.length).toBeGreaterThan(0);
    expect(chords[0].root).toBe(0);
    expect(chords[0].minor).toBe(false);
  });

  it("tells a minor triad from a major one", () => {
    const minor = mixSignals(tone(261.63, 2), tone(311.13, 2), tone(392.0, 2));
    const chords = chordsFrom(chromagram(minor, 22050, 0.5), 0.5);
    expect(chords[0].root).toBe(0);
    expect(chords[0].minor).toBe(true);
  });
});

function shift(sig: Float32Array, by: number): Float32Array {
  const out = new Float32Array(sig.length + by);
  out.set(sig, by);
  return out;
}

// ---------------------------------------------------------------------------
// music — the merge
// ---------------------------------------------------------------------------

describe("the event stream", () => {
  it("normalises against the 90th percentile, not one clipped transient", () => {
    const out = normalise([1, 1, 1, 1, 1, 1, 1, 1, 1, 50]);
    // The ones must stay useful rather than being crushed to 0.02.
    expect(out[0]).toBeGreaterThan(0.5);
    expect(out[9]).toBe(1);
  });

  it("collapses two percussive events inside one frame, keeping the better one", () => {
    const out = collapse([
      { atSec: 1.0, kind: "note", strength: 0.9, confidence: 0.5, midi: 64 },
      { atSec: 1.01, kind: "kick", strength: 0.4, confidence: 0.9 },
    ]);
    expect(out).toHaveLength(1);
    expect(out[0].kind).toBe("kick");
    // The pitch survives so the kick can still ring the right chime.
    expect(out[0].midi).toBe(64);
  });

  it("never collapses a section boundary into a drum hit", () => {
    const out = collapse([
      { atSec: 8, kind: "section", strength: 1, confidence: 0.9, label: "chorus" },
      { atSec: 8.005, kind: "kick", strength: 0.9, confidence: 0.9 },
    ]);
    expect(out).toHaveLength(2);
  });

  it("keeps events that are genuinely apart", () => {
    const out = collapse([
      { atSec: 1, kind: "kick", strength: 0.9, confidence: 0.9 },
      { atSec: 1.2, kind: "snare", strength: 0.9, confidence: 0.9 },
    ]);
    expect(out).toHaveLength(2);
  });

  it("snaps a time to the nearest bar", () => {
    const a = fakeAnalysis();
    expect(snapToBar(a, 4.1)).toBeCloseTo(4, 3);
    expect(snapToBar(a, 5.9)).toBeCloseTo(6, 3);
  });

  it("reads energy off the per-bar curve", () => {
    const a = fakeAnalysis();
    expect(energyAt(a, 1)).toBeGreaterThan(0);
    expect(energyAt(a, 1)).toBeLessThanOrEqual(1);
  });

  it("writes a brief a model can act on without hearing the song", () => {
    const brief = musicBrief(fakeAnalysis());
    expect(brief).toContain("120 BPM");
    expect(brief).toContain("chorus");
    expect(brief).toMatch(/DROPS at: 0:24/);
  });

  it("merges drum lanes, notes and structure onto one clock", () => {
    const events = mergeEvents({
      name: "x",
      durationSec: 4,
      key: "C",
      keyConfidence: 0.5,
      bpmConfidence: 0.8,
      map: {
        durationSec: 4,
        bpm: 120,
        meter: { beatsPerBar: 4, confidence: 0.9 },
        tempo: { stable: true, windows: [] },
        bars: [0, 2],
        phrases: [],
        sections: [{ id: "s1", startSec: 0, endSec: 4, label: "verse", confidence: 0.5, why: "", bars: 2, energy: 0.5, arousal: 0.5, kickDensity: 1, snareDensity: 1, rising: false, vocals: 0 }],
        events: [{ atSec: 0, kind: "section", strength: 1, label: "verse" }],
        energyCurve: [0.5, 0.5],
        silences: [],
        arc: "flat",
      },
      lanes: {
        kick: [{ atSec: 0.5, strength: 1 }],
        snare: [{ atSec: 1.5, strength: 1 }],
        hat: [],
        bass: [],
      } as never,
      notes: [{ atSec: 2.5, endSec: 2.9, midi: 60, hz: 261.6, strength: 1, confidence: 0.7 }],
      chords: [],
      instruments: { low: [], mid: [], high: [], vocal: [] },
      peaks: [],
    });
    expect(events.map((e) => e.kind)).toContain("kick");
    expect(events.map((e) => e.kind)).toContain("note");
    expect(events.map((e) => e.kind)).toContain("section");
    // Time-sorted, always.
    expect([...events].sort((a, b) => a.atSec - b.atSec)).toEqual(events);
  });
});

// ---------------------------------------------------------------------------
// genres
// ---------------------------------------------------------------------------

describe("genre", () => {
  it("tells slow R&B from high-energy EDM", () => {
    const rnb = guessGenre({ bpm: 72, bpmConfidence: 0.8, bass: 0.45, bright: 0.2, kickRate: 0.9, snareRate: 0.7, noteRate: 1.5, vocal: 0.75, dynamics: 0.45, swing: 0.3 });
    const edm = guessGenre({ bpm: 128, bpmConfidence: 0.9, bass: 0.52, bright: 0.3, kickRate: 2.1, snareRate: 1.1, noteRate: 1.1, vocal: 0.3, dynamics: 0.25, swing: 0.8 });
    expect(rnb.id).toBe("rnb");
    expect(edm.id).toBe("edm");
    // And the profiles really differ where it matters.
    expect(genreProfile("rnb").impactsPerBar).toBeLessThan(genreProfile("edm").impactsPerBar);
    expect(genreProfile("rnb").shotSec).toBeGreaterThan(genreProfile("edm").shotSec);
  });

  it("recognises a classical piece by its note density", () => {
    const g = guessGenre({ bpm: 92, bpmConfidence: 0.5, bass: 0.2, bright: 0.3, kickRate: 0.02, snareRate: 0, noteRate: 3.2, vocal: 0.1, dynamics: 0.85, swing: 0.6 });
    expect(["classical", "orchestral"]).toContain(g.id);
  });

  it("falls back to the balanced profile rather than guessing confidently", () => {
    const g = guessGenre({ bpm: 0, bpmConfidence: 0, bass: 0, bright: 0, kickRate: 0, snareRate: 0, noteRate: 0, vocal: 0, dynamics: 0, swing: 0 });
    expect(g.id).toBe("instrumental");
    expect(g.confidence).toBeLessThan(0.6);
    expect(g.why).toContain("balanced profile");
  });

  it("has a bench entry for every genre the engine claims to handle", () => {
    expect(BENCH_GENRES).toHaveLength(8);
    for (const b of BENCH_GENRES) expect(genreProfile(b.id).id).toBe(b.id);
  });
});

// ---------------------------------------------------------------------------
// presets
// ---------------------------------------------------------------------------

describe("looks", () => {
  it("ships all ten", () => {
    expect(PRESETS).toHaveLength(10);
  });

  it("blends two looks into one", () => {
    const pure = resolveLook({ a: "chrome-world", b: "liquid-dreams", mix: 0 });
    const mixed = resolveLook({ a: "chrome-world", b: "liquid-dreams", mix: 0.5 });
    const other = resolveLook({ a: "chrome-world", b: "liquid-dreams", mix: 1 });
    expect(pure.label).toBe("Chrome World");
    expect(other.label).toBe("Liquid Dreams");
    expect(mixed.label).toContain("50%");
    expect(mixed.palette.ground).not.toBe(pure.palette.ground);
    expect(mixed.arcAspect).toBeGreaterThan(Math.min(pure.arcAspect, other.arcAspect) - 1e-9);
    expect(mixed.arcAspect).toBeLessThan(Math.max(pure.arcAspect, other.arcAspect) + 1e-9);
  });

  it("weights the shape pool by the mix", () => {
    const mostlyA = resolveLook({ a: "minimal-luxury", b: "explosive-energy", mix: 0.2 });
    const fromB = mostlyA.shapes.filter((s) => ["domino", "cube", "shard"].includes(s)).length;
    expect(fromB).toBeGreaterThan(0);
    expect(fromB).toBeLessThan(mostlyA.shapes.length / 2);
  });

  it("mixes colours predictably", () => {
    expect(mixHex("#000000", "#ffffff", 0.5)).toBe("#808080");
    expect(mixHex("#ff0000", "#00ff00", 0)).toBe("#ff0000");
  });
});

// ---------------------------------------------------------------------------
// choreography
// ---------------------------------------------------------------------------

describe("choosing impacts", () => {
  const a = fakeAnalysis();

  it("spends a budget that scales with the bars and the energy", () => {
    const dials = dialsFor("edm");
    const quiet = chooseImpacts({ events: a.events, fromSec: 0, toSec: 12, bars: 6, energy: 0.2, dials, r: rng(1) });
    const loud = chooseImpacts({ events: a.events, fromSec: 24, toSec: 36, bars: 6, energy: 0.95, dials, r: rng(1) });
    expect(loud.length).toBeGreaterThan(quiet.length);
  });

  it("never puts two impacts closer than a readable gap", () => {
    const picks = chooseImpacts({ events: a.events, fromSec: 0, toSec: 12, bars: 6, energy: 0.5, dials: dialsFor("edm"), r: rng(3) });
    for (let i = 1; i < picks.length; i += 1) expect(picks[i].atSec - picks[i - 1].atSec).toBeGreaterThan(0.09);
  });

  it("gives R&B far fewer landings a bar than EDM, on the same song", () => {
    const rnb = chooseImpacts({ events: a.events, fromSec: 12, toSec: 24, bars: 6, energy: 0.5, dials: dialsFor("rnb"), r: rng(5) });
    const edm = chooseImpacts({ events: a.events, fromSec: 12, toSec: 24, bars: 6, energy: 0.5, dials: dialsFor("edm"), r: rng(5) });
    expect(rnb.length).toBeLessThan(edm.length);
  });

  it("gives classical most of its landings to notes, not drums", () => {
    const picks = chooseImpacts({ events: a.events, fromSec: 0, toSec: 24, bars: 12, energy: 0.5, dials: dialsFor("classical"), r: rng(9) });
    const notes = picks.filter((p) => p.kind === "note").length;
    expect(notes / Math.max(1, picks.length)).toBeGreaterThan(0.4);
  });

  it("always takes the drop", () => {
    const picks = chooseImpacts({ events: a.events, fromSec: 20, toSec: 30, bars: 5, energy: 0.9, dials: dialsFor("edm"), r: rng(11) });
    expect(picks.some((p) => p.kind === "drop")).toBe(true);
  });

  it("reads which way the melody is moving", () => {
    const up = melodyTrend(
      [0, 1, 2, 3].map((i) => ({ atSec: i, kind: "note" as const, strength: 1, midi: 60 + i * 2, confidence: 0.8 })),
      0,
      10,
    );
    const down = melodyTrend(
      [0, 1, 2, 3].map((i) => ({ atSec: i, kind: "note" as const, strength: 1, midi: 72 - i * 2, confidence: 0.8 })),
      0,
      10,
    );
    expect(up).toBeGreaterThan(0.2);
    expect(down).toBeLessThan(-0.2);
  });
});

describe("paths and targets", () => {
  it("descends on a spiral and climbs on an ascent", () => {
    const base = { p: v3(0, 10, 0), yaw: 0, i: 0, centre: v3(0, 10, 0) };
    const down = pathStep("descending-spiral", { state: base, dt: 0.5, gap: 4, energy: 0.5, melody: 0, r: rng(1) });
    const up = pathStep("ascent", { state: base, dt: 0.5, gap: 4, energy: 0.5, melody: 1, r: rng(1) });
    expect(down.p.y).toBeLessThan(base.p.y);
    expect(up.p.y).toBeGreaterThan(base.p.y);
    // A spiral really turns.
    expect(Math.abs(down.yaw - base.yaw)).toBeGreaterThan(0.3);
  });

  it("gives a note its own tuned chime whose height is the pitch", () => {
    const look = resolveLook({ a: "glass-world", b: "glass-world", mix: 0 });
    const low = targetFor({ id: "t1", p: v3(0, 0, 0), kind: "note", strength: 0.5, midi: 40, radius: 0.5, look, r: rng(1), yaw: 0 });
    const high = targetFor({ id: "t2", p: v3(0, 0, 0), kind: "note", strength: 0.5, midi: 84, radius: 0.5, look, r: rng(1), yaw: 0 });
    expect(low.role).toBe("chime");
    expect(low.midi).toBe(40);
    expect(high.s.y).toBeGreaterThan(low.s.y);
    // Different pitch classes get different colours.
    expect(low.color).not.toBe(high.color);
  });

  it("gives a kick something heavier than a snare", () => {
    const look = resolveLook({ a: "satisfying-physics", b: "satisfying-physics", mix: 0 });
    const kick = targetFor({ id: "k", p: v3(0, 0, 0), kind: "kick", strength: 1, radius: 0.5, look, r: rng(2), yaw: 0 });
    const snare = targetFor({ id: "s", p: v3(0, 0, 0), kind: "snare", strength: 1, radius: 0.5, look, r: rng(2), yaw: 0 });
    expect(kick.s.y).toBeGreaterThan(snare.s.y);
  });

  it("bounds a path with padding", () => {
    const b = boundsOf([v3(-2, 0, -2), v3(4, 6, 3)], 1);
    expect(b.min.x).toBeCloseTo(-3);
    expect(b.max.y).toBeCloseTo(7);
    expect(b.span).toBeGreaterThan(6);
  });
});

// ---------------------------------------------------------------------------
// the whole film
// ---------------------------------------------------------------------------

describe("building a film", () => {
  const a = fakeAnalysis();
  const brief = { ...defaultBrief(a, 101), style: { a: "chrome-world" as const, b: "neon-geometry" as const, mix: 0.3 } };

  it("makes one scene per measured section, covering the whole song", () => {
    const film = buildFilm(a, brief);
    expect(film.scenes).toHaveLength(a.sections.length);
    expect(film.scenes[0].startSec).toBe(0);
    expect(film.scenes[film.scenes.length - 1].endSec).toBe(a.durationSec);
    for (let i = 1; i < film.scenes.length; i += 1) {
      expect(film.scenes[i].startSec).toBe(film.scenes[i - 1].endSec);
    }
  });

  it("is deterministic — the same brief gives the same film", () => {
    expect(JSON.stringify(buildFilm(a, brief))).toBe(JSON.stringify(buildFilm(a, brief)));
  });

  it("gives a different arrangement for a different seed, and the same shape", () => {
    const one = buildFilm(a, brief);
    const two = buildFilm(a, { ...brief, seed: 999 });
    expect(JSON.stringify(one)).not.toBe(JSON.stringify(two));
    expect(two.scenes).toHaveLength(one.scenes.length);
  });

  it("solves every impact to land exactly on its event", () => {
    const film = buildFilm(a, brief);
    const report = measureAccuracy(film, a, 30);
    expect(report.impacts).toBeGreaterThan(20);
    expect(report.worstPositionError).toBeLessThan(1e-6);
    expect(report.withinFrame).toBe(1);
    expect(report.worstTimingErrorMs).toBeLessThan(1);
  });

  it("puts the ball somewhere at every instant of the film", () => {
    const film = buildFilm(a, brief);
    for (let t = 0; t < a.durationSec; t += 0.37) {
      const scene = film.scenes.find((s) => t >= s.startSec && t < s.endSec);
      expect(scene).toBeTruthy();
      const hero = scene!.flights.find((f) => f.actorId.endsWith("-hero"))!;
      const p = flightAt(hero.arcs, t);
      expect(Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z)).toBe(true);
    }
  });

  it("evolves the environment instead of reusing one staircase", () => {
    const film = buildFilm(a, brief);
    expect(new Set(film.scenes.map((s) => s.world)).size).toBeGreaterThan(1);
  });

  it("plans a camera that moves and never leaves a gap", () => {
    const film = buildFilm(a, brief);
    expect(film.camera.length).toBeGreaterThan(2);
    expect(new Set(film.camera.map((c) => c.kind)).size).toBeGreaterThan(1);
    for (let i = 1; i < film.camera.length; i += 1) {
      expect(film.camera[i].atSec).toBeLessThanOrEqual(film.camera[i - 1].endSec + 1e-6);
    }
  });

  it("ties every impact effect to a real impact", () => {
    const film = buildFilm(a, brief);
    const impacts = impactsOf(film);
    const structural = new Set(["section", "chord", "build", "silence", "drop"]);
    for (const cue of film.effects) {
      if (structural.has(cue.lane)) continue;
      expect(impacts.some((i) => Math.abs(i.atSec - cue.atSec) < 0.03)).toBe(true);
    }
  });

  it("ends where it began when the loop is asked for", () => {
    const film = buildFilm(a, { ...brief, loopPerfect: true });
    const first = film.scenes[0].flights.find((f) => f.actorId.endsWith("-hero"))!;
    const last = film.scenes[film.scenes.length - 1].flights.find((f) => f.actorId.endsWith("-hero"))!;
    const open = first.arcs[0].p0;
    const close = last.arcs[last.arcs.length - 1].p1;
    expect(Math.hypot(open.x - close.x, open.y - close.y, open.z - close.z)).toBeLessThan(1e-6);
  });

  it("holds the owner's named colours through the build", () => {
    const film = buildFilm(a, { ...brief, tint: { accent: "#e8c37a", accent2: "#9d7bff" } });
    expect(film.scenes[0].palette.accent).toBe("#e8c37a");
    expect(film.tint?.accent2).toBe("#9d7bff");
  });

  it("sizes every aspect to even pixels", () => {
    expect(sizeFor({ aspect: "16:9" }, 1080)).toEqual({ width: 1920, height: 1080 });
    expect(sizeFor({ aspect: "9:16" }, 1080)).toEqual({ width: 1080, height: 1920 });
    expect(sizeFor({ aspect: "1:1" }, 720)).toEqual({ width: 720, height: 720 });
    const c = sizeFor({ aspect: "custom", custom: { w: 21, h: 9 } }, 720);
    expect(c.width % 2).toBe(0);
    expect(c.height).toBe(720);
  });

  it("scores itself and says why when something fails", () => {
    const film = buildFilm(a, brief);
    const q = checkFilm(film, a, 30);
    expect(q.score).toBeGreaterThan(70);
    expect(q.line).toContain("within one frame");
    for (const c of q.checks) expect(typeof c.found).toBe("string");
    expect(continuity(film).worst).toBeGreaterThanOrEqual(0);
  });
});

// ---------------------------------------------------------------------------
// patching — the owner's "modify, don't regenerate"
// ---------------------------------------------------------------------------

describe("patching a film", () => {
  const a = fakeAnalysis();
  const brief = defaultBrief(a, 77);
  const film = buildFilm(a, brief);

  it("recovers the brief that made it", () => {
    const back = briefOf(film);
    expect(back.seed).toBe(film.seed);
    expect(back.style).toEqual(film.style);
    expect(back.scenes).toHaveLength(film.scenes.length);
  });

  it("changes lighting without touching one piece of geometry", () => {
    const out = patchFilm(film, a, { ambient: { sectionId: "sec-3", bloom: 1.4 } });
    expect(out.scope).toBe("lighting");
    expect(out.film.scenes[2].ambient.bloom).toBe(1.4);
    for (let i = 0; i < film.scenes.length; i += 1) {
      expect(JSON.stringify(out.film.scenes[i].structures)).toBe(JSON.stringify(film.scenes[i].structures));
      expect(JSON.stringify(out.film.scenes[i].flights)).toBe(JSON.stringify(film.scenes[i].flights));
    }
  });

  it("rebuilds only the named scene and leaves the others byte-identical", () => {
    const out = patchFilm(film, a, { scenes: [{ sectionId: "sec-3", world: "city" }] });
    expect(out.scope).toBe("scenes");
    expect(out.film.scenes[2].world).toBe("city");
    for (const i of [0, 1, 3]) {
      expect(JSON.stringify(out.film.scenes[i])).toBe(JSON.stringify(film.scenes[i]));
    }
    expect(out.changed.join(" ")).toContain("chorus");
  });

  it("re-plans only the camera when only the camera changed", () => {
    const out = patchFilm(film, a, { camera: { shotSec: 7 } });
    expect(out.scope).toBe("camera");
    expect(JSON.stringify(out.film.scenes)).toBe(JSON.stringify(film.scenes));
    expect(out.film.camera.length).toBeLessThan(film.camera.length);
  });

  it("rebuilds everything when the look changes, and says so", () => {
    const out = patchFilm(film, a, { style: { a: "explosive-energy", mix: 0.5 } });
    expect(out.scope).toBe("all");
    expect(out.film.style.a).toBe("explosive-energy");
    // The blend's other side is preserved rather than reset.
    expect(out.film.style.b).toBe(film.style.b);
    expect(out.changed.join(" ")).toContain("the look");
  });

  it("does nothing, loudly, for an empty patch", () => {
    const out = patchFilm(film, a, {});
    expect(out.scope).toBe("none");
    expect(out.changed).toEqual([]);
    expect(out.film).toBe(film);
  });

  it("keeps the impacts exact after any patch", () => {
    for (const patch of [
      { dials: { impactsPerBar: 4 } },
      { style: { a: "liquid-dreams" as const, mix: 0.8 } },
      { scenes: [{ sectionId: "sec-2", path: "zigzag" as const }] },
      { seed: 4242 },
      { aspect: "9:16" as const },
    ]) {
      const out = patchFilm(film, a, patch);
      const report = measureAccuracy(out.film, a, 30);
      expect(report.withinFrame).toBe(1);
      expect(report.worstPositionError).toBeLessThan(1e-6);
    }
  });
});

// ---------------------------------------------------------------------------
// the director
// ---------------------------------------------------------------------------

describe("reading a director answer", () => {
  const a = fakeAnalysis();
  const film = buildFilm(a, defaultBrief(a, 5));

  it("finds the JSON in a fenced, chatty reply", () => {
    const out = extractJson('Sure!\n```json\n{"reply":"done","patch":{"seed":7}}\n```\nhope that helps');
    expect(out).toEqual({ reply: "done", patch: { seed: 7 } });
  });

  it("survives a brace inside a string", () => {
    expect(extractJson('{"reply":"the { character","patch":{}}')).toEqual({ reply: "the { character", patch: {} });
  });

  it("returns null rather than throwing on rubbish", () => {
    expect(extractJson("no json here")).toBeNull();
    expect(extractJson("{broken")).toBeNull();
    expect(parseAnswer("nope", film)).toBeNull();
  });

  it("coerces every number into range", () => {
    const out = parseAnswer('{"reply":"ok","patch":{"dials":{"impactsPerBar":99,"gravity":-5,"effectPower":2}}}', film)!;
    expect(out.patch.dials!.impactsPerBar).toBe(5);
    expect(out.patch.dials!.gravity).toBe(6);
    expect(out.patch.dials!.effectPower).toBe(1);
  });

  it("drops invented names and reports them instead of building them", () => {
    const out = parseAnswer('{"reply":"ok","patch":{"style":{"a":"vaporwave-dream"},"scenes":[{"sectionId":"sec-99","world":"atlantis"}]}}', film)!;
    expect(out.patch.style).toBeUndefined();
    expect(out.patch.scenes).toBeUndefined();
    expect(out.ignored.join(" ")).toContain("vaporwave-dream");
    expect(out.ignored.join(" ")).toContain("sec-99");
  });

  it("accepts a real scene change", () => {
    const out = parseAnswer('{"reply":"ok","patch":{"scenes":[{"sectionId":"sec-3","world":"city","path":"zigzag","impactsPerBar":3.2}]}}', film)!;
    expect(out.patch.scenes).toHaveLength(1);
    expect(out.patch.scenes![0].world).toBe("city");
    expect(out.patch.scenes![0].path).toBe("zigzag");
  });

  it("takes colours only as real hex", () => {
    const out = parseAnswer('{"reply":"ok","patch":{"tint":{"accent":"#e8c37a","hero":"goldish","haze":"#9D7BFF"}}}', film)!;
    expect(out.patch.tint).toEqual({ accent: "#e8c37a", haze: "#9d7bff" });
  });

  it("tells the model the closed vocabulary", () => {
    expect(SYSTEM).toContain("neon-geometry");
    expect(SYSTEM).toContain("spiral-tower");
    expect(SYSTEM).toContain("descending-spiral");
    expect(SYSTEM).toContain("impactsPerBar");
  });
});

describe("the offline director", () => {
  const a = fakeAnalysis();
  const film = buildFilm(a, defaultBrief(a, 5));
  const ask = (said: string) => offlinePatch(said, film, a);

  it("reads the owner's first example as ONE instruction about the whole film", () => {
    // Found live: "bass drop" matched the section called drop, so a sentence
    // about the whole film only changed two scenes, and the staircase was
    // dropped on the floor entirely.
    const out = ask("Make it a gold ball bouncing down an enormous staircase in a futuristic city, and make the environment explode on the bass drop");
    const scenes = out.patch.scenes ?? [];
    expect(scenes.length).toBe(film.scenes.length);
    for (const d of scenes) {
      expect(d.path).toBe("staircase");
      expect(d.world).toBe("city");
    }
    expect(out.patch.tint?.accent).toBe("#e8c37a");
    // "explode" has to do something measurable, not just read well.
    expect(out.patch.effects?.power ?? 0).toBeGreaterThan(film.dials.effectPower);
    expect(out.reply).toContain("staircase");
  });

  it("still scopes a change to one section when the owner names one", () => {
    const out = ask("give the chorus more going on");
    const ids = new Set((out.patch.scenes ?? []).map((d) => d.sectionId));
    const chorus = film.scenes.filter((x) => x.label === "chorus").map((x) => x.id);
    expect(chorus.length).toBeGreaterThan(0);
    expect([...ids].sort()).toEqual(chorus.sort());
  });

  it("handles every phrasing in the owner's own list", () => {
    // Every nudge is RELATIVE to what the film was actually built with, so
    // these compare against the film's own dials rather than a fixed number.
    expect(ask("Make the ball bounce harder").patch.dials?.arcAspect).toBeLessThan(film.dials.arcAspect);
    expect(ask("Add more objects").patch.dials?.extraActors).toBeGreaterThan(film.dials.extraActors);
    expect(ask("Change the environment to a futuristic city").patch.scenes?.[0].world).toBe("city");
    expect(ask("Make the light flashes stronger").patch.effects?.power).toBeGreaterThan(film.dials.effectPower);
    expect(ask("Make the camera more cinematic").patch.camera?.shotSec).toBeGreaterThan(film.dials.shotSec);
    expect(ask("Add more interesting things during the chorus").patch.scenes?.length).toBeGreaterThan(0);
    expect(ask("Make the animation more satisfying").patch.style?.a).toBe("satisfying-physics");
    expect(ask("Make the transitions smoother").patch.camera?.shotSec).toBeGreaterThan(film.dials.shotSec);
    const different = ask("Give me a completely different visual concept");
    expect(different.patch.seed).toBeDefined();
    expect(different.patch.style).toBeDefined();
  });

  it("reads colours out of a sentence", () => {
    const out = ask("Make the environment dark with gold and purple lighting");
    expect(out.patch.tint?.accent).toBe("#e8c37a");
    expect(out.patch.tint?.accent2).toBe("#9d7bff");
    expect(out.patch.tint?.void).toBe("#05060b");
  });

  it("knows less from more", () => {
    const fewer = ask("fewer balls please").patch.dials?.extraActors ?? -1;
    const more = ask("more balls please").patch.dials?.extraActors ?? -1;
    expect(fewer).toBeGreaterThanOrEqual(0);
    expect(fewer).toBeLessThan(more);
  });

  it("goes vertical for a reel", () => {
    expect(ask("make it vertical for tiktok").patch.aspect).toBe("9:16");
  });

  it("says plainly that no brain answered, and never pretends", () => {
    const out = ask("make the ball bounce harder");
    expect(out.reply.toLowerCase()).toContain("no brain");
    expect(out.reply).not.toContain("{");
  });

  it("offers a way forward when it understood nothing", () => {
    const out = ask("asdfgh");
    expect(out.patch).toEqual({});
    expect(out.reply).toContain("Try naming");
  });

  it("produces a patch that really applies and keeps sync exact", () => {
    for (const said of ["make the ball bounce harder", "add more objects", "futuristic city", "stronger flashes", "slower and dreamier"]) {
      const out = patchFilm(film, a, ask(said).patch);
      expect(measureAccuracy(out.film, a, 30).withinFrame).toBe(1);
    }
  });
});

// ---------------------------------------------------------------------------
// the rigid bodies
// ---------------------------------------------------------------------------

describe("the physics for the loose objects", () => {
  const a = fakeAnalysis();
  const film = buildFilm(a, { ...defaultBrief(a, 13), style: { a: "satisfying-physics", b: "explosive-energy", mix: 0.3 } });
  const scene = film.scenes.find((s) => s.bodies.length) ?? film.scenes[0];

  it("gives the loose geometry impulses tied to real impacts", () => {
    expect(scene.bodies.length).toBeGreaterThan(0);
    for (const b of scene.bodies) {
      expect(b.impulses.length).toBeGreaterThan(0);
      for (const im of b.impulses) {
        expect(a.events.some((e) => Math.abs(e.atSec - im.atSec) < 0.06)).toBe(true);
      }
    }
  });

  it("gives the same state for the same time, however you got there", () => {
    const forward = new SceneSim(scene, film.gravity);
    const seeked = new SceneSim(scene, film.gravity);
    const at = scene.startSec + (scene.endSec - scene.startSec) * 0.6;
    // Walk there one step at a time…
    for (let t = scene.startSec; t <= at; t += 0.1) forward.stateAt(t);
    const a1 = forward.stateAt(at).map((s) => [s.p.x, s.p.y, s.p.z]);
    // …or jump straight there, then rewind and come back.
    seeked.stateAt(at);
    seeked.stateAt(scene.startSec);
    const a2 = seeked.stateAt(at).map((s) => [s.p.x, s.p.y, s.p.z]);
    for (let i = 0; i < a1.length; i += 1) {
      for (let k = 0; k < 3; k += 1) expect(a1[i][k]).toBeCloseTo(a2[i][k], 6);
    }
  });

  it("never lets a body fall through the floor", () => {
    const sim = new SceneSim(scene, film.gravity);
    const low = Math.min(...scene.structures.filter((s) => s.role === "debris").map((s) => s.p.y - s.s.y)) - 2;
    for (let t = scene.startSec; t < scene.endSec; t += 0.25) {
      for (const s of sim.stateAt(t)) expect(s.p.y).toBeGreaterThan(low);
    }
  });
});

// ---------------------------------------------------------------------------
// the whole thing, on each genre of the bench
// ---------------------------------------------------------------------------

describe("the genre bench", () => {
  it("behaves differently per genre and stays exactly in sync on all of them", () => {
    const base = fakeAnalysis();
    const results = BENCH_GENRES.map((b) => {
      const a = { ...base, genre: b.id };
      const film = buildFilm(a, defaultBrief(a, 31));
      const q = checkFilm(film, a, 30);
      const hero = impactsOf(film).filter((i) => i.actorId.endsWith("-hero")).length;
      return { id: b.id, hero, shots: film.camera.length, sync: q.accuracy.withinFrame, score: q.score };
    });
    for (const r of results) {
      expect(r.sync).toBe(1);
      expect(r.score).toBeGreaterThan(60);
    }
    const ambient = results.find((r) => r.id === "ambient")!;
    const edm = results.find((r) => r.id === "edm")!;
    // The whole point: ambient must not look like EDM.
    expect(ambient.hero).toBeLessThan(edm.hero);
    expect(ambient.shots).toBeLessThan(edm.shots);
  });
});

// ---------------------------------------------------------------------------
// The genre bench — the brief's own acceptance test, run on eight songs
// ---------------------------------------------------------------------------

describe("the genre bench", () => {
  const report = runBench();

  it("passes its own bar on every genre", () => {
    expect(report.passed).toBe(true);
  });

  it("prints real numbers for every genre", () => {
    // Printed so the numbers in any report about this app are measured, not
    // claimed. Run `npx vitest run src/lib/motion-lab` to see them.
    for (const line of report.lines) console.log(line);
    expect(report.rows).toHaveLength(8);
  });

  it("lands every impact on its music event", () => {
    expect(report.withinFrame).toBeGreaterThanOrEqual(0.98);
    for (const row of report.rows) {
      expect(row.quality.accuracy.impacts).toBeGreaterThan(10);
      expect(row.quality.accuracy.worstTimingErrorMs).toBeLessThan(1000 / 30 / 2 + 1);
    }
  });

  it("does not make a slow R&B song look like an EDM track", () => {
    const rnb = report.rows.find((r) => r.id === "rnb")!;
    const edm = report.rows.find((r) => r.id === "edm")!;
    const perBar = (row: typeof rnb) =>
      row.film.scenes.flatMap((s) => s.flights.flatMap((f) => f.arcs.filter((x) => x.hit))).length /
      Math.max(1, row.film.scenes.reduce((n, s) => n + Math.max(1, Math.round((s.endSec - s.startSec) / 2)), 0));
    const shot = (row: typeof rnb) => row.film.camera.reduce((n, c) => n + (c.endSec - c.atSec), 0) / Math.max(1, row.film.camera.length);
    expect(perBar(rnb)).toBeLessThan(perBar(edm));
    expect(shot(rnb)).toBeGreaterThan(shot(edm));
    expect(report.separation).toBeGreaterThan(0.35);
  });

  it("meets every genre's own checks", () => {
    const failed = report.rows.flatMap((r) => r.genreChecks.filter((c) => !c.pass).map((c) => `${r.label}: ${c.what} — ${c.found}`));
    expect(failed).toEqual([]);
  });

  it("reads each test song back as the genre it was written as", () => {
    expect(report.rows.filter((r) => !r.genreMatched).map((r) => `${r.label} → ${r.read}`)).toEqual([]);
  });
});
