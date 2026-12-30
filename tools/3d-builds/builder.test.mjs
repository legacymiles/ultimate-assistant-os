import { afterEach, beforeEach, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { BUILD_MODEL, isBuildModel, opusEnv, runOpus } from "./opus.mjs";
import { LOOP_H, LOOP_W, bestLoop, framesFor, loopFilter, listenerOn, loopPrompt, loopSettings } from "./loop.mjs";
import { NO_WEAPONS, showPrompts, stepToDo, stopFor } from "./worker.mjs";
import { BUILD_MODEL as APP_MODEL } from "../../src/lib/three-d-assets/engine.ts";

let dir;
beforeEach(() => (dir = fs.mkdtempSync(path.join(os.tmpdir(), "3d-builds-"))));
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

const says = (...msgs) => (args) => ((says.last = args), (async function* () { yield* msgs; })());
const answer = (model) => ({ type: "assistant", message: { model, content: [{ type: "text", text: "Working." }] } });
const ok = { type: "result", subtype: "success", result: "done", modelUsage: { [BUILD_MODEL]: {} } };
const run = (query) => runOpus({ prompt: "p", cwd: dir, query, login: { CLAUDE_CODE_OAUTH_TOKEN: "x" } });

describe("the Opus 5.6 lock", () => {
  it("is Opus 5.6, the same in the app and on the PC", () => {
    expect(BUILD_MODEL).toBe("claude-opus-5-6");
    expect(APP_MODEL).toBe(BUILD_MODEL);
    expect(["claude-opus-5-6", "claude-opus-5-6-20261201", "claude-opus-5-6[1m]"].every(isBuildModel)).toBe(true);
    expect(["claude-opus-5-5", "claude-sonnet-5-6", "claude-opus-5-60", "", undefined].some(isBuildModel)).toBe(false);
  });
  it("asks for that model, with no fallback and no subagents", async () => {
    expect((await run(says(answer(BUILD_MODEL), ok))).model).toBe(BUILD_MODEL);
    const { options } = says.last;
    expect(options.model).toBe(BUILD_MODEL);
    expect(options).not.toHaveProperty("fallbackModel");
    expect(options.disallowedTools).toEqual(expect.arrayContaining(["Agent", "Task"]));
  });
  it("refuses work another model did, whoever did how little of it", async () => {
    await expect(run(says(answer("claude-opus-5-5"), ok))).rejects.toThrow(/instead of Opus 5\.6/);
    await expect(run(says(answer(BUILD_MODEL), { ...ok, modelUsage: { [BUILD_MODEL]: {}, "claude-haiku-5-5": {} } }))).rejects.toThrow(/haiku/);
    await expect(run(says(ok))).rejects.toThrow(/No model signed/);
  });
  it("never uses an API key", () => {
    const env = opusEnv({ PATH: "p", ANTHROPIC_API_KEY: "k", ANTHROPIC_BASE_URL: "u", CLAUDE_CODE_USE_BEDROCK: "1" }, { CLAUDE_CODE_OAUTH_TOKEN: "t" });
    expect(env).toMatchObject({ PATH: "p", CLAUDE_CODE_OAUTH_TOKEN: "t", ANTHROPIC_DEFAULT_HAIKU_MODEL: BUILD_MODEL });
    expect(env).not.toHaveProperty("ANTHROPIC_API_KEY");
    expect(env).not.toHaveProperty("ANTHROPIC_BASE_URL");
    expect(env).not.toHaveProperty("CLAUDE_CODE_USE_BEDROCK");
  });
  it("only writes inside the machine's own folder", async () => {
    await run(says(answer(BUILD_MODEL), ok));
    const may = says.last.options.canUseTool;
    expect((await may("Write", { file_path: path.join(dir, "parts.json") })).behavior).toBe("allow");
    expect((await may("Write", { file_path: "C:/Users/someone/x.txt" })).behavior).toBe("deny");
    expect((await may("Bash", { command: "git push" })).behavior).toBe("deny");
  });
  it("says what to do about a sign-in, a full plan and a refusal", async () => {
    const bad = (result) => run(says({ type: "result", subtype: "success", is_error: true, result }));
    await expect(bad("Not logged in · Please run /login")).rejects.toMatchObject({ state: "waiting", signin: true });
    await expect(bad("You've hit your usage limit")).rejects.toMatchObject({ state: "waiting", signin: false });
    await expect(run(says(answer(BUILD_MODEL), { ...ok, stop_reason: "refusal" }))).rejects.toMatchObject({ state: "failed" });
  });
});

describe("the film", () => {
  it("is 1280 x 720 and starts and ends on the same picture", () => {
    expect([LOOP_W, LOOP_H]).toEqual([1280, 720]);
    const s = loopSettings({ frame: "a.png", prompt: "x\n y", seed: 1 });
    expect(s.resolution).toBe("1280x720");
    expect(s.image_start).toEqual(s.image_end);
    expect(s.model_type).toMatch(/^minimax_h3/);
    expect(s.prompt).toBe("x y");
  });
  it("only asks H3 for lengths it can render", () => expect([3, 5, 8].every((n) => (framesFor(n) - 107) % 17 === 0)).toBe(true));
  it("finds the H3 it has to close by its port, and nothing else", () => {
    const table = "  TCP    127.0.0.1:142004  0.0.0.0:0  LISTENING  7\r\n  TCP    127.0.0.1:42004  127.0.0.1:5  ESTABLISHED  8\r\n  TCP    127.0.0.1:42004        0.0.0.0:0              LISTENING       21464\r\n";
    expect(listenerOn(42004, table)).toBe(21464);
    expect(listenerOn(42003, table)).toBe(0);
  });
  it("melts the end into the opening", () => expect(loopFilter({ from: 0, to: 123 })).toMatch(/xfade=transition=fade:duration=0\.25:offset=4\.625/));
  it("loops between two moments that look and move alike, not first to last", () => {
    // A wing swinging once every 80 frames; the 124th frame is mid-swing, nowhere near the first.
    const wing = (f) => Array.from({ length: 40 }, (_, x) => (x < 20 + 18 * Math.sin((f / 80) * 2 * Math.PI) ? 255 : 0));
    const { from, to } = bestLoop(Array.from({ length: 124 }, (_, f) => wing(f)));
    expect(Math.abs(to - 6 - from - 80)).toBeLessThanOrEqual(3); // one swing, to within a pixel
    // Nothing repeats within the shortest film: keep all of it.
    expect(bestLoop(Array.from({ length: 50 }, (_, f) => wing(f)))).toMatchObject({ from: 0, to: 49 });
  });
  it("plays forward and back when nothing in the film repeats", () => {
    // The camera drifts one way for the whole film: no two moments match.
    const cut = bestLoop(Array.from({ length: 124 }, (_, f) => Array.from({ length: 200 }, (_, x) => (x < f ? 255 : 0))));
    expect(cut.mirror).toBe(true);
    expect(cut.to - cut.from).toBeGreaterThanOrEqual(60);
    expect(loopFilter({ from: 0, to: 100, mirror: true })).toMatch(/reverse,trim=start_frame=1:end_frame=99.*concat/);
  });
  it("uses the machine's own motion and keeps it whole in frame", () => {
    expect(loopPrompt({ family: "crab", motion: "it lifts one claw" })).toMatch(/one crab.*it lifts one claw.*locked off/s);
  });
});

describe("the runbook another model reads", () => {
  const BOOK = fs.readFileSync(path.join(import.meta.dirname, "RUNBOOK.md"), "utf8");
  const STEPS = ["concept", "views", "parts", "cad", "threejs", "loop"];

  it("names every step, and nothing the pipeline doesn't have", () => {
    for (const s of STEPS) expect(BOOK, `RUNBOOK.md never mentions the ${s} step`).toMatch(new RegExp(`\\b${s}\\b`));
    // A step added to the pipeline without a row here would leave the runbook quietly wrong.
    expect(BOOK.match(/^\| \d \| `\w+`/gm)?.length).toBe(STEPS.length);
  });

  it("prints a live prompt for every step, so the runbook never has to quote one", () => {
    let out = "";
    showPrompts((line) => (out += line));
    for (const s of STEPS) expect(out, `--prompts shows nothing for ${s}`).toMatch(new RegExp(`\\b${s}\\b`));
    expect(out).toContain(NO_WEAPONS.slice(0, 60)); // the safety rule really does ride along
    expect(out).toContain(BUILD_MODEL);
  });

  it("sends people to --prompts rather than a copy that can go stale", () => {
    expect(BOOK).toContain("worker.mjs --prompts");
    expect(BOOK).toContain("BUILD_MODEL");
  });
});

describe("a build picks up where it stopped", () => {
  const put = (name, text = "x") => (fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true }), fs.writeFileSync(path.join(dir, name), text));
  it("waits out a dropped connection, and asks for a look at anything else", () => {
    for (const m of ["fetch failed", "The operation was aborted due to timeout", "The hub answered 503."]) expect(stopFor(new Error(m)).state).toBe("waiting");
    expect(stopFor(new Error("Cannot read parts.json")).state).toBe("failed");
  });
  it("walks every step in order, from the files alone", () => {
    expect(stepToDo(dir)).toBe("concept");
    put("concept.jpg");
    expect(stepToDo(dir)).toBe("views");
    for (const v of ["plain", "left", "front", "top", "exploded"]) put(`${v}.jpg`);
    expect(stepToDo(dir)).toBe("parts");
    put("parts.json", "{}");
    expect(stepToDo(dir)).toBe("cad");
    put("asset.json", JSON.stringify({ cad: { model: BUILD_MODEL } }));
    expect(stepToDo(dir)).toBe("cad"); // The record says built, but this PC doesn't have the design.
    put("cad/project/design.json", "{}");
    expect(stepToDo(dir)).toBe("threejs");
    put("model.glb");
    expect(stepToDo(dir)).toBe("loop");
    put("loop.mp4");
    expect(stepToDo(dir)).toBe(null);
  });
  it("carries the no-weapons rule", () => expect(NO_WEAPONS).toMatch(/never design a weapon/));
});
