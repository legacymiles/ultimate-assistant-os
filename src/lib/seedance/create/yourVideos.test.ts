import { describe, expect, it } from "vitest";
import { EDM } from "../direction/director.test.helpers";
import { validateEdl } from "../direction/edl";
import { builtInById } from "../presets/library";
import { blankReel } from "../repo";
import { layout } from "../reel";
import { makePlan } from "../treatment/critic";
import { toldWithClips } from "../treatment/footage";
import { genreOf } from "../treatment/genre";
import { outlineMaterial, songFacts } from "../treatment/material";
import type { UserClip } from "../types";
import { VFX_STYLES } from "../vfx/styles";
import type { ClipLook } from "../vfx/look";
import { clipsLine, editFromClips, layOnShots, shotsFromClips } from "./yourVideos";

const clip = (id: string, sec: number, busy: number): UserClip => ({ id, name: `${id}.mp4`, durationSec: sec, width: 1920, height: 1080, motion: Array.from({ length: sec * 2 }, (_, i) => busy + 0.02 * Math.sin(i)) });
const clips = [clip("calm1", 20, 0.02), clip("busy1", 15, 0.3), clip("mid1", 12, 0.12), clip("busy2", 9, 0.25)];
const preset = builtInById("raw-kinetic")!;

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

  it("gives every clip its turn: four clips in a short song, none left at a glimpse", () => {
    const four = ["a", "b", "c", "d"].map((id, i) => clip(id, 5, 0.05 + i * 0.05));
    const map = { ...EDM.map, durationSec: 14.4, bpm: 99, sections: ([[0, 11.38, "intro"], [11.38, 14.4, "instrumental"]] as const).map(([startSec, endSec, label]) => ({ ...EDM.map.sections[0], label, startSec, endSec })) };
    for (const p of VFX_STYLES)
      for (let v = 0; v < 6; v++) {
        const e = editFromClips({ map, preset: p, title: "t", aspectRatio: "16:9", clips: four, variation: v })!;
        for (const c of four) {
          const sec = (list: { slot?: number; index?: number; durSec: number }[]) => list.reduce((n, x) => n + (e.sources.find((s) => s.slot === (x.slot ?? x.index))?.clipId === c.id ? x.durSec : 0), 0);
          expect(sec(e.direction.edl.events), `${p.id} ${v} ${c.id}`).toBeGreaterThanOrEqual(Math.min(1, sec(e.plan.slots.slice(0, 5)) / 2 - 0.05));
        }
      }
  });

  it("ends on the picture the story ends on, even when that clip has been seen before", () => {
    const four = ["a couple dances in a club", "a couple laughs in a car", "a couple walks out of a cinema", "a couple cooks in a kitchen"].map((about, i): UserClip => ({ ...clip(`k${i}`, 5, 0.05 + i * 0.08), about }));
    const brief = "A couple in love, from the club to a quiet kitchen";
    const material = toldWithClips(outlineMaterial({ title: "t", brief, facts: songFacts(EDM.map), lines: null, genre: genreOf(brief, EDM.map), artist: false }), brief, four);
    const plan = makePlan({ map: EDM.map, lines: null, material, brief });
    const last = plan.scenes[plan.scenes.length - 1].clip;
    for (const p of VFX_STYLES) {
      const e = editFromClips({ map: EDM.map, preset: p, title: "t", aspectRatio: "16:9", clips: four, plan })!;
      const main = e.direction.edl.events.filter((x) => !x.layer);
      const src = new Map(e.sources.map((s) => [s.slot, s]));
      const tail = main.filter((x) => x.atSec >= EDM.map.durationSec - 2.5);
      expect(tail.every((x) => src.get(x.slot)!.clipId === last), p.id).toBe(true);
      expect(Math.max(...tail.map((x) => src.get(x.slot)!.fromSec + (x.inSec || 0) + x.durSec)), p.id).toBeLessThanOrEqual(5.5);
      expect(validateEdl(e.direction.edl, e.plan.slots).filter((x) => x.kind === "error"), p.id).toEqual([]);
    }
  });

  it("never runs past the song, however many moments were swapped or covered", () => {
    const row = (v: number, n: number) => Array(n).fill(v) as number[];
    const looks = new Map<string, ClipLook>(clips.map((c, i) => {
      const n = c.durationSec * 2;
      return [c.id, { id: c.id, durationSec: c.durationSec, step: 0.5, person: row(i % 2 ? 0 : 0.95, n), height: row(0.8, n), face: row(0.3, n), faces: row(i % 2 ? 0 : 1, n), camera: row(0.05, n), track: row(0.9, n), move: row(0.3, n), light: row(0.3, n), shine: row(0, n), focus: row(1, n), warm: row(0, n), cuts: [] } as unknown as ClipLook];
    }));
    let swapped = 0;
    for (const p of VFX_STYLES) {
      const e = editFromClips({ map: EDM.map, preset: p, title: "t", aspectRatio: "16:9", clips, looks })!;
      swapped += e.swaps.length;
      const sum = shotsFromClips(e, EDM.map.durationSec).reduce((a, s) => a + s.durationSec, 0);
      expect(sum, p.id).toBeLessThan(EDM.map.durationSec + 1);
      expect(sum, p.id).toBeGreaterThan(EDM.map.durationSec - 3);
    }
    expect(swapped).toBeGreaterThan(0);
  });
});
