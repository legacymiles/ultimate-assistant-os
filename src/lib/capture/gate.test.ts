import { describe, expect, it } from "vitest";
import { gate, gateTurns } from "./gate";

// The gate is the whole cost and trust story of this feature, so the examples
// below are real: the left column is what the owner actually types.

describe("gate — facts worth reading", () => {
  const facts = [
    "i paid for a subscription on https://beta-bridge.simplefin.org/",
    "I just subscribed to SimpleFIN, $15 a year, renews every December",
    "my car insurance is $142 a month with Progressive now",
    "I cancelled the Adobe subscription yesterday",
    "I bought a new printer for the DTF business, $1,899",
    "my passport expires on 2029-03-14",
    "I switched to Coolify for hosting, it's $5/mo",
    "I signed up for the Pinokio beta and the renewal is Jan 4",
  ];

  for (const text of facts) {
    it(`passes: ${text.slice(0, 48)}`, () => {
      expect(gate(text).pass).toBe(true);
    });
  }
});

describe("gate — build talk is not a fact", () => {
  // Every one of these is a real shape of turn from a Claude Code session.
  // If any of them passed, the owner would get a popup while coding, which is
  // the fastest way to teach somebody to dismiss popups without reading.
  const noise = [
    "make the hero dark and move the reviews up",
    "that looks basic, add the rest of the features",
    "ok do it",
    "thanks",
    "fix the build, it fails on src/lib/capture/gate.ts",
    "can you add a popup component to the chat?",
    "run the tests again",
    "rename that function and push it",
    "why is the design check failing on /apps/jarvis",
    "```ts\nconst x = 1\n```",
  ];

  for (const text of noise) {
    it(`blocks: ${text.slice(0, 48)}`, () => {
      expect(gate(text).pass).toBe(false);
    });
  }
});

describe("gate — a fact wearing build clothes still gets through", () => {
  it("keeps the reason inside an instruction", () => {
    // This is the exact sentence that started the feature. It is an
    // instruction AND a fact, and a veto-list gate would have thrown it away.
    const text =
      "i paid for a subscription on https://beta-bridge.simplefin.org/ the bills connection feature on my website, so this should log the bill, the recurring date and the website";
    expect(gate(text).pass).toBe(true);
  });
});

describe("gate — short and empty input", () => {
  it("ignores nothing", () => {
    expect(gate("").pass).toBe(false);
  });
  it("ignores a greeting", () => {
    expect(gate("hey").pass).toBe(false);
  });
});

describe("gateTurns — the window carries the other half of the fact", () => {
  it("sends neighbouring turns, because the price is often in the next one", () => {
    const turns = ["I subscribed to SimpleFIN today", "it's $15 a year, renews each December"];
    const out = gateTurns(turns);
    expect(out.pass).toBe(true);
    // Both halves must be in the text sent on, or the model sees no price.
    expect(out.text).toContain("SimpleFIN");
    expect(out.text).toContain("$15");
  });

  it("stays quiet through a run of build talk", () => {
    const turns = ["make it dark", "no the other one", "ok do it", "run the tests"];
    expect(gateTurns(turns).pass).toBe(false);
  });

  it("holds nothing when there are no turns", () => {
    expect(gateTurns([]).pass).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Standing instructions — the owner asked for preferences to be remembered.
//
// This is the hardest line on the list, because a preference and a one-off
// instruction share their grammar. These tests exist to pin the line in both
// directions: a rule meant to outlast the task gets through, and a rule about
// the task in front of us does not.
// ---------------------------------------------------------------------------

describe("gate — standing instructions", () => {
  it("passes a preference about how to work", () => {
    for (const t of [
      "always keep your answers short and skip the preamble",
      "never send an email on my behalf without asking me first",
      "from now on ask before you commit anything",
      "I prefer you explain your reasoning before the code",
      "stop offering to open a pull request every time",
      "remember that I work Eastern time and hate early calls",
      "whenever you finish a build, screenshot it for me",
    ]) {
      expect(gate(t).pass, t).toBe(true);
    }
  });

  it("stays quiet on a one-off instruction about the task in front of us", () => {
    for (const t of [
      "make the hero dark and move the reviews up",
      "from now on make this hero dark",
      "fix the build and run the tests again",
      "change the button colour on that component",
      "update the route so it returns a 200",
    ]) {
      expect(gate(t).pass, t).toBe(false);
    }
  });

  it("still stays quiet on an acknowledgement, however emphatic", () => {
    for (const t of ["yes always do that", "ok never mind then", "sure, do it"]) {
      expect(gate(t).pass, t).toBe(false);
    }
  });
});
