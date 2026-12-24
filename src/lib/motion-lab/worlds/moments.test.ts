import { describe, expect, it } from "vitest";
import { benchSong } from "../bench";
import type { GenreId } from "../types";
import { bodyAt, buildWorldFilm, landingAccuracy, nextFreeLanding, railAt, type CastFlight } from "./film";
import { SIGNATURES, drawConcept, type Concept } from "./grammar";
import { MOMENT_KINDS, momentsKey, planMoments, timeScaleAt, warpAt } from "./moments";

const GENRES: GenreId[] = ["hip-hop", "rnb", "edm", "classical", "rock", "ambient", "orchestral", "instrumental"];
const MACHINE = SIGNATURES.find((s) => s.world === "marble-machine")!;

describe("the moments director — surprise, never off the note", () => {
  it("gives every film 5–9 moments, in every genre and every signature world", () => {
    for (const sig of SIGNATURES) {
      for (const g of GENRES) {
        const f = buildWorldFilm(benchSong(g, 7), { ...sig, seed: 31 });
        expect(f.moments.length).toBeGreaterThanOrEqual(5);
        expect(f.moments.length).toBeLessThanOrEqual(9);
        // Never two at once.
        for (let i = 1; i < f.moments.length; i += 1) expect(f.moments[i].startSec).toBeGreaterThanOrEqual(f.moments[i - 1].endSec);
      }
    }
  });

  it("keeps every landing 100% on its note with every moment in play (all 8 bench genres)", async () => {
    const { measureAccuracy } = await import("../accuracy");
    const { buildFilm } = await import("../film");
    const { defaultBrief } = await import("../choreograph");
    for (const g of GENRES) {
      for (const sig of SIGNATURES) {
        const a = benchSong(g, 21);
        const film = buildFilm(a, { ...defaultBrief(a, 3), world: { ...sig, seed: 4 } });
        const acc = measureAccuracy(film, a);
        expect(acc.impacts).toBe(film.world!.landings.length);
        expect(acc.withinFrame).toBe(1);
        expect(landingAccuracy(film.world!).onTheNote).toBe(1);
      }
    }
  });

  it("never plays the same sequence twice: three songs, three different orders", () => {
    const keys = new Set<string>();
    const used = new Set<string>();
    let prev: Concept | undefined;
    for (let i = 0; i < 3; i += 1) {
      const a = benchSong(GENRES[i * 2], 50 + i);
      const c = drawConcept({ ...a, name: `song-${i}` }, { used, previous: prev, seed: 900 + i });
      const f = buildWorldFilm(a, c);
      keys.add(momentsKey(f.moments));
      prev = c;
    }
    expect(keys.size).toBe(3);
    // And the same song with another concept seed reshuffles.
    const a = benchSong("edm", 3);
    const k1 = momentsKey(buildWorldFilm(a, { ...MACHINE, seed: 1 }).moments);
    const k2 = momentsKey(buildWorldFilm(a, { ...MACHINE, seed: 2 }).moments);
    const k3 = momentsKey(buildWorldFilm(a, { ...MACHINE, seed: 3 }).moments);
    expect(new Set([k1, k2, k3]).size).toBeGreaterThan(1);
  });

  it("uses the whole grammar across a run of films", () => {
    const seen = new Set<string>();
    for (const g of GENRES) for (let s = 0; s < 3; s += 1) for (const m of buildWorldFilm(benchSong(g, 3 + s), { ...SIGNATURES[s % SIGNATURES.length], seed: 10 + s }).moments) seen.add(m.kind);
    for (const k of MOMENT_KINDS) expect(seen.has(k)).toBe(true);
  });

  it("slow motion bends only the picture's clock, only where no landing falls, and is exact at both ends", () => {
    for (const g of GENRES) {
      const f = buildWorldFilm(benchSong(g, 13), { ...SIGNATURES[1], seed: 8 });
      for (const l of f.landings) expect(warpAt(f.moments, l.atSec)).toBe(l.atSec);
      for (const m of f.moments) {
        if (m.warpFrom === undefined || m.warpTo === undefined) continue;
        expect(f.landings.some((l) => l.atSec > m.warpFrom! && l.atSec < m.warpTo!)).toBe(false);
        let last = -Infinity;
        for (let t = m.warpFrom; t <= m.warpTo; t += 0.01) {
          const w = warpAt(f.moments, t);
          expect(w).toBeGreaterThanOrEqual(last);
          last = w;
        }
        // Really slow in the middle.
        expect(timeScaleAt(f.moments, (m.warpFrom + m.warpTo) / 2)).toBeLessThan(0.5);
      }
    }
  });

  it("a split multiplies the bodies at the drop, and each new body lands on a melody note's instant", () => {
    let any = false;
    for (const g of GENRES) {
      const f = buildWorldFilm(benchSong(g, 5), { ...SIGNATURES[2], seed: 77 });
      const split = f.moments.find((m) => m.kind === "split");
      if (!split) continue;
      any = true;
      const kids = f.landings.filter((l) => l.split);
      expect(kids.length).toBeGreaterThan(0);
      const melodyTimes = new Set(f.landings.filter((l) => l.voice === 0 && !l.chordTone).map((l) => l.atSec));
      for (const k of kids) expect(melodyTimes.has(k.atSec)).toBe(true);
      const groups = new Set(f.flights.filter((x) => x.split).map((x) => x.group));
      expect(groups.size).toBeGreaterThanOrEqual(2);
    }
    expect(any).toBe(true);
  });

  it("chains run through real landings in time order", () => {
    for (const g of GENRES) {
      const f = buildWorldFilm(benchSong(g, 9), { ...SIGNATURES[0], seed: 3 });
      for (const m of f.moments.filter((x) => x.kind === "chain")) {
        const ls = m.run!.map((id) => f.landings.find((l) => l.id === id)!);
        expect(ls.every(Boolean)).toBe(true);
        for (let i = 1; i < ls.length; i += 1) expect(ls[i].atSec).toBeGreaterThan(ls[i - 1].atSec);
      }
    }
  });

  it("plans deterministically: same film + seed, same moments", () => {
    const f = buildWorldFilm(benchSong("rock", 4), { ...SIGNATURES[3], seed: 12 });
    const again = planMoments({ durationSec: f.durationSec, sections: f.sections, landings: f.landings.filter((l) => !l.split), beats: f.beats, flights: f.flights }, 1234);
    const twice = planMoments({ durationSec: f.durationSec, sections: f.sections, landings: f.landings.filter((l) => !l.split), beats: f.beats, flights: f.flights }, 1234);
    expect(momentsKey(again)).toBe(momentsKey(twice));
  });
});

describe("the Marble Machine — balls ROLL, spiral and swirl, and still land on the note", () => {
  it("rides glass tubes, spiral ramps and a coin funnel across the genres", () => {
    const kinds = new Set<string>();
    for (const g of GENRES) {
      const f = buildWorldFilm(benchSong(g, 7), { ...MACHINE, seed: 5 });
      expect(f.rails.length).toBeGreaterThan(0);
      for (const r of f.rails) kinds.add(r.kind);
    }
    expect([...kinds].sort()).toEqual(["funnel", "glide", "spiral", "tube"]);
  });

  it("the rendered path (rails included) is on every landing at its note", () => {
    for (const g of GENRES) {
      const f = buildWorldFilm(benchSong(g, 7), { ...MACHINE, seed: 5 });
      const acc = landingAccuracy(f);
      expect(acc.onTheNote).toBe(1);
      expect(acc.worstMm).toBeLessThan(1);
    }
  });

  it("never teleports: the body's path is continuous through every hop, rail and drop", () => {
    for (const g of ["edm", "classical", "ambient"] as GenreId[]) {
      const f = buildWorldFilm(benchSong(g, 7), { ...MACHINE, seed: 5 });
      for (const fl of f.flights.filter((x: CastFlight) => x.path)) {
        let prev = bodyAt(fl, fl.enterSec);
        for (let t = fl.enterSec; t < fl.exitSec; t += 1 / 240) {
          const p = bodyAt(fl, t);
          expect(Math.hypot(p.x - prev.x, p.y - prev.y, p.z - prev.z)).toBeLessThan(0.35);
          prev = p;
        }
      }
    }
  });

  it("a rail delivers the body to its lip exactly at its end time, and the funnel speeds up toward the hole", () => {
    const f = buildWorldFilm(benchSong("ambient", 7), { ...MACHINE, seed: 5 });
    for (const r of f.rails) {
      const n = r.pts.length / 3 - 1;
      const end = railAt(r, r.t1);
      expect(Math.hypot(end.x - r.pts[n * 3], end.y - r.pts[n * 3 + 1], end.z - r.pts[n * 3 + 2])).toBeLessThan(1e-9);
      const start = railAt(r, r.t0);
      expect(Math.hypot(start.x - r.pts[0], start.y - r.pts[1], start.z - r.pts[2])).toBeLessThan(1e-9);
    }
    const fun = f.rails.find((r) => r.kind === "funnel");
    if (fun) {
      const speed = (t: number) => {
        const a = railAt(fun, t - 0.004);
        const b = railAt(fun, t + 0.004);
        return Math.hypot(b.x - a.x, b.z - a.z) / 0.008;
      };
      const span = fun.t1 - fun.t0;
      expect(speed(fun.t0 + span * 0.95)).toBeGreaterThan(speed(fun.t0 + span * 0.4));
    }
  });

  it("stamps a contact material on every landing; the machine's bars alternate metal and wood", () => {
    const f = buildWorldFilm(benchSong("orchestral", 7), { ...MACHINE, seed: 5 });
    const mats = new Set(f.landings.map((l) => l.material));
    expect(mats.has("metal")).toBe(true);
    expect(mats.has("wood")).toBe(true);
    for (const sig of SIGNATURES) for (const l of buildWorldFilm(benchSong("rock", 2), { ...sig, seed: 1 }).landings) expect(l.material).toBeTruthy();
    const rain = buildWorldFilm(benchSong("rock", 2), { ...SIGNATURES[1], seed: 1 });
    // Rain sounds like water — except inside a morph, where it sounds like what it became.
    const morphs = rain.moments.filter((m) => m.kind === "morph");
    const inMorph = (t: number) => morphs.find((m) => t >= m.peakSec && t <= m.endSec);
    for (const l of rain.landings) {
      const m = inMorph(l.atSec);
      if (!m) expect(l.material).toBe("water");
      else expect(l.material).not.toBe("water");
    }
  });

  it("morphs: a section where every body becomes something else, and how it sounds changes with it", () => {
    let seen = 0;
    for (const g of GENRES) {
      for (const sig of SIGNATURES) {
        const f = buildWorldFilm(benchSong(g, 3), { ...sig, seed: 11 });
        for (const m of f.moments.filter((x) => x.kind === "morph")) {
          seen += 1;
          expect(m.to).toBeTruthy();
          expect(m.to).not.toBe(sig.cast);
          expect(m.to).not.toBe("person");
          expect(m.endSec - m.peakSec).toBeGreaterThan(3);
        }
        // Still on the note, with the morph in play.
        expect(landingAccuracy(f).onTheNote).toBe(1);
      }
    }
    expect(seen).toBeGreaterThan(5);
  });

  it("reads 'marble machine' and 'xylophone' as the machine", async () => {
    const { conceptFromWords } = await import("./grammar");
    expect(conceptFromWords("3 marbles in a marble machine")).toMatchObject({ world: "marble-machine", cast: "marble", count: 3 });
    expect(conceptFromWords("glass balls on a xylophone")).toMatchObject({ world: "marble-machine" });
    expect(conceptFromWords("a marble run")).toMatchObject({ world: "marble-machine" });
  });
});

describe("tap to drop a guest", () => {
  it("lands on the next free note at least 0.25 s ahead, never on a taken one", () => {
    const f = buildWorldFilm(benchSong("hip-hop", 7), { ...MACHINE, seed: 5 });
    const taken = new Set<string>();
    const a = nextFreeLanding(f, 10, taken)!;
    expect(a.atSec).toBeGreaterThanOrEqual(10.25);
    taken.add(a.id);
    const b = nextFreeLanding(f, 10, taken)!;
    expect(b.id).not.toBe(a.id);
    expect(b.atSec).toBeGreaterThanOrEqual(a.atSec);
    expect(nextFreeLanding(f, f.durationSec + 10, taken)).toBeNull();
  });
});
