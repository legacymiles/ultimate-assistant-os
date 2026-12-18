import { describe, expect, it } from "vitest";
import { STARTER_WORKFLOWS } from "./workflows";
import { rankFreeModels, shotsFromTeardown, watchRequestText, watchSystem, hearsAudio, teardownText } from "./reverse";
import { capShots, cardPrompt, cleanIntake, cleanTeardown, findCuts, framesFor, loopShot, MAX_SOURCES, MIN_READ_FRAMES, mergeDraft, parseReReply, readRequestText, readSystem, sampleStep, seenLine, splitLinks, type WatchedSource } from "./reverse";

const src = (over: Partial<WatchedSource> = {}): WatchedSource => ({
  id: "s1",
  title: "Clip",
  platform: "TikTok",
  durationSec: 12,
  width: 1080,
  height: 1920,
  shots: [
    { start: 0, end: 2 },
    { start: 2, end: 7 },
    { start: 7, end: 12 },
  ],
  framesRead: 3,
  ...over,
});

describe("splitLinks", () => {
  it("finds every link in a paste, labels the platform, drops duplicates", () => {
    const got = splitLinks("look https://www.tiktok.com/@a/video/1 and youtu.be/abc and again https://www.tiktok.com/@a/video/1");
    expect(got.map((x) => x.platform)).toEqual(["tiktok", "youtube"]);
    expect(got[0].label).toBe("TikTok");
  });
  it("stops at five", () => {
    const text = Array.from({ length: 8 }, (_, i) => `https://youtube.com/watch?v=${i}`).join(" ");
    expect(splitLinks(text)).toHaveLength(MAX_SOURCES);
  });
  it("returns nothing for plain words", () => {
    expect(splitLinks("make me something like that ad")).toEqual([]);
  });
});

describe("findCuts", () => {
  it("finds the spikes, not the wobble", () => {
    const diffs = Array.from({ length: 40 }, (_, i) => (i === 10 || i === 25 ? 0.6 : 0.03 + (i % 3) * 0.01));
    const shots = findCuts(diffs, 0.5, 20);
    expect(shots).toEqual([
      { start: 0, end: 5 },
      { start: 5, end: 12.5 },
      { start: 12.5, end: 20 },
    ]);
  });
  it("treats a dissolve as one cut", () => {
    const diffs = Array.from({ length: 40 }, () => 0.02);
    diffs[10] = 0.4;
    diffs[11] = 0.7;
    diffs[12] = 0.4;
    expect(findCuts(diffs, 0.5, 20)).toHaveLength(2);
  });
  it("is one shot when nothing cuts, and empty for no video", () => {
    expect(findCuts(Array(20).fill(0.02), 0.5, 10)).toEqual([{ start: 0, end: 10 }]);
    expect(findCuts([], 0.5, 0)).toEqual([]);
  });
  it("never makes shots shorter than the minimum", () => {
    const diffs = Array.from({ length: 30 }, (_, i) => (i % 2 ? 0.9 : 0.01));
    for (const s of findCuts(diffs, 0.25, 7.5)) expect(s.end - s.start).toBeGreaterThanOrEqual(0.5);
  });
});

describe("capShots / sampleStep / framesFor", () => {
  it("merges the shortest shots until under the cap", () => {
    const shots = Array.from({ length: 10 }, (_, i) => ({ start: i, end: i + 1 }));
    const out = capShots(shots, 4);
    expect(out).toHaveLength(4);
    expect(out[0].start).toBe(0);
    expect(out[out.length - 1].end).toBe(10);
  });
  it("samples about 240 times, never closer than a quarter second", () => {
    expect(sampleStep(10)).toBe(0.25);
    expect(sampleStep(600)).toBe(2.5);
  });
  it("shares the frames across videos, longest shots first, in time order", () => {
    const a = [{ start: 0, end: 1 }, { start: 1, end: 9 }, { start: 9, end: 12 }];
    const b = [{ start: 0, end: 4 }, { start: 4, end: 5 }];
    expect(framesFor([a, b], 4)).toEqual([
      [{ shot: 1, at: 5 }, { shot: 2, at: 10.5 }],
      [{ shot: 0, at: 2 }, { shot: 1, at: 4.5 }],
    ]);
  });
  it("spreads several frames through a one-take video so it can still be read", () => {
    const got = framesFor([[{ start: 0, end: 40 }]], 16);
    expect(got[0]).toHaveLength(16);
    expect(got[0][0].at).toBe(1.25);
    expect(got[0][15].at).toBe(38.75);
    const two = framesFor([[{ start: 0, end: 10 }], [{ start: 0, end: 20 }]], 16);
    expect(two.map((x) => x.length)).toEqual([8, 8]);
    // The default share: one take still gives the reader more than the minimum.
    expect(framesFor([[{ start: 0, end: 8 }]])[0].length).toBeGreaterThanOrEqual(MIN_READ_FRAMES);
  });
  it("gives the longest shots the extra frames", () => {
    const got = framesFor([[{ start: 0, end: 2 }, { start: 2, end: 20 }]], 5);
    expect(got[0].filter((f) => f.shot === 1)).toHaveLength(4);
  });
});

describe("teardown", () => {
  it("keeps only a teardown that says something", () => {
    expect(cleanTeardown({})).toBeNull();
    expect(cleanTeardown({ format: "Talking-head explainer" })).toBeNull();
    const t = cleanTeardown({ format: "POV skit", structure: ["hook", "turn"], shots: [{ ref: "1.1", framing: "CU" }, { ref: "x", framing: "bad" }] });
    expect(t?.shots).toEqual([{ ref: "1.1", framing: "CU", move: "", action: "" }]);
  });
  it("tells the reader it cannot hear, and gives it the measured cuts", () => {
    expect(readSystem(1)).toContain("cannot hear the audio");
    expect(readSystem(2)).toContain("pattern they share");
    const text = readRequestText([src({ caption: "my post" })]);
    expect(text).toContain("1.2 2-7s");
    expect(text).toContain('Post text: "my post"');
  });
  it("says what was watched and that audio was not heard", () => {
    const line = seenLine([src(), src({ id: "s2", caption: "hi", framesRead: 5 })]);
    expect(line).toContain("Watched 8 frames from 2 videos");
    expect(line).toContain("6 shots");
    expect(line).toContain("post text of 1");
    expect(line).toContain("audio not heard");
  });
});

describe("parseReReply", () => {
  it("puts an answer split into side-by-side objects back together", () => {
    const r = parseReReply('{"say":"It works because {it loops}.\\n1. Your audio?"},{"questions":["Your audio?"],"ready":false,"brief":""}');
    expect(r).toEqual({ say: "It works because {it loops}.\n1. Your audio?", questions: ["Your audio?"], ready: false, brief: "" });
  });

  it("reads JSON, fenced JSON and plain words", () => {
    expect(parseReReply('{"say":"Got it","questions":["Your face?"],"ready":true,"brief":"A POV skit"}')).toEqual({ say: "Got it", questions: ["Your face?"], ready: true, brief: "A POV skit" });
    expect(parseReReply('```json\n{"say":"Hi"}\n```').say).toBe("Hi");
  });

  it("reads the words out of a model's slightly broken JSON instead of showing braces", () => {
    // Real reply from the live site, 2026-12-17: a stray quote after the questions list.
    const broken = '{"say":"It works because the POV text sets the contract.","questions":["Keep the nine beats?","Will the user bring a song?"]","ready":false,"brief":""}';
    const r = parseReReply(broken);
    expect(r.say).toBe("It works because the POV text sets the contract.");
    expect(r.questions).toEqual(["Keep the nine beats?", "Will the user bring a song?"]);
    expect(r.ready).toBe(false);
    // Cut off mid-way (a token limit): the words so far, still not braces.
    const cut = parseReReply('{"say":"Swap your face in","questions":["Which song?"],"ready":true,"brief":"A POV skit that keeps');
    expect(cut.say).toBe("Swap your face in");
    expect(cut.ready).toBe(true);
    expect(cut.questions).toEqual(["Which song?"]);
    expect(parseReReply("Just words.")).toEqual({ say: "Just words.", questions: [], ready: false, brief: "" });
  });
  it("never puts raw JSON on screen when the shape is odd", () => {
    expect(parseReReply('{"message":"Other key"}').say).toBe("Other key");
  });
});

describe("the draft", () => {
  const base = STARTER_WORKFLOWS[0];
  it("cleans the requirements screen and falls back when too thin", () => {
    const got = cleanIntake([{ kind: "cast", label: "Who stars" }, { kind: "vibe", label: "", choices: ["Dark", "Bright"] }, { kind: "nope", label: "x" }], base.intake);
    expect(got).toEqual([{ kind: "cast", label: "Who stars" }, { kind: "vibe", label: "Vibe", choices: ["Dark", "Bright"] }]);
    expect(cleanIntake([{ kind: "story", label: "Story" }], base.intake)).toBe(base.intake);
  });
  it("keeps the issued id and skill, takes only editable fields", () => {
    const issued = { ...base, id: "my-x-1234", custom: true };
    const merged = mergeDraft(issued, { id: "hijack", name: "  New name  ", category: "music", skill: { ...base.skill, systemPrompt: "too short", version: 99 } });
    expect(merged.id).toBe("my-x-1234");
    expect(merged.name).toBe("New name");
    expect(merged.category).toBe("music");
    expect(merged.skill.systemPrompt).toBe(base.skill.systemPrompt);
    expect(merged.skill.version).toBe(base.skill.version);
  });
});

describe("card + loop", () => {
  it("cuts the loop from the picked shot, else the longest shot of video 1", () => {
    expect(loopShot([src()], ["1.1"])).toEqual({ source: 0, start: 0, end: 2 });
    expect(loopShot([src()], [])).toEqual({ source: 0, start: 2.9, end: 6.1 });
    expect(loopShot([], [])).toBeNull();
  });
  it("asks Flux for new key art, never text or logos", () => {
    const p = cardPrompt("Night Drive POV", null);
    expect(p).toContain("Night Drive POV");
    expect(p).toContain("no text, no logos");
  });
});

describe("watching the whole video (the phone path)", () => {
  const raw = {
    format: "night drive music video",
    structure: ["hook", "drive", "drop"],
    shots: [
      { start: "0:00", end: "0:02.5", framing: "close-up", move: "push in", action: "hands on wheel" },
      { ref: "2", start: 2.5, end: 6, framing: "wide", action: "car passes" },
      { at: "6s", framing: "aerial" },
    ],
  };

  it("keeps shots a video model numbered plainly or not at all, with their times", () => {
    const t = cleanTeardown(raw, { heard: true })!;
    expect(t.heard).toBe(true);
    expect(t.shots.map((x) => x.ref)).toEqual(["1.1", "1.2", "1.3"]);
    expect(t.shots[0]).toMatchObject({ start: 0, end: 2.5 });
    expect(t.shots[2].start).toBe(6);
  });

  it("never claims the sound was heard unless the model could hear", () => {
    expect(cleanTeardown(raw)!.heard).toBeUndefined();
  });

  it("cuts a video the browser couldn't measure from the model's own shot times", () => {
    const t = cleanTeardown(raw)!;
    expect(shotsFromTeardown(t, 1, 10)).toEqual([
      { start: 0, end: 2.5 },
      { start: 2.5, end: 6 },
      { start: 6, end: 10 },
    ]);
    expect(shotsFromTeardown(t, 2, 10)).toEqual([]);
  });

  it("says the whole video was watched and heard, not a frame count", () => {
    const line = seenLine([src({ watchedWhole: true, heard: true, framesRead: 0 })]);
    expect(line).toContain("Watched the whole video start to finish");
    expect(line).toContain("heard the sound");
    expect(line).not.toContain("audio not heard");
  });

  it("tells a model that hears to listen, and one that can't to say it inferred", () => {
    expect(watchSystem(1, true)).toContain("Listen to the audio");
    expect(watchSystem(1, false)).toContain("cannot hear");
    expect(watchRequestText([{ title: "A", platform: "Upload", durationSec: 31.4 }], true)).toContain('"start":0');
    expect(hearsAudio("nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free")).toBe(true);
    expect(hearsAudio("google/gemma-4-31b-it:free")).toBe(false);
  });
});

describe("rankFreeModels — the free list changes under us", () => {
  const m = (id: string, input: string[], price = 0, created = 0) => ({ id, input, promptPrice: price, completionPrice: price, created });
  const live = [
    m("meta/muse-ember-1.1", ["text", "image"], 0.07),
    m("google/gemma-4-31b-it:free", ["text", "image", "video"], 0, 5),
    m("nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free", ["text", "audio", "image", "video"], 0, 3),
    m("new/vision:free", ["text", "image"], 0, 9),
    m("z-ai/glm-5.3:free", ["text"], 0, 7),
  ];

  it("drops a model that stopped being free, keeps the preferred order, then adds any other free model", () => {
    expect(rankFreeModels(live, "video", ["meta/muse-ember-1.1:free", "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free"])).toEqual(["nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free", "google/gemma-4-31b-it:free"]);
    expect(rankFreeModels(live, "image", [])).toEqual(["new/vision:free", "google/gemma-4-31b-it:free", "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free"]);
    expect(rankFreeModels(live, "text", ["z-ai/glm-5.3:free"])[0]).toBe("z-ai/glm-5.3:free");
  });

  it("never offers a paid model", () => {
    expect(rankFreeModels(live, "text").some((id) => !id.endsWith(":free"))).toBe(false);
  });
});

describe("the formula (what repeats, what changes)", () => {
  it("keeps the formula and on-screen text, and puts them first in the teardown text", () => {
    const t = cleanTeardown({
      format: "softness comparison sim",
      structure: ["five runs"],
      formula: { unit: "a capsule slides down a chute, through a ring, into a hole in a pedestal", constant: ["course", "camera"], variable: "softness 0%, 25%, 50%, 75%, 100%", outcomes: ["bounces off the ring", "oozes into the hole"] },
      onScreenText: ["0% SOFT", "100% SOFT"],
    });
    expect(t?.formula?.variable).toContain("25%");
    expect(t?.onScreenText).toEqual(["0% SOFT", "100% SOFT"]);
    const text = teardownText(t!, []);
    expect(text.indexOf("FORMULA")).toBeLessThan(text.indexOf("STRUCTURE"));
    expect(text).toContain("through a ring");
  });
  it("drops a formula with no unit or no variable", () => {
    const t = cleanTeardown({ format: "x", structure: ["a"], formula: { unit: "", variable: "softness" } });
    expect(t?.formula).toBeUndefined();
  });
  it("throws away a model that echoes the shape's own hint instead of reading", () => {
    // Seen live 2026-12-18: the reader answered unit: "one repeat start to finish, every
    // prop/obstacle in order" - the JSON's instruction, not a reading. The real variable and
    // outcomes were still correct, so the formula is kept without the empty unit.
    const t = cleanTeardown({
      format: "x",
      structure: ["a"],
      formula: {
        unit: "one repeat start to finish, every prop/obstacle in order",
        constant: ["what never changes", "the camera angle"],
        variable: "softness 0 to 100%",
        outcomes: ["bounces off", "squeezes through"],
      },
    });
    expect(t?.formula?.unit).toBe("");
    expect(t?.formula?.variable).toContain("softness");
    expect(t?.formula?.constant).toEqual(["the camera angle"]);
    expect(teardownText(t!, [])).not.toContain("One repeat:");
  });

  it("asks the reader for the formula before the shots", () => {
    expect(watchSystem(1, true)).toMatch(/FIRST find the formula/);
    expect(readSystem(1)).toMatch(/EVERY prop, obstacle/);
  });
});
