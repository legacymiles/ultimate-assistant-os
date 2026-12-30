import { describe, expect, it } from "vitest";

import {
  FREE_DAILY,
  WINDOW_MS,
  clipCost,
  clipsLeft,
  creditsLeft,
  inPeakHours,
  markExhausted,
  modelFromName,
  normaliseClip,
  pickAccount,
  planBatch,
  resetsAt,
  spend,
  summary,
  windowStart,
} from "./video-quota.mjs";

const T0 = Date.UTC(2026, 11, 30, 9, 0, 0);
const acct = (id, extra = {}) => ({ id, label: id, email: "", spends: [], observed: null, exhaustedUntil: null, session: { state: "in", at: T0 }, ...extra });

describe("what a clip costs — Google's own table", () => {
  it("Veo 3.1 Lite is a flat 10 credits, 5 on Ultra", () => {
    expect(clipCost({ model: "lite", seconds: 8 })).toBe(10);
    expect(clipCost({ model: "lite", seconds: 4 })).toBe(10);
    expect(clipCost({ model: "lite", plan: "ultra" })).toBe(5);
  });

  it("Omni Flash is 1/s at 360p and 3/s at 720p, double past 10 s", () => {
    expect(clipCost({ model: "omni", seconds: 10, res: 360 })).toBe(10);
    expect(clipCost({ model: "omni", seconds: 8, res: 720 })).toBe(24);
    expect(clipCost({ model: "omni", seconds: 15, res: 720 })).toBe(30 + 5 * 6);
    expect(clipCost({ model: "omni", seconds: 12, res: 360 })).toBe(10 + 2 * 2);
  });
});

describe("a request is snapped to what the model can make, and says so", () => {
  it("Lite has 4/6/8 s only — 10 s becomes 8, with a note", () => {
    const c = normaliseClip({ model: "lite", seconds: 10 });
    expect(c.seconds).toBe(8);
    expect(c.notes.join(" ")).toMatch(/4\/6\/8/);
  });

  it("never rounds UP into more credits than asked for", () => {
    expect(normaliseClip({ model: "lite", seconds: 7 }).seconds).toBe(6);
    expect(normaliseClip({ model: "lite", seconds: 2 }).seconds).toBe(4);
  });

  it("Omni past 10 s needs a paid plan", () => {
    expect(normaliseClip({ model: "omni", seconds: 15 }).seconds).toBe(10);
    expect(normaliseClip({ model: "omni", seconds: 15, plan: "pro" }).seconds).toBe(15);
  });

  it("Lite is 720p only; asking for 360 is noted, not silently dropped", () => {
    const c = normaliseClip({ model: "lite", res: 360 });
    expect(c.res).toBe(720);
    expect(c.notes.length).toBe(1);
  });

  it("no request → Lite, 8 s, 720p, 10 credits, no notes", () => {
    const c = normaliseClip({});
    expect([c.model, c.seconds, c.res, c.cost, c.notes.length]).toEqual(["lite", 8, 720, 10, 0]);
  });

  it("reads the model from loose words", () => {
    expect(modelFromName("Omni Flash").id).toBe("omni");
    expect(modelFromName("veo").id).toBe("lite");
    expect(modelFromName("").id).toBe("lite");
  });
});

describe("one account's meter — 50 a day, back 24 h after the first clip", () => {
  it("starts full", () => {
    expect(creditsLeft(acct("a"), T0)).toBe(FREE_DAILY);
  });

  it("counts spends inside the window and refills exactly 24 h after the first", () => {
    let a = spend(acct("a"), 10, T0);
    a = spend(a, 10, T0 + 60_000);
    expect(creditsLeft(a, T0 + 120_000)).toBe(30);
    expect(resetsAt(a, T0 + 120_000)).toBe(T0 + WINDOW_MS);
    expect(creditsLeft(a, T0 + WINDOW_MS)).toBe(FREE_DAILY);
  });

  it("a spend after the refill opens a NEW window", () => {
    let a = spend(acct("a"), 10, T0);
    a = spend(a, 10, T0 + WINDOW_MS + 1000);
    expect(windowStart(a, T0 + WINDOW_MS + 2000)).toBe(T0 + WINDOW_MS + 1000);
    expect(creditsLeft(a, T0 + WINDOW_MS + 2000)).toBe(40);
  });

  it("Flow saying 'out of credits' beats our ledger", () => {
    const a = markExhausted(spend(acct("a"), 10, T0), T0 + 1000);
    expect(creditsLeft(a, T0 + 2000)).toBe(0);
    expect(creditsLeft(a, T0 + WINDOW_MS)).toBe(FREE_DAILY);
  });

  it("a balance Flow showed is trusted, minus what we spent after it", () => {
    let a = acct("a", { observed: { credits: 32, at: T0 } });
    a = spend(a, 10, T0 + 1000);
    expect(creditsLeft(a, T0 + 2000)).toBe(22);
  });
});

describe("account after account — the reason this has a roster", () => {
  it("drains the first account before touching the second", () => {
    const a = acct("a");
    const b = acct("b");
    expect(pickAccount([a, b], 10, T0).account.id).toBe("a");
    let spentA = a;
    for (let i = 0; i < 5; i += 1) spentA = spend(spentA, 10, T0);
    expect(pickAccount([spentA, b], 10, T0).account.id).toBe("b");
  });

  it("skips a signed-out account instead of failing", () => {
    expect(pickAccount([acct("a", { session: { state: "out", at: T0 } }), acct("b")], 10, T0).account.id).toBe("b");
  });

  it("says WHY none can, and when the first comes back", () => {
    let a = acct("a");
    for (let i = 0; i < 5; i += 1) a = spend(a, 10, T0);
    const r = pickAccount([a], 10, T0 + 5000);
    expect(r.account).toBeNull();
    expect(r.why).toBe("spent");
    expect(r.soonest).toBe(T0 + WINDOW_MS);
    expect(pickAccount([], 10, T0).why).toBe("none");
    expect(pickAccount([acct("x", { session: { state: "out" } })], 10, T0).why).toBe("signed-out");
  });

  it("an account with 9 credits cannot make a 10-credit clip", () => {
    const a = acct("a", { observed: { credits: 9, at: T0 } });
    expect(pickAccount([a], 10, T0 + 1).account).toBeNull();
  });

  it("plans a batch of 12 on two free accounts: 5 + 5, and 2 short", () => {
    const p = planBatch({ count: 12, cost: 10, accounts: [acct("a"), acct("b")], now: T0 });
    expect(p.steps.filter((s) => s.accountId === "a")).toHaveLength(5);
    expect(p.steps.filter((s) => s.accountId === "b")).toHaveLength(5);
    expect(p.short).toBe(2);
  });

  it("an account added but never signed in makes nothing and counts for nothing", () => {
    // Caught live: a failed sign-in left an empty slot, and the popup flipped
    // from "out of credits" to "5 video clips left today".
    const fresh = acct("new", { session: { state: "unknown", at: 0 } });
    expect(pickAccount([fresh], 10, T0).account).toBeNull();
    expect(clipsLeft([fresh], T0)).toBe(0);
    expect(summary([fresh], T0)[0]).toMatchObject({ state: "new", clips: 0 });
  });

  it("totals clips across the roster, ignoring signed-out accounts", () => {
    expect(clipsLeft([acct("a"), acct("b", { session: { state: "out" } })], T0)).toBe(5);
  });

  it("summary names each account and its clips", () => {
    const rows = summary([acct("a", { email: "spare@gmail.com" })], T0);
    expect(rows[0].text).toMatch(/spare@gmail\.com: 50 of 50 credits \(5 clips\)/);
  });
});

describe("images and videos never share a meter", () => {
  it("this ledger knows nothing about Nano Banana pools", async () => {
    // The image twin's pools live in a different module and file. A video
    // account with every credit spent is still a fresh day for pictures —
    // which is only true as long as nothing here ever reads that ledger.
    const src = await import("node:fs").then((fs) => fs.readFileSync(new URL("./video-quota.mjs", import.meta.url), "utf8"));
    expect(src).not.toMatch(/import .*flow-quota/);
  });
});

describe("peak hours", () => {
  it("2-5 PM UTC only", () => {
    expect(inPeakHours(Date.UTC(2026, 11, 30, 14, 30))).toBe(true);
    expect(inPeakHours(Date.UTC(2026, 11, 30, 17, 0))).toBe(false);
    expect(inPeakHours(Date.UTC(2026, 11, 30, 9, 0))).toBe(false);
  });
});
