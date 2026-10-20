import { describe, expect, it } from "vitest";
import {
  EMPTY_AGENTS,
  AgentError,
  beat,
  claim,
  control,
  createAgent,
  decide,
  editAgent,
  fail,
  nextUp,
  normalizeAgents,
  parseReport,
  phaseOf,
  progress,
  raiseBar,
  report,
  release,
  say,
  scorecardMet,
  sweep,
  workerOnline,
  noteWorker,
  type AgentsDoc,
} from "./agents";

const T0 = "2026-10-19T12:00:00.000Z";
const at = (min: number) => new Date(new Date(T0).getTime() + min * 60_000).toISOString();

function oneAgent(over: Partial<Parameters<typeof createAgent>[1]> = {}) {
  return createAgent(
    EMPTY_AGENTS,
    {
      goal: "Find and backtest an HFT bot in EA World",
      scorecard: [
        { label: "Profit factor", target: 1.5, better: "higher", unit: "" },
        { label: "Max drawdown", target: 15, better: "lower", unit: "%" },
      ],
      ...over,
    },
    T0,
  );
}

describe("createAgent", () => {
  it("refuses an agent with no goal or no scorecard", () => {
    expect(() => createAgent(EMPTY_AGENTS, { goal: "x", scorecard: [{ label: "a" }] }, T0)).toThrow(AgentError);
    expect(() => createAgent(EMPTY_AGENTS, { goal: "a real goal here", scorecard: [] }, T0)).toThrow(/scorecard/);
  });

  it("starts running, defaults to over-achieve and asks before every risk", () => {
    const { agent } = oneAgent();
    expect(agent.status).toBe("running");
    expect(agent.overachieve).toBe(true);
    expect(agent.askBefore).toContain("live-trading");
    expect(agent.scorecard.map((c) => c.id)).toEqual(["profit-factor", "max-drawdown"]);
  });

  it("gives duplicate scorecard labels distinct ids", () => {
    const { agent } = createAgent(EMPTY_AGENTS, { goal: "make it fast please", scorecard: [{ label: "Speed" }, { label: "Speed" }] }, T0);
    expect(new Set(agent.scorecard.map((c) => c.id)).size).toBe(2);
  });
});

describe("the step loop", () => {
  it("claims, beats, reports and rests", () => {
    const { doc, agent } = oneAgent();
    const c = claim(doc, "vps", T0);
    expect(c.job?.agent.id).toBe(agent.id);
    expect(c.job?.step).toBe(1);
    expect(c.job?.prompt).toContain("<scorecard>");
    expect(c.job?.prompt).toContain('"profit-factor"');
    // Nobody else can claim it while it is in flight.
    expect(claim(c.doc, "vps", T0).job).toBeNull();

    const b = beat(c.doc, agent.id, "vps", ["→ Bash: run backtest"], at(1));
    expect(b.stop).toBe(false);
    expect(b.doc.agents[0].live?.lines).toEqual(["→ Bash: run backtest"]);

    const r = report(b.doc, agent.id, "vps", { summary: "Ran a first backtest.", scores: { "profit-factor": 1.2, "max-drawdown": 22, bogus: 9 } }, at(5));
    const a = r.agents[0];
    expect(a.inFlight).toBeUndefined();
    expect(a.steps).toBe(1);
    expect(a.scorecard[0].value).toBe(1.2);
    expect(a.scorecard[0].best).toBe(1.2);
    expect(scorecardMet(a)).toBe(false);
    // Resting: not next up until the rest is over.
    expect(nextUp(r, at(6))).toBeNull();
    expect(nextUp(r, at(8))?.id).toBe(agent.id);
  });

  it("a beat from a paused agent tells the worker to stop", () => {
    const { doc, agent } = oneAgent();
    const c = claim(doc, "vps", T0);
    const p = control(c.doc, agent.id, "pause", at(1));
    expect(beat(p, agent.id, "vps", [], at(2)).stop).toBe(true);
    expect(beat(c.doc, agent.id, "someone-else", [], at(2)).stop).toBe(true);
  });

  it("keeps the best on a lower-is-better line", () => {
    const { doc, agent } = oneAgent();
    let d = claim(doc, "vps", T0).doc;
    d = report(d, agent.id, "vps", { summary: "a", scores: { "max-drawdown": 20 } }, at(1));
    d = claim(d, "vps", at(10)).doc;
    d = report(d, agent.id, "vps", { summary: "b", scores: { "max-drawdown": 30 } }, at(11));
    expect(d.agents[0].scorecard[1].value).toBe(30);
    expect(d.agents[0].scorecard[1].best).toBe(20);
  });

  it("over-achieves: a passing scorecard raises the bar and levels up", () => {
    const { doc, agent } = oneAgent();
    let d = claim(doc, "vps", T0).doc;
    d = report(d, agent.id, "vps", { summary: "beat it", best: "PF 1.8, DD 9%", scores: { "profit-factor": 1.8, "max-drawdown": 9 } }, at(1));
    const a = d.agents[0];
    expect(a.status).toBe("running");
    expect(a.level).toBe(1);
    expect(a.scorecard[0].target).toBeCloseTo(1.65);
    expect(a.scorecard[1].target).toBeCloseTo(13.5);
    expect(a.best?.text).toBe("PF 1.8, DD 9%");
  });

  it("without over-achieve, a passing scorecard means done", () => {
    const { doc, agent } = oneAgent({ overachieve: false });
    let d = claim(doc, "vps", T0).doc;
    d = report(d, agent.id, "vps", { summary: "beat it", scores: { "profit-factor": 2, "max-drawdown": 5 } }, at(1));
    expect(d.agents[0].status).toBe("done");
    expect(claim(d, "vps", at(30)).job).toBeNull();
  });

  it("respects the day's step budget and resets it the next day", () => {
    const { doc, agent } = oneAgent({ budget: { stepsPerDay: 1, restMinutes: 0 } });
    let d = claim(doc, "vps", T0).doc;
    d = report(d, agent.id, "vps", { summary: "one" }, at(1));
    expect(phaseOf(d.agents[0], at(2))).toBe("budget");
    expect(claim(d, "vps", at(2)).job).toBeNull();
    expect(claim(d, "vps", "2026-10-20T00:01:00.000Z").job?.step).toBe(2);
  });

  it("round-robins between agents", () => {
    let d: AgentsDoc = oneAgent().doc;
    d = createAgent(d, { goal: "second agent goal", scorecard: [{ label: "x", target: 1 }], budget: { restMinutes: 0 } }, at(1)).doc;
    const first = claim(d, "vps", at(2));
    const id1 = first.job!.agent.id;
    d = report(first.doc, id1, "vps", { summary: "s" }, at(3));
    const second = claim(d, "vps", at(30));
    expect(second.job!.agent.id).not.toBe(id1);
  });
});

describe("approval cards", () => {
  it("an ask stops the agent until the owner answers, and the answer reaches the next step", () => {
    const { doc, agent } = oneAgent();
    let d = claim(doc, "vps", T0).doc;
    d = report(d, agent.id, "vps", { summary: "ready", ask: { action: "Open a demo account at a broker", why: "forward test", risk: "accounts" } }, at(1));
    const a = d.agents[0];
    expect(a.status).toBe("waiting");
    expect(a.approvals[0].risk).toBe("accounts");
    expect(claim(d, "vps", at(30)).job).toBeNull();
    expect(() => control(d, agent.id, "resume", at(31))).toThrow(/approval/);

    d = decide(d, agent.id, a.approvals[0].id, true, "use the free one", at(32));
    expect(d.agents[0].status).toBe("running");
    const next = claim(d, "vps", at(33)).job!;
    expect(next.decisions).toHaveLength(1);
    expect(next.prompt).toContain("APPROVED: Open a demo account");
    expect(next.prompt).toContain("use the free one");
    // Delivered once, not every step.
    const after = report(claim(d, "vps", at(33)).doc, agent.id, "vps", { summary: "ok" }, at(34));
    expect(claim(after, "vps", at(60)).job!.decisions).toHaveLength(0);
  });

  it("cannot answer the same card twice", () => {
    const { doc, agent } = oneAgent();
    let d = claim(doc, "vps", T0).doc;
    d = report(d, agent.id, "vps", { summary: "x", ask: { action: "spend $10", why: "data", risk: "money" } }, at(1));
    const id = d.agents[0].approvals[0].id;
    d = decide(d, agent.id, id, false, "", at(2));
    expect(() => decide(d, agent.id, id, true, "", at(3))).toThrow(/Already/);
  });
});

describe("interrupted, retry after review", () => {
  it("a step that goes quiet past its lease is interrupted, never silently retried", () => {
    const { doc, agent } = oneAgent();
    const c = claim(doc, "vps", T0);
    const lease = c.doc.agents[0].inFlight!.leaseUntil;
    expect(sweep(c.doc, lease)).toBe(c.doc);
    const s = sweep(c.doc, at(60));
    expect(s.agents[0].status).toBe("interrupted");
    expect(s.agents[0].interrupted?.step).toBe(1);
    expect(claim(s, "vps", at(61)).job).toBeNull();
    expect(() => control(s, agent.id, "resume", at(62))).toThrow(/Retry after review/);

    const r = control(s, agent.id, "retry", at(63));
    expect(r.agents[0].status).toBe("running");
    const job = claim(r, "vps", at(64)).job!;
    expect(job.step).toBe(2);
    expect(job.prompt).toMatch(/interrupted partway/);
  });

  it("a failure the worker saw is interrupted with its reason", () => {
    const { doc, agent } = oneAgent();
    const c = claim(doc, "vps", T0);
    const f = fail(c.doc, agent.id, "vps", "Claude Code exited with code 1", at(2));
    expect(f.agents[0].status).toBe("interrupted");
    expect(f.agents[0].interrupted?.reason).toMatch(/code 1/);
  });

  it("a late report after the sweep changes nothing but the log", () => {
    const { doc, agent } = oneAgent();
    const c = claim(doc, "vps", T0);
    const s = sweep(c.doc, at(60));
    const r = report(s, agent.id, "vps", { summary: "late", scores: { "profit-factor": 9 } }, at(61));
    expect(r.agents[0].status).toBe("interrupted");
    expect(r.agents[0].scorecard[0].value).toBeUndefined();
  });
});

describe("owner messages and edits", () => {
  it("what the owner says reaches the next step exactly once", () => {
    const { doc, agent } = oneAgent();
    const d = say(doc, agent.id, "Only test on EURUSD", T0);
    const c = claim(d, "vps", at(1));
    expect(c.job!.prompt).toContain("Only test on EURUSD");
    expect(c.doc.agents[0].notes).toEqual([]);
  });

  it("an edit keeps measurements on surviving lines", () => {
    const { doc, agent } = oneAgent();
    let d = claim(doc, "vps", T0).doc;
    d = report(d, agent.id, "vps", { summary: "x", scores: { "profit-factor": 1.2 } }, at(1));
    d = editAgent(d, agent.id, { scorecard: [{ id: "profit-factor", label: "Profit factor", target: 2 }, { label: "Trades", target: 300 }] }, at(2));
    expect(d.agents[0].scorecard[0].value).toBe(1.2);
    expect(d.agents[0].scorecard[0].target).toBe(2);
    expect(d.agents[0].notes[0]).toMatch(/scorecard/);
  });
});

describe("scorecard math", () => {
  it("progress is 0..1 in both directions", () => {
    expect(progress({ id: "a", label: "a", target: 2, start: 2, better: "higher", unit: "", value: 1 })).toBe(0.5);
    expect(progress({ id: "a", label: "a", target: 10, start: 10, better: "lower", unit: "%", value: 15 })).toBe(0.5);
    expect(progress({ id: "a", label: "a", target: 10, start: 10, better: "lower", unit: "%", value: 25 })).toBe(0);
    expect(progress({ id: "a", label: "a", target: 1, start: 1, better: "higher", unit: "check", value: 0 })).toBe(0);
  });

  it("raising leaves check lines alone", () => {
    const [c] = raiseBar([{ id: "c", label: "c", target: 1, start: 1, better: "higher", unit: "check" }]);
    expect(c.target).toBe(1);
  });
});

describe("parseReport", () => {
  it("reads the tagged block, ignoring chatter and fences", () => {
    const r = parseReport('Did things.\n<report>\n```json\n{"summary":"ok","scores":{"pf":"1.4","live":true},"ask":{"action":"buy data","why":"ticks","risk":"money"}}\n```\n</report>');
    expect(r?.summary).toBe("ok");
    expect(r?.scores).toEqual({ pf: 1.4, live: 1 });
    expect(r?.ask?.risk).toBe("money");
  });

  it("returns null on nothing usable", () => {
    expect(parseReport("no json here")).toBeNull();
    expect(parseReport("<report>{broken</report>")).toBeNull();
  });
});

describe("normalize and worker", () => {
  it("survives junk", () => {
    expect(normalizeAgents(null).agents).toEqual([]);
    expect(normalizeAgents({ agents: [{ id: "x" }, 5] }).agents[0].log).toEqual([]);
  });

  it("knows when the worker is offline", () => {
    const d = noteWorker(EMPTY_AGENTS, { name: "vps" }, T0);
    expect(workerOnline(d, at(1))).toBe(true);
    expect(workerOnline(d, at(10))).toBe(false);
  });
});

describe("website agents (runner: cloud)", () => {
  const cloudAgent = () =>
    createAgent(EMPTY_AGENTS, { goal: "Research free certifications near me", runner: "cloud", scorecard: [{ label: "Sources", target: 10 }] }, T0);

  it("get the gentle free-model budget and their own prompt", () => {
    const { doc, agent } = cloudAgent();
    expect(agent.runner).toBe("cloud");
    expect(agent.budget.stepsPerDay).toBe(8);
    const job = claim(doc, "cloud", T0, "cloud").job!;
    expect(job.prompt).toContain("<search>");
    expect(job.prompt).toContain("<notebook>");
    expect(job.prompt).not.toContain("software-factory");
  });

  it("are never taken by the VPS worker, and VPS agents never by the website", () => {
    const { doc } = cloudAgent();
    expect(claim(doc, "vm", T0, "vps").job).toBeNull();
    const vps = createAgent(EMPTY_AGENTS, { goal: "backtest some bots please", scorecard: [{ label: "PF", target: 1.5 }] }, T0).doc;
    expect(claim(vps, "cloud", T0, "cloud").job).toBeNull();
  });

  it("keep their notebook between steps", () => {
    const { doc, agent } = cloudAgent();
    let d = claim(doc, "cloud", T0, "cloud").doc;
    d = report(d, agent.id, "cloud", { summary: "found 3", pad: "Sources:\n- a\n- b\n- c" }, at(1));
    expect(d.agents[0].pad).toContain("- c");
    d = report(claim(d, "cloud", at(120), "cloud").doc, agent.id, "cloud", { summary: "no pad this time" }, at(121));
    expect(d.agents[0].pad).toContain("- c");
  });

  it("a busy free model releases the step instead of interrupting it", () => {
    const { doc, agent } = cloudAgent();
    const c = claim(doc, "cloud", T0, "cloud").doc;
    let d = release(c, agent.id, "cloud", "Free models are busy — trying again in 15 min.", at(1));
    const a = d.agents[0];
    expect(a.status).toBe("running");
    expect(a.inFlight).toBeUndefined();
    expect(a.steps).toBe(0);
    expect(nextUp(d, at(10), "cloud")).toBeNull();
    expect(nextUp(d, at(17), "cloud")?.id).toBe(agent.id);
    // The same reason twice is one line in the log.
    d = release(claim(d, "cloud", at(17), "cloud").doc, agent.id, "cloud", "Free models are busy — trying again in 15 min.", at(18));
    expect(d.agents[0].log.filter((l) => l.text.startsWith("Free models are busy")).length).toBe(1);
  });

  it("old agents without a runner are VPS agents", () => {
    expect(normalizeAgents({ agents: [{ id: "x" }] }).agents[0].runner).toBe("vps");
  });
});
