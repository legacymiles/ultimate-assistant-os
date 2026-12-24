import { describe, expect, it } from "vitest";

import { PLANS, POOLS, emptyLedger, record, remaining } from "./flow-quota.mjs";
import { LANES, allFellBack, fallBackToLocal, planSet } from "./flow-set.mjs";

const T0 = Date.UTC(2026, 11, 18, 9, 0, 0);

/** Spend a whole pool, so the ladder has to step down. */
function spend(ledger, pool, plan, now) {
  let led = ledger;
  while (remaining(led, pool, plan, now) > 0) led = record(led, pool, now);
  return led;
}

describe("the owner's ladder", () => {
  it("draws the lead image on Nano Banana 3 and the rest on 2.1", () => {
    const { steps } = planSet({ count: 6, plan: PLANS.NONE, ledger: emptyLedger(), now: T0 });
    expect(steps).toHaveLength(6);
    expect(steps[0].pool).toBe(POOLS.NB3_1K);
    expect(steps[0].model).toBe("Nano Banana 3");
    expect(steps.slice(1).map((s) => s.pool)).toEqual(Array(5).fill(POOLS.NB21));
    expect(steps.slice(1).every((s) => s.model === "Nano Banana 2.1")).toBe(true);
  });

  it("spends exactly ONE Nano Banana 3 call for a set of six", () => {
    // This is the entire point: six NB3 calls would be a third of a no-plan day.
    const { ledger } = planSet({ count: 6, plan: PLANS.NONE, ledger: emptyLedger(), now: T0 });
    expect(ledger.pools[POOLS.NB3_1K].used).toBe(1);
    expect(ledger.pools[POOLS.NB21].used).toBe(5);
    expect(remaining(ledger, POOLS.NB3_1K, PLANS.NONE, T0)).toBe(19);
  });

  it("attaches the lead image as a reference to every later image", () => {
    const { steps } = planSet({ count: 4, plan: PLANS.NONE, ledger: emptyLedger(), now: T0 });
    expect(steps[0].reference).toBe(false); // nothing to reference yet
    expect(steps.slice(1).every((s) => s.reference === true)).toBe(true);
  });

  it("draws a single image on Nano Banana 3 alone", () => {
    const { steps } = planSet({ count: 1, plan: PLANS.NONE, ledger: emptyLedger(), now: T0 });
    expect(steps).toHaveLength(1);
    expect(steps[0].pool).toBe(POOLS.NB3_1K);
    expect(steps[0].reference).toBe(false);
  });

  it("treats a count of 0 or nonsense as one image", () => {
    expect(planSet({ count: 0, ledger: emptyLedger(), now: T0 }).steps).toHaveLength(1);
    expect(planSet({ count: NaN, ledger: emptyLedger(), now: T0 }).steps).toHaveLength(1);
  });
});

describe("stepping down", () => {
  it("leads on 2.1 when Nano Banana 3's pool is spent, and says so", () => {
    const led = spend(emptyLedger(), POOLS.NB3_1K, PLANS.NONE, T0);
    const { steps, notes } = planSet({ count: 3, plan: PLANS.NONE, ledger: led, now: T0 });
    expect(steps[0].pool).toBe(POOLS.NB21);
    expect(steps.every((s) => s.lane === LANES.FLOW)).toBe(true);
    expect(notes.join(" ")).toContain("Nano Banana 3's daily pool is spent");
  });

  it("still references the lead image when 2.1 had to lead", () => {
    const led = spend(emptyLedger(), POOLS.NB3_1K, PLANS.NONE, T0);
    const { steps } = planSet({ count: 3, plan: PLANS.NONE, ledger: led, now: T0 });
    expect(steps.slice(1).every((s) => s.reference === true)).toBe(true);
  });

  it("falls back to Flux 2 on the PC when both Flow pools are dry", () => {
    let led = spend(emptyLedger(), POOLS.NB3_1K, PLANS.NONE, T0);
    led = spend(led, POOLS.NB21, PLANS.NONE, T0);
    const { steps, notes } = planSet({ count: 3, plan: PLANS.NONE, ledger: led, now: T0 });
    expect(steps.every((s) => s.lane === LANES.WANGP)).toBe(true);
    expect(allFellBack(steps)).toBe(true);
    expect(notes.join(" ")).toContain("Flux 2");
  });

  it("steps down part-way through a set rather than failing half-executed", () => {
    // 2.1 has exactly 3 left; the caller wants 6. Lead on NB3, 3 on 2.1, 2 on Flux.
    let led = emptyLedger();
    while (remaining(led, POOLS.NB21, PLANS.NONE, T0) > 3) led = record(led, POOLS.NB21, T0);
    const { steps } = planSet({ count: 6, plan: PLANS.NONE, ledger: led, now: T0 });
    expect(steps[0].pool).toBe(POOLS.NB3_1K);
    expect(steps.filter((s) => s.pool === POOLS.NB21)).toHaveLength(3);
    expect(steps.filter((s) => s.lane === LANES.WANGP)).toHaveLength(2);
  });

  it("recovers once the window lapses", () => {
    const led = spend(emptyLedger(), POOLS.NB3_1K, PLANS.NONE, T0);
    const tomorrow = T0 + 24 * 60 * 60 * 1000;
    const { steps } = planSet({ count: 2, plan: PLANS.NONE, ledger: led, now: tomorrow });
    expect(steps[0].pool).toBe(POOLS.NB3_1K);
  });
});

describe("native 2K", () => {
  it("drops the lead to 1K when the plan has no 2K, and says why", () => {
    const { steps, notes } = planSet({
      count: 2,
      plan: PLANS.NONE,
      ledger: emptyLedger(),
      now: T0,
      size: "2k",
    });
    expect(steps[0].pool).toBe(POOLS.NB3_1K);
    expect(notes.join(" ")).toContain("1K");
  });

  it("uses the 2K pool on a plan that has one", () => {
    const { steps, ledger } = planSet({
      count: 2,
      plan: PLANS.PRO,
      ledger: emptyLedger(),
      now: T0,
      size: "2k",
    });
    expect(steps[0].pool).toBe(POOLS.NB3_2K);
    expect(ledger.pools[POOLS.NB3_2K].used).toBe(1);
    expect(ledger.pools[POOLS.NB3_1K]).toBeUndefined();
  });

  it("falls from 2K to 1K before it falls to 2.1", () => {
    // 2K is a paid pool, so asking for it on the free plan is the reachable
    // way down this step: still Nano Banana 3, just not native 2K.
    const { steps } = planSet({ count: 1, plan: PLANS.NONE, ledger: emptyLedger(), now: T0, size: "2k" });
    expect(steps[0].pool).toBe(POOLS.NB3_1K);
  });

  it("does not fall 2K -> 1K once Nano Banana 3 has already drawn today", () => {
    // The day budget outranks the size ladder: a second set is a second set,
    // whatever size it asked for.
    const led = spend(emptyLedger(), POOLS.NB3_2K, PLANS.PRO, T0);
    const { steps } = planSet({ count: 1, plan: PLANS.PRO, ledger: led, now: T0, size: "2k" });
    expect(steps[0].pool).toBe(POOLS.NB21);
  });
});

describe("pinning a model", () => {
  it("puts every image of the set on the pinned pool", () => {
    const { steps, ledger } = planSet({
      count: 4,
      plan: PLANS.NONE,
      ledger: emptyLedger(),
      now: T0,
      pin: POOLS.NB21,
    });
    expect(steps.every((s) => s.pool === POOLS.NB21)).toBe(true);
    expect(ledger.pools[POOLS.NB3_1K]).toBeUndefined();
    expect(ledger.pools[POOLS.NB21].used).toBe(4);
  });

  it("can pin every image to Nano Banana 3 when the owner really wants that", () => {
    const { steps, ledger } = planSet({
      count: 3,
      plan: PLANS.NONE,
      ledger: emptyLedger(),
      now: T0,
      pin: POOLS.NB3_1K,
    });
    expect(steps.every((s) => s.model === "Nano Banana 3")).toBe(true);
    expect(ledger.pools[POOLS.NB3_1K].used).toBe(3);
  });

  it("still falls back when the pinned pool runs out", () => {
    const led = spend(emptyLedger(), POOLS.NB3_1K, PLANS.NONE, T0);
    const { steps, notes } = planSet({
      count: 2,
      plan: PLANS.NONE,
      ledger: led,
      now: T0,
      pin: POOLS.NB3_1K,
    });
    expect(steps.every((s) => s.lane === LANES.WANGP)).toBe(true);
    expect(notes.join(" ")).toContain("ran out");
  });
});

describe("every step explains itself", () => {
  it("carries a plain-English reason the CLI can print", () => {
    const { steps } = planSet({ count: 3, plan: PLANS.NONE, ledger: emptyLedger(), now: T0 });
    expect(steps.every((s) => typeof s.why === "string" && s.why.length > 0)).toBe(true);
    expect(steps[0].why).toContain("Nano Banana 3");
  });
});

describe("one Nano Banana 3 a day, then 2.1 (the owner's rule, 2026-12-24)", () => {
  // The leak this closes: the ladder was per SET, so a session drawing one
  // image at a time led on NB3 every single call and spent half the day's good
  // pool without anyone doing anything wrong.
  it("leads the first set of the day on Nano Banana 3", () => {
    const { steps } = planSet({ count: 1, plan: PLANS.NONE, ledger: emptyLedger(), now: T0 });
    expect(steps[0].pool).toBe(POOLS.NB3_1K);
  });

  it("leads every later set on 2.1, even with nineteen NB3 images left", () => {
    const first = planSet({ count: 1, plan: PLANS.NONE, ledger: emptyLedger(), now: T0 });
    expect(remaining(first.ledger, POOLS.NB3_1K, PLANS.NONE, T0)).toBe(19);

    const second = planSet({ count: 1, plan: PLANS.NONE, ledger: first.ledger, now: T0 });
    expect(second.steps[0].pool).toBe(POOLS.NB21);
    const third = planSet({ count: 3, plan: PLANS.NONE, ledger: second.ledger, now: T0 });
    expect(third.steps.map((s) => s.pool)).toEqual([POOLS.NB21, POOLS.NB21, POOLS.NB21]);
  });

  it("ten one-at-a-time draws cost ONE Nano Banana 3, not ten", () => {
    let led = emptyLedger();
    for (let i = 0; i < 10; i += 1) led = planSet({ count: 1, plan: PLANS.NONE, ledger: led, now: T0 }).ledger;
    expect(remaining(led, POOLS.NB3_1K, PLANS.NONE, T0)).toBe(19);
  });

  it("says it held the good model back, and how to ask for it anyway", () => {
    const first = planSet({ count: 1, plan: PLANS.NONE, ledger: emptyLedger(), now: T0 });
    const { steps, notes } = planSet({ count: 1, plan: PLANS.NONE, ledger: first.ledger, now: T0 });
    expect(notes.join(" ")).toMatch(/already drawn today/);
    expect(notes.join(" ")).toMatch(/--model nb3/);
    expect(steps[0].why).toMatch(/pin it/);
  });

  it("a pin still gets Nano Banana 3 — deliberate beats accidental", () => {
    const first = planSet({ count: 1, plan: PLANS.NONE, ledger: emptyLedger(), now: T0 });
    const { steps } = planSet({ count: 2, plan: PLANS.NONE, ledger: first.ledger, now: T0, pin: POOLS.NB3_1K });
    expect(steps.map((s) => s.pool)).toEqual([POOLS.NB3_1K, POOLS.NB3_1K]);
  });

  it("the later set still matches itself — its own lead is the reference", () => {
    const first = planSet({ count: 1, plan: PLANS.NONE, ledger: emptyLedger(), now: T0 });
    const { steps } = planSet({ count: 3, plan: PLANS.NONE, ledger: first.ledger, now: T0 });
    expect(steps[0].reference).toBe(false);
    expect(steps.slice(1).every((s) => s.reference === true)).toBe(true);
  });

  it("the allowance comes back when the window rolls over", () => {
    const first = planSet({ count: 1, plan: PLANS.NONE, ledger: emptyLedger(), now: T0 });
    const tomorrow = T0 + 24 * 60 * 60 * 1000 + 1000;
    const { steps } = planSet({ count: 1, plan: PLANS.NONE, ledger: first.ledger, now: tomorrow });
    expect(steps[0].pool).toBe(POOLS.NB3_1K);
  });
});

describe("a signed-out Google is a spent pool, not a dead end", () => {
  it("rewrites every remaining Flow step to the local drawer", () => {
    const { steps } = planSet({ count: 4, plan: PLANS.NONE, ledger: emptyLedger(), now: T0 });
    expect(steps.every((s) => s.lane === LANES.FLOW)).toBe(true);
    const after = fallBackToLocal(steps);
    expect(after.every((s) => s.lane === LANES.WANGP)).toBe(true);
    expect(after.every((s) => s.pool === null)).toBe(true);
    expect(allFellBack(after)).toBe(true);
  });

  it("leaves the images that already drew alone", () => {
    const { steps } = planSet({ count: 4, plan: PLANS.NONE, ledger: emptyLedger(), now: T0 });
    const after = fallBackToLocal(steps, { from: 2 });
    expect(after[0].lane).toBe(LANES.FLOW);
    expect(after[1].lane).toBe(LANES.FLOW);
    expect(after[2].lane).toBe(LANES.WANGP);
    expect(after[3].lane).toBe(LANES.WANGP);
  });

  it("drops the lead reference, which only exists inside Flow", () => {
    const { steps } = planSet({ count: 3, plan: PLANS.NONE, ledger: emptyLedger(), now: T0 });
    expect(steps[1].reference).toBe(true);
    expect(fallBackToLocal(steps)[1].reference).toBe(false);
  });

  it("says why, in words a page can show the owner", () => {
    const { steps } = planSet({ count: 1, plan: PLANS.NONE, ledger: emptyLedger(), now: T0 });
    const after = fallBackToLocal(steps, { why: "Flow is signed out, so Flux 2 drew this" });
    expect(after[0].why).toContain("signed out");
  });

  it("does not touch a plan that was already all local", () => {
    let led = emptyLedger();
    led = spend(led, POOLS.NB3_1K, PLANS.NONE, T0);
    led = spend(led, POOLS.NB21, PLANS.NONE, T0);
    const { steps } = planSet({ count: 2, plan: PLANS.NONE, ledger: led, now: T0 });
    expect(fallBackToLocal(steps)).toEqual(steps);
  });
});
