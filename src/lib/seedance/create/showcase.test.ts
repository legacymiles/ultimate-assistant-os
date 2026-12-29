import { describe, expect, it } from "vitest";
import { EDM } from "../direction/director.test.helpers";
import { momentsOf } from "../direction/energy";
import { showcase } from "./showcase";

const event = (atSec: number, technique?: string) => ({ slot: 0, atSec, durSec: 2, vfx: technique ? [{ id: technique, technique, intensity: 1, fromSec: 0, toSec: 2 }] : [] }) as never;
const inside = (s: { from: number; to: number }, t: number) => t >= s.from && t <= s.to;

describe("the ten seconds a style is shown by", () => {
  const drop = momentsOf(EDM.map).drops[0].at;
  it("is the drop when nothing else shows the style better", () => {
    expect(inside(showcase(EDM.map), drop)).toBe(true);
    expect(inside(showcase(EDM.map, { events: [event(drop, "fire")] }, ["fire"]), drop)).toBe(true);
  });
  it("moves to where the effects it is named for really land, and takes its still there", () => {
    const later = EDM.map.durationSec * 0.75;
    const s = showcase(EDM.map, { events: [event(drop), event(later, "fire"), event(later + 2, "ice"), event(later + 4, "bolt")] }, ["fire", "ice", "bolt"]);
    for (const t of [later + 1, later + 3, later + 5]) expect(inside(s, t)).toBe(true);
    expect(s.at).toBeGreaterThan(later);
    expect(s.at).toBeLessThan(later + 6);
  });
  it("never runs past the end, even on a short song", () => {
    const short = { ...EDM.map, durationSec: 6, sections: [{ ...EDM.map.sections[0], startSec: 0, endSec: 6 }], events: [] };
    const s = showcase(short, { events: [event(3, "fire")] }, ["fire"]);
    expect(s.from).toBeGreaterThanOrEqual(0);
    expect(s.to).toBeLessThanOrEqual(6);
    expect(s.at).toBeLessThanOrEqual(6);
  });
});
