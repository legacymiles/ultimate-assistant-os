import { describe, expect, it } from "vitest";
import type { StoryState } from "./treatment/story";
import {
  applyHandoff,
  buildHandoff,
  handoffSummary,
  handoffWarning,
  isEmpty,
  isFresh,
  isUntouched,
  type CreateHandoff,
} from "./handoff";
import { BUILT_IN_PRESETS } from "./presets/library";
import { blankScore, type Score, type ScoreShot } from "./score";
import { blankPrompt } from "./reel";
import { blankReel } from "./repo";
import type { Reel } from "./types";

// ----- fixtures --------------------------------------------------------------

const NOW = new Date("2026-12-06T12:00:00.000Z");

function shot(over: Partial<ScoreShot> = {}): ScoreShot {
  return {
    id: "sh1",
    title: "Opening",
    atSec: 0,
    action: "she steps off the kerb into the rain",
    because: "the first downbeat",
    framing: "wide",
    move: "static",
    cameraNote: "",
    lensMm: 35,
    aperture: "f/2.0",
    location: "the street",
    beats: [],
    link: "cut",
    carry: "",
    endsOn: "",
    references: [],
    cast: [],
    locked: false,
    ...over,
  };
}

function score(over: Partial<Score> = {}): Score {
  return {
    ...blankScore(null),
    name: "Night Drive",
    logline: "one night, one block, one argument with the weather",
    aspectRatio: "9:16",
    shots: [shot(), shot({ id: "sh2", atSec: 6, action: "the window fogs" })],
    lipsync: [{ id: "lip1", startSec: 2, durationSec: 4 }],
    ...over,
  };
}

const handoff = (over: Partial<CreateHandoff> = {}): CreateHandoff => ({
  at: NOW.toISOString(),
  idea: "a rooftop at 2am",
  aspect: "16:9",
  ...over,
});

// ----- what Create hands over ------------------------------------------------

describe("buildHandoff", () => {
  it("drops 'auto' rather than storing it as a look", () => {
    const h = buildHandoff({ look: "auto", presetId: "raw-kinetic", now: NOW });
    expect(h.look).toBeUndefined();
    expect(h.cut).toBe("raw-kinetic");
  });

  it("refuses a look id the library does not have", () => {
    const h = buildHandoff({ look: "not-a-look" as never, now: NOW });
    expect(h.look).toBeUndefined();
  });

  it("carries a mix id whole, because a mix is one string", () => {
    const h = buildHandoff({ presetId: "mix:larger-than-life+raw-kinetic@62", now: NOW });
    expect(h.cut).toBe("mix:larger-than-life+raw-kinetic@62");
  });

  it("trims the idea and defaults the shape", () => {
    const h = buildHandoff({ idea: "  a rooftop at 2am \n", now: NOW });
    expect(h.idea).toBe("a rooftop at 2am");
    expect(h.aspect).toBe("16:9");
  });

  it("carries the song's name and length but never a file", () => {
    const h = buildHandoff({ song: { name: "night-drive.mp3", durationSec: 204 }, now: NOW });
    expect(h.song).toEqual({ name: "night-drive.mp3", durationSec: 204 });
    expect(JSON.stringify(h)).not.toContain("File");
  });

  it("leaves out a board with no shots in it", () => {
    const h = buildHandoff({ score: score({ shots: [] }), now: NOW });
    expect(h.score).toBeUndefined();
  });

  it("is empty when Create was never used", () => {
    expect(isEmpty(buildHandoff({ now: NOW }))).toBe(true);
    expect(isEmpty(buildHandoff({ idea: "a rooftop", now: NOW }))).toBe(false);
  });
});

describe("isFresh", () => {
  it("accepts a handoff written moments ago", () => {
    expect(isFresh(handoff(), new Date("2026-12-06T12:05:00.000Z"))).toBe(true);
  });

  it("lets go of one from last week", () => {
    expect(isFresh(handoff(), new Date("2026-12-13T12:00:00.000Z"))).toBe(false);
  });

  it("treats an unreadable date as stale rather than throwing", () => {
    expect(isFresh(handoff({ at: "not a date" }), NOW)).toBe(false);
  });
});

// ----- what it reads as ------------------------------------------------------

describe("handoffSummary", () => {
  it("leads with the shot count, then the rails, then the track", () => {
    const line = handoffSummary(
      handoff({
        look: "cinematic-realism",
        cut: "raw-kinetic",
        song: { name: "Night Drive", durationSec: 204 },
        score: score(),
      }),
      BUILT_IN_PRESETS,
    );
    expect(line.startsWith("2 shots")).toBe(true);
    expect(line).toContain("Raw Kinetic");
    expect(line).toContain("Night Drive");
  });

  it("counts one shot in the singular", () => {
    const line = handoffSummary(handoff({ score: score({ shots: [shot()] }) }), BUILT_IN_PRESETS);
    expect(line).toBe("1 shot");
  });

  it("names both halves of a mix", () => {
    const line = handoffSummary(
      handoff({ cut: "mix:larger-than-life+raw-kinetic@62" }),
      BUILT_IN_PRESETS,
    );
    expect(line).toContain("Larger Than Life");
    expect(line).toContain("Raw Kinetic");
  });

  it("falls back to the idea rather than an empty line", () => {
    expect(handoffSummary(handoff(), BUILT_IN_PRESETS)).toBe("the idea you wrote");
  });
});

// ----- whose reel is it ------------------------------------------------------

describe("isUntouched", () => {
  it("is true for the reel a blank Director opens with", () => {
    expect(isUntouched(blankReel())).toBe(true);
  });

  const worked: [string, (r: Reel) => Reel][] = [
    ["a written prompt", (r) => ({ ...r, prompts: [{ ...r.prompts[0], prompt: "she turns" }] })],
    ["a reference image", (r) => ({ ...r, prompts: [{ ...r.prompts[0], refs: [{ id: "r1", name: "her.jpg", kind: "image" as const, type: "image/jpeg" }] }] })],
    ["a camera rail on a shot", (r) => ({ ...r, prompts: [{ ...r.prompts[0], cinema: { style: "x" } }] })],
    ["a second shot", (r) => ({ ...r, prompts: [...r.prompts, blankPrompt()] })],
    ["a direction", (r) => ({ ...r, direction: "a rooftop" })],
    ["a song", (r) => ({ ...r, song: { name: "a.mp3", type: "audio/mpeg", durationSec: 10 } })],
    ["a lip-sync range", (r) => ({ ...r, lipsync: [{ id: "l1", startSec: 0, durationSec: 3 }] })],
    ["a reel-wide camera rail", (r) => ({ ...r, cinema: { style: "x" } })],
    ["a chosen look", (r) => ({ ...r, look: "anime" as const })],
    ["a chosen cut", (r) => ({ ...r, cut: "raw-kinetic" })],
  ];

  for (const [what, make] of worked) {
    it(`is false once there is ${what}`, () => {
      expect(isUntouched(make(blankReel()))).toBe(false);
    });
  }
});

// ----- what arrives ----------------------------------------------------------

describe("applyHandoff", () => {
  it("sets the rails the Director inherits from", () => {
    const r = applyHandoff(blankReel(), handoff({ look: "anime", cut: "raw-kinetic" }));
    expect(r.look).toBe("anime");
    expect(r.cut).toBe("raw-kinetic");
    expect(r.direction).toBe("a rooftop at 2am");
  });

  it("leaves a rail Create never answered alone", () => {
    const start: Reel = { ...blankReel(), look: "claymation", cut: "velvet-noir" };
    const r = applyHandoff(start, handoff({ idea: "" }));
    expect(r.look).toBe("claymation");
    expect(r.cut).toBe("velvet-noir");
  });

  it("brings the song's name and length, and no way to play it", () => {
    const r = applyHandoff(blankReel(), handoff({ song: { name: "night-drive.mp3", durationSec: 204 } }));
    expect(r.song?.name).toBe("night-drive.mp3");
    expect(r.song?.durationSec).toBe(204);
    expect(r.song?.url).toBeUndefined();
    expect(r.song?.peaks).toBeUndefined();
  });

  it("lays the planned board out as prompts on the timeline", () => {
    const r = applyHandoff(blankReel(), handoff({ score: score() }));
    expect(r.prompts).toHaveLength(2);
    expect(r.prompts[0].prompt).toBe("she steps off the kerb into the rain");
    // Shot two starts at 6s, so shot one runs exactly that long.
    expect(r.prompts[0].durationSec).toBe(6);
    expect(r.prompts[0].status).toBe("idle");
  });

  it("brings the board's lip sync across as its own ranges", () => {
    const r = applyHandoff(blankReel(), handoff({ score: score() }));
    expect(r.lipsync).toEqual([{ id: "lip1", startSec: 2, durationSec: 4 }]);
    r.lipsync[0].startSec = 99;
    // A copy, not the score's own array — editing the timeline must not reach
    // back into the plan it came from.
    expect(score().lipsync[0].startSec).toBe(2);
  });

  it("takes the board's name, logline and shape", () => {
    const r = applyHandoff(blankReel(), handoff({ aspect: "16:9", score: score() }));
    expect(r.name).toBe("Night Drive");
    expect(r.direction).toBe("one night, one block, one argument with the weather");
    expect(r.aspectRatio).toBe("9:16");
  });

  it("keeps the reel's id, so the handoff edits the reel rather than replacing it", () => {
    const start = blankReel();
    const r = applyHandoff(start, handoff({ score: score() }));
    expect(r.id).toBe(start.id);
    expect(r.created_at).toBe(start.created_at);
  });

  it("does not mutate the reel it was given", () => {
    const start = blankReel();
    const before = JSON.stringify(start);
    applyHandoff(start, handoff({ score: score(), look: "anime" }));
    expect(JSON.stringify(start)).toBe(before);
  });
});

// ----- what the offer admits to ----------------------------------------------

describe("handoffWarning", () => {
  it("names the shots it would lose, with the count", () => {
    const reel: Reel = { ...blankReel(), prompts: [blankPrompt(), blankPrompt(), blankPrompt()] };
    expect(handoffWarning(handoff({ score: score() }), reel)).toContain("all 3 shots");
  });

  it("says 'the one shot' rather than 'all 1 shots'", () => {
    expect(handoffWarning(handoff({ score: score() }), blankReel())).toContain("the one shot");
  });

  it("mentions the lip sync only when there is some to lose", () => {
    const bare = handoffWarning(handoff({ score: score() }), blankReel());
    expect(bare).not.toContain("lip sync");
    const lipped: Reel = { ...blankReel(), lipsync: [{ id: "l1", startSec: 0, durationSec: 2 }] };
    expect(handoffWarning(handoff({ score: score() }), lipped)).toContain("lip sync");
  });

  it("stays quiet about a rail the handoff agrees with", () => {
    const reel: Reel = { ...blankReel(), look: "anime", cut: "raw-kinetic" };
    const line = handoffWarning(handoff({ look: "anime", cut: "velvet-noir", idea: "" }), reel);
    expect(line).toContain("the VFX editing style");
    expect(line).not.toContain("the art style");
  });

  it("reads as a list once there is more than one cost", () => {
    const reel: Reel = { ...blankReel(), look: "anime", aspectRatio: "16:9" };
    const line = handoffWarning(
      handoff({ look: "claymation", cut: "raw-kinetic", idea: "a rooftop at 2am" }),
      reel,
    );
    expect(line).toBe("It would change the art style and the VFX editing style and rewrite the one-line direction.");
  });

  it("admits when it would cost nothing", () => {
    const reel: Reel = { ...blankReel(), look: "anime", cut: "raw-kinetic", direction: "a rooftop at 2am" };
    expect(handoffWarning(handoff({ look: "anime", cut: "raw-kinetic" }), reel)).toBe(
      "Nothing here would change — this reel already matches it.",
    );
  });

  it("names the shape it would switch to", () => {
    expect(handoffWarning(handoff({ aspect: "9:16", idea: "" }), blankReel())).toContain("9:16");
  });
});

describe("a story going to the Director", () => {
  const clip = { id: "c1", name: "a.mp4", durationSec: 5, width: 1920, height: 1080 };
  const story = { card: { title: "Night Drive", chapters: [{ id: "0.0-10.0", type: "storyline", text: "They drive.", clips: ["c1"], startSec: 0, durSec: 10, pacing: "pulse", intensity: 0.5, picked: false }] } } as unknown as StoryState;
  it("takes their videos and the story, and waits for it to be accepted", () => {
    const h = buildHandoff({ story, clips: [clip], score: score(), now: NOW });
    expect(h.score).toBeUndefined();
    const r = applyHandoff(blankReel(), h);
    expect([r.story, r.clips?.length, r.laid]).toEqual([story, 1, undefined]);
    expect(isUntouched(r)).toBe(false);
    expect(handoffSummary(h, [])).toContain('your story "Night Drive"');
  });
  it("without videos arrives already on the timeline, paced", () => {
    const r = applyHandoff(blankReel(), buildHandoff({ story, score: score(), now: NOW }));
    expect(r.laid).toBeTruthy();
    expect(r.directions?.[0].pacing).toBe("pulse");
  });
});
