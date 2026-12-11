import { describe, expect, it } from "vitest";
import {
  applyMatch,
  cleanTarget,
  cleanTries,
  compareAsk,
  fallbackPrompt,
  moveOf,
  nextMove,
  parseMatch,
  parseWriter,
  recreationLesson,
  specFromStudy,
  triesUsed,
  writerAsk,
  type Attempt,
  type MatchScore,
  type Recreation,
} from "./recreate";
import type { Study } from "./types";

const T = "2026-12-10T12:00:00.000Z";

const study: Study = {
  id: "st_1",
  source: "https://youtu.be/x",
  title: "Me at the zoo",
  types: ["social-short"],
  summary: "A man talks about elephants.",
  hook: "Deadpan observation.",
  pacing: "One take.",
  audio: "Zoo ambience and voice.",
  dialogue: "",
  textOnScreen: "",
  editing: "None.",
  scenes: [{ start: 0, end: 19, what: "A man stands before the elephant enclosure talking to camera.", camera: "Static medium shot, eye-level.", characters: "A young man.", audio: "Voice." }],
  recreation: { approach: "split-shots", why: "", needs: [], missing: [], steps: [] },
  lessons: [],
  watchedVideo: true,
  model: "m",
  createdAt: T,
};

function rec(attempts: Attempt[] = [], over: Partial<Recreation> = {}): Recreation {
  return {
    id: "rc_1",
    studyId: "st_1",
    title: "Me at the zoo",
    source: "x",
    scene: { index: 0, start: 0, end: 19, what: "A man by the elephants." },
    spec: specFromStudy(study, 0),
    cardId: "cinematic-story",
    target: 8,
    maxAttempts: 3,
    status: "running",
    attempts,
    best: null,
    createdAt: T,
    updatedAt: T,
    ...over,
  };
}

const match = (overall: number): MatchScore => ({ overall, aspects: { subject: { value: overall, note: "" } }, fixes: ["make the man older"], summary: "", by: "m", at: T });

function attempt(n: number, over: Partial<Attempt> = {}): Attempt {
  return {
    n,
    generationId: `gen_${n}`,
    prompt: `prompt ${n}`,
    skill: { cardId: "cinematic-story", cardName: "Cinematic Story", version: 2, from: "version", guideVersion: 1, writer: "m", text: "SKILL", lessonIds: [] },
    changed: "",
    status: "queued",
    createdAt: T,
    ...over,
  };
}

describe("the shot", () => {
  it("reads the camera move from plain words", () => {
    expect(moveOf("Static medium shot, eye-level")).toBe("static");
    expect(moveOf("slow push in on her face")).toBe("push-in");
    expect(moveOf("camera pans left across the street")).toBe("pan-left");
    expect(moveOf("selfie-style handheld")).toBe("handheld");
  });

  it("builds a spec H3 can render: 4–10 s, the scene's action, a framing", () => {
    const s = specFromStudy(study, 0);
    expect(s.durationSec).toBe(10);
    expect(s.action).toContain("elephant enclosure");
    expect(s.framing).toBe("medium shot");
    expect(s.camera.move).toBe("static");
    expect(specFromStudy({ ...study, scenes: [{ ...study.scenes[0], end: 1 }] }, 0).durationSec).toBe(4);
  });
});

describe("the loop", () => {
  it("writes the first attempt, then waits while it renders", () => {
    expect(nextMove(rec(), null)).toEqual({ kind: "write", n: 1 });
    expect(nextMove(rec([attempt(1)]), { status: "queued", frames: 0 }).kind).toBe("wait");
    expect(nextMove(rec([attempt(1)]), { status: "rendering", frames: 0 }).kind).toBe("wait");
  });

  it("compares only once the render's frames are in", () => {
    expect(nextMove(rec([attempt(1)]), { status: "done", frames: 0 }).kind).toBe("wait");
    expect(nextMove(rec([attempt(1)]), { status: "done", frames: 6 })).toEqual({ kind: "compare", index: 0 });
    expect(nextMove(rec([attempt(1)]), { status: "failed", frames: 0 })).toEqual({ kind: "compare", index: 0 });
  });

  it("keeps trying below the target, stops at a match, gives up after the last try", () => {
    expect(nextMove(rec([attempt(1, { status: "compared", match: match(6) })]), null)).toEqual({ kind: "write", n: 2 });
    expect(nextMove(rec([attempt(1, { status: "compared", match: match(8.2) })]), null).kind).toBe("finish");
    const out = nextMove(rec([1, 2, 3].map((n) => attempt(n, { status: "compared", match: match(5 + n / 2) }))), null);
    expect(out).toMatchObject({ kind: "finish", status: "out-of-tries" });
    expect((out as { reason: string }).reason).toContain("attempt 3 at 6.5");
  });

  it("settles status and the best attempt when a result lands", () => {
    const r = rec([attempt(1, { status: "compared", match: match(7) }), attempt(2)]);
    applyMatch(r, 1, { match: match(8.5) }, T);
    expect(r.status).toBe("matched");
    expect(r.best).toBe(1);
    const f = rec([attempt(1)], { maxAttempts: 1 });
    applyMatch(f, 0, { error: "WanGP crashed" }, T);
    expect(f.attempts[0].status).toBe("failed");
    expect(f.status).toBe("running"); // a crash is not a try: the same prompt renders again
  });

  it("re-renders the same prompt after a crash, without spending a try, and stops after two crashes in a row", () => {
    const one = rec([attempt(1, { status: "compared", match: match(5) }), attempt(2, { status: "failed", error: "out of memory" })]);
    expect(nextMove(one, null)).toEqual({ kind: "retry", index: 1 });
    expect(triesUsed(one)).toBe(1);
    const two = rec([attempt(1, { status: "failed" }), attempt(2, { status: "failed", error: "out of memory" })]);
    const stop = nextMove(two, null);
    expect(stop).toMatchObject({ kind: "finish", status: "blocked" });
    expect((stop as { reason: string }).reason).toContain("out of memory");
    // Keep going clears the streak: the crashes before it no longer stop the loop.
    expect(nextMove({ ...two, resumedAt: "2026-12-11T00:00:00.000Z" }, null)).toEqual({ kind: "retry", index: 1 });
  });

  it("clamps the owner's target and tries", () => {
    expect(cleanTarget(12)).toBe(10);
    expect(cleanTarget("x")).toBe(8);
    expect(cleanTries(50)).toBe(12);
    expect(cleanTries(0)).toBe(1);
  });
});

describe("writing and judging", () => {
  it("hands the writer the skill, the knowledge and every earlier attempt with its score", () => {
    const r = rec([attempt(1, { status: "compared", match: match(5.5) })]);
    const ask = writerAsk({ study, rec: r, skillText: "THE CARD TEXT", cardName: "Cinematic Story", knowledge: "### LEARNED", compiled: "COMPILED" });
    expect(ask.system).toContain("THE CARD TEXT");
    expect(ask.user).toContain("### LEARNED");
    expect(ask.user).toContain("ATTEMPT 1 — scored 5.5/10");
    expect(ask.user).toContain("make the man older");
  });

  it("reads the writer's answer and refuses an empty prompt", () => {
    expect(parseWriter('{"prompt":"A young man in a grey jacket stands at a zoo fence, static medium shot","changed":"older"}')?.changed).toBe("older");
    expect(parseWriter('{"prompt":"hi"}')).toBeNull();
    expect(parseWriter("no json")).toBeNull();
  });

  it("writes the judge's fixes into the compiled prompt when no AI can write", () => {
    expect(fallbackPrompt("BASE", undefined)).toEqual({ prompt: "BASE", changed: "" });
    const f = fallbackPrompt("BASE", attempt(1, { match: match(5) }));
    expect(f.prompt).toContain("make the man older");
    expect(f.changed).toContain("judge's fixes");
  });

  it("puts the original's frames before the attempt's, and averages the aspects it judged", () => {
    const ask = compareAsk(rec([attempt(1)]), ["o1", "o2"], ["a1"]);
    expect(ask.images).toEqual(["o1", "o2", "a1"]);
    const m = parseMatch('{"aspects":{"subject":{"value":8,"note":"same man"},"camera":{"value":5,"note":"too wide"},"bogus":{"value":1}},"fixes":["closer framing"],"summary":"close"}', "m", T);
    expect(m?.overall).toBe(6.5);
    expect(m?.fixes).toEqual(["closer framing"]);
    expect(parseMatch('{"aspects":{}}', "m", T)).toBeNull();
  });
});

describe("what it learns", () => {
  it("keeps the matching prompt as an example, and a give-up as a failure naming the weak aspects", () => {
    const won = rec([attempt(1, { status: "compared", match: match(8.4) })], { status: "matched", best: 0 });
    expect(recreationLesson(won, study)).toMatchObject({ kind: "example" });
    expect(recreationLesson(won, study)!.body).toContain("prompt 1");
    const lost = rec([attempt(1, { status: "compared", match: match(5) })], { status: "out-of-tries", best: 0 });
    expect(recreationLesson(lost, study)).toMatchObject({ kind: "failure" });
    expect(recreationLesson(rec(), study)).toBeNull();
  });
});
