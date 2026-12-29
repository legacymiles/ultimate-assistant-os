import { describe, expect, it } from "vitest";
import { direct } from "../direction/director";
import { DEFAULT_COVERAGE } from "../direction/coverage";
import { offlineInterpretation } from "../direction/lyrics";
import { POP } from "../direction/director.test.helpers";
import { BUILT_IN_PRESETS } from "../presets/library";
import { placeShots, toStoryboard } from "../score";
import type { AudioTimeline } from "../audio/timeline";
import { applyCoverage, changedLine, parseIntent, presetFromText, replyFor, scoreFrom, type CreateRef } from "./plan";

const timeline: AudioTimeline = {
  name: "Test",
  durationSec: POP.map.durationSec,
  bpm: POP.map.bpm,
  bpmConfidence: 0.9,
  key: "C major",
  keyConfidence: 0.5,
  brightness: "mid",
  percussion: "mid",
  dynamics: "steady",
  density: "mid",
  analyzer: "dsp",
  grid: { bpm: POP.map.bpm, beats: [], downbeats: [], beatsPerBar: 4, period: 60 / POP.map.bpm, confidence: 0.9 },
  sections: [],
  hits: [],
  lines: POP.lines,
  lyricSource: "pasted",
};

const refs: CreateRef[] = [
  { name: "artist.jpg", role: "artist" },
  { name: "street.jpg", role: "place" },
];

describe("choosing a director from words", () => {
  it("by name, then by genre, else nothing", () => {
    expect(presetFromText("make it velvet suspension please")?.id).toBe("velvet-suspension");
    expect(presetFromText("a gritty drill track")?.id).toBe("streetframe-collage");
    expect(presetFromText("it's a country song about my dad")?.id).toBe("golden-hour-road");
    expect(presetFromText("walking home after the city sleeps")).toBeNull();
  });
});

describe("follow-ups", () => {
  it("reads more/less of a kind of footage", () => {
    expect(parseIntent("more b-roll please").coverage).toEqual([{ kind: "broll", by: 12 }]);
    expect(parseIntent("less of the artist singing, more close-ups").coverage).toEqual([
      { kind: "performance", by: -12 },
      { kind: "detail", by: 12 },
    ]);
    expect(parseIntent("the b-roll is great").coverage).toBeUndefined();
  });

  it("reads surprise, takes, frame and director", () => {
    expect(parseIntent("no surprises this time").surprise).toBe(0);
    expect(parseIntent("try another take").variation).toBe(true);
    expect(parseIntent("make it vertical for reels").aspect).toBe("9:16");
    expect(parseIntent("use Iced Out Illusions instead").preset?.id).toBe("iced-out-illusions");
  });

  it("keeps the mix at 100 whatever is asked", () => {
    const m = applyCoverage(DEFAULT_COVERAGE, [{ kind: "broll", by: 12 }, { kind: "performance", by: -30 }]);
    expect(Object.values(m).reduce((a, b) => a + b, 0)).toBe(100);
    expect(m.broll).toBeGreaterThan(DEFAULT_COVERAGE.broll);
  });
});

describe("the reply and the score", () => {
  const preset = BUILT_IN_PRESETS[0];
  const d = direct({ map: POP.map, preset, title: "Test", aspectRatio: "16:9", lines: POP.lines, interpretation: offlineInterpretation(POP.lines), vision: "walking home" });

  it("says what it heard and the plan in three lines", () => {
    const r = replyFor(d, POP.map, preset, refs);
    expect(r.heard).toMatch(/^Heard it: 96 BPM/);
    expect(r.heard).toContain("chorus lands at 1:00");
    expect(r.plan).toHaveLength(3);
    expect(r.plan[2].text).toContain("your photo");
    expect(r.meta).toContain(preset.name);
  });

  it("never promises a filmed picture when it is cutting their own videos", () => {
    for (const p of BUILT_IN_PRESETS) {
      const own = direct({ map: POP.map, preset: p, title: "Test", aspectRatio: "16:9", lines: POP.lines, vision: "a horse", surprise: 0.9 });
      const r = replyFor(own, POP.map, p, refs, 4);
      const said = r.plan.map((x) => x.text).join(" ");
      expect(said, p.id).toContain("your 4 videos");
      expect(said, p.id).not.toMatch(/surprise|B-roll|your photo|on camera/);
      for (const s of own.slots) for (const image of [s.surprise?.image, s.broll?.shot]) if (image) expect(said.toLowerCase(), p.id).not.toContain(image.toLowerCase());
      expect(r.meta, p.id).not.toMatch(/\d+ shots/);
    }
    expect(replyFor(d, POP.map, preset, refs, 1).plan[0].text).toContain("uses your video,");
  });

  it("names what a follow-up changed", () => {
    const after = direct({ map: POP.map, preset: BUILT_IN_PRESETS[2], title: "Test", aspectRatio: "9:16", lines: POP.lines, surprise: 0 });
    const line = changedLine(d, after, preset.name, BUILT_IN_PRESETS[2].name)!;
    expect(line).toContain("Chrome Havoc");
    expect(line).toContain("9:16");
  });

  it("becomes a Score the film pipeline can render", () => {
    const score = scoreFrom(d, timeline, preset, { title: "Test", vision: "walking home", refs, renderingPrompt: "photoreal" });
    const placed = placeShots(score);
    expect(placed).toHaveLength(d.slots.length);
    for (const p of placed) expect(p.fault, p.shot.id).toBeNull();
    // The artist's photo rides on every shot that sings.
    for (const p of placed.filter((x) => x.sings)) expect(p.shot.references).toContain(1);
    expect(score.cast[0].subject).toBe(1);
    expect(score.lipsync.length).toBeGreaterThan(0);
    const board = toStoryboard(score);
    expect(board.shots).toHaveLength(d.slots.length);
    expect(board.shots.every((s) => (s.prompt ?? "").length > 50)).toBe(true);
  });
});
