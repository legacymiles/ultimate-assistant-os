import { describe, expect, it } from "vitest";
import { launchProblem, wakingLine } from "./launch";
import { linePieces, untilQuiet } from "./quiet";

/** A clock that only moves when the code waits. */
function fakeClock() {
  let t = 1_000;
  return { now: () => t, wait: async (ms: number) => void (t += ms) };
}

describe("untilQuiet", () => {
  it("does not mistake the gap between two sentences for the end", async () => {
    const c = fakeClock();
    const at = c.now();
    // Talks 1–3 s, a 300 ms gap, talks again to 5 s.
    const speaking = async () => {
      const s = c.now() - at;
      return (s >= 1000 && s < 3000) || (s >= 3300 && s < 5000);
    };
    await untilQuiet({ speaking, live: () => true, endBy: at + 2000, ...c });
    expect(c.now() - at).toBeGreaterThanOrEqual(5000);
    expect(c.now() - at).toBeLessThan(7500);
  });

  it("sits out a long pause while the next sentence is still being voiced", async () => {
    const c = fakeClock();
    const at = c.now();
    const speaking = async () => {
      const t = c.now() - at;
      return (t >= 1000 && t < 1700) || (t >= 3900 && t < 8000);
    };
    await untilQuiet({ speaking, live: () => true, endBy: at + 6000, ...c });
    expect(c.now() - at).toBeGreaterThanOrEqual(8000);
  });

  it("waits by the clock for a line that never shows as speaking", async () => {
    const c = fakeClock();
    const at = c.now();
    await untilQuiet({ speaking: async () => false, live: () => true, endBy: at + 1500, ...c });
    expect(c.now() - at).toBeGreaterThanOrEqual(1500);
    expect(c.now() - at).toBeLessThan(2000);
  });

  it("stops at once when he is cut off, and never waits for ever", async () => {
    const c = fakeClock();
    let live = true;
    const speaking = async () => {
      live = false;
      return true;
    };
    await untilQuiet({ speaking, live: () => live, endBy: c.now() + 60_000, ...c });
    expect(c.now()).toBe(1_000);

    const d = fakeClock();
    await untilQuiet({ speaking: async () => true, live: () => true, endBy: d.now(), ...d });
    expect(d.now()).toBeLessThan(100_000);
  });
});

describe("linePieces", () => {
  it("opens with enough to talk over the making of the rest, and nothing unsayable", () => {
    expect(linePieces("Hi there. **I'm** Alex, and I'm doing great today, thanks for asking. How about you? Tell me.")).toEqual([
      "Hi there. I'm Alex, and I'm doing great today, thanks for asking.",
      "How about you? Tell me.",
    ]);
    expect(linePieces("Sure.")).toEqual(["Sure."]);
    expect(linePieces("   ")).toEqual([]);
  });
});

describe("what the page says while it wakes him, and when it can't", () => {
  it("is never a bare instruction to go and start something", () => {
    expect(wakingLine(5)).toMatch(/Waking Alex/);
    expect(wakingLine(60)).toMatch(/Still waking/);
    expect(wakingLine(170)).toMatch(/Nearly there/);
  });
  it("names the fix", () => {
    expect(launchProblem(0, "Failed to fetch").fix).toBe("connect");
    expect(launchProblem(401, "").fix).toBe("connect");
    expect(launchProblem(404, "No route").problem).toMatch(/older version/);
    expect(launchProblem(500, "The graphics card is busy").problem).toMatch(/graphics card/);
  });
});
