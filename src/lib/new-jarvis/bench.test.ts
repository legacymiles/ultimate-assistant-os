import { describe, expect, it } from "vitest";

import { emptyThread } from "@/lib/new-jarvis/harness/model";
import type { Turn } from "@/lib/new-jarvis/harness/types";
import { benchBuild, benchState, benchSteps } from "./bench";
import type { Block, Step } from "./types";

const step = (over: Partial<Step>): Step => ({ id: "s", n: 1, tool: "work_start", route: "", args: {}, summary: "", status: "ok", ...over });
const block = (steps: Step[], media?: Block["media"]) => ({ steps, media });

describe("benchBuild", () => {
  it("finds the newest build, its app and the mockup that came with it", () => {
    const got = benchBuild([
      block([step({ result: { threadId: "old" } })]),
      block([step({ args: { app: "baby-no-scroll" }, result: { threadId: "new" } })], [{ kind: "image", name: "picked", thumb: "data:x" }]),
      block([step({ tool: "work_check", result: { threadId: "new" } })]),
    ]);
    expect(got).toEqual({ threadId: "new", app: "baby-no-scroll", picture: "data:x" });
  });
  it("ignores a build that never started", () => {
    expect(benchBuild([block([step({ status: "failed", result: { threadId: "x" } }), step({ result: {} })])])).toBeNull();
  });
});

describe("benchState", () => {
  it("puts a question before everything else", () => {
    expect(benchState("asking", { kind: "running" }, true).kind).toBe("asking");
  });
  it("calls a finished change ready, not live", () => {
    expect(benchState("done", { kind: "review", what: "Bigger button" }, false)).toEqual({ kind: "ready", word: "Ready for you", what: "Bigger button", checked: true });
  });
  it("knows a change nobody has checked", () => {
    const review = { kind: "review", what: "x" } as const;
    expect(benchState("done", review, false, { verify: { state: "idle" } })).toMatchObject({ checked: false });
    expect(benchState("done", review, false, { verify: { state: "passed" } })).toMatchObject({ checked: true });
  });
  it("follows it onto the live site, and never says live when it is not", () => {
    const at = (state: "working" | "live" | "merged" | "held" | "failed") =>
      benchState("done", { kind: "review", what: "x" }, false, { publish: { state, step: "Saving 3 files", why: "w", pr: "", url: "https://a.test/x" } });
    expect(at("working")).toMatchObject({ kind: "publishing", step: "Saving 3 files" });
    expect(at("live")).toMatchObject({ kind: "live", word: "Live", url: "https://a.test/x" });
    expect(at("merged")).toMatchObject({ word: "Merged", why: "w" });
    expect(at("held")).toMatchObject({ kind: "unpublished", held: true });
    expect(at("failed")).toMatchObject({ kind: "unpublished", held: false, why: "w" });
  });
  it("says why it stopped", () => {
    expect(benchState("failed", { kind: "failed", why: "No model answered." }, false)).toMatchObject({ kind: "ended", why: "No model answered." });
    const busy = { kind: "failed", why: "turn failed: 429: Every free model is at its rate limit" } as const;
    expect(benchState("done", busy, false, { verify: { state: "passed" } })).toMatchObject({ kind: "ready", checked: true });
    expect(benchState("unfinished", busy, false, { verify: { state: "idle" } })).toMatchObject({ kind: "ended", why: expect.stringContaining("free AI models") });
  });
  it("does not call a lost connection a stopped build", () => {
    expect(benchState("reconnecting", { kind: "running" }, false).kind).toBe("building");
  });
});

describe("the steps on the bench", () => {
  const turn = (over: object) => ({ id: "t1", at: 1, prompt: "", text: "", thinking: "", tools: [], gates: [], plan: [], notes: [], status: "done", ms: 0, usd: 0, error: "", ...over }) as Turn;

  it("lists the builder's plan, in its own words, when there is one", () => {
    const plan = [{ text: "Make it taller", status: "completed" }, { text: "Test it", status: "in_progress" }, { text: "Show you", status: "pending" }];
    expect(benchSteps({ ...emptyThread(), turns: [turn({ plan })] }).map((s) => [s.text, s.state])).toEqual([["Make it taller", "done"], ["Test it", "now"], ["Show you", "next"]]);
  });

  it("never shows the READY line as a step", () => {
    const steps = benchSteps({ ...emptyThread(), turns: [turn({ text: "Made it taller.\n\nREADY: The bar is twice as tall." })] });
    expect(steps.map((s) => s.text)).toEqual(["Made it taller."]);
  });
});
