import { describe, expect, it } from "vitest";
import type { Edl, EdlEvent } from "../direction/edl";
import { freshen, styleFit } from "./casting";
import type { ClipLook } from "./look";
import { vfxStyleById } from "./styles";

const look = (dur: number, o: Partial<Record<Exclude<keyof ClipLook, "id" | "cuts">, number>>): ClipLook => {
  const n = Math.ceil(dur * 2);
  const row = (v = 0) => Array(n).fill(v) as number[];
  return { id: "label", durationSec: dur, step: 0.5, person: row(o.person), height: row(o.height), face: row(o.face), faces: row(o.faces), camera: row(o.camera ?? 0.05), track: row(o.track ?? 0.9), move: row(o.move ?? 0.2), light: row(0.25), shine: row(), focus: row(1), warm: row(), cuts: [] };
};
const SINGER = look(8, { person: 0.97, height: 0.9, face: 0.5, faces: 1 });
const SPIN = look(8, { person: 0.8, height: 0.6, camera: 1.3, track: 0.3, move: 0.9 });
const ROOM = look(8, {});
const styleOf = (id: string) => {
  const s = vfxStyleById(id)!.vfxStyle!;
  return { recipe: s.recipe, strength: s.strength };
};
const ev = (i: number, slot: number, inSec: number): EdlEvent => ({ id: `e${i}`, atSec: i * 2, durSec: 2, slot, inSec, fx: [], composition: "b-roll", reason: "bar line" }) as unknown as EdlEvent;
const edl = (events: EdlEvent[]) => ({ events, durationSec: events.length * 2 }) as unknown as Edl;

describe("casting shots for a style", () => {
  it("a slow R&B style wants the singer, not a spinning camera", () => {
    for (const id of ["liquid-reverie", "velvet-suspension", "memory-in-motion", "halo-drift"]) {
      const s = styleOf(id);
      expect(styleFit(SINGER, 0, 3, s), id).toBeGreaterThan(styleFit(SPIN, 0, 3, s) + 0.8);
    }
  });
  it("a style that wraps the performer wants a performer, whatever its volume", () => {
    const s = styleOf("clone-theory");
    expect(styleFit(SINGER, 0, 3, s)).toBeGreaterThan(styleFit(ROOM, 0, 3, s));
  });
  it("never replays the moment that was just on screen when there is another", () => {
    const looks = new Map([["bike", SPIN], ["singer", SINGER], ["room", ROOM]]);
    const src = [{ slot: 0, clipId: "bike", fromSec: 0 }, { slot: 1, clipId: "bike", fromSec: 0 }];
    const f = freshen(edl([ev(0, 0, 0), ev(1, 1, 0), ev(2, 0, 0)]), src, looks, styleOf("liquid-reverie"));
    const where = f.edl.events.map((e) => { const s = f.sources.find((x) => x.slot === e.slot)!; return `${s.clipId}@${s.fromSec + (e.inSec ?? 0)}`; });
    expect(where[0]).toBe("bike@0");
    expect(new Set(where).size).toBe(3);
    expect(where[1]).toMatch(/^singer/);
    expect(f.added.map((a) => a.parent)).toEqual([1, 0]);
    expect(f.edl.events.map((e) => [e.atSec, e.durSec])).toEqual([[0, 2], [2, 2], [4, 2]]);
  });
  it("leaves a jump cut inside one take alone, and a pile with nothing else in it", () => {
    const one = new Map([["bike", look(4, { person: 0.8 })]]);
    const src = [{ slot: 0, clipId: "bike", fromSec: 0 }];
    expect(freshen(edl([ev(0, 0, 0), ev(1, 0, 2)]), src, one, {}).added).toEqual([]);
    expect(freshen(edl([ev(0, 0, 0), ev(1, 0, 0), ev(2, 0, 0)]), src, new Map([["bike", look(2, {})]]), {}).added).toEqual([]);
  });
});
