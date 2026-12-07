import { describe, expect, it } from "vitest";
import { AGENTS, HEALTH_LABEL, agentById, isTalkable, needsConfirm, type AgentHealth } from "./agents";

describe("AGENTS", () => {
  it("holds the three agents the app switches between", () => {
    expect(AGENTS.map((a) => a.id)).toEqual(["3d", "local-face", "api-face"]);
  });

  // The rented GPU went on Dec 6 2026 ("i dont want my credits running out
  // because i dont use them"), and with it the only way this app could spend
  // anything. If an agent is ever marked billed again, that is a decision, not
  // a slip - this test is what makes it one.
  it("has nothing that can cost the owner money", () => {
    expect(AGENTS.filter((a) => a.billed)).toEqual([]);
  });

  it("says what every agent needs, so none is silently broken", () => {
    for (const a of AGENTS) {
      expect(a.needs.length).toBeGreaterThan(0);
      expect(a.tag.length).toBeGreaterThan(0);
    }
  });
});

describe("agentById", () => {
  it("finds a known agent", () => {
    expect(agentById("api-face")?.name).toBe("API agent");
  });

  it("answers undefined for anything else, including a stored id from an older version", () => {
    expect(agentById("nope")).toBeUndefined();
    expect(agentById("")).toBeUndefined();
  });
});

describe("needsConfirm", () => {
  // Kept, and now true of everything: there is nothing left to gate. It stays
  // because it is what the gate would read the day an agent costs something.
  it("gates nothing, because nothing is billed", () => {
    for (const a of AGENTS) expect(needsConfirm(a.id)).toBe(false);
  });

  it("does not gate an unknown id — it cannot spend money, so it must not look like it can", () => {
    expect(needsConfirm("made-up")).toBe(false);
  });
});

describe("isTalkable", () => {
  it("allows a ready or billing agent", () => {
    expect(isTalkable("ready")).toBe(true);
    expect(isTalkable("billing")).toBe(true);
  });

  it("blocks the rest", () => {
    expect(isTalkable("offline")).toBe(false);
    expect(isTalkable("starting")).toBe(false);
    expect(isTalkable("unset")).toBe(false);
  });
});

describe("HEALTH_LABEL", () => {
  it("labels every health state", () => {
    const states: AgentHealth[] = ["ready", "offline", "starting", "billing", "unset"];
    for (const s of states) expect(HEALTH_LABEL[s]).toBeTruthy();
  });

  it("says out loud when money is being spent", () => {
    expect(HEALTH_LABEL.billing.toLowerCase()).toContain("billing");
  });
});

import { DEFAULT_AGENT } from "./agents";

describe("the agent the page opens on", () => {
  it("is never one that costs money", () => {
    expect(agentById(DEFAULT_AGENT)?.billed).toBe(false);
  });
});
