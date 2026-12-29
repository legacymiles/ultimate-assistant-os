import { describe, expect, it } from "vitest";
import { timeline } from "./edit.mjs";
import { vfxJob, vfxOutcome, wantsVfx } from "./vfx.mjs";

const edl = {
  aspectRatio: "16:9", durationSec: 6, seed: 9, grades: [], overlays: [], texts: [],
  events: [
    { id: "e1", atSec: 0, durSec: 2, slot: 0, inSec: 0, fx: [], vfx: [{ technique: "smoke-pass", id: "concrete-smoke", intensity: 0.6, fromSec: 0.5, toSec: 1.5 }] },
    { id: "e2", atSec: 2, durSec: 2, slot: 1, inSec: 0, fx: [], transitionIn: { id: "dissolve", durSec: 0.5 }, vfxIn: { technique: "liquid-bridge", id: "liquid-bridge", intensity: 0.8 }, vfx: [{ technique: "soft-exposure", id: "double-exposure", intensity: 0.7, fromSec: 0, toSec: 2, with: 2 }] },
    { id: "e3", atSec: 4, durSec: 2, slot: 2, inSec: 0, fx: [] },
  ],
};
const tl = timeline(edl);

describe("the compositor's job", () => {
  const job = vfxJob(edl, tl, { dir: "x", w: 1280, h: 720, fps: 24 });
  it("gives every shot, with the frames the join will need", () => {
    expect(job.events.map((e) => [e.file, e.frames, e.handle])).toEqual(tl.events.map((e, i) => [`ev-${i}.mp4`, e.frames, e.handle]));
    expect(job.events[0].handle).toBe(12);
  });
  it("reads another shot from its untouched copy, never the one being written", () => {
    expect(job.events[1].others).toEqual(["raw-2.mp4"]);
    expect(job.events[0].others).toBeUndefined();
  });
  it("joins exactly over the overlap the cut already has", () => {
    expect(job.transitions).toEqual([{ i: 1, id: "liquid-bridge", frames: 12, intensity: 0.8 }]);
  });
  it("leaves a cut without effects alone", () => {
    expect(wantsVfx(edl)).toBe(true);
    expect(wantsVfx({ events: [{ fx: [{ id: "glitch" }] }] })).toBe(false);
  });
});

describe("saying what is really in the picture", () => {
  it("tells done from swapped from left out from broken", () => {
    const r = vfxOutcome(edl, [
      { i: 0, applied: ["fog-frame"], notes: [{ asked: "concrete-smoke", used: "fog-frame", why: "nobody could be cut out cleanly" }], failed: [], changed: 9 },
      { i: 1, applied: [], notes: [], failed: [{ asked: "double-exposure", why: "MemoryError" }], changed: 0 },
      { i: 1, transition: "liquid-bridge", applied: ["liquid-bridge"], notes: [], failed: [] },
    ]);
    expect(r.uses.map((u) => u.state)).toEqual(["swapped", "failed", "done"]);
    expect(r).toMatchObject({ ok: true, done: 1, swapped: 1, failed: 1, shotsTouched: 1, shots: 3 });
    expect(r.uses[0]).toMatchObject({ technique: "smoke-pass", used: "fog-frame", atSec: 0.5 });
  });
  it("is not ok when nothing made it in, and a silent shot counts as failed", () => {
    const r = vfxOutcome(edl, []);
    expect(r.ok).toBe(false);
    expect(r.uses.every((u) => u.state === "failed")).toBe(true);
  });
});
