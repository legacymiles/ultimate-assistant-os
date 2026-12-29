import { describe, expect, it } from "vitest";
import { EDM, POP } from "../direction/director.test.helpers";
import { builtInById } from "../presets/library";
import type { UserClip } from "../types";
import type { ClipLook } from "../vfx/look";
import { sliceEdl } from "./timeline";
import { finishEdit, hookWords, outcomeLine, receiptOf, refused } from "./vfxEdit";
import { editFromClips } from "./yourVideos";

const user = (id: string, durationSec: number, motion: number): UserClip => ({ id, name: `${id}.mp4`, durationSec, width: 1920, height: 1080, motion: Array(Math.ceil(durationSec * 2)).fill(motion) });
const look = (id: string, dur: number, o: Partial<Record<Exclude<keyof ClipLook, "id" | "cuts">, number>>): ClipLook => {
  const n = Math.ceil(dur * 2);
  const row = (v = 0) => Array(n).fill(v) as number[];
  return { id, durationSec: dur, step: 0.5, person: row(o.person), height: row(o.height), face: row(o.face), faces: row(o.faces), camera: row(o.camera ?? 0.05), track: row(o.track ?? 0.9), move: row(o.move ?? 0.2), light: row(o.light ?? 0.25), shine: row(o.shine), focus: row(o.focus ?? 1), warm: row(), cuts: [] };
};
const singer = { person: 0.95, height: 0.9, face: 0.25, faces: 1 };
const CLIPS = [user("artist", 40, 0.5), user("artist2", 30, 0.7), user("street", 8, 0.1), user("chain", 6, 0.2)];
const LOOKS = new Map([look("artist", 40, singer), look("artist2", 30, { ...singer, light: 0.5 }), look("street", 8, {}), look("chain", 6, { focus: 2.6, shine: 0.01 })].map((l) => [l.id, l]));
const make = (preset = "detonation-theory", clips = CLIPS, looks: Map<string, ClipLook> | undefined = LOOKS, s = POP, words = "") =>
  editFromClips({ map: s.map, preset: builtInById(preset)!, title: "Night Drive", aspectRatio: "16:9", lines: s.lines, clips, looks, vision: words })!;

describe("the finished cut", () => {
  it("carries the style's techniques and keeps the timeline exact", () => {
    const e = make();
    expect(e.finish.techniques.map((t) => t.id)).toContain("shockwave-punch-in");
    let t = 0;
    for (const ev of e.direction.edl.events) {
      expect(ev.atSec).toBeCloseTo(t, 2);
      t = ev.atSec + ev.durSec;
      expect(e.sources.some((s) => s.slot === ev.slot)).toBe(true);
      expect(e.plan.slots[ev.slot]).toBeTruthy();
    }
    expect(t).toBeCloseTo(POP.map.durationSec, 1);
  });

  it("uses B-roll for a reason, never twice, never on a drop, and remembers what it covers", () => {
    const only = [user("artist", 40, 0.5), user("artist2", 30, 0.7), user("reel", 60, 0.05)];
    const reel = look("reel", 60, {});
    for (let i = 0; i < 40; i++) Object.assign(reel, { focus: reel.focus.map((v, k) => (k % 20 >= 10 ? 2.6 : v)) });
    const e = make("velvet-suspension", only, new Map([...LOOKS, ["reel", reel]].filter(([k]) => k !== "street" && k !== "chain") as [string, ClipLook][]), EDM);
    const b = e.finish.broll!;
    for (const c of b.cutaways) {
      expect(c.why.length).toBeGreaterThan(12);
      expect(e.direction.edl.events[c.event].covers).toBeDefined();
    }
    const keys = b.cutaways.map((c) => `${c.clipId}@${c.fromSec}`);
    expect(new Set(keys).size).toBe(keys.length);
    const broll = e.direction.edl.events.reduce((a, ev, i) => a + (/performance|action/.test(b.roles[i]) ? 0 : ev.durSec), 0);
    expect(broll / EDM.map.durationSec).toBeLessThan(0.6);
  });

  it("invents nothing when there is no B-roll, and says what to film", () => {
    const e = make("detonation-theory", CLIPS.slice(0, 2), new Map([...LOOKS].slice(0, 2)));
    expect(e.finish.broll!.cutaways).toEqual([]);
    expect(e.finish.broll!.missing.map((m) => m.need).join(" ")).toMatch(/wide shot of the place/);
  });

  it("still edits when the PC could not watch the clips", () => {
    const e = make("detonation-theory", CLIPS, new Map());
    expect(e.finish.broll).toBeNull();
    expect(e.finish.techniques.length).toBeGreaterThan(0);
  });

  it("adds no effects to a music video director style unless they are asked for by name", () => {
    expect(make("golden-hour-road").finish.vfx).toBeNull();
    expect(make("golden-hour-road", CLIPS, LOOKS, POP, "put rain in it").finish.techniques.map((t) => t.id)).toEqual(["weather-rain"]);
  });

  it("keeps effects lined up when a stretch is cut out for a preview", () => {
    const { edl } = make("memory-in-motion").direction;
    const { edl: cut } = sliceEdl(edl, 20, 34);
    expect(cut.events[0].vfxIn).toBeUndefined();
    for (const e of cut.events) for (const u of e.vfx ?? []) {
      expect(u.toSec).toBeLessThanOrEqual(e.durSec + 0.001);
      if (u.with !== undefined) expect(cut.events[u.with]).toBeTruthy();
    }
  });
});

describe("effects picked by hand", () => {
  const pinned = (pins: { fromSec: number; toSec: number; techniques: string[] }[], preset = "detonation-theory") => {
    const e = make(preset);
    return finishEdit({ edl: e.direction.edl, map: POP.map, preset: builtInById(preset)!, title: "t", looks: LOOKS, sources: e.sources.map((s) => ({ slot: s.slot, clipId: s.clipId, fromSec: s.fromSec })), pins, cutaways: false });
  };
  const inside = (f: ReturnType<typeof pinned>, from: number, to: number) => f.edl.events.filter((e) => !e.layer && e.atSec + e.durSec / 2 >= from && e.atSec + e.durSec / 2 < to);

  it("puts exactly the picked effect on that stretch, and nothing the style wanted", () => {
    const f = pinned([{ fromSec: 10, toSec: 20, techniques: ["smoke-pass"] }]);
    const used = inside(f, 10, 20).flatMap((e) => (e.vfx ?? []).map((u) => u.technique));
    expect(new Set(used)).toEqual(new Set(["smoke-pass"]));
  });
  it("leaves a stretch clean when the owner says clean", () => {
    const f = pinned([{ fromSec: 10, toSec: 20, techniques: [] }]);
    expect(inside(f, 10, 20).flatMap((e) => e.vfx ?? [])).toEqual([]);
    expect(f.edl.events.some((e) => e.vfx?.length)).toBe(true);
  });
  it("works under a style that has no effects of its own", () => {
    const f = pinned([{ fromSec: 10, toSec: 20, techniques: ["smoke-pass"] }], "golden-hour-road");
    expect(inside(f, 10, 20).some((e) => e.vfx?.length)).toBe(true);
    expect(f.edl.events.filter((e) => e.atSec > 21).flatMap((e) => e.vfx ?? [])).toEqual([]);
  });
});

describe("words", () => {
  it("hears a no", () => {
    expect(refused("fire everywhere but no lightning and no glitches")).toEqual(expect.arrayContaining(["voltage-skin-wrap"]));
    expect(refused("fire everywhere")).toEqual([]);
    expect(refused("No glitches. Heavy on the drop.")).toEqual(expect.arrayContaining(["signal-corruption", "prism-transition", "rgb-separation"]));
  });
  it("takes lettering from the hook's own line", () => {
    expect(hookWords(POP.lines, POP.map)!.split(" ").length).toBeLessThanOrEqual(3);
    expect(hookWords(null, POP.map)).toBeUndefined();
  });
});

describe("the receipt", () => {
  const o = {
    ok: true, done: 2, swapped: 1, skipped: 0, failed: 1,
    uses: [
      { event: "a", atSec: 9, technique: "smoke-pass", effect: "concrete-smoke", state: "done" as const },
      { event: "b", atSec: 3, technique: "smoke-pass", effect: "concrete-smoke", state: "swapped" as const, used: "fog-frame", why: "nobody could be cut out" },
      { event: "c", atSec: 5, technique: "shockwave-punch-in", effect: "shockwave-punch", state: "done" as const },
      { event: "d", atSec: 6, technique: "shockwave-punch-in", effect: "shockwave-punch", state: "failed" as const, why: "MemoryError: x" },
    ],
  };
  it("never uses a clip that was removed, even though it was looked at", () => {
    for (const id of ["concrete-atmosphere", "detonation-theory", "iced-out-illusions"]) {
      const e = make(id, CLIPS.slice(0, 2));
      expect([...new Set(e.sources.map((s) => s.clipId))].filter((c) => c !== "artist" && c !== "artist2")).toEqual([]);
    }
  });

  it("adds up per technique, with times and a reason a person can read", () => {
    expect(receiptOf(o)).toEqual([
      expect.objectContaining({ technique: "smoke-pass", done: 1, swapped: 1, at: [3, 9], why: "nobody could be cut out" }),
      expect.objectContaining({ technique: "shockwave-punch-in", done: 1, left: 1, why: "it broke on this shot, so the shot was left as it was" }),
    ]);
  });
  it("never calls a cut without its effects finished", () => {
    expect(outcomeLine({ ok: false, why: "The effects engine stopped." }, "Riot Frame")).toMatch(/NOT in it/);
    expect(outcomeLine(o, "Riot Frame")).toBe("3 effects are in the picture, 1 swapped for one the shot could carry; 1 left out.");
    expect(outcomeLine(null, "x")).toBe("");
  });
});
