import { describe, expect, it } from "vitest";

import { READY_CHIME, chimeLength, armChime, playChime } from "./chime";

describe("the ready chime", () => {
  it("is two rising notes, not a single beep", () => {
    expect(READY_CHIME).toHaveLength(2);
    expect(READY_CHIME[1].hz).toBeGreaterThan(READY_CHIME[0].hz);
  });

  it("overlaps them, so it reads as one chime", () => {
    const [first, second] = READY_CHIME;
    expect(second.at).toBeLessThan(first.at + first.secs);
  });

  it("is short enough not to be annoying", () => {
    // Long enough to hear from another tab, under a second either way.
    expect(chimeLength()).toBeGreaterThan(0.3);
    expect(chimeLength()).toBeLessThan(1);
  });

  it("measures the end of the last note, not the sum", () => {
    expect(chimeLength([{ hz: 440, at: 0, secs: 2 }, { hz: 440, at: 0.5, secs: 0.2 }])).toBe(2);
  });

  // A device with no audio must never stop him starting: both calls swallow it.
  it("does nothing, quietly, where there is no audio", () => {
    expect(() => armChime()).not.toThrow();
    expect(() => playChime()).not.toThrow();
  });
});
