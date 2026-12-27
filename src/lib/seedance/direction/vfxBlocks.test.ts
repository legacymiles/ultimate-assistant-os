import { describe, expect, it } from "vitest";
import { direct, recut } from "./director";
import { EDM, POP } from "./director.test.helpers";
import { validateEdl } from "./edl";
import { BUILT_IN_PRESETS } from "../presets/library";
import { planFootage, type FootageClip } from "../create/footage";
import {
  PACING,
  RESPONSES,
  acceptSuggestion,
  applyDirections,
  blankDirection,
  blockIssues,
  cleanDirection,
  curveAt,
  duplicateDirection,
  historyOf,
  planSegments,
  protectLip,
  pushHistory,
  redo,
  snapSec,
  suggestDirections,
  triggersFor,
  undo,
  withPacing,
  type DirectionBlock,
  type LipBlock,
  type Performer,
} from "./vfxBlocks";

const preset = (id: string) => BUILT_IN_PRESETS.find((p) => p.id === id)!;
const map = EDM.map;
const beat = 60 / map.bpm;

const clip = (id: string, sec: number, m: number): FootageClip => ({ id, name: id, durationSec: sec, step: 0.5, motion: Array.from({ length: sec * 2 }, () => m) });
const CLIPS = [clip("a", 12, 0.2), clip("b", 10, 0.8), clip("c", 14, 0.5), clip("d", 9, 0.6)];
const plan = planFootage(map, preset("raw-kinetic"), CLIPS);
const input = { map, preset: preset("raw-kinetic"), title: "t", aspectRatio: "16:9" as const };

const block = (start: number, dur: number, id: DirectionBlock["pacing"], extra: Partial<DirectionBlock> = {}, at = 1): DirectionBlock => ({ ...blankDirection(start, dur, id, at), ...extra });
const cutWith = (directions: DirectionBlock[], lips: LipBlock[] = [], slots = plan.slots) => recut({ ...input, blocks: { directions, lips } }, slots);
const inWindow = (d: ReturnType<typeof recut>, from: number, to: number) => d.edl.events.filter((e) => e.atSec >= from - 1e-6 && e.atSec < to - 1e-6);

describe("the ten pacing presets", () => {
  it("run 1 → 10 from calm to intense, each its own behaviour, every effect real", () => {
    expect(PACING.map((p) => p.n)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(new Set(PACING.map((p) => p.behaviour)).size).toBe(10);
    for (const p of PACING) {
      expect(p.name.length).toBeGreaterThan(3);
      expect(p.short.length).toBeGreaterThan(30);
      expect(p.does.length).toBeGreaterThanOrEqual(3);
    }
    // The calm half holds longer than the intense half.
    const avg = (xs: typeof PACING) => xs.reduce((a, p) => a + p.shotBeats[0] + p.shotBeats[1], 0) / xs.length;
    expect(avg(PACING.slice(0, 5))).toBeGreaterThan(avg(PACING.slice(5)) * 1.5);
  });

  it("cut the same stretch ten different ways", () => {
    const from = 16 * beat * 2;
    const to = from + 16 * beat;
    const sigs = PACING.map((p) => {
      const d = cutWith([block(from, to - from, p.id, { response: "beat" })]);
      const ev = inWindow(d, from, to);
      const fx = new Set(ev.flatMap((e) => e.fx.map((f) => f.id)));
      const joins = new Set(ev.map((e) => e.transitionIn?.id).filter(Boolean));
      const motion = ev.map((e) => (e.speed ? e.speed.kind : "") + (e.reverse ? "r" : "") + (e.stutter ? "s" : "")).join("");
      return `${ev.length}|${[...fx].sort().join(",")}|${[...joins].sort().join(",")}|${motion}`;
    });
    expect(new Set(sigs).size).toBe(10);
    // And they really get faster: Slow Burn holds, Rapid Fire cuts.
    const count = (id: DirectionBlock["pacing"]) => inWindow(cutWith([block(from, to - from, id, { response: "beat" })]), from, to).length;
    expect(count("rapid-fire")).toBeGreaterThan(count("pulse"));
    expect(count("pulse")).toBeGreaterThan(count("slow-burn"));
  });

  it("change preset keeps what the owner set and follows the new defaults otherwise", () => {
    const b = { ...blankDirection(0, 4, "slow-burn"), intensity: 0.33 };
    const c = withPacing(b, "rapid-fire");
    expect(c.intensity).toBe(0.33);
    expect(c.response).toBe("beat");
  });
});

describe("music response", () => {
  it("each mode reacts to its own part of the music", () => {
    const from = 0;
    const to = map.durationSec;
    const seen = RESPONSES.map((r) => triggersFor(map, r.id, from, to).length);
    expect(triggersFor(map, "none", from, to)).toEqual([]);
    expect(triggersFor(map, "beat", from, to).length).toBeGreaterThan(triggersFor(map, "bass", from, to).length * 0.5);
    expect(new Set(seen).size).toBeGreaterThanOrEqual(5);
  });

  it("Rapid Fire + Bass Reactive puts its hits on the kicks", () => {
    const from = 32 * beat;
    const to = from + 16 * beat;
    const d = cutWith([block(from, to - from, "rapid-fire", { response: "bass", intensity: 0.9 })]);
    const kicks = map.events.filter((e) => e.kind === "kick" && e.atSec >= from && e.atSec < to && e.strength >= 0.3).map((e) => e.atSec);
    const hits = inWindow(d, from, to).flatMap((e) => e.fx.filter((f) => f.fromSec !== undefined).map((f) => e.atSec + (f.fromSec ?? 0)));
    expect(hits.length).toBeGreaterThan(0);
    const onKick = hits.filter((h) => kicks.some((k) => Math.abs(k - h) < 0.03)).length;
    expect(onKick / hits.length).toBeGreaterThan(0.7);
  });
});

describe("intensity curves", () => {
  it("build grows, slowdown shrinks, stop ends dead, buildUp and fadeOut shape the ends", () => {
    const b = (curve: DirectionBlock["curve"], x: Partial<DirectionBlock> = {}) => ({ ...blankDirection(0, 16, "pulse"), curve, ...x });
    expect(curveAt(b("build"), 15, map)).toBeGreaterThan(curveAt(b("build"), 1, map));
    expect(curveAt(b("slowdown"), 15, map)).toBeLessThan(curveAt(b("slowdown"), 1, map));
    expect(curveAt(b("stop"), 15.9, map)).toBe(0);
    expect(curveAt(b("flat", { buildUp: true }), 0.2, map)).toBeLessThan(0.4);
    expect(curveAt(b("flat", { fadeOut: true }), 15.9, map)).toBeLessThan(0.1);
  });
});

describe("the ten scenarios", () => {
  const lipFrom = 40 * beat;
  const lipTo = lipFrom + 16 * beat;
  const lip: LipBlock = { id: "lip1", startSec: lipFrom, durationSec: lipTo - lipFrom, performerId: "artist" };
  // Coverage with a sung slot exactly under the lip block — what the timeline's generation produces.
  const lipSlots = (() => {
    const slots = plan.slots.map((s) => ({ ...s }));
    return slots.map((s) => ({ ...s, sings: s.startSec < lipTo && s.startSec + s.durSec > lipFrom }));
  })();

  it("1. Slow Burn with no lip sync: long held shots, dissolves, a warming grade", () => {
    const d = cutWith([block(0, 16 * beat, "slow-burn")]);
    const ev = inWindow(d, 0, 16 * beat);
    expect(ev.every((e) => e.durSec >= 8 * beat - 0.05 || e === ev[ev.length - 1])).toBe(true);
    expect(ev.slice(1).every((e) => !e.transitionIn || ["dissolve", "dip-black"].includes(e.transitionIn.id))).toBe(true);
    expect(d.edl.grades.some((g) => g.stack.some((s) => s.id === "warm"))).toBe(true);
  });

  it("2. Rapid Fire over a lip sync: still fast, but the performance plays in sync and the face is left alone", () => {
    const d = recut({ ...input, blocks: { directions: [block(lipFrom, lipTo - lipFrom, "rapid-fire")], lips: [lip] } }, lipSlots);
    const ev = inWindow(d, lipFrom, lipTo);
    expect(ev.length).toBeGreaterThan(8);
    for (const e of ev) {
      expect(e.speed).toBeUndefined();
      expect(e.reverse).toBeUndefined();
      expect(e.stutter).toBeUndefined();
      expect(e.fx.some((f) => ["kaleidoscope", "mirror", "pixelate", "glitch"].includes(f.id))).toBe(false);
      const slot = lipSlots[e.slot];
      expect(slot.sings).toBe(true);
      // Pinned to the song: in-point = time since the sung slot began.
      expect(e.inSec).toBeCloseTo(e.atSec - slot.startSec, 2);
    }
    expect(d.adapted?.length ?? 0).toBeGreaterThanOrEqual(0);
  });

  it("3. several blocks through one song each re-cut only their own stretch", () => {
    const plain = cutWith([]);
    const blocks = [block(4 * beat, 8 * beat, "weightless"), block(24 * beat, 8 * beat, "impact-cuts"), block(56 * beat, 8 * beat, "chaos")];
    const d = cutWith(blocks);
    expect(validateEdl(d.edl, plan.slots).filter((p) => p.kind === "error")).toEqual([]);
    const outside = (e: { atSec: number }) => !blocks.some((b) => e.atSec >= b.startSec - 0.5 && e.atSec < b.startSec + b.durationSec + 0.5);
    const a = plain.edl.events.filter(outside).map((e) => `${e.atSec}:${e.slot}`);
    const b = d.edl.events.filter(outside).map((e) => `${e.atSec}:${e.slot}`);
    expect(b).toEqual(a);
  });

  it("4. several lip blocks with different performers each get their own segment and engine", () => {
    const performers: Performer[] = [
      { id: "p1", name: "Video take", kind: "video", clipId: "c123", offsetSec: 0, durationSec: 200 },
      { id: "p2", name: "Avatar", kind: "image", image: "data:image/jpeg;base64,AAAA", offsetSec: 0, durationSec: 0 },
    ];
    const segs = planSegments({ durationSec: map.durationSec, directions: [], lips: [{ id: "l1", startSec: 10, durationSec: 8, performerId: "p1" }, { id: "l2", startSec: 30, durationSec: 6, performerId: "p2" }], performers, film: "A night drive." });
    const s1 = segs.find((s) => s.fromSec === 10)!;
    const s2 = segs.find((s) => s.fromSec === 30)!;
    expect(s1.performer?.id).toBe("p1");
    expect(s1.engine).toBe("footage");
    expect(s2.performer?.id).toBe("p2");
    expect(s2.engine).toBe("h3-lipsync");
    expect(s2.brief).toMatch(/mouth clearly visible/);
  });

  it("5 + 6. into and out of a performance: the pieces either side know, and the cut blends", () => {
    const segs = planSegments({ durationSec: map.durationSec, directions: [block(lipFrom - 8, 8, "slow-burn", { prompt: "Rain on a window." })], lips: [lip], performers: [], film: "" });
    const before = segs.find((s) => Math.abs(s.toSec - lipFrom) < 0.01)!;
    const after = segs.find((s) => Math.abs(s.fromSec - lipTo) < 0.01)!;
    expect(before.transition).toBe("into-performance");
    expect(before.brief).toMatch(/Rain on a window/);
    expect(after.transition).toBe("out-of-performance");
    const d = recut({ ...input, blocks: { directions: [block(lipFrom - 8, 8 + 4 * beat, "slow-burn")], lips: [lip] } }, lipSlots);
    const atEdge = d.edl.events.find((e) => Math.abs(e.atSec - lipFrom) < 0.02);
    expect(atEdge?.transitionIn?.id).toBe("morph-dissolve");
  });

  it("7. compatible blocks overlap and share; incompatible ones are flagged and the newer wins", () => {
    const a = block(0, 16 * beat, "slow-burn", {}, 1);
    const b = block(8 * beat, 16 * beat, "pulse", {}, 2);
    const c = block(8 * beat, 16 * beat, "chaos", {}, 3);
    expect(blockIssues([a, b])[0].kind).toBe("overlap");
    expect(blockIssues([a, c]).find((i) => i.kind === "conflict")?.text).toMatch(/Chaos Mode \(the newer block\) wins/);
    const d = cutWith([a, b]);
    const shared = inWindow(d, 8 * beat, 16 * beat);
    // Pulse leads the cut; Slow Burn's signature push is layered in.
    expect(shared.some((e) => e.fx.some((f) => f.id === "slow-push"))).toBe(true);
  });

  it("8. moving or resizing a block moves its effect with it", () => {
    const b = block(8 * beat, 8 * beat, "rapid-fire");
    const moved = { ...b, startSec: 48 * beat };
    const d1 = cutWith([b]);
    const d2 = cutWith([moved]);
    expect(inWindow(d1, 8 * beat, 16 * beat).length).toBeGreaterThan(inWindow(d2, 8 * beat, 16 * beat).length);
    expect(inWindow(d2, 48 * beat, 56 * beat).length).toBeGreaterThan(inWindow(d1, 48 * beat, 56 * beat).length);
    const copy = duplicateDirection([b], b.id, map.durationSec);
    expect(copy).toHaveLength(2);
    expect(copy[1].startSec).toBeCloseTo(16 * beat, 2);
  });

  it("9. editing one block changes only the segments it covers — the rest keep their key", () => {
    const base = { durationSec: map.durationSec, lips: [lip], performers: [], film: "A city at night." };
    const blocks = [block(4, 6, "weightless", { prompt: "Floating paper." }), block(60, 8, "explosive", { prompt: "Fireworks." })];
    const a = planSegments({ ...base, directions: blocks });
    const b = planSegments({ ...base, directions: [blocks[0], { ...blocks[1], prompt: "Fireworks over the river." }] });
    const changed = b.filter((s, i) => a[i]?.key !== s.key);
    expect(a.length).toBe(b.length);
    expect(changed.length).toBeGreaterThan(0);
    expect(changed.every((s) => s.fromSec >= 59 && s.toSec <= 69)).toBe(true);
  });

  it("10. briefs carry identity and continuity, and never the whole timeline", () => {
    const segs = planSegments({ durationSec: map.durationSec, directions: [block(4, 6, "weightless", { prompt: "Floating paper." }), block(60, 8, "explosive", { prompt: "Fireworks." })], lips: [], performers: [], film: "A city at night." });
    for (const s of segs) {
      expect(s.brief).toMatch(/Same people, same clothes/);
      expect(s.toSec - s.fromSec).toBeLessThanOrEqual(10.01);
    }
    const early = segs.find((s) => s.fromSec >= 4 && s.toSec <= 10)!;
    expect(early.brief).toMatch(/Floating paper/);
    expect(early.brief).not.toMatch(/Fireworks/);
  });
});

describe("lip-sync protection", () => {
  it("swaps face-breaking effects for ones around the artist, and says why", () => {
    const { event, adapted } = protectLip({ id: "e", atSec: 1, durSec: 1, slot: 0, inSec: 0, composition: "performance", reason: "", fx: [{ id: "kaleidoscope", intensity: 1 }, { id: "camera-shake", intensity: 1 }], speed: { kind: "constant", rate: 2 }, stutter: { sliceSec: 0.1, repeats: 3 } });
    expect(event.fx.map((f) => f.id)).toEqual(["light-burst", "camera-shake"]);
    expect(event.fx[1].intensity).toBeLessThanOrEqual(0.35);
    expect(event.speed).toBeUndefined();
    expect(event.stutter).toBeUndefined();
    expect(adapted.map((a) => a.why).join(" ")).toMatch(/face/);
  });
});

describe("the AI Director", () => {
  it("suggests real places from the song, with a preset, prompt, intensity and response", () => {
    const s = suggestDirections(map, []);
    expect(s.length).toBeGreaterThanOrEqual(3);
    for (const x of s) {
      expect(x.prompt.length).toBeGreaterThan(10);
      expect(x.reason).toMatch(/\d:\d\d/);
      expect(x.intensity).toBeGreaterThan(0);
    }
    expect(s.some((x) => x.pacing === "explosive")).toBe(true);
  });

  it("never covers a block the owner placed, and approving makes a real block", () => {
    const mine = block(0, map.durationSec, "flow-state");
    expect(suggestDirections(map, [mine])).toEqual([]);
    const one = suggestDirections(POP.map, [])[0];
    const b = acceptSuggestion(one);
    expect(b.pacing).toBe(one.pacing);
    expect(b.suggested).toBe(true);
    expect(validateEdl(recut({ ...input, map: POP.map, blocks: { directions: [b], lips: [] } }, direct({ ...input, map: POP.map }).slots).edl, direct({ ...input, map: POP.map }).slots).filter((p) => p.kind === "error")).toEqual([]);
  });
});

describe("editing", () => {
  it("snaps to beats and bars", () => {
    const bar = map.bars[4];
    expect(snapSec(bar + 0.05, map)).toBeCloseTo(bar, 3);
    expect(snapSec(bar + beat + 0.04, map)).toBeCloseTo(bar + beat, 2);
  });

  it("undo and redo", () => {
    let h = historyOf(1);
    h = pushHistory(h, 2);
    h = pushHistory(h, 3);
    h = undo(h);
    expect(h.present).toBe(2);
    h = redo(h);
    expect(h.present).toBe(3);
    h = undo(undo(h));
    h = pushHistory(h, 9);
    expect(h.future).toEqual([]);
  });

  it("a stored block survives a round trip, and junk falls back instead of throwing", () => {
    const b = block(3, 5, "hypnotic-loop", { prompt: "Spirals." });
    expect(cleanDirection(JSON.parse(JSON.stringify(b)))).toEqual(b);
    expect(cleanDirection({ startSec: 1, durationSec: 2, pacing: "nope", response: 7 })?.pacing).toBe("slow-burn");
    expect(cleanDirection({ startSec: "x" })).toBeNull();
  });

  it("every preset over both songs gives a valid, flash-safe cut", () => {
    for (const song of [EDM, POP]) {
      const base = direct({ ...input, map: song.map });
      for (const p of PACING) {
        const d = recut({ ...input, map: song.map, blocks: { directions: [blankDirection(song.map.durationSec * 0.3, song.map.durationSec * 0.3, p.id)], lips: [{ id: "l", startSec: song.map.durationSec * 0.45, durationSec: 6 }] } }, base.slots);
        expect(validateEdl(d.edl, base.slots).filter((x) => x.kind === "error")).toEqual([]);
      }
    }
  });

  it("applyDirections with nothing to do changes nothing", () => {
    const d = direct(input);
    expect(applyDirections(d.edl, { map, directions: [], coverage: d.slots }).edl).toBe(d.edl);
  });
});
