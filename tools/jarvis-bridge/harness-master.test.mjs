import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { masterPatch, prepareMaster, startMaster } from "./harness-master.mjs";

const tmp = () => mkdtempSync(join(tmpdir(), "master-"));
const door = async () => ({ url: "http://127.0.0.1:1/v1", token: "ticket", close() {} });
const settle = () => new Promise((r) => setTimeout(r, 30));
const fake = () => {
  const said = [];
  return { said, sessionId: "s1", busy: false, say: (t) => said.push(t), interrupt: async () => {}, stop: async () => {} };
};

describe("the settings", () => {
  it("sends every model request to the router's door and nowhere else", () => {
    const p = Object.fromEntries(masterPatch({ url: "http://127.0.0.1:9/v1", skills: [] }).map((r) => [r.id, r]));
    expect(Object.values(p["llm-pi-ai"].config.providers)).toHaveLength(1);
    expect(p["llm-pi-ai"].config.providers["jarvis-router"].baseURL).toBe("http://127.0.0.1:9/v1");
    expect(p.acp.config).toEqual({ provider: "jarvis-router", model: "router" });
    for (const id of ["llm-deepseek", "llm-deepseek-account", "session-telemetry-otel"]) expect(p[id].disabled).toBe(true);
  });
  it("gives it the owner's rules and skills", () => {
    const home = tmp();
    mkdirSync(join(home, ".claude", "skills"), { recursive: true });
    writeFileSync(join(home, ".claude", "CLAUDE.md"), "Mockups are shown twice.");
    const { dshHome, patch } = prepareMaster({ cwd: tmp(), id: "x", url: "u", dir: tmp(), home });
    expect(readFileSync(join(dshHome, "AGENTS.md"), "utf8")).toContain("Mockups are shown twice.");
    expect(readFileSync(patch, "utf8")).toContain(JSON.stringify(join(home, ".claude", "skills")));
  });
});

describe("the thread", () => {
  const base = { cwd: tmp(), key: "sk-or-test-000000000000", engine: { root: "r", bin: "b" }, openDoor: door };

  it("hands over what was said before the engine was up, and never the key", async () => {
    const agent = fake();
    let given;
    const h = startMaster({ ...base, dir: tmp(), emit: () => {}, startAgent: (o) => { given = o; o.onReady(); return agent; } });
    h.say("build it");
    expect(h.busy).toBe(true);
    await settle();
    expect(agent.said).toEqual(["build it"]);
    expect(JSON.stringify(given.env)).not.toContain(base.key);
    expect(given.env.JARVIS_ROUTER_TICKET).toBe("ticket");
  });
  it("carries on in the built-in builder when the engine dies on the way up", async () => {
    const net = fake();
    const seen = [];
    const h = startMaster({
      ...base, dir: tmp(), emit: (e) => seen.push(e), startNet: () => net,
      startAgent: (o) => {
        setTimeout(() => { o.emit({ kind: "error", message: "it broke" }); o.emit({ kind: "status", status: "ended" }); }, 5);
        return fake();
      },
    });
    h.say("build it");
    // Waits for the outcome, not a fixed time: a loaded laptop takes longer than 30 ms.
    await vi.waitFor(() => expect(net.said).toEqual(["build it"]), { timeout: 4000 });
    expect(seen.some((e) => e.kind === "note" && /it broke/.test(e.text))).toBe(true);
    // The thread itself never ended.
    expect(seen.some((e) => e.status === "ended")).toBe(false);
  });
  it("uses the built-in builder when dsh isn't installed", () => {
    const net = fake();
    let given;
    const h = startMaster({ ...base, engine: null, emit: () => {}, startNet: (o) => { given = o; return net; } });
    expect(given.models).toEqual(["router"]);
    h.say("build it");
    expect(net.said).toEqual(["build it"]);
  });
});

// 30 Dec 2026: a 24/7 run on dsh started `gh auth login --with-token` and no
// rule was asked, because dsh only asks before a command that writes files.
describe("a run nobody is watching", () => {
  const sse = (...chunks) => new Response(chunks.map((c) => `data: ${JSON.stringify(c)}\n\n`).join("") + "data: [DONE]\n\n", { status: 200 });
  const runs = (command) => sse({ choices: [{ delta: { tool_calls: [{ index: 0, id: "c1", function: { name: "PowerShell", arguments: JSON.stringify({ command }) } }] }, finish_reason: "tool_calls" }] });

  it.each(["gh auth login --with-token", "git push origin main"])("never reaches dsh, and refuses %s", async (command) => {
    const replies = [runs(command), sse({ choices: [{ delta: { content: "ok" }, finish_reason: "stop" }] })];
    const events = [];
    const startAgent = vi.fn();
    const h = startMaster({
      cwd: tmp(), key: "sk-or-test-000000000000", engine: { root: "r", bin: "b" }, openDoor: door, startAgent,
      unattended: { roots: [tmp()] }, system: "rules", pauseMs: 0, emit: (e) => events.push(e),
      gate: async () => ({ allow: true, how: "owner" }),
      fetchImpl: async () => replies.shift(),
    });
    h.say("go");
    await vi.waitFor(() => expect(events.some((e) => e.kind === "turn_end")).toBe(true), { timeout: 8000 });
    expect(startAgent).not.toHaveBeenCalled();
    expect(events.find((e) => e.kind === "tool_end")).toMatchObject({ ok: false });
    expect(events.some((e) => e.kind === "note" && /^Blocked /.test(e.text))).toBe(true);
    await h.stop();
  });
});

describe("a chat somebody is watching", () => {
  const sse = (...chunks) => new Response(chunks.map((c) => `data: ${JSON.stringify(c)}\n\n`).join("") + "data: [DONE]\n\n", { status: 200 });
  const runs = (command) => sse({ choices: [{ delta: { tool_calls: [{ index: 0, id: "c1", function: { name: "Bash", arguments: JSON.stringify({ command }) } }] }, finish_reason: "tool_calls" }] });

  it.each(["git push origin main", "gh auth login --with-token", "gh pr merge 3 --squash"])("asks the owner before %s, through the router's door", async (command) => {
    const replies = [runs(command), sse({ choices: [{ delta: { content: "ok" }, finish_reason: "stop" }] })];
    const events = [];
    const asked = [];
    const sent = [];
    const h = startMaster({
      cwd: tmp(), key: "sk-or-test-000000000000", engine: null, openDoor: door, trust: "trusted",
      system: "rules", pauseMs: 0, emit: (e) => events.push(e),
      gate: async (c) => { asked.push(c.risk); return { allow: false, how: "owner" }; },
      fetchImpl: async (url) => { sent.push(url); return replies.shift(); },
    });
    h.say("go");
    await vi.waitFor(() => expect(events.some((e) => e.kind === "turn_end")).toBe(true), { timeout: 8000 });
    expect(asked).toEqual(["grave"]);
    expect(events.find((e) => e.kind === "tool_end")).toMatchObject({ ok: false });
    expect(sent[0]).toBe("http://127.0.0.1:1/v1/chat/completions");
    await h.stop();
  });
});
