import { describe, it, expect } from "vitest";
import {
  accountsSheet, botsSheet, sortSheet, filterSheet, toCsv,
  multiple, signed, when, money,
  type BotFacts,
} from "./sheet";
import type { TradingAccount, AccountState } from "./accounts";

const NOW = 1_700_000_000_000;

const account = (o: Partial<TradingAccount> = {}): TradingAccount => ({
  id: "a1", label: "coin 3 god", platform: "mt4", broker: "Coinexx",
  server: "Coinexx-Live", login: "5215861", kind: "real", currency: "USD",
  notes: "", hasPassword: true, addedAt: NOW, ...o,
});

const state = (o: Partial<AccountState> = {}): AccountState => ({
  accountId: "a1", balance: 1000, equity: 1000, openPositions: 0,
  openLots: 0, running: [], at: NOW, ...o,
});

const bot = (o: Partial<BotFacts> = {}): BotFacts => ({
  id: "b1", name: "Gold Scalper Pro v3", platform: "mt5", strategy: "Scalper",
  score: 68, maxDrawdownPct: 18.2, profitFactor: 1.6, maxNakedLots: 0.03,
  nakedMultiple: 3, riskScore: 31, trades: 2871, quality: "real ticks",
  forward: null, lastRun: NOW, ...o,
});

describe("formatters", () => {
  it("multiple shouts past 4x and louder past 10x", () => {
    expect(multiple(1).tone).toBeUndefined();
    expect(multiple(5).tone).toBe("warn");
    expect(multiple(231).tone).toBe("bad");
    expect(multiple(231).d).toBe("231×");
    expect(multiple(3).d).toBe("3.0×");
  });

  it("multiple treats zero and missing as nothing measured, not as safe", () => {
    expect(multiple(0).v).toBeNull();
    expect(multiple(null).d).toBe("—");
    expect(multiple(undefined).tone).toBe("faint");
  });

  it("signed colours itself by its sign and keeps the plus", () => {
    expect(signed(12.5).d).toBe("+12.50");
    expect(signed(12.5).tone).toBe("good");
    expect(signed(-3).tone).toBe("bad");
    expect(signed(0).tone).toBeUndefined();
  });

  it("money handles negatives, currency symbols and nothing-reported", () => {
    expect(money(1234.5).d).toBe("$1,234.50");
    expect(money(-20).d).toBe("-$20.00");
    expect(money(10, "JPY").d).toBe("10.00 JPY");
    expect(money(undefined).d).toBe("—");
  });

  it("when says never rather than going blank", () => {
    expect(when(null, NOW).d).toBe("never");
    expect(when(NOW - 120_000, NOW).d).toBe("2 min ago");
    expect(when(NOW - 3 * 86_400_000, NOW).tone).toBe("faint");
  });
});

describe("accountsSheet", () => {
  it("never puts a password in a cell — sealed accounts say so", () => {
    const s = accountsSheet([account()], new Map(), NOW);
    // The cell may say only bullets and the word "sealed". Nothing else can have
    // come from a secret, because the account shape has nowhere to hold one.
    expect(s.rows[0].cells.password.d).toMatch(/^•+\s+sealed$/);
    expect(s.rows[0].cells.password.v).toBe(1);
  });

  it("cannot carry a secret even when one is smuggled onto the account object", () => {
    const smuggled = { ...account(), password: "NOT-A-REAL-SECRET" } as TradingAccount;
    const s = accountsSheet([smuggled], new Map(), NOW);
    expect(JSON.stringify(s)).not.toContain("NOT-A-REAL-SECRET");
  });

  it("says plainly when no password is saved", () => {
    const s = accountsSheet([account({ hasPassword: false })], new Map(), NOW);
    expect(s.rows[0].cells.password.d).toBe("not saved");
  });

  it("badges demo and prop accounts on the broker, leaving real plain", () => {
    const s = accountsSheet(
      [account({ id: "d", kind: "demo" }), account({ id: "p", kind: "prop" }), account({ id: "r", kind: "real" })],
      new Map(), NOW,
    );
    const by = Object.fromEntries(s.rows.map((r) => [r.id, r.cells.broker]));
    expect(by.d.badge).toBe("DEMO");
    expect(by.p.badge).toBe("PROP");
    expect(by.r.badge).toBeUndefined();
  });

  it("shows a login failure in place of the last-seen time", () => {
    const states = new Map([["a1", state({ error: "Invalid account" })]]);
    const s = accountsSheet([account()], states, NOW);
    expect(s.rows[0].cells.seen.d).toBe("Invalid account");
    expect(s.rows[0].cells.seen.tone).toBe("bad");
  });

  it("leaves balance empty rather than showing zero when nothing reported", () => {
    const s = accountsSheet([account()], new Map(), NOW);
    expect(s.rows[0].cells.balance.v).toBeNull();
  });
});

describe("botsSheet", () => {
  it("distinguishes not-rated from blocked from a real zero", () => {
    const s = botsSheet(
      [bot({ id: "n", score: null }), bot({ id: "b", score: null, blocked: "no out-of-sample run" }), bot({ id: "z", score: 0 })],
      NOW,
    );
    const by = Object.fromEntries(s.rows.map((r) => [r.id, r.cells.score]));
    expect(by.n.d).toBe("not rated");
    expect(by.b.d).toBe("blocked");
    expect(by.z.d).toBe("0");
    expect(by.z.v).toBe(0);
  });

  it("colours modelling quality so a 25% run cannot pass for a real-tick one", () => {
    expect(botsSheet([bot({ quality: "real ticks" })], NOW).rows[0].cells.quality.tone).toBe("good");
    expect(botsSheet([bot({ quality: "control points 25%" })], NOW).rows[0].cells.quality.tone).toBe("bad");
    expect(botsSheet([bot({ quality: "every tick 90%" })], NOW).rows[0].cells.quality.tone).toBe("warn");
  });

  it("writes a running forward test as days, return and the account", () => {
    const s = botsSheet([bot({ forward: { days: 6, returnPct: 2.1, accountLabel: "fbs US 1" } })], NOW);
    expect(s.rows[0].cells.forward.d).toBe("day 6 · +2.1% · fbs US 1");
    expect(s.rows[0].cells.forward.tone).toBe("good");
  });
});

describe("sortSheet", () => {
  it("sorts on the value, not the display string", () => {
    const s = botsSheet([bot({ id: "a", trades: 9 }), bot({ id: "b", trades: 1000 })], NOW);
    // "1,000" sorts before "9" as text; as a number it must not.
    expect(sortSheet(s, "trades", "asc").rows.map((r) => r.id)).toEqual(["a", "b"]);
  });

  it("sinks unmeasured rows in BOTH directions", () => {
    const s = botsSheet([bot({ id: "has", score: 50 }), bot({ id: "none", score: null })], NOW);
    expect(sortSheet(s, "score", "desc").rows.map((r) => r.id)).toEqual(["has", "none"]);
    expect(sortSheet(s, "score", "asc").rows.map((r) => r.id)).toEqual(["has", "none"]);
  });
});

describe("filterSheet", () => {
  it("matches across every column, case-insensitively", () => {
    const s = accountsSheet([account({ id: "a", label: "coin 3 god" }), account({ id: "b", label: "fbs US 1", broker: "FBS" })], new Map(), NOW);
    expect(filterSheet(s, "fbs").rows.map((r) => r.id)).toEqual(["b"]);
    expect(filterSheet(s, "   ").rows).toHaveLength(2);
  });
});

describe("toCsv", () => {
  it("exports the sealed password as the word, never a secret", () => {
    const csv = toCsv(accountsSheet([account()], new Map(), NOW));
    expect(csv).toContain("sealed");
    expect(csv.split("\r\n")[0]).toContain("Password");
  });

  it("quotes cells containing commas so the columns survive", () => {
    const states = new Map([["a1", state({ running: ["EA One", "EA Two"] })]]);
    const csv = toCsv(accountsSheet([account()], states, NOW));
    expect(csv).toContain('"EA One, EA Two"');
  });
});
