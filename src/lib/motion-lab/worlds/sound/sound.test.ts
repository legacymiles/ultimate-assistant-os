import { describe, expect, it } from "vitest";
import { benchSong } from "../../bench";
import { buildWorldFilm } from "../film";
import { drawConcept, type Concept } from "../grammar";
import { CASTS, isMaterial, landingMaterial, materialFor, MATERIALS, SOUND_WORLDS } from "./material";
import { asmrLayer } from "./export";
import { mixDry, mixTracks, type Stereo } from "./mix";
import { guestHit, planHits, type PlannedHit } from "./plan";
import { cleanMix, DEFAULT_MIX } from "./prefs";
import { foldMidi, HitCache, panGains, REGISTER, renderHit, roomImpulse, softClip, softClipCurve, SHAPER_PRE } from "./synth";
import { AsmrTransport, HitScheduler, LOOKAHEAD, type HitSink, type Voice } from "./transport";

const SR = 48000;

function filmOf(over: Partial<Concept> = {}, seed = 7) {
  const a = benchSong("edm", seed);
  const c = { ...drawConcept(a, { seed }), ...over };
  return buildWorldFilm(a, c);
}

describe("the sound of a contact — material per cast × world", () => {
  it("gives every cast on every world (marble machine included) a real material", () => {
    for (const cast of CASTS) for (const world of SOUND_WORLDS) expect(isMaterial(materialFor(cast, world))).toBe(true);
  });

  it("sounds like the owner's examples", () => {
    expect(materialFor("raindrop", "clouds")).toBe("water");
    expect(materialFor("fireball", "puddles")).toBe("fire");
    expect(materialFor("person", "keyboard")).toBe("felt");
    expect(materialFor("marble", "marble-machine")).toBe("glass");
    expect(materialFor("comet", "score")).toBe("bell");
    expect(materialFor("person", "blocks")).toBe("wood");
    expect(materialFor("person", "clouds")).toBe("jelly");
    expect(materialFor("comet", "marble-machine")).toBe("metal");
  });

  it("falls back to glass for anything new, and a landing's own material wins", () => {
    expect(materialFor("ufo", "moon")).toBe("glass");
    expect(landingMaterial({ world: "clouds", material: "metal" }, "raindrop")).toBe("metal");
    expect(landingMaterial({ world: "clouds", material: "nonsense" }, "raindrop")).toBe("water");
    expect(landingMaterial({ world: "clouds" }, "raindrop")).toBe("water");
  });

  it("uses all eight materials somewhere in the table", () => {
    const used = new Set<string>();
    for (const cast of CASTS) for (const world of SOUND_WORLDS) used.add(materialFor(cast, world));
    expect([...used].sort()).toEqual([...MATERIALS].sort());
  });
});

describe("the synth — physically modelled, deterministic", () => {
  it("renders every material: short attack, ringing, never clipping", () => {
    for (const material of MATERIALS) {
      const midi = foldMidi(64, material);
      const buf = renderHit({ material, midi, bright: 1, variant: 0 }, SR);
      let peak = 0;
      let peakAt = 0;
      for (let i = 0; i < buf.length; i += 1) if (Math.abs(buf[i]) > peak) { peak = Math.abs(buf[i]); peakAt = i; }
      expect(peak).toBeGreaterThan(0.3);
      expect(peak).toBeLessThanOrEqual(0.56);
      expect(peakAt / SR).toBeLessThan(0.06); // a crisp contact, not a swell
      expect(Math.abs(buf[0])).toBeLessThan(0.02); // no click at the start
      expect(Math.abs(buf[buf.length - 1])).toBeLessThan(1e-3); // nor at the end
      expect(buf.every((x) => Number.isFinite(x))).toBe(true);
    }
  });

  it("keeps the note's pitch class when folding into a material's register", () => {
    for (const material of MATERIALS) {
      for (let m = 24; m < 110; m += 7) {
        const f = foldMidi(m, material);
        expect(((f - m) % 12 + 12) % 12).toBe(0);
        expect(f).toBeGreaterThanOrEqual(REGISTER[material][0]);
        expect(f).toBeLessThanOrEqual(REGISTER[material][1]);
      }
    }
  });

  it("is pitched: a glass hit's strongest frequency is its note", () => {
    const midi = 76; // E5, 659 Hz
    const buf = renderHit({ material: "glass", midi, bright: 0.35, variant: 1 }, SR);
    const f0 = 440 * Math.pow(2, (midi - 69) / 12);
    // Goertzel power at the note vs a semitone either side, over 0.1–0.4 s.
    const power = (f: number) => {
      const w = (2 * Math.PI * f) / SR;
      const c = 2 * Math.cos(w);
      let s1 = 0, s2 = 0;
      for (let i = Math.round(0.1 * SR); i < Math.round(0.4 * SR); i += 1) {
        const s0 = buf[i] + c * s1 - s2;
        s2 = s1;
        s1 = s0;
      }
      return s1 * s1 + s2 * s2 - c * s1 * s2;
    };
    const on = power(f0);
    expect(on).toBeGreaterThan(power(f0 * Math.pow(2, 1 / 12)) * 20);
    expect(on).toBeGreaterThan(power(f0 / Math.pow(2, 1 / 12)) * 20);
  });

  it("renders the same samples for the same spec, and caches them", () => {
    const s = { material: "water" as const, midi: 79, bright: 0.65, variant: 2 };
    expect(renderHit(s, SR)).toEqual(renderHit(s, SR));
    const cache = new HitCache(SR);
    const a = cache.get(s);
    expect(cache.get(s)).toBe(a);
    expect(cache.size).toBe(1);
  });

  it("a glass ring costs well under a millisecond per 10 ms of sound", () => {
    const t0 = performance.now();
    for (let v = 0; v < 6; v += 1) renderHit({ material: "glass", midi: 70 + v, bright: 1, variant: v % 3 }, SR);
    const per = (performance.now() - t0) / 6;
    expect(per).toBeLessThan(25); // a 2.4 s ring; generous for a loaded CI box
  });

  it("has a soft clipper that is transparent below the knee and never exceeds 1", () => {
    expect(softClip(0.5)).toBe(0.5);
    expect(softClip(-0.85)).toBe(-0.85);
    for (const x of [1, 1.5, 3, 10, -4]) expect(Math.abs(softClip(x))).toBeLessThanOrEqual(1);
    expect(softClip(1.2)).toBeGreaterThan(softClip(1.0));
    // The live WaveShaper reads the same function through SHAPER_PRE.
    const curve = softClipCurve(4097);
    const at = (x: number) => curve[Math.round(((x * SHAPER_PRE + 1) / 2) * (curve.length - 1))];
    for (const x of [0.3, 0.95, 1.4, -1.7]) expect(at(x)).toBeCloseTo(softClip(x), 2);
  });

  it("builds a seeded, energy-normalised stereo room", () => {
    const [l, r] = roomImpulse(SR);
    expect(roomImpulse(SR)[0]).toEqual(l);
    let el = 0, er = 0, diff = 0;
    for (let i = 0; i < l.length; i += 1) {
      el += l[i] * l[i];
      er += r[i] * r[i];
      diff += Math.abs(l[i] - r[i]);
    }
    expect(el).toBeCloseTo(1, 3);
    expect(er).toBeCloseTo(1, 3);
    expect(diff).toBeGreaterThan(1); // decorrelated — it is a space, not mono
  });

  it("pans with the equal-power law", () => {
    const [l, r] = panGains(0);
    expect(l).toBeCloseTo(Math.SQRT1_2, 6);
    expect(r).toBeCloseTo(Math.SQRT1_2, 6);
    expect(panGains(-1)[1]).toBeCloseTo(0, 6);
    expect(panGains(1)[0]).toBeCloseTo(0, 6);
  });
});

describe("planning — once per film, deterministic", () => {
  it("makes one hit per landing, at exactly the landing's time", () => {
    const f = filmOf();
    const hits = planHits(f);
    expect(hits.length).toBe(f.landings.length);
    const byId = new Map(f.landings.map((l) => [l.id, l]));
    for (const h of hits) expect(h.atSec).toBe(byId.get(h.id)!.atSec);
    for (let i = 1; i < hits.length; i += 1) expect(hits[i].atSec).toBeGreaterThanOrEqual(hits[i - 1].atSec);
  });

  it("gives the same parameters for the same film seed, different ones for another", () => {
    const a = planHits(filmOf({}, 11));
    const b = planHits(filmOf({}, 11));
    expect(a).toEqual(b);
    const c = planHits(filmOf({ seed: 999_999 }, 11));
    expect(c.map((h) => h.gain)).not.toEqual(a.map((h) => h.gain));
  });

  it("follows the material of each world (a turn changes the sound)", () => {
    const f = filmOf({ world: "clouds", cast: "raindrop", turn: "keyboard" }, 21);
    const hits = planHits(f);
    const byId = new Map(f.landings.map((l) => [l.id, l]));
    for (const h of hits) {
      const l = byId.get(h.id)!;
      expect(h.spec.material).toBe(landingMaterial(l as unknown as { world: string; material?: unknown }, "raindrop"));
    }
  });

  it("keeps gains and pans sane: loud enough to hear, never a spike", () => {
    const hits = planHits(filmOf({ count: 5 }, 3));
    for (const h of hits) {
      expect(h.gain).toBeGreaterThan(0.05);
      expect(h.gain).toBeLessThanOrEqual(1.1);
      expect(Math.abs(h.pan)).toBeLessThanOrEqual(0.7);
    }
  });

  it("precomputes a whole film fast", () => {
    const f = filmOf({ count: 5 }, 5);
    const t0 = performance.now();
    planHits(f);
    expect(performance.now() - t0).toBeLessThan(50);
  });
});

// A fake audio thread: a clock we move by hand, a log of what would be heard.
class FakeSink implements HitSink {
  plays: { id: string; when: number; cancelled: boolean }[] = [];
  play(hit: PlannedHit, when: number): Voice {
    const rec = { id: hit.id, when, cancelled: false };
    this.plays.push(rec);
    return { when, end: when + 2, stop: (fade) => { if (!fade) rec.cancelled = true; } };
  }
  /** What a listener actually hears: scheduled and not cancelled before it started. */
  heard() {
    return this.plays.filter((p) => !p.cancelled).map((p) => p.id);
  }
}

describe("the scheduler — on the song's clock, never twice", () => {
  const hits: PlannedHit[] = Array.from({ length: 40 }, (_, i) => ({
    id: `h${i}`,
    atSec: 0.5 + i * 0.25,
    spec: { material: "glass", midi: 72, bright: 1, variant: 0 },
    gain: 0.5,
    pan: 0,
  }));

  it("HitScheduler only moves forward", () => {
    const s = new HitScheduler(hits.map((h) => h.atSec));
    s.reset(1);
    expect(s.take(1.6)).toEqual([2, 3, 4]);
    expect(s.take(1.6)).toEqual([]);
    expect(s.take(1.8)).toEqual([5]);
  });

  it("schedules each contact at startedAt + (atSec − offset) / speed", () => {
    let now = 10;
    const sink = new FakeSink();
    const tr = new AsmrTransport(sink, () => now);
    tr.setHits(hits);
    tr.start(2, 10.03, 1);
    for (; now < 13; now += 0.016) tr.tick();
    for (const p of sink.plays) {
      const h = hits.find((x) => x.id === p.id)!;
      expect(p.when).toBeCloseTo(10.03 + (h.atSec - 2), 9);
    }
    // And at double speed, half the gap.
    const sink2 = new FakeSink();
    now = 0;
    const tr2 = new AsmrTransport(sink2, () => now);
    tr2.setHits(hits);
    tr2.start(1, 0, 2);
    for (; now < 2; now += 0.016) tr2.tick();
    for (const p of sink2.plays) {
      const h = hits.find((x) => x.id === p.id)!;
      expect(p.when).toBeCloseTo((h.atSec - 1) / 2, 9);
    }
  });

  it("never lets a landing be heard twice across pause, resume and seeks", () => {
    let now = 0;
    const sink = new FakeSink();
    const tr = new AsmrTransport(sink, () => now);
    tr.setHits(hits);
    const run = (from: number, ctxSec: number, speed = 1) => {
      tr.start(from, now, speed);
      const until = now + ctxSec;
      for (; now < until; now += 0.016) tr.tick();
      const t = tr.filmNow();
      tr.stop();
      return t;
    };
    // play 0 → ~3 s, pause, resume where it stopped, play on to the end
    let t = run(0, 3);
    now += 5; // paused a while
    t = run(t, 2.5);
    t = run(t, 1, 0.5); // a speed change mid-song is a new run from here
    run(t, 20);
    const heard = sink.heard();
    expect(new Set(heard).size).toBe(heard.length);
    // and every landing was heard exactly once — none lost at a pause
    expect(heard.length).toBe(hits.length);
    // lookahead is real: something was scheduled ahead and then cancelled at a pause
    expect(sink.plays.some((p) => p.cancelled)).toBe(true);
  });

  it("a seek back replays from the new place — once", () => {
    let now = 0;
    const sink = new FakeSink();
    const tr = new AsmrTransport(sink, () => now);
    tr.setHits(hits);
    tr.start(0, 0, 1);
    for (; now < 2; now += 0.016) tr.tick();
    tr.start(1, now, 1); // seek back to 1 s while playing
    const seekAt = now;
    for (; now < seekAt + 1; now += 0.016) tr.tick();
    const after = sink.plays.filter((p) => p.when >= seekAt && !p.cancelled).map((p) => p.id);
    expect(new Set(after).size).toBe(after.length);
    expect(after[0]).toBe("h2"); // 1.0 s
  });

  it("schedules only within the lookahead", () => {
    let now = 0;
    const sink = new FakeSink();
    const tr = new AsmrTransport(sink, () => now);
    tr.setHits(hits);
    tr.start(0, 0, 1);
    for (const p of sink.plays) expect(p.when).toBeLessThan(LOOKAHEAD + 1e-9);
  });

  it("schedules a tapped guest on the run's clock", () => {
    let now = 4;
    const sink = new FakeSink();
    const tr = new AsmrTransport(sink, () => now);
    tr.setHits(hits);
    tr.start(3, 4, 1);
    expect(tr.guest(guestHit({ atSec: 3.75, midi: 74, material: "glass" }, 0))).toBe(true);
    expect(sink.plays.find((p) => p.id === "guest-0")!.when).toBeCloseTo(4.75, 9);
    tr.stop();
    expect(tr.guest(guestHit({ atSec: 5, midi: 74, material: "glass" }, 1))).toBe(false);
  });

  it("costs well under a millisecond per frame", () => {
    const big: PlannedHit[] = Array.from({ length: 5000 }, (_, i) => ({ ...hits[0], id: `b${i}`, atSec: i * 0.05 }));
    let now = 0;
    const tr = new AsmrTransport({ play: (_h, when) => ({ when, end: when + 1, stop: () => {} }) }, () => now);
    tr.setHits(big);
    tr.start(0, 0, 1);
    const t0 = performance.now();
    let frames = 0;
    for (; now < 120; now += 1 / 60) {
      tr.tick();
      frames += 1;
    }
    expect((performance.now() - t0) / frames).toBeLessThan(1);
  });
});

describe("the mix — sync proof, and the song is never re-timed", () => {
  const three: PlannedHit[] = [
    { id: "a", atSec: 0.25, spec: { material: "glass", midi: 76, bright: 1, variant: 0 }, gain: 0.8, pan: -0.5 },
    // Spaced past each ring, so each onset is measured against silence.
    { id: "b", atSec: 2.9123, spec: { material: "water", midi: 79, bright: 1, variant: 1 }, gain: 0.8, pan: 0 },
    { id: "c", atSec: 3.6, spec: { material: "felt", midi: 60, bright: 1, variant: 2 }, gain: 0.8, pan: 0.5 },
  ];

  /** First sample in [from, to) above `thr` on either channel. */
  const onset = (st: Stereo, from: number, to: number, thr = 2e-3) => {
    for (let i = Math.max(0, from); i < Math.min(st[0].length, to); i += 1) if (Math.abs(st[0][i]) > thr || Math.abs(st[1][i]) > thr) return i;
    return -1;
  };

  it("puts energy at each contact's sample offset (±1 ms), silence before", async () => {
    const len = Math.round(6 * SR);
    const layer = await asmrLayer(three, SR, len); // in Node: dry (no OfflineAudioContext)
    for (const h of three) {
      const want = Math.round(h.atSec * SR);
      const got = onset(layer, want - Math.round(0.05 * SR), want + Math.round(0.05 * SR));
      expect(got).toBeGreaterThanOrEqual(0);
      expect(Math.abs(got - want) / SR).toBeLessThanOrEqual(0.001);
      // RMS just after the contact dwarfs the RMS just before it.
      const rms = (a: number, b: number) => {
        let e = 0;
        for (let i = a; i < b; i += 1) e += layer[0][i] ** 2 + layer[1][i] ** 2;
        return Math.sqrt(e / (b - a));
      };
      const ms = SR / 1000;
      expect(rms(want, want + 10 * ms)).toBeGreaterThan(rms(want - 12 * ms, want - 2 * ms) * 3 + 1e-4);
    }
    // Before the first contact: true silence.
    expect(onset(layer, 0, Math.round(0.24 * SR), 1e-6)).toBe(-1);
  });

  it("is the same buffer every time", async () => {
    const a = mixDry(three, new HitCache(SR), SR * 3);
    const b = mixDry(three, new HitCache(SR), SR * 3);
    expect(a[0]).toEqual(b[0]);
    expect(a[1]).toEqual(b[1]);
  });

  it("lays the layer over the song sample-for-sample", () => {
    const n = 4800;
    const song: Stereo = [new Float32Array(n), new Float32Array(n)];
    for (let i = 0; i < n; i += 1) {
      song[0][i] = Math.sin(i * 0.01) * 0.5;
      song[1][i] = Math.cos(i * 0.013) * 0.5;
    }
    const silent: Stereo = [new Float32Array(n), new Float32Array(n)];
    // Song only: the song's own samples, untouched.
    const only = mixTracks(song, silent, "song", 1);
    expect(only[0]).toEqual(song[0]);
    expect(only[1]).toEqual(song[1]);
    // Song + ASMR with a silent layer: the song, turned down, never shifted.
    const both = mixTracks(song, silent, "both", 1);
    for (let i = 0; i < n; i += 97) expect(both[0][i]).toBeCloseTo(song[0][i] * 0.8, 6);
    // ASMR only: no song at all.
    const asmrOnly = mixTracks(song, silent, "asmr", 1);
    expect(asmrOnly[0].every((x) => x === 0)).toBe(true);
    // A click in the layer lands at the same index in the mix.
    const click: Stereo = [new Float32Array(n), new Float32Array(n)];
    click[0][1234] = 0.3;
    const m = mixTracks(song, click, "both", 1);
    expect(m[0][1234] - song[0][1234] * 0.8).toBeCloseTo(0.3, 5);
    expect(m[0][1233]).toBeCloseTo(song[0][1233] * 0.8, 6);
  });

  it("never clips, however loud the layer is", () => {
    const n = 1000;
    const loud: Stereo = [new Float32Array(n).fill(3), new Float32Array(n).fill(-3)];
    const song: Stereo = [new Float32Array(n).fill(0.9), new Float32Array(n).fill(-0.9)];
    const m = mixTracks(song, loud, "both", 1.5);
    for (let i = 0; i < n; i += 1) expect(Math.abs(m[0][i])).toBeLessThanOrEqual(1);
  });

  it("renders a real film's ASMR layer with every landing audible", async () => {
    const f = filmOf({ world: "puddles", cast: "fireball", count: 3 }, 9);
    const hits = planHits(f).filter((h) => h.atSec < 6);
    const layer = await asmrLayer(hits, 16000, 16000 * 7);
    for (const h of hits.slice(0, 20)) {
      const want = Math.round(h.atSec * 16000);
      let e = 0;
      for (let i = want; i < want + 160; i += 1) e += Math.abs(layer[0][i]) + Math.abs(layer[1][i]);
      expect(e).toBeGreaterThan(0);
    }
  });
});

describe("mix prefs", () => {
  it("cleans anything stored to a valid pick", () => {
    expect(cleanMix(null)).toEqual(DEFAULT_MIX);
    expect(cleanMix({ mode: "asmr", level: 9 })).toEqual({ mode: "asmr", level: 1.5 });
    expect(cleanMix({ mode: "loud", level: "x" })).toEqual(DEFAULT_MIX);
  });
});
