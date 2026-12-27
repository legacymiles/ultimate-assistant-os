import { describe, expect, it } from "vitest";
import { recut } from "../direction/director";
import { EDM } from "../direction/director.test.helpers";
import { validateEdl } from "../direction/edl";
import { blankDirection, planSegments, type Performer } from "../direction/vfxBlocks";
import { BUILT_IN_PRESETS } from "../presets/library";
import type { SegmentRender } from "../types";
import { clipSources, coverageOf, etaMinutes, mergeRenders, piecesOf, piecesToMake, segmentSlots, shotsFor, sliceEdl } from "./timeline";

const map = EDM.map;
const performers: Performer[] = [
  { id: "vid", name: "Stage take", kind: "video", clipId: "cperf1", offsetSec: 2, durationSec: map.durationSec + 2 },
  { id: "img", name: "Ava", kind: "image", image: "data:image/jpeg;base64,AAAA", offsetSec: 0, durationSec: 0 },
];
const directions = [{ ...blankDirection(4, 12, "weightless", 1), prompt: "Paper birds drift over the city." }, { ...blankDirection(40, 10, "rapid-fire", 2), prompt: "Neon streets flicker past." }];
const lips = [{ id: "l1", startSec: 20, durationSec: 8, performerId: "vid" }, { id: "l2", startSec: 44, durationSec: 6, performerId: "img" }];
const segs = planSegments({ durationSec: map.durationSec, directions, lips, performers, film: "A night in a paper city." });
const rendered = (keys: string[]): SegmentRender[] => segs.filter((s) => keys.includes(s.key)).map((s, i) => ({ key: s.key, clipId: `c${i}x`, fromSec: s.fromSec, toSec: s.toSec, durationSec: s.toSec - s.fromSec, at: "" }));

describe("which pieces the PC makes", () => {
  it("performance video is never generated; everything else is missing at first", () => {
    const p = piecesOf(segs, []);
    expect(p.filter((x) => x.state === "footage").map((x) => x.segment.fromSec)).toEqual([20]);
    expect(piecesToMake(p).length).toBe(segs.length - 1);
  });

  it("made pieces are reused; a changed block makes only its pieces stale", () => {
    const all = rendered(segs.map((s) => s.key));
    expect(piecesToMake(piecesOf(segs, all))).toEqual([]);
    const changed = planSegments({ durationSec: map.durationSec, directions: [directions[0], { ...directions[1], prompt: "Rain on neon." }], lips, performers, film: "A night in a paper city." });
    const p = piecesOf(changed, all);
    const todo = piecesToMake(p);
    expect(todo.length).toBeGreaterThan(0);
    expect(todo.every((x) => x.state === "stale" && x.segment.fromSec >= 40 && x.segment.toSec <= 50.01)).toBe(true);
  });

  it("regenerate one section re-makes only the pieces under it", () => {
    const all = rendered(segs.map((s) => s.key));
    const todo = piecesToMake(piecesOf(segs, all), { only: { fromSec: 4, toSec: 16 }, force: true });
    expect(todo.length).toBeGreaterThan(0);
    expect(todo.every((x) => x.segment.fromSec < 16 && x.segment.toSec > 4)).toBe(true);
    const merged = mergeRenders(all, [{ ...all[1], clipId: "cnew" }]);
    expect(merged.length).toBe(all.length);
    expect(merged.some((r) => r.clipId === "cnew")).toBe(true);
  });

  it("sung pieces carry the face and their slice of the song; scenes chain inside a block", () => {
    const p = piecesToMake(piecesOf(segs, []));
    const shots = shotsFor(p, { guide: (s) => `data:audio/wav;base64,${s.fromSec}` });
    const sung = shots.find((s) => s.audioGuide)!;
    expect(sung.refs[0].label).toBe("Ava");
    expect(sung.audioGuide).toBe("data:audio/wav;base64,44");
    expect(sung.prompt).toMatch(/mouth clearly visible/);
    expect(shots.every((s) => s.durationSec >= 4 && s.durationSec <= 15)).toBe(true);
    expect(etaMinutes(p, 2.76)).toBeGreaterThan(0);
  });
});

describe("the cut of the timeline", () => {
  const slots = segmentSlots(segs, map);
  const preset = BUILT_IN_PRESETS.find((x) => x.id === "raw-kinetic")!;
  const d = recut({ map, preset, title: "t", aspectRatio: "16:9", blocks: { directions, lips } }, slots);

  it("is valid, and the performance video plays in sync with the song", () => {
    expect(validateEdl(d.edl, slots).filter((p) => p.kind === "error")).toEqual([]);
    const src = clipSources(piecesOf(segs, []));
    const perf = src.find((s) => s.clipId === "cperf1")!;
    expect(perf.fromSec).toBeCloseTo(22, 2);
    for (const e of d.edl.events.filter((x) => x.atSec >= 20 && x.atSec < 28)) {
      expect(slots[e.slot].sings).toBe(true);
      // clip time = fromSec + inSec = song time + the performer's offset
      expect(perf.fromSec + e.inSec).toBeCloseTo(e.atSec + 2, 2);
    }
  });

  it("a preview window is its own valid cut", () => {
    const cut = sliceEdl(d.edl, 38, 52);
    expect(cut.t0).toBeLessThanOrEqual(38);
    let at = 0;
    for (const e of cut.edl.events) {
      expect(e.atSec).toBeCloseTo(at, 2);
      at = e.atSec + e.durSec;
    }
    expect(cut.edl.durationSec).toBeCloseTo(at, 2);
    expect(coverageOf(slots).length).toBe(slots.length);
  });
});

describe("Director's reel as pieces", () => {
  it("a shot with your video plays it; pacing set on a shot follows the shot", async () => {
    const { blankReel } = await import("../repo");
    const { layout } = await import("../reel");
    const { reelSegments } = await import("./timeline");
    const reel = blankReel();
    reel.song = { name: "s", type: "audio/mpeg", durationSec: 30 };
    reel.prompts = [
      { id: "a", prompt: "city at dawn", cinema: {}, refs: [], durationSec: 10, status: "idle", clip: { clipId: "c1", fromSec: 3 } },
      { id: "b", prompt: "rooftop show", cinema: {}, refs: [], durationSec: 10, status: "idle" },
      { id: "c", prompt: "leaving by boat", cinema: {}, refs: [], durationSec: 10, status: "idle" },
    ];
    reel.clips = [{ id: "c1", name: "ride.mp4", durationSec: 40, width: 1920, height: 1080 }];
    reel.directions = [{ ...blankDirection(0, 1, "rapid-fire", 1), promptId: "b", prompt: "neon flicker" }];
    const placed = layout(reel);
    const { segments, directions } = reelSegments(reel, placed, null);
    expect(directions[0].startSec).toBeCloseTo(placed[1].startSec, 3);
    const first = segments.find((s) => s.fromSec < 1)!;
    expect(first.engine).toBe("footage");
    expect(first.footage?.clipId).toBe("c1");
    const src = clipSources(piecesOf(segments, []));
    expect(src.find((x) => x.clipId === "c1")!.fromSec).toBeCloseTo(3, 2);
    const mid = segments.find((s) => s.fromSec >= placed[1].startSec && s.toSec <= placed[1].startSec + 10.01)!;
    expect(mid.engine).toBe("h3");
    expect(mid.brief).toMatch(/rooftop show/);
    expect(mid.brief).toMatch(/neon flicker/);
    // the pacing goes when its shot goes
    const without = reelSegments({ ...reel, prompts: [reel.prompts[0], reel.prompts[2]] }, layout({ ...reel, prompts: [reel.prompts[0], reel.prompts[2]] }), null);
    expect(without.directions).toEqual([]);
  });
});

describe("every moment plays its own piece", () => {
  it("moves an event onto the slot under its middle, keeping its offset inside the piece", async () => {
    const { pinToTime } = await import("./timeline");
    const slots = [
      { index: 0, title: "a", startSec: 0, durSec: 3.4, composition: "b-roll" as const },
      { index: 1, title: "b", startSec: 3.4, durSec: 3.4, composition: "b-roll" as const },
      { index: 2, title: "c", startSec: 6.8, durSec: 2.8, composition: "b-roll" as const },
    ];
    const ev = (atSec: number, durSec: number, slot: number, inSec: number) => ({ id: `e${atSec}`, atSec, durSec, slot, inSec, fx: [], composition: "b-roll" as const, reason: "test" });
    const edl = { events: [ev(0, 1.8, 2, 0), ev(3.4, 2.4, 2, 1), ev(5.8, 2.2, 1, 4), ev(8, 0.4, 2, 1.1)] } as unknown as Parameters<typeof pinToTime>[0];
    const out = pinToTime(edl, slots).events;
    expect(out.map((e) => e.slot)).toEqual([0, 1, 2, 2]);
    expect(out[1].inSec).toBe(1); // fits inside the 3.4 s piece
    expect(out[2].inSec).toBe(0.6); // held inside: 2.8 − 2.2
    expect(out[3]).toEqual(edl.events[3]); // already on its own piece: untouched
    // every piece is used
    expect(new Set(out.map((e) => e.slot))).toEqual(new Set([0, 1, 2]));
  });
});
