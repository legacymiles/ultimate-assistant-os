import { describe, expect, it } from "vitest";
import { applyRefRoles, applyStoryboard, gpuMinutes, parseReply, patchShot } from "./protocol";
import type { Production } from "./types";

const base = (): Production => ({
  id: "prod-1234567",
  title: "t",
  workflowId: "micro-drama",
  stage: "cast",
  createdAt: "",
  updatedAt: "",
  intake: {},
  cast: [{ token: "maya", name: "Maya", role: "", images: [], source: "described" }],
  refs: [{ id: "r1", name: "a.jpg", kind: "image", role: "ask" }, { id: "r2", name: "b.jpg", kind: "image", role: "style" }],
  scenes: [],
  turns: [],
  notes: "",
});

const shot = (prompt: string, cast = ["maya"]) => ({ framing: "close-up", move: "push in", action: "x", durationSec: 5, cast, prompt });

describe("parseReply", () => {
  it("reads the director's JSON, even wrapped in prose or a fence", () => {
    const r = parseReply('Sure!\n```json\n{"say":"Plan ready","render":{"shots":["1.1","9","1.2"],"why":"go"},"questions":["a","b","c"]}\n```');
    expect(r.say).toBe("Plan ready");
    expect(r.render).toEqual({ shots: ["1.1", "1.2"], why: "go" });
    expect(r.questions).toHaveLength(2);
  });

  it("treats a non-JSON answer as words", () => {
    expect(parseReply("Just words here.")).toEqual({ say: "Just words here.", questions: [], refRoles: [] });
  });

  it("drops shots without a real prompt and clamps lengths", () => {
    const r = parseReply(JSON.stringify({ say: "", storyboard: { scenes: [{ title: "A", place: "p", shots: [shot("short"), { ...shot("A woman in a red coat walks along a wet pier at night."), durationSec: 99, cast: ["@maya"] }] }] } }));
    expect(r.storyboard!.scenes[0].shots).toHaveLength(1);
    expect(r.storyboard!.scenes[0].shots[0]).toMatchObject({ durationSec: 15, cast: ["maya"] });
  });

  it("accepts a review only with a real shot number and score", () => {
    expect(parseReply('{"say":"x","review":{"shot":"1.2","score":7.25,"notes":"n"}}').review).toEqual({ shot: "1.2", score: 7.3, notes: "n" });
    expect(parseReply('{"say":"x","review":{"shot":"one","score":7}}').review).toBeUndefined();
    expect(parseReply('{"say":"x","review":{"shot":"1.1","score":12}}').review).toBeUndefined();
  });
});

describe("applyStoryboard", () => {
  const P1 = "A barista in a green apron lifts a coffee cup lid in a warm café.";
  it("numbers shots by position and keeps only known cast", () => {
    const p = applyStoryboard(base(), { scenes: [{ title: "One", place: "café", shots: [shot(P1, ["maya", "ghost"]), shot(P1 + " Again.")] }, { title: "Two", place: "street", shots: [shot(P1 + " Later.")] }] });
    expect(p.scenes.flatMap((s) => s.shots.map((x) => x.label))).toEqual(["1.1", "1.2", "2.1"]);
    expect(p.scenes[0].shots[0].cast).toEqual(["maya"]);
    expect(p.scenes[0].durationSec).toBe(10);
    expect(p.stage).toBe("storyboard");
  });

  it("keeps a rendered clip only for the unchanged shot", () => {
    let p = applyStoryboard(base(), { scenes: [{ title: "One", place: "café", shots: [shot(P1), shot(P1 + " B")] }] });
    p = patchShot(p, p.scenes[0].shots[0].id, { status: "done", clipKey: "k1", score: 8 });
    p = patchShot(p, p.scenes[0].shots[1].id, { status: "done", clipKey: "k2" });
    const next = applyStoryboard(p, { scenes: [{ title: "One", place: "café", shots: [shot(P1), shot(P1 + " changed")] }] });
    expect(next.scenes[0].shots[0]).toMatchObject({ status: "done", clipKey: "k1", score: 8 });
    expect(next.scenes[0].shots[1]).toMatchObject({ status: "planned", clipKey: undefined });
  });
});

describe("references", () => {
  it("only fills roles nobody has set", () => {
    const p = applyRefRoles(base(), [{ ref: 1, role: "character", cast: "maya" }, { ref: 2, role: "location" }]);
    expect(p.refs[0]).toMatchObject({ role: "character", castToken: "maya" });
    expect(p.refs[1].role).toBe("style");
  });
});

it("says GPU time plainly", () => {
  expect(gpuMinutes([{ durationSec: 5 }, { durationSec: 10 }] as never)).toBe(18);
});

it("merges a reply split into one object per key", () => {
  const r = parseReply('{"say":"Who is Maya?"},\n{"questions":["Is Maya the barista?"]},\n{"storyboard":null},\n{"render":null},\n{"refRoles":[]}');
  expect(r.say).toBe("Who is Maya?");
  expect(r.questions).toEqual(["Is Maya the barista?"]);
  expect(r.storyboard).toBeUndefined();
});

describe("a director answer in broken JSON", () => {
  it("rescues the words and flags it, instead of showing braces", () => {
    const r = parseReply(`{"say":"Here is a ramp into a "ring" — five runs.","questions":["Which object?"`);
    expect(r.malformed).toBe(true);
    expect(r.say.startsWith("{")).toBe(false);
    expect(r.say).toContain("Here is a ramp");
  });
});
