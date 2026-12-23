import { describe, expect, it } from "vitest";

import { PLANS, POOLS, WINDOW_MS, available, emptyLedger, limitFor, poolFromName, prune, record, remaining, resetsAt, summary, windowOf } from "./flow-quota.mjs";

const T0 = Date.UTC(2026, 11, 18, 9, 0, 0);

describe("limits", () => {
  it("matches the published per-plan caps", () => {
    expect(limitFor(POOLS.NB3_1K, PLANS.NONE)).toBe(20);
    expect(limitFor(POOLS.NB3_1K, PLANS.PRO)).toBe(150);
    expect(limitFor(POOLS.NB3_1K, PLANS.ULTRA)).toBe(600);
    expect(limitFor(POOLS.NB21, PLANS.NONE)).toBe(400);
    expect(limitFor(POOLS.NB21, PLANS.PRO)).toBe(1000);
    expect(limitFor(POOLS.NB21, PLANS.ULTRA)).toBe(1000);
  });

  it("treats a pool the plan does not offer as unavailable, not as spent", () => {
    // Native 2K is "Not available" with no plan, which is a different message
    // to the owner than "you have used all of yours".
    expect(available(POOLS.NB3_2K, PLANS.NONE)).toBe(false);
    expect(available(POOLS.NB3_2K, PLANS.PRO)).toBe(true);
    expect(available(POOLS.UPSCALE_4K, PLANS.PRO)).toBe(false);
    expect(available(POOLS.UPSCALE_4K, PLANS.ULTRA)).toBe(true);
  });
});

describe("remaining", () => {
  it("is the full cap before anything is drawn", () => {
    expect(remaining(emptyLedger(), POOLS.NB3_1K, PLANS.NONE, T0)).toBe(20);
  });

  it("counts down as generations are recorded", () => {
    let led = emptyLedger();
    for (let i = 0; i < 5; i += 1) led = record(led, POOLS.NB3_1K, T0);
    expect(remaining(led, POOLS.NB3_1K, PLANS.NONE, T0)).toBe(15);
  });

  it("floors at zero and never goes negative", () => {
    let led = emptyLedger();
    for (let i = 0; i < 25; i += 1) led = record(led, POOLS.NB3_1K, T0);
    expect(remaining(led, POOLS.NB3_1K, PLANS.NONE, T0)).toBe(0);
  });

  it("is zero for a pool the plan does not offer, whatever the ledger says", () => {
    expect(remaining(emptyLedger(), POOLS.NB3_2K, PLANS.NONE, T0)).toBe(0);
  });

  it("keeps the 2.1 and 2 Lite pools as one shared counter", () => {
    // Google: "Generating an image with either model counts toward the same
    // daily limit." Both models map to POOLS.NB21, so this is structural.
    let led = record(emptyLedger(), POOLS.NB21, T0);
    led = record(led, POOLS.NB21, T0);
    expect(remaining(led, POOLS.NB21, PLANS.NONE, T0)).toBe(398);
    expect(Object.keys(led.pools)).toEqual([POOLS.NB21]);
  });
});

describe("the 24h rolling window", () => {
  it("opens at the first generation, not at midnight", () => {
    const led = record(emptyLedger(), POOLS.NB3_1K, T0);
    expect(windowOf(led, POOLS.NB3_1K, T0).firstAt).toBe(T0);
    expect(resetsAt(led, POOLS.NB3_1K, T0)).toBe(T0 + WINDOW_MS);
  });

  it("still holds one millisecond before it lapses", () => {
    let led = emptyLedger();
    for (let i = 0; i < 20; i += 1) led = record(led, POOLS.NB3_1K, T0);
    const justBefore = T0 + WINDOW_MS - 1;
    expect(windowOf(led, POOLS.NB3_1K, justBefore)).not.toBeNull();
    expect(remaining(led, POOLS.NB3_1K, PLANS.NONE, justBefore)).toBe(0);
  });

  it("lapses exactly at 24h, giving the owner the new window rather than stranding a call", () => {
    let led = emptyLedger();
    for (let i = 0; i < 20; i += 1) led = record(led, POOLS.NB3_1K, T0);
    const exactly = T0 + WINDOW_MS;
    expect(windowOf(led, POOLS.NB3_1K, exactly)).toBeNull();
    expect(remaining(led, POOLS.NB3_1K, PLANS.NONE, exactly)).toBe(20);
    expect(resetsAt(led, POOLS.NB3_1K, exactly)).toBeNull();
  });

  it("starts a fresh window from the first generation after a lapse", () => {
    const later = T0 + WINDOW_MS + 60_000;
    let led = record(emptyLedger(), POOLS.NB3_1K, T0);
    led = record(led, POOLS.NB3_1K, later);
    expect(led.pools[POOLS.NB3_1K]).toEqual({ firstAt: later, used: 1 });
    expect(remaining(led, POOLS.NB3_1K, PLANS.NONE, later)).toBe(19);
  });

  it("gives each pool its own independent window", () => {
    let led = record(emptyLedger(), POOLS.NB3_1K, T0);
    const sixHoursOn = T0 + 6 * 60 * 60 * 1000;
    led = record(led, POOLS.NB21, sixHoursOn);
    expect(resetsAt(led, POOLS.NB3_1K, sixHoursOn)).toBe(T0 + WINDOW_MS);
    expect(resetsAt(led, POOLS.NB21, sixHoursOn)).toBe(sixHoursOn + WINDOW_MS);
  });
});

describe("record", () => {
  it("never mutates the ledger it was given", () => {
    const before = emptyLedger();
    const frozen = JSON.stringify(before);
    record(before, POOLS.NB3_1K, T0);
    expect(JSON.stringify(before)).toBe(frozen);
  });
});

describe("prune", () => {
  it("drops lapsed windows and keeps live ones", () => {
    let led = record(emptyLedger(), POOLS.NB3_1K, T0);
    led = record(led, POOLS.NB21, T0 + WINDOW_MS);
    const pruned = prune(led, T0 + WINDOW_MS + 1000);
    expect(Object.keys(pruned.pools)).toEqual([POOLS.NB21]);
  });
});

describe("summary", () => {
  it("says 'not available on this plan' rather than showing 0 of 0", () => {
    const rows = summary(emptyLedger(), PLANS.NONE, T0);
    const twoK = rows.find((r) => r.pool === POOLS.NB3_2K);
    expect(twoK.available).toBe(false);
    expect(twoK.text).toContain("not available on this plan");
  });

  it("reports what is left and when it comes back", () => {
    let led = emptyLedger();
    for (let i = 0; i < 3; i += 1) led = record(led, POOLS.NB3_1K, T0);
    const row = summary(led, PLANS.NONE, T0).find((r) => r.pool === POOLS.NB3_1K);
    expect(row.remaining).toBe(17);
    expect(row.text).toContain("17 of 20 left");
    expect(row.resetsAt).toBe(T0 + WINDOW_MS);
  });
});

describe("poolFromName", () => {
  it("takes the ids the ledger itself uses", () => {
    expect(poolFromName("nb21")).toBe(POOLS.NB21);
    expect(poolFromName("nb3-1k")).toBe(POOLS.NB3_1K);
  });

  it("takes what a person would actually type", () => {
    expect(poolFromName("nb3")).toBe(POOLS.NB3_1K);
    expect(poolFromName("2.1")).toBe(POOLS.NB21);
    expect(poolFromName("Nano Banana 3")).toBe(POOLS.NB3_1K);
    expect(poolFromName("  NB21  ")).toBe(POOLS.NB21);
  });

  it("is never fooled by a CONSTANT NAME, which is the bug it exists for", () => {
    // POOLS is keyed by NB3_1K / NB21, so `POOLS[input]` looked like it worked
    // and silently returned undefined for every real pool id.
    expect(poolFromName("NB3_1K")).toBeNull();
    expect(poolFromName("NB21")).toBe(POOLS.NB21); // only because nb21 IS an id
  });

  it("gives null for nothing and nonsense, so the caller gets the ladder", () => {
    expect(poolFromName("")).toBeNull();
    expect(poolFromName(null)).toBeNull();
    expect(poolFromName(undefined)).toBeNull();
    expect(poolFromName("banana")).toBeNull();
  });
});
