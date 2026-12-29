import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { PACING, blankDirection } from "../direction/vfxBlocks";
import { direct } from "../direction/director";
import { builtInById } from "../presets/library";
import { VFX_STYLES } from "./styles";
import { MOMENT_PACE, STYLE_MOMENTS, paceAt, placeMoments, worldsFor } from "./moments";
import { planVfx } from "./plan";
import { techniqueById, techniquesFromWords } from "./techniques";
import { EDM, POP } from "../direction/director.test.helpers";
import type { ShotLook } from "./look";

const LOOK: ShotLook = { person: 0.9, size: "medium", faces: 1, steady: true, dark: true, shine: true, move: 0.4, role: "performance", warm: 0 };
const planFor = (id: string, s: typeof POP) => direct({ map: s.map, preset: builtInById(id)!, title: "Night Drive", aspectRatio: "16:9", lines: s.lines });

const run = (id: string, song = POP, extra: Partial<Parameters<typeof placeMoments>[0]> = {}) => {
  const d = planFor(id, song);
  return { d, ...placeMoments({ edl: d.edl, map: song.map, style: id, look: () => LOOK, most: 6, ...extra }) };
};
const total = (e: { durSec: number }[]) => e.reduce((a, x) => a + x.durSec, 0);

describe("the big moments", () => {
  it("leaves the real world only when something asks for it, and then once or twice", () => {
    const n = (style: string, x: Partial<Parameters<typeof worldsFor>[0]> = {}) => worldsFor({ style, durationSec: 80, ...x });
    expect(VFX_STYLES.filter((s) => n(s.id) > 0).length).toBeLessThanOrEqual(8);
    expect([n("detonation-theory"), n("riot-frame"), n("iced-out-illusions"), n("afterglow-film")]).toEqual([0, 0, 0, 0]);
    expect(n("reality-rip")).toBe(1);
    expect(n("detonation-theory", { words: "make this more magical, like a castle" })).toBe(2);
    expect(n("detonation-theory", { place: "@place" })).toBe(2);
    expect(n("detonation-theory", { asked: ["giant-over-city"] })).toBe(1);
    expect(n("detonation-theory", { words: "hard and dark, on the beat", durationSec: 240 })).toBe(0);
  });

  it("every pacing and every style has its own, and every picture they name is on the PC", () => {
    expect(Object.keys(MOMENT_PACE).sort()).toEqual(PACING.map((p) => p.id).sort());
    expect(Object.keys(STYLE_MOMENTS).sort()).toEqual(VFX_STYLES.map((s) => s.id).sort());
    for (const xs of [...Object.values(STYLE_MOMENTS), ...Object.values(MOMENT_PACE).map((p) => p.kinds.map((k) => [k]))]) {
      for (const [kind, plate] of xs as string[][]) {
        expect(techniqueById(kind)?.setPiece, kind).toBe(true);
        if (plate) expect(existsSync(join(process.cwd(), "tools/studio-bridge/vfx/assets/plates", `${plate}.webp`)), plate).toBe(true);
      }
    }
  });

  for (const s of VFX_STYLES) {
    it(`${s.name}: a few, far apart, held, and the film is still whole`, () => {
      for (const song of [POP, EDM]) {
        const { d, edl, moments } = run(s.id, song);
        expect(moments.length).toBeGreaterThanOrEqual(1);
        expect(moments.length).toBeLessThanOrEqual(8);
        expect(total(edl.events)).toBeCloseTo(total(d.edl.events), 1);
        edl.events.forEach((e, i) => i && expect(e.atSec).toBeCloseTo(edl.events[i - 1].atSec + edl.events[i - 1].durSec, 1));
        moments.forEach((m, i) => {
          expect(m.durSec).toBeGreaterThanOrEqual(1.5);
          if (i) expect(m.atSec - moments[i - 1].atSec).toBeGreaterThanOrEqual(12);
          expect(m.why).toMatch(/holds it for/);
        });
        // No surprise is spent twice while there is another.
        const said = moments.map((m) => `${m.technique}:${m.params.plate ?? ""}`);
        expect(new Set(said).size).toBeGreaterThanOrEqual(Math.min(3, said.length));
      }
    });
  }

  it("the pacing on a stretch decides what happens there and how long it holds", () => {
    const whole = (p: "slow-burn" | "rapid-fire" | "explosive") => ({ ...blankDirection(0, POP.map.durationSec), pacing: p });
    const one = (p: "slow-burn" | "rapid-fire" | "explosive") => run("detonation-theory", POP, { blocks: [whole(p)], most: 1 }).moments[0];
    expect(paceAt(POP.map, [whole("slow-burn")], 5)).toBe("slow-burn");
    expect(one("slow-burn").technique).not.toBe(one("explosive").technique);
    expect(one("rapid-fire").technique).toBe("gravity-room");
    expect(one("slow-burn").durSec).toBeGreaterThan(one("rapid-fire").durSec);
    // Calm pacing leaves more air between them.
    expect(run("detonation-theory", POP, { blocks: [whole("slow-burn")] }).moments.length).toBeLessThanOrEqual(run("detonation-theory", POP, { blocks: [whole("explosive")] }).moments.length);
  });

  it("does what was asked for by name, and leaves out what was refused", () => {
    expect(techniquesFromWords("make me a giant over the city").map((t) => t.id)).toContain("giant-over-city");
    expect(techniquesFromWords("a thousands of me army").map((t) => t.id)).toContain("army-of-one");
    expect(run("afterglow-film", POP, { asked: ["army-of-one"] }).moments[0] && run("afterglow-film", POP, { asked: ["army-of-one"] }).moments.some((m) => m.technique === "army-of-one")).toBe(true);
    expect(run("detonation-theory", POP, { banned: ["giant-over-city"] }).moments.some((m) => m.technique === "giant-over-city")).toBe(false);
  });

  it("never puts somebody in another world who cannot be cut out, sits in a car, or is cut off by the picture", () => {
    expect(run("detonation-theory", POP, { look: () => ({ ...LOOK, person: 0.3 }) }).moments.every((m) => m.technique === "screen-pullout")).toBe(true);
    expect(run("detonation-theory", POP, { where: () => ({ setting: "vehicle" }) }).moments.every((m) => m.technique === "screen-pullout")).toBe(true);
    expect(run("detonation-theory", POP, { look: () => ({ ...LOOK, whole: false }) }).moments.every((m) => ["gravity-room", "impossible-place", "screen-pullout"].includes(m.technique))).toBe(true);
  });

  it("never slides a sung line, never runs past the end of a clip, and never crosses from one scene into the next", () => {
    const sung = run("detonation-theory", POP, { sings: () => true });
    for (const m of sung.moments) {
      const was = sung.d.edl.events.find((e) => e.id === m.event)!;
      const is = sung.edl.events.find((e) => e.id === m.event)!;
      expect(is.inSec).toBe(was.inSec);
      expect(m.technique).not.toBe("screen-pullout");
    }
    const tight = run("detonation-theory", POP, { room: () => ({ after: 2.4, before: 0 }) });
    for (const m of tight.moments) expect(m.durSec).toBeLessThanOrEqual(Math.max(2.45, tight.d.edl.events.find((e) => e.id === m.event)!.durSec + 0.01));
    const scenes = run("velvet-suspension", POP, { scene: (t) => String(Math.floor(t / 3)) });
    for (const m of scenes.moments) {
      const was = scenes.d.edl.events.find((e) => e.id === m.event)!;
      if (m.durSec > was.durSec + 0.01) expect(Math.floor((m.atSec + m.durSec - 0.4) / 3)).toBe(Math.floor((m.atSec + 0.02) / 3));
    }
  });

  it("uses the person's own picture of a place before any of ours", () => {
    expect(run("velvet-suspension", POP, { place: "mine:castle" }).moments[0]?.params.plate === "mine:castle" || run("velvet-suspension", POP, { place: "mine:castle" }).moments.some((m) => m.params.plate === "mine:castle")).toBe(true);
  });

  it("stands alone: the smaller effects keep off a set piece", () => {
    const { edl, moments } = run("detonation-theory", POP);
    const p = planVfx({ edl, moments, map: POP.map, recipe: builtInById("detonation-theory")!.vfxStyle!.recipe, look: () => LOOK });
    for (const m of moments) {
      const e = p.edl.events.find((x) => x.id === m.event)!;
      expect((e.vfx ?? []).filter((u) => u.technique !== "analog-finish").map((u) => u.technique)).toEqual([m.technique]);
      expect(p.decisions.find((d) => p.edl.events[d.event].id === m.event)?.why).toMatch(/holds it/);
    }
  });
});
