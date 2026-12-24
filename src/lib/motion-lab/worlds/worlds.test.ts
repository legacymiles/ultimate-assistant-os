import { describe, expect, it } from "vitest";
import { benchSong } from "../bench";
import { flightAt } from "../solver";
import type { GenreId } from "../types";
import { emptyBank, lastConcept, mergeBanks, remember, toggleFavourite, usedSet, wall } from "./bank";
import { buildWorldFilm, landingAccuracy, placeOn, staffStep, turnSection, voicesOf } from "./film";
import { axesApart, divergent, drawConcept, fingerprint, nameFor, SIGNATURES, WORLDS, type Concept } from "./grammar";

const GENRES: GenreId[] = ["hip-hop", "rnb", "edm", "classical", "rock", "ambient", "orchestral", "instrumental"];

describe("the concept grammar — a new world for every song", () => {
  it("builds the owner's three examples and the reference exactly as they were said", () => {
    const by = (n: string) => SIGNATURES.find((s) => s.name === n)!;
    expect(by("Rain on Clouds")).toMatchObject({ world: "clouds", cast: "raindrop", count: 4 });
    expect(by("Fire in Puddles")).toMatchObject({ world: "puddles", cast: "fireball", count: 3 });
    expect(by("Keyboard Fall")).toMatchObject({ world: "keyboard", cast: "person", count: 5 });
    expect(by("The Score")).toMatchObject({ world: "score", cast: "comet", turn: "blocks" });
  });

  it("never repeats: twenty songs in a row give twenty different concepts, each far from the last", () => {
    const used = new Set<string>();
    let prev: Concept | undefined;
    for (let i = 0; i < 20; i += 1) {
      const a = benchSong(GENRES[i % GENRES.length], 100 + i);
      const c = drawConcept({ ...a, name: `song-${i}` }, { used, previous: prev, seed: 1000 + i });
      expect(used.has(fingerprint(c))).toBe(false);
      expect(divergent(c, prev)).toBe(true);
      if (prev) expect(axesApart(c, prev)).toBeGreaterThanOrEqual(4);
      used.add(fingerprint(c));
      prev = c;
    }
    expect(used.size).toBe(20);
  });

  it("honours a wanted axis from the chat ('rain on clouds')", () => {
    const a = benchSong("rock", 3);
    const c = drawConcept(a, { want: { world: "clouds", cast: "raindrop" } });
    expect(c.world).toBe("clouds");
    expect(c.cast).toBe("raindrop");
  });

  it("names every concept in plain words", () => {
    const n = nameFor({ world: "keyboard", cast: "marble", count: 2, camera: "top", palette: "ultraviolet" });
    expect(n.name).toMatch(/Keyboard/);
    expect(n.line).toMatch(/two glass marbles/);
  });

  it("only offers worlds that have a renderer", () => {
    expect(WORLDS.map((w) => w.kind).sort()).toEqual(["blocks", "clouds", "keyboard", "marble-machine", "puddles", "score"]);
  });
});

describe("the world film — pitch is a place, time is a moment", () => {
  it("lands 100% of bodies exactly on their targets at their notes, in every world and genre", () => {
    for (const sig of SIGNATURES) {
      for (const g of GENRES) {
        const a = benchSong(g, 7);
        const f = buildWorldFilm(a, { ...sig, seed: 5 });
        const acc = landingAccuracy(f);
        expect(acc.landings).toBeGreaterThan(20);
        expect(acc.onTheNote).toBe(1);
        expect(acc.worstMm).toBeLessThan(1);
      }
    }
  });

  it("a higher note lands higher on the staff, and higher on the clouds", () => {
    const at = (world: "score" | "clouds", midi: number) => placeOn(world, { midi, voice: 0, count: 1, x: 0, trebleVoice: true });
    expect(at("score", 72).z).toBeLessThan(at("score", 64).z); // up the page = toward -z
    expect(at("clouds", 72).y).toBeGreaterThan(at("clouds", 60).y);
    expect(staffStep(72) - staffStep(60)).toBe(7);
  });

  it("puts one cast member per voice, as many as the concept asks for", () => {
    const a = benchSong("edm", 9);
    for (const count of [1, 3, 4, 5]) {
      const f = buildWorldFilm(a, { ...SIGNATURES[1], count, seed: 1 });
      const bodies = f.flights.filter((x) => !x.fan);
      expect(bodies.length).toBe(count);
      expect(new Set(bodies.map((b) => b.voice)).size).toBe(count);
    }
  });

  it("fans the chord tones out of the melody, like the reference's parallel trails", () => {
    const a = benchSong("orchestral", 4);
    const f = buildWorldFilm(a, { ...SIGNATURES[0], seed: 2 });
    expect(f.flights.some((x) => x.fan)).toBe(true);
    expect(f.landings.some((l) => l.chordTone)).toBe(true);
  });

  it("turns into its second world at the song's biggest change, then comes back", () => {
    const a = benchSong("edm", 12);
    const f = buildWorldFilm(a, { ...SIGNATURES[0], seed: 2 });
    const turn = turnSection(f.sections, f.durationSec);
    if (turn) {
      expect(f.acts.map((x) => x.world)).toEqual(["score", "blocks", "score"]);
      expect(f.landings.some((l) => l.world === "blocks")).toBe(true);
    }
  });

  it("keeps the camera's focus smooth — no jump bigger than a few frames' travel", () => {
    const a = benchSong("hip-hop", 3);
    const f = buildWorldFilm(a, { ...SIGNATURES[2], seed: 2 });
    let worst = 0;
    for (let i = 1; i < f.focus.length; i += 1) worst = Math.max(worst, Math.abs(f.focus[i] - f.focus[i - 1]));
    expect(worst).toBeLessThan(f.speed * f.focusStep * 3);
  });

  it("still makes a full film when pitch detection was skipped (the fast first cut)", () => {
    const a = { ...benchSong("rock", 5), notes: [], chords: [] };
    const v = voicesOf(a);
    expect(v.melody.length).toBeGreaterThan(10);
    const f = buildWorldFilm(a, { ...SIGNATURES[3], seed: 1 });
    expect(landingAccuracy(f).onTheNote).toBe(1);
  });

  it("enters from the dark before the first note and leaves after the last", () => {
    const a = benchSong("rnb", 2);
    const f = buildWorldFilm(a, { ...SIGNATURES[0], seed: 2 });
    const hero = f.flights.find((x) => x.voice === 0 && !x.fan)!;
    const first = f.landings.find((l) => l.voice === 0 && !l.chordTone)!;
    expect(hero.enterSec).toBeLessThan(first.atSec);
    const p = flightAt(hero.arcs, hero.enterSec);
    expect(p.y).toBeGreaterThan(first.pos.y + 2);
  });
});

describe("the idea bank", () => {
  const c = (i: number): Concept => ({ ...SIGNATURES[i % 4], seed: i });

  it("remembers every concept once, newest first, and counts reuse", () => {
    let b = emptyBank();
    b = remember(b, c(0), "a", 1);
    b = remember(b, c(1), "b", 2);
    b = remember(b, c(0), "c", 3);
    expect(b.entries.length).toBe(2);
    expect(b.entries[0].fingerprint).toBe(fingerprint(c(0)));
    expect(b.entries[0].uses).toBe(2);
    expect(usedSet(b).size).toBe(2);
    expect(lastConcept(b)?.name).toBe(c(0).name);
  });

  it("puts favourites first on the wall", () => {
    let b = emptyBank();
    b = remember(b, c(0), "a", 1);
    b = remember(b, c(1), "b", 2);
    b = toggleFavourite(b, fingerprint(c(0)));
    expect(wall(b)[0].fingerprint).toBe(fingerprint(c(0)));
  });

  it("merges this device's bank with the account's without losing a favourite", () => {
    const here = toggleFavourite(remember(emptyBank(), c(0), "a", 1), fingerprint(c(0)));
    const there = remember(remember(emptyBank(), c(0), "a", 5), c(2), "z", 4);
    const m = mergeBanks(here, there);
    expect(m.entries.length).toBe(2);
    expect(m.entries.find((e) => e.fingerprint === fingerprint(c(0)))?.favourite).toBe(true);
  });
});

describe("type a world", () => {
  it("reads the owner's own examples", async () => {
    const { conceptFromWords } = await import("./grammar");
    expect(conceptFromWords("4 raindrops bouncing on clouds")).toMatchObject({ world: "clouds", cast: "raindrop", count: 4 });
    expect(conceptFromWords("3 balls on fire bouncing in puddles")).toMatchObject({ world: "puddles", cast: "fireball", count: 3 });
    expect(conceptFromWords("5 people falling on a super cool colorful endless keyboard")).toMatchObject({ world: "keyboard", cast: "person", count: 5, palette: "candy" });
    expect(conceptFromWords("sheet music that turns into tetris blocks")).toMatchObject({ world: "score", turn: "blocks" });
    expect(conceptFromWords("make the chorus slower")).toBeNull();
  });
});

describe("the In sync? number for a world film", () => {
  it("measures the world's own landings against the song, and they are all on the note", async () => {
    const { measureAccuracy } = await import("../accuracy");
    const { buildFilm } = await import("../film");
    const { defaultBrief } = await import("../choreograph");
    for (const g of GENRES) {
      const a = benchSong(g, 21);
      const film = buildFilm(a, { ...defaultBrief(a, 3), world: { ...SIGNATURES[2], seed: 4 } });
      const acc = measureAccuracy(film, a);
      expect(acc.impacts).toBe(film.world!.landings.length);
      expect(acc.withinFrame).toBe(1);
    }
  });
});

describe("changing the world on an open film", () => {
  it("a whole new concept replaces the old one — no turn carried over", async () => {
    const { buildFilm, patchFilm } = await import("../film");
    const { defaultBrief } = await import("../choreograph");
    const a = benchSong("edm", 8);
    const film = buildFilm(a, { ...defaultBrief(a, 3), world: { ...SIGNATURES[0], seed: 4 } });
    expect(film.world!.concept.turn).toBe("blocks");
    const out = patchFilm(film, a, { world: { ...SIGNATURES[1], seed: 9 } });
    expect(out.film.world!.concept.name).toBe("Rain on Clouds");
    expect(out.film.world!.concept.turn).toBeUndefined();
    expect(out.film.world!.acts.map((x) => x.world)).toEqual(["clouds"]);
    // Everything else about the film is untouched.
    expect(out.film.scenes).toBe(film.scenes);
    // One axis changes only that axis.
    const two = patchFilm(out.film, a, { world: { palette: "moonlight" } });
    expect(two.film.world!.concept).toMatchObject({ world: "clouds", cast: "raindrop", count: 4, palette: "moonlight" });
  });
});

describe("the world's name reads as English", () => {
  it("one body lands, several land", async () => {
    const { nameFor } = await import("./grammar");
    expect(nameFor({ world: "score", cast: "comet", count: 1, camera: "macro", palette: "ember" }).line).toMatch(/^one light comet lands on/);
    expect(nameFor({ world: "score", cast: "comet", count: 1, camera: "macro", palette: "ember" }).name).toBe("Light Comet on the Score");
    expect(nameFor({ world: "clouds", cast: "fireball", count: 3, camera: "top", palette: "moonlight" }).line).toMatch(/^three .* land on/);
  });
});
