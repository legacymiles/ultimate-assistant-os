import { describe, expect, it } from "vitest";
import { AGENTS, HEALTH_LABEL, agentById, isTalkable, needsConfirm, type AgentHealth } from "./agents";

describe("AGENTS", () => {
  it("holds the four agents the app switches between", () => {
    expect(AGENTS.map((a) => a.id)).toEqual(["local-face", "api-face", "gemini-live", "own-face"]);
  });

  // The Three.js "3D agent" was removed on Dec 15 2026 (slow, and never
  // convincing). Nothing in the app draws a Three.js face any more.
  it("has no 3D agent", () => {
    expect(agentById("3d")).toBeUndefined();
    expect(AGENTS.some((a) => a.surface === ("three" as string))).toBe(false);
  });

  // This test used to assert that NOTHING was billed, so that marking one
  // again would be a decision rather than a slip. Dec 7 2026 was the first
  // such decision (Gemini Live), and Dec 8 the second: `own-face` runs the
  // same Vertex AI brain, so it carries the same per-minute charge even though
  // the face half of it is free. The test keeps its job by naming every agent
  // that costs money, so a third one appearing is still deliberate.
  it("names every agent that can cost the owner money", () => {
    expect(AGENTS.filter((a) => a.billed).map((a) => a.id)).toEqual(["gemini-live", "own-face"]);
  });

  // The ones that were free on Dec 6 2026 are still free.
  it("left the free ones free", () => {
    for (const id of ["local-face", "api-face"]) {
      expect(agentById(id)?.billed).toBe(false);
    }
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
  // The gate exists for exactly one reason: nobody should start something that
  // charges them without being asked first.
  it("gates every billed agent and nothing else", () => {
    expect(needsConfirm("gemini-live")).toBe(true);
    expect(needsConfirm("own-face")).toBe(true);
    for (const a of AGENTS.filter((x) => !x.billed)) expect(needsConfirm(a.id)).toBe(false);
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

describe("what each agent costs, at a glance", () => {
  it("every agent says what it costs — silence would read as unknown", () => {
    for (const a of AGENTS) {
      expect(a.cost.trim().length).toBeGreaterThan(3);
      expect(a.cost.length).toBeLessThan(30);
    }
  });

  it("only the billed agent's cost is marked billed", () => {
    for (const a of AGENTS) {
      expect(a.costKind === "billed").toBe(a.billed);
    }
  });

  it("a free agent never has a figure in its cost line", () => {
    for (const a of AGENTS.filter((x) => !x.billed)) {
      expect(a.cost).not.toMatch(/\$/);
      expect(a.cost.toLowerCase()).toContain("free");
    }
  });
});
