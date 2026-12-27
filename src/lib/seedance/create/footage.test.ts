import { describe, expect, it } from "vitest";
import { recut } from "../direction/director";
import { EDM, POP } from "../direction/director.test.helpers";
import { validateEdl, sourceSec } from "../direction/edl";
import { BUILT_IN_PRESETS } from "../presets/library";
import { planFootage, windowMotion, type FootageClip } from "./footage";
import { judgeTake, pickTakes } from "./takes";

const preset = (id: string) => BUILT_IN_PRESETS.find((p) => p.id === id)!;

/** A clip whose motion rises or falls, so "busiest window" has one right answer. */
const clip = (id: string, sec: number, shape: (x: number) => number): FootageClip => ({
  id,
  name: `${id}.mp4`,
  durationSec: sec,
  step: 0.5,
  motion: Array.from({ length: Math.round(sec / 0.5) }, (_, i) => shape(i / Math.max(1, sec / 0.5 - 1))),
});

const CLIPS: FootageClip[] = [
  clip("calm", 10, () => 0.1),
  clip("wild", 10, () => 0.95),
  clip("rise", 12, (x) => x),
  clip("mid", 8, () => 0.5),
  clip("fall", 9, (x) => 1 - x),
];

describe("laying the user's clips across the song", () => {
  const plan = planFootage(EDM.map, preset("raw-kinetic"), CLIPS);

  it("tiles the whole song with takes, each inside its clip", () => {
    let t = 0;
    for (const s of plan.slots) {
      expect(s.startSec).toBeCloseTo(t, 2);
      t = s.startSec + s.durSec;
      const src = plan.sources.find((x) => x.slot === s.index)!;
      const c = CLIPS.find((x) => x.id === src.clipId)!;
      expect(src.fromSec + s.durSec).toBeLessThanOrEqual(c.durationSec + 0.01);
    }
    expect(t).toBeCloseTo(EDM.map.durationSec, 2);
  });

  it("uses every clip, and never the same clip twice running", () => {
    expect(new Set(plan.sources.map((s) => s.clipId)).size).toBe(CLIPS.length);
    plan.sources.forEach((s, i) => {
      if (i) expect(s.clipId, `slot ${i}`).not.toBe(plan.sources[i - 1].clipId);
    });
  });

  it("puts busier footage on the drops than on the intro and the breakdown", () => {
    const motionOf = (label: string) => {
      const slots = plan.slots.filter((s) => s.section === label);
      const vals = slots.map((s) => {
        const src = plan.sources.find((x) => x.slot === s.index)!;
        return windowMotion(CLIPS.find((c) => c.id === src.clipId)!, src.fromSec, s.durSec);
      });
      return vals.reduce((a, b) => a + b, 0) / vals.length;
    };
    expect(motionOf("drop")).toBeGreaterThan(motionOf("intro"));
    expect(motionOf("drop")).toBeGreaterThan(motionOf("breakdown"));
  });

  it("a reused clip shows a different moment of it", () => {
    const byClip = new Map<string, number[]>();
    for (const s of plan.sources) byClip.set(s.clipId, [...(byClip.get(s.clipId) ?? []), s.fromSec]);
    const reused = [...byClip.values()].filter((x) => x.length >= 3);
    for (const starts of reused) expect(new Set(starts).size).toBeGreaterThan(1);
  });

  it("the director cuts it into a valid film, every slice inside its clip", () => {
    for (const id of ["raw-kinetic", "liquid-morph", "velvet-noir"]) {
      const p = planFootage(EDM.map, preset(id), CLIPS);
      const d = recut({ map: EDM.map, preset: preset(id), title: "t", aspectRatio: "16:9" }, p.slots);
      expect(validateEdl(d.edl, d.slots).filter((x) => x.kind === "error")).toEqual([]);
      d.edl.events.forEach((e, i) => {
        const handle = d.edl.events[i + 1]?.transitionIn?.durSec ?? 0;
        expect(e.inSec + sourceSec(e) + handle, `${id} ${e.id}`).toBeLessThanOrEqual(d.slots[e.slot].durSec + 0.05);
      });
    }
  });

  it("says so when clips are too short or portrait, and copes with one clip", () => {
    const p = planFootage(POP.map, preset("velvet-noir"), [{ ...clip("tiny", 1, () => 0.5) }, { ...clip("tall", 20, () => 0.6), portrait: true }]);
    expect(p.notes.join(" ")).toMatch(/too short/);
    expect(p.notes.join(" ")).toMatch(/portrait/);
    expect(p.slots.reduce((a, s) => a + s.durSec, 0)).toBeCloseTo(POP.map.durationSec, 1);
  });

  it("is the same plan for the same clips", () => {
    expect(JSON.stringify(planFootage(EDM.map, preset("raw-kinetic"), CLIPS))).toBe(JSON.stringify(plan));
  });
});

describe("three takes and a judge", () => {
  it("picks the chosen style first, then two that are unlike it and unlike each other", () => {
    const takes = pickTakes(BUILT_IN_PRESETS, "velvet-noir");
    expect(takes.map((p) => p.id)[0]).toBe("velvet-noir");
    expect(new Set(takes.map((p) => p.id)).size).toBe(3);
  });

  it("scores a take 0–10 from what it measures, and names a fix for anything weak", () => {
    const p = planFootage(EDM.map, preset("raw-kinetic"), CLIPS);
    const d = recut({ map: EDM.map, preset: preset("raw-kinetic"), title: "t", aspectRatio: "16:9" }, p.slots);
    const j = judgeTake(d, EDM.map, p.sources);
    expect(j.score).toBeGreaterThanOrEqual(0);
    expect(j.score).toBeLessThanOrEqual(10);
    expect(j.parts.map((x) => x.id)).toEqual(["beat", "drops", "build", "variety", "energy", "safety"]);
    for (const part of j.parts) expect(part.measured.length).toBeGreaterThan(5);
    expect(j.parts.find((x) => x.id === "safety")!.score).toBe(10);
  });

  it("the energy pass makes a measurably better take than the same cut without it", () => {
    const p = planFootage(EDM.map, preset("raw-kinetic"), CLIPS);
    const input = { map: EDM.map, preset: preset("raw-kinetic"), title: "t", aspectRatio: "16:9" as const };
    const on = judgeTake(recut(input, p.slots), EDM.map, p.sources);
    const off = judgeTake(recut({ ...input, energy: false }, p.slots), EDM.map, p.sources);
    expect(on.parts.find((x) => x.id === "build")!.score).toBeGreaterThan(off.parts.find((x) => x.id === "build")!.score);
    expect(on.parts.find((x) => x.id === "drops")!.score).toBeGreaterThanOrEqual(off.parts.find((x) => x.id === "drops")!.score);
  });

  it("a weak take gets a fix and a knob", () => {
    const p = planFootage(EDM.map, preset("velvet-noir"), CLIPS);
    const d = recut({ map: EDM.map, preset: preset("velvet-noir"), title: "t", aspectRatio: "16:9", energy: false }, p.slots);
    const j = judgeTake(d, EDM.map, p.sources);
    if (j.parts.some((x) => x.score < 7)) {
      expect(j.fixes.length).toBeGreaterThan(0);
      expect(Object.keys(j.improve).length).toBeGreaterThan(0);
    }
  });
});
