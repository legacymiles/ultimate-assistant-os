import { describe, expect, it } from "vitest";
import { EDM } from "../direction/director.test.helpers";
import { validateEdl } from "../direction/edl";
import { BUILT_IN_PRESETS } from "../presets/library";
import { blankReel } from "../repo";
import { layout } from "../reel";
import type { UserClip } from "../types";
import { clipsLine, editFromClips, layOnShots, shotsFromClips } from "./yourVideos";

const clip = (id: string, sec: number, busy: number): UserClip => ({ id, name: `${id}.mp4`, durationSec: sec, width: 1920, height: 1080, motion: Array.from({ length: sec * 2 }, (_, i) => busy + 0.02 * Math.sin(i)) });
const clips = [clip("calm1", 20, 0.02), clip("busy1", 15, 0.3), clip("mid1", 12, 0.12), clip("busy2", 9, 0.25)];
const preset = BUILT_IN_PRESETS.find((p) => p.id === "raw-kinetic") ?? BUILT_IN_PRESETS[0];

describe("your videos, edited", () => {
  it("cuts the whole song from the clips, valid, every slot sourced", () => {
    const e = editFromClips({ map: EDM.map, preset, title: "t", aspectRatio: "16:9", clips })!;
    expect(e.plan.slots.length).toBeGreaterThan(3);
    expect(validateEdl(e.direction.edl, e.plan.slots).filter((p) => p.kind === "error")).toEqual([]);
    expect(new Set(e.sources.map((s) => s.slot)).size).toBe(e.plan.slots.length);
    expect(editFromClips({ map: EDM.map, preset, title: "t", aspectRatio: "16:9", clips: [] })).toBeNull();
  });

  it("gives every shot without a video one of the clips, and leaves the rest", () => {
    const reel = blankReel();
    reel.song = { name: "s", type: "audio/mpeg", durationSec: EDM.map.durationSec };
    reel.prompts = Array.from({ length: 6 }, (_, i) => ({ id: `p${i}`, prompt: "", cinema: {}, refs: [], durationSec: 8, status: "idle" as const, ...(i === 2 ? { clip: { clipId: "mine", fromSec: 1 } } : {}) }));
    const got = layOnShots(layout(reel), clips, EDM.map, preset);
    expect(Object.keys(got).sort()).toEqual(["p0", "p1", "p3", "p4", "p5"]);
    for (const c of Object.values(got)) expect(clips.some((x) => x.id === c.clipId)).toBe(true);
    expect(clipsLine(clips)).toBe("4 videos · 0:56");
  });

  it("turns an empty timeline into shots cut from the clips, covering the song", () => {
    const e = editFromClips({ map: EDM.map, preset, title: "t", aspectRatio: "16:9", clips })!;
    const shots = shotsFromClips(e, EDM.map.durationSec);
    expect(shots.length).toBeGreaterThan(2);
    for (const s of shots) {
      expect(s.durationSec).toBeGreaterThanOrEqual(1);
      expect(s.durationSec).toBeLessThanOrEqual(15);
      expect(clips.some((c) => c.id === s.clip?.clipId)).toBe(true);
    }
    const sum = shots.reduce((a, s) => a + s.durationSec, 0);
    expect(Math.abs(sum - EDM.map.durationSec)).toBeLessThan(3);
    expect(new Set(shots.map((s) => s.clip!.clipId)).size).toBeGreaterThan(1);
  });
});
