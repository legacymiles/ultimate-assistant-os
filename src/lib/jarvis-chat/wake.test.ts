import { describe, expect, it } from "vitest";
import { ASLEEP, canAnswer, isStale, liveBrains, wakeLine, WAKE_TTL_MS } from "./wake";

describe("wake", () => {
  it("says nothing before it has asked", () => {
    expect(wakeLine(ASLEEP)).toBe("");
    expect(canAnswer(ASLEEP)).toBe(false);
  });

  it("stays quiet when either brain could answer", () => {
    expect(wakeLine({ probed: true, plan: true, cloud: false })).toBe("");
    expect(wakeLine({ probed: true, plan: false, cloud: true })).toBe("");
    expect(wakeLine({ probed: true, plan: true, cloud: true })).toBe("");
  });

  // The whole point of waking up: the owner learns BEFORE typing, not after.
  it("speaks up only when nothing at all would answer", () => {
    const line = wakeLine({ probed: true, plan: false, cloud: false });
    expect(line).toContain("No brain is awake yet");
    expect(line).toContain("OpenRouter key");
  });

  it("quotes the bridge's own reason when it has one", () => {
    const line = wakeLine({
      probed: true,
      plan: false,
      cloud: false,
      planProblem: "Claude isn't signed in on this PC.",
    });
    expect(line).toContain("Your PC: Claude isn't signed in on this PC.");
    expect(line).not.toContain("open Claude Code and sign in");
  });

  it("tries the PC first, then the cloud", () => {
    expect(liveBrains({ probed: true, plan: true, cloud: true })).toEqual(["plan", "cloud"]);
    expect(liveBrains({ probed: true, plan: false, cloud: true })).toEqual(["cloud"]);
    expect(liveBrains(ASLEEP)).toEqual([]);
  });

  it("re-asks once the answer is a minute old", () => {
    const now = 1_000_000;
    expect(isStale(now, now)).toBe(false);
    expect(isStale(now - WAKE_TTL_MS + 1, now)).toBe(false);
    expect(isStale(now - WAKE_TTL_MS - 1, now)).toBe(true);
  });
});
