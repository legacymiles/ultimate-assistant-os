import { describe, expect, it } from "vitest";
import { direct } from "../direction/director";
import { EDM, POP } from "../direction/director.test.helpers";
import { planCutaways } from "./cutaways";
import type { ClipLook } from "./look";
import { vfxStyleById } from "./styles";

const look = (dur: number, o: Partial<Record<Exclude<keyof ClipLook, "id" | "cuts">, number>>, label = "x"): ClipLook => {
  const n = Math.ceil(dur * 2);
  const row = (v = 0) => Array(n).fill(v) as number[];
  return { id: label, durationSec: dur, step: 0.5, person: row(o.person), height: row(o.height), face: row(o.face), faces: row(o.faces), camera: row(0.05), track: row(0.9), move: row(0.2), light: row(0.25), shine: row(o.shine), focus: row(o.focus ?? 1), warm: row(), cuts: [] };
};
/** Every shot is the performer; the place and the chain have not been used yet. */
const run = (song: typeof POP, looks: [string, ClipLook][]) => {
  const { edl } = direct({ map: song.map, preset: vfxStyleById("velvet-suspension")!, title: "t", aspectRatio: "16:9", lines: song.lines });
  const sources = [...new Set(edl.events.map((e) => e.slot))].map((slot) => ({ slot, clipId: "artist", fromSec: 0 }));
  return { edl, plan: planCutaways({ edl, map: song.map, sources, looks: new Map(looks), names: {} }) };
};
const ARTIST: [string, ClipLook] = ["artist", look(120, { person: 0.95, height: 0.9, face: 0.25, faces: 1 })];
const PLACE: [string, ClipLook] = ["street", look(12, {}, "a label, not an id")];
const CHAIN: [string, ClipLook] = ["chain", look(10, { focus: 2.6, shine: 0.01 }, "another label")];

describe("cutting away from the performer", () => {
  it("really adds B-roll, each with a reason, from a clip the PC can play", () => {
    const all = [run(POP, [ARTIST, PLACE, CHAIN]), run(EDM, [ARTIST, PLACE, CHAIN])];
    expect(all.reduce((a, x) => a + x.plan.cutaways.length, 0)).toBeGreaterThan(0);
    for (const { edl, plan } of all) {
      for (const c of plan.cutaways) {
        expect(["street", "chain"]).toContain(c.clipId);
        expect(c.why.length).toBeGreaterThan(12);
        const e = plan.edl.events[c.event];
        // The slot it plays has a source, it remembers what it covers, and nothing moved.
        expect(plan.sources.find((s) => s.slot === e.slot)?.clipId).toBe(c.clipId);
        expect(e.covers).toBe(edl.events[c.event].slot);
        expect([e.atSec, e.durSec]).toEqual([edl.events[c.event].atSec, edl.events[c.event].durSec]);
      }
      const spent = plan.cutaways.reduce((a, c) => a + c.durSec, 0);
      expect(spent / edl.durationSec).toBeLessThanOrEqual(0.3);
      const keys = plan.cutaways.map((c) => `${c.clipId}@${c.fromSec}`);
      expect(new Set(keys).size).toBe(keys.length);
    }
  });
  it("adds nothing when the only footage is the performer, and says what to film", () => {
    const { plan } = run(POP, [ARTIST]);
    expect(plan.cutaways).toEqual([]);
    expect(plan.missing.length).toBeGreaterThan(0);
  });
});
