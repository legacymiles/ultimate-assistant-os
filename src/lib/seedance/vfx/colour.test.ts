import { describe, expect, it } from "vitest";
import { filmFilter, matchFilter } from "../../../../tools/studio-bridge/edit.mjs";
import type { Edl } from "../direction/edl";
import { RENDERING_STYLES } from "../taxonomy";
import { colourLine, filmColour, filmPalette, lockColour } from "./colour";
import type { ClipLook } from "./look";

const look = (id: string, light: number, warm: number) => ({ id, durationSec: 5, step: 0.5, light: Array(10).fill(light), warm: Array(10).fill(warm) }) as unknown as ClipLook;
const edl = { events: [0, 1, 2].map((slot) => ({ id: `e${slot}`, slot, atSec: slot * 2, durSec: 2, inSec: 0, fx: [] })), grades: [{ fromSec: 0, toSec: 3, stack: [{ id: "high-saturation", intensity: 1 }, { id: "bloom", intensity: 0.4 }] }, { fromSec: 3, toSec: 6, stack: [{ id: "desaturated", intensity: 1 }] }] } as unknown as Edl;
const sources = ["dark", "mid", "bright"].map((clipId, slot) => ({ slot, clipId, fromSec: 0 }));
const looks = new Map([look("dark", 0.12, -0.6), look("mid", 0.28, 0.1), look("bright", 0.5, 0.8)].map((l) => [l.id, l]));

describe("one colour for the whole film", () => {
  it("drops the section colours and keeps the finish", () => {
    const out = lockColour(edl, { look: "cinematic-realism", sources, looks });
    expect(out.grades).toEqual([{ fromSec: 0, toSec: 3, stack: [{ id: "bloom", intensity: 0.4 }] }]);
    expect(out.colour).toBeTruthy();
  });

  it("brings clips toward each other, never all the way", () => {
    const m = filmColour(edl, { look: "photoreal", sources, looks }).match;
    expect(m[0].gamma).toBeGreaterThan(1);
    expect(m[0].warm).toBeGreaterThan(0);
    expect(m[2].gamma).toBeLessThan(1);
    expect(m[2].warm).toBeLessThan(0);
    expect(m[1]).toBeUndefined();
  });

  it("wears the story's palette when it has one, the art style's when it does not", () => {
    const ice = ["#8fd3ff", "#16305c", "#eafaff", "#ffc46e"];
    expect(filmPalette("living-painting", ice)[0]).toBe("#16305c");
    const c = filmColour(edl, { look: "living-painting", palette: ice });
    expect(c.shadows[2]).toBeGreaterThan(c.shadows[0]); // blue in the darks
    expect(filmColour(edl, { look: "ink-wash" }).saturation).toBeLessThan(0.5);
    for (const s of RENDERING_STYLES) expect(filmPalette(s.id)).toHaveLength(5);
  });

  it("never tints further than skin can take, for any style", () => {
    for (const s of RENDERING_STYLES) {
      const c = filmColour(edl, { look: s.id, palette: ["#ff0000", "#00ff00", "#0000ff"] });
      for (const v of [...c.shadows, ...c.lights]) expect(Math.abs(v)).toBeLessThan(0.12);
    }
  });

  it("is what the renderer draws, and rubbish draws nothing dangerous", () => {
    const c = filmColour(edl, { look: "anime", sources, looks });
    expect(filmFilter(c).join()).toMatch(/colorbalance=rs=.*eq=contrast=/);
    expect(matchFilter(c.match[0]).join()).toMatch(/eq=gamma=1\.\d+/);
    expect(filmFilter(undefined)).toEqual([]);
    expect(matchFilter({ gamma: Infinity, warm: 99 }).join()).not.toMatch(/Infinity|99/);
  });

  it("says the truth about filmed clips", () => {
    expect(colourLine("anime", true)).toMatch(/stay real footage/);
    expect(colourLine("anime", false)).toMatch(/drawn/);
  });
});
