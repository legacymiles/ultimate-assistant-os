import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { FREE_LADDER, isKeyFile, makeScrubber, makeTools, modelLadder, safeEnv, startJarvis, trimHistory } from "./harness-jarvis.mjs";

function repo() {
  const dir = mkdtempSync(join(tmpdir(), "hj-"));
  execFileSync("git", ["init", "-q"], { cwd: dir });
  writeFileSync(join(dir, "a.txt"), "one\r\ntwo\r\n");
  writeFileSync(join(dir, ".env.local"), "KEY=super-secret-value\n");
  return dir;
}

const sse = (...chunks) =>
  new Response(chunks.map((c) => `data: ${JSON.stringify(c)}\n\n`).join("") + "data: [DONE]\n\n", { status: 200 });
const says = (content) => sse({ choices: [{ delta: { content }, finish_reason: "stop" }] });
const calls = (name, args) => {
  const json = JSON.stringify(args);
  // Arguments arrive in pieces, which is how every provider sends them.
  return sse(
    { choices: [{ delta: { tool_calls: [{ index: 0, id: "c1", function: { name, arguments: json.slice(0, 5) } }] } }] },
    { choices: [{ delta: { tool_calls: [{ index: 0, function: { arguments: json.slice(5) } }] }, finish_reason: "tool_calls" }] },
  );
};

/** Run one message against scripted replies; resolves when the turn ends. */
async function run(replies, over = {}, text = "go") {
  const events = [];
  const sent = [];
  let ended;
  const over1 = new Promise((r) => { ended = r; });
  const queue = [...replies];
  const j = startJarvis({
    cwd: over.cwd ?? repo(), key: "sk-or-test-key-123456", system: "rules", pauseMs: 0, trust: "trusted",
    gate: async () => ({ allow: false, how: "owner" }),
    emit: (e) => { events.push(e); if (e.kind === "turn_end") ended(); },
    fetchImpl: async (_u, init) => { sent.push(JSON.parse(init.body)); const r = queue.shift(); return typeof r === "function" ? r(init) : r ?? says("done"); },
    ...over,
  });
  j.say(text);
  if (over.during) await over.during(j);
  await over1;
  return { events, sent, j, of: (k) => events.filter((e) => e.kind === k) };
}

describe("the loop", () => {
  it("does what the model asks, shows it the result, and ends on words", async () => {
    const cwd = repo();
    const r = await run([calls("Read", { file_path: "a.txt" }), calls("Edit", { file_path: "a.txt", old_string: "two", new_string: "three" }), says("PR: none")], { cwd });
    expect(readFileSync(join(cwd, "a.txt"), "utf8")).toBe("one\r\nthree\r\n");
    expect(r.of("tool_end").map((e) => e.ok)).toEqual([true, true]);
    expect(r.of("text").at(-1).text).toBe("PR: none");
    expect(r.of("turn_end")[0].error).toBe("");
    expect(r.sent[1].messages.at(-1)).toMatchObject({ role: "tool", tool_call_id: "c1" });
  });

  it("steps to the next free model when one is busy, and never to a paid one", async () => {
    const r = await run([new Response('{"error":{"message":"slow down"}}', { status: 429 }), says("hi")]);
    expect(r.sent.map((s) => s.model)).toEqual(FREE_LADDER.slice(0, 2));
    expect(FREE_LADDER.every((m) => /[:/]free$/.test(m))).toBe(true);
    expect(modelLadder("claude-opus-5-5")).toEqual(FREE_LADDER);
    expect(modelLadder("x/y").slice(1)).toEqual(FREE_LADDER);
  });

  it("calls it a rate limit when all of them are busy, so a build is parked and resumed", async () => {
    const r = await run(Array.from({ length: 20 }, () => () => new Response("{}", { status: 429 })));
    expect(r.of("turn_end")[0].error).toMatch(/rate limit/);
  });

  it("asks before a push to main, and tells the model it was refused", async () => {
    const asked = [];
    const r = await run([calls("Bash", { command: "git push origin main" }), says("ok")], {
      gate: async (c) => { asked.push(c.risk); return { allow: false, how: "owner" }; },
    });
    expect(asked).toEqual(["grave"]);
    expect(r.of("tool_end")[0]).toMatchObject({ ok: false });
    expect(r.sent[1].messages.at(-1).content).toMatch(/owner refused/);
  });

  it("obeys the nobody-is-watching policy", async () => {
    const r = await run([calls("Bash", { command: "git push origin x" }), says("ok")], { unattended: { roots: ["/nowhere"] } });
    expect(r.of("tool_end")[0].output).toMatch(/Blocked/);
  });

  it("stops when the owner interrupts", async () => {
    const hang = (init) => new Promise((_, no) => init.signal.addEventListener("abort", () => no(new Error("aborted"))));
    const r = await run([hang], { during: async (j) => { await new Promise((ok) => setTimeout(ok, 30)); await j.interrupt(); } });
    expect(r.of("turn_end")[0].error).toBe("Interrupted.");
    expect(r.j.busy).toBe(false);
  });

  it("survives arguments that are not JSON", async () => {
    const bad = sse({ choices: [{ delta: { tool_calls: [{ index: 0, id: "c1", function: { name: "Read", arguments: '{"file' } }] } }] });
    const r = await run([bad, says("ok")]);
    expect(r.of("tool_end")[0].ok).toBe(false);
    expect(r.sent[1].messages.at(-2).tool_calls[0].function.arguments).toBe("{}");
  });
});

describe("keys", () => {
  it("never reach a model", async () => {
    const t = makeTools({ cwd: repo() });
    await expect(t.call("Read", { file_path: ".env.local" })).rejects.toThrow(/holds keys/);
    await expect(t.call("Bash", { command: "cat .env.local" })).rejects.toThrow(/holds keys/);
    await expect(t.call("Bash", { command: "cat ./.env" })).rejects.toThrow(/holds keys/);
    expect(await t.call("Grep", { pattern: "super-secret" })).toBe("Nothing found.");
    expect(isKeyFile("x/.env.example")).toBe(false);
    expect(safeEnv({ PATH: "p", GH_TOKEN: "t", OPENROUTER_API_KEY: "k" })).toEqual({ PATH: "p" });
    expect(makeScrubber({ A_KEY: "abcdefghijklmnop" })("x abcdefghijklmnop y")).toBe("x [hidden key] y");
  });

  it("git's env config leaves whole, so git never dies on a count with no keys", () => {
    // A container host injects its proxy this way. The VALUEs are credentials,
    // so they go; the COUNT must go with them or git refuses to start at all.
    const out = safeEnv({
      PATH: "p",
      GIT_CONFIG_COUNT: "1",
      GIT_CONFIG_KEY_0: "http.proxy",
      GIT_CONFIG_VALUE_0: "http://user:pw@proxy",
    });
    // All three leave: the credential does not reach a command, and git is not
    // left with a count it cannot satisfy.
    expect(out).toEqual({ PATH: "p" });
  });
});

describe("tools", () => {
  it("only write inside the folder, and never into the shared node_modules", async () => {
    const t = makeTools({ cwd: repo() });
    await expect(t.call("Write", { file_path: "../out.txt", content: "x" })).rejects.toThrow(/outside/);
    await expect(t.call("Write", { file_path: "node_modules/x.js", content: "x" })).rejects.toThrow(/shared/);
    await expect(t.call("Write", { file_path: "a.txt", content: "x" })).rejects.toThrow(/Read it first/);
    await expect(t.call("Read", { file_path: "../../secret.txt" })).rejects.toThrow(/outside/);
  });

  it("find files, search them and report a failing command", async () => {
    const t = makeTools({ cwd: repo() });
    expect(await t.call("Glob", { pattern: "**/*.txt" })).toBe("a.txt");
    expect(await t.call("Grep", { pattern: "tw." })).toMatch(/a\.txt:2:two/);
    expect(await t.call("Bash", { command: "echo hello" })).toBe("hello");
    await expect(t.call("Bash", { command: "exit 3" })).rejects.toThrow(/Exit code 3/);
    await expect(t.call("Bash", { command: "sleep 20", timeout: 1000 })).rejects.toThrow(/Stopped after/);
  });

  it("drop old output, not the newest, when the talk gets too long", () => {
    const big = (i) => ({ role: "tool", tool_call_id: String(i), content: "x".repeat(1000) });
    const m = trimHistory(Array.from({ length: 10 }, (_, i) => big(i)), 5000, 3);
    expect(m[0].content).toMatch(/removed/);
    expect(m.at(-1).content).toHaveLength(1000);
  });
});
