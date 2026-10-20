import { describe, expect, it } from "vitest";
import { AGENT_TEMPLATES, checksFrom, draftMission } from "./agentTemplates";
import { EMPTY_AGENTS, createAgent } from "./agents";

describe("agent templates", () => {
  it("every template makes a valid agent", () => {
    for (const t of AGENT_TEMPLATES) {
      const { agent } = createAgent(EMPTY_AGENTS, { goal: t.goal, scorecard: t.scorecard, askBefore: t.askBefore, workspace: t.workspace });
      expect(agent.scorecard.length).toBe(t.scorecard.length);
    }
  });

  it("the HFT template never asks for a fantasy target and always asks before live trading", () => {
    const t = AGENT_TEMPLATES.find((x) => x.id === "ea-hft-hunter")!;
    expect(t.askBefore).toContain("live-trading");
    const monthly = t.scorecard.find((c) => /monthly/i.test(c.label))!;
    expect(monthly.target).toBeLessThanOrEqual(10);
  });
});

describe("draftMission", () => {
  it("writes the brief in the enhancer's shape, with the bar and the asks", () => {
    const m = draftMission({
      goal: "Find a bot",
      workspace: "EA World (MT4 bots)",
      beyond: "Income while I sleep",
      judge: "Backtests & reports it runs",
      scorecard: [
        { label: "Max drawdown", target: 15, better: "lower", unit: "%" },
        { label: "Tests pass", unit: "check", target: 1 },
      ],
      overachieve: true,
      askBefore: ["live-trading", "money"],
    });
    expect(m).toMatch(/^<goal>/);
    expect(m).toContain("Max drawdown: at most 15 %");
    expect(m).toContain("Tests pass: must be yes");
    expect(m).toContain("spending money, live trading");
    expect(m).toContain("bar rises 10%");
    expect(m).not.toMatch(/\n\n\n/);
  });
});

describe("checksFrom", () => {
  it("keeps new checks and drops restatements", () => {
    const out = checksFrom(["Max drawdown stays under 15%", "Every backtest report is saved to the notes folder.", "x"], [{ label: "Max drawdown" }]);
    expect(out.map((c) => c.label)).toEqual(["Every backtest report is saved to the notes folder"]);
    expect(out[0].unit).toBe("check");
  });
});
