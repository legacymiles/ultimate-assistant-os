import { describe, it, expect } from "vitest";
import {
  startOfDay, changeSince, dayChange, thinSamples,
  paperStatus, clearedForReal, claimVsResult,
  DEFAULT_PAPER_POLICY,
  type AccountSample, type PaperRun, type PaperPolicy,
} from "./live";
import type { AccountState } from "./accounts";

const DAY = 86_400_000;
// 2026-12-17T12:00:00Z
const NOON = Date.UTC(2026, 11, 17, 12, 0, 0);

const state = (o: Partial<AccountState> = {}): AccountState => ({
  accountId: "a1", balance: 1000, equity: 1000, openPositions: 0,
  openLots: 0, running: [], at: NOON, ...o,
});

const sample = (at: number, equity: number, balance = equity): AccountSample => ({ at, equity, balance });

describe("startOfDay", () => {
  it("is midnight in the owner's own offset, not UTC", () => {
    expect(startOfDay(NOON)).toBe(Date.UTC(2026, 11, 17));
    // New York is UTC-5: 12:00 UTC is 07:00 local, so local midnight is 05:00 UTC.
    expect(startOfDay(NOON, -300)).toBe(Date.UTC(2026, 11, 17, 5));
  });
});

describe("changeSince / dayChange", () => {
  it("measures from the last reading BEFORE the window, not the first after it", () => {
    const samples = [
      sample(NOON - 3 * DAY, 900),   // Friday close
      sample(NOON - 30 * 60_000, 1100), // first reading today, already up
    ];
    // Measuring from today's 11:30 reading would report +0; the Friday close is the honest opener.
    const c = dayChange(samples, state({ equity: 1150 }), NOON)!;
    expect(c.since).toBe(NOON - 3 * DAY);
    expect(c.amount).toBe(250);
  });

  it("gives a percentage against the opening equity", () => {
    const c = changeSince([sample(NOON - DAY, 1000)], NOON - DAY, state({ equity: 1120 }))!;
    expect(c.amount).toBe(120);
    expect(c.pct).toBeCloseTo(12, 5);
  });

  it("says nothing rather than +0.00% when history does not reach back", () => {
    // Only a reading from after midnight: "flat today" would be a claim, not a fact.
    const samples = [sample(NOON - 60_000, 1000)];
    expect(dayChange(samples, state(), NOON)).toBeNull();
  });

  it("returns null with no samples or no current reading", () => {
    expect(changeSince([], NOON - DAY, state())).toBeNull();
    expect(changeSince([sample(NOON - DAY, 100)], NOON - DAY, null)).toBeNull();
  });

  it("reports a null percentage rather than dividing by a zero opening", () => {
    const c = changeSince([sample(NOON - DAY, 0)], NOON - DAY, state({ equity: 50 }))!;
    expect(c.amount).toBe(50);
    expect(c.pct).toBeNull();
  });
});

describe("thinSamples", () => {
  it("keeps every recent reading and collapses older ones to one an hour", () => {
    const samples = [
      sample(NOON - 40 * 60_000, 10), sample(NOON - 20 * 60_000, 11), // today, both kept
      sample(NOON - 5 * DAY, 1), sample(NOON - 5 * DAY + 60_000, 2),  // same hour, one kept
    ];
    const out = thinSamples(samples, NOON);
    expect(out).toHaveLength(3);
  });

  it("drops anything past the keep window", () => {
    expect(thinSamples([sample(NOON - 90 * DAY, 1)], NOON, 30)).toHaveLength(0);
  });
});

describe("paperStatus", () => {
  const policy: PaperPolicy = { ...DEFAULT_PAPER_POLICY, days: 14 };
  const run = (o: Partial<PaperRun> = {}): PaperRun => ({
    eaId: "ea1", accountId: "demo1", startedAt: NOON - 20 * DAY, status: "stopped", returnPct: 3.2, ...o,
  });

  it("says never run when it never ran", () => {
    const s = paperStatus([], "ea1", policy, NOON);
    expect(s.verdict).toBe("never-run");
    expect(clearedForReal(s).ok).toBe(false);
  });

  it("counts the days while it runs", () => {
    const s = paperStatus([run({ status: "running", startedAt: NOON - 6 * DAY })], "ea1", policy, NOON);
    expect(s.verdict).toBe("running");
    expect(s.days).toBe(6);
    expect(s.summary).toMatch(/Day 6 of 14/);
  });

  it("passes a full-length run that did not lose money", () => {
    const s = paperStatus([run({ stoppedAt: NOON, startedAt: NOON - 15 * DAY, returnPct: 2.1 })], "ea1", policy, NOON);
    expect(s.verdict).toBe("passed");
    expect(clearedForReal(s).ok).toBe(true);
  });

  it("FAILS a full-length run that lost money — the gate has to be failable", () => {
    const s = paperStatus([run({ stoppedAt: NOON, startedAt: NOON - 15 * DAY, returnPct: -4.4 })], "ea1", policy, NOON);
    expect(s.verdict).toBe("failed");
    expect(clearedForReal(s).ok).toBe(false);
  });

  it("does not let a run stopped early count as a pass", () => {
    const s = paperStatus([run({ stoppedAt: NOON, startedAt: NOON - 3 * DAY, returnPct: 40 })], "ea1", policy, NOON);
    expect(s.verdict).toBe("stopped-early");
    expect(clearedForReal(s).ok).toBe(false);
  });

  it("judges on the most recent run, not the best one", () => {
    const s = paperStatus([
      run({ startedAt: NOON - 60 * DAY, stoppedAt: NOON - 40 * DAY, returnPct: 20 }),
      run({ startedAt: NOON - 20 * DAY, stoppedAt: NOON - 2 * DAY, returnPct: -9 }),
    ], "ea1", policy, NOON);
    expect(s.verdict).toBe("failed");
  });

  it("ignores runs belonging to a different bot", () => {
    expect(paperStatus([run({ eaId: "other" })], "ea1", policy, NOON).verdict).toBe("never-run");
  });
});

describe("claimVsResult", () => {
  it("calls a 412% claim against a 28% result wildly overstated", () => {
    const c = claimVsResult(412, 28);
    expect(c.tone).toBe("wildly-overstated");
    expect(c.summary).toMatch(/15× smaller/);
  });

  it("never divides by a loss — a claim against a losing run is its own category", () => {
    const c = claimVsResult(400, -12);
    expect(c.tone).toBe("wildly-overstated");
    expect(c.overstatedBy).toBeNull();
    expect(c.summary).toMatch(/LOST 12\.0%/);
  });

  it("says broadly agree when they do, and calls that rare", () => {
    const c = claimVsResult(30, 27);
    expect(c.tone).toBe("agrees");
  });

  it("notices when your own result beats the claim", () => {
    expect(claimVsResult(10, 25).tone).toBe("understated");
  });

  it("refuses to pretend a claim is verified when nothing was measured", () => {
    const c = claimVsResult(412, null);
    expect(c.tone).toBe("unverified");
    expect(c.summary).toMatch(/that is all it is/);
  });

  it("handles nothing claimed and nothing measured without inventing either", () => {
    expect(claimVsResult(null, null).tone).toBe("unverified");
    expect(claimVsResult(null, 12).summary).toMatch(/Nobody claimed/);
  });
});
