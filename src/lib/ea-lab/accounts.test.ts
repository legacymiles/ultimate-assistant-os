import { describe, it, expect } from "vitest";
import {
  guessKind, normalizeAccount, canForwardTest, arm, disarm, sortAccounts,
  totals, openProfit, ARM_WINDOW_MS,
  type TradingAccount, type AccountState,
} from "./accounts";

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

describe("guessKind", () => {
  it("reads demo, prop and live out of the server name", () => {
    expect(guessKind("FBS-Demo")).toBe("demo");
    expect(guessKind("Coinexx-Live")).toBe("real");
    expect(guessKind("Alchemy", "FXIFY")).toBe("prop");
  });

  it("defaults to real, because guessing demo wrongly risks money", () => {
    expect(guessKind("SomeBroker-Server-7")).toBe("real");
  });

  it("prefers demo over live when a server says both", () => {
    // "FBS-Demo-Live3" is a real shape; demo must win or it is treated as live money.
    expect(guessKind("FBS-Demo-Live3")).toBe("demo");
  });
});

describe("normalizeAccount", () => {
  it("refuses a row with no login or no server", () => {
    expect(normalizeAccount({ login: "123" })).toBeNull();
    expect(normalizeAccount({ server: "X-Demo" })).toBeNull();
  });

  it("fills a label and defaults platform, currency and kind", () => {
    const a = normalizeAccount({ login: "848797", server: "Coinexx-Demo", broker: "Coinexx" }, NOW);
    expect(a).not.toBeNull();
    expect(a!.label).toBe("Coinexx 848797");
    expect(a!.platform).toBe("mt4");
    expect(a!.currency).toBe("USD");
    expect(a!.kind).toBe("demo");
  });

  it("never trusts a password-ish field into the shape", () => {
    const a = normalizeAccount({ login: "1", server: "s", password: "hunter2" } as Record<string, unknown>, NOW);
    expect(JSON.stringify(a)).not.toContain("hunter2");
  });

  it("drops an arm that has already expired", () => {
    const a = normalizeAccount({ login: "1", server: "s", armedUntil: NOW - 1 }, NOW);
    expect(a!.armedUntil).toBeUndefined();
  });
});

describe("canForwardTest", () => {
  it("allows a demo account with a saved password", () => {
    expect(canForwardTest(account({ kind: "demo" }), { rated: false, now: NOW }).ok).toBe(true);
  });

  it("refuses any account with no saved password", () => {
    const v = canForwardTest(account({ kind: "demo", hasPassword: false }), { rated: true, now: NOW });
    expect(v.ok).toBe(false);
  });

  it("refuses a prop account outright, armed or not", () => {
    const armed = arm(account({ kind: "prop" }), NOW);
    const v = canForwardTest(armed, { rated: true, now: NOW });
    expect(v.ok).toBe(false);
    expect(v.ok === false && v.reason).toMatch(/prop/i);
  });

  it("refuses a real account for an unrated bot even when armed", () => {
    const armed = arm(account(), NOW);
    expect(canForwardTest(armed, { rated: false, now: NOW }).ok).toBe(false);
  });

  it("refuses a rated bot on a real account that was never armed", () => {
    expect(canForwardTest(account(), { rated: true, now: NOW }).ok).toBe(false);
  });

  it("allows a rated bot on a real account inside the arm window, and not after", () => {
    const armed = arm(account(), NOW);
    expect(canForwardTest(armed, { rated: true, now: NOW + ARM_WINDOW_MS - 1 }).ok).toBe(true);
    expect(canForwardTest(armed, { rated: true, now: NOW + ARM_WINDOW_MS + 1 }).ok).toBe(false);
  });

  it("disarm closes the window immediately", () => {
    const off = disarm(arm(account(), NOW));
    expect(canForwardTest(off, { rated: true, now: NOW }).ok).toBe(false);
  });
});

describe("sortAccounts", () => {
  it("puts money at risk first and practice last", () => {
    const list = [
      account({ id: "d", label: "demo one", kind: "demo" }),
      account({ id: "p", label: "prop one", kind: "prop" }),
      account({ id: "r", label: "real one", kind: "real" }),
    ];
    expect(sortAccounts(list).map((a) => a.id)).toEqual(["r", "p", "d"]);
  });
});

describe("totals", () => {
  it("sums per currency rather than adding USD to EUR", () => {
    const accounts = [
      account({ id: "a", currency: "USD" }),
      account({ id: "b", currency: "EUR" }),
    ];
    const states = new Map([
      ["a", state({ accountId: "a", balance: 100, equity: 110 })],
      ["b", state({ accountId: "b", balance: 50, equity: 40 })],
    ]);
    const t = totals(accounts, states, NOW);
    expect(t.balance).toEqual({ USD: 100, EUR: 50 });
    expect(t.equity).toEqual({ USD: 110, EUR: 40 });
  });

  it("counts accounts the runner has not heard from in a day as stale", () => {
    const accounts = [account({ id: "a" })];
    const states = new Map([["a", state({ at: NOW - 2 * 86_400_000 })]]);
    expect(totals(accounts, states, NOW).stale).toBe(1);
  });

  it("ignores an account with no state rather than counting it as zero", () => {
    const t = totals([account({ id: "a" })], new Map(), NOW);
    expect(t.balance).toEqual({});
    expect(t.accounts).toBe(1);
  });
});

describe("openProfit", () => {
  it("is equity minus balance, and null when never reported", () => {
    expect(openProfit(state({ balance: 1000, equity: 1120 }))).toBe(120);
    expect(openProfit(undefined)).toBeNull();
  });
});

describe("canForwardTest — the paper-trade gate", () => {
  it("refuses a real account when the paper trade has not passed, even armed and rated", () => {
    const armed = arm(account(), NOW);
    const v = canForwardTest(armed, {
      rated: true, now: NOW,
      paper: { ok: false, reason: "Never paper traded. 14 days on a demo account is what it needs." },
    });
    expect(v.ok).toBe(false);
    expect(v.ok === false && v.reason).toMatch(/14 days on a demo/);
  });

  it("allows it once the paper trade has passed", () => {
    const armed = arm(account(), NOW);
    expect(canForwardTest(armed, { rated: true, now: NOW, paper: { ok: true } }).ok).toBe(true);
  });

  it("asks about paper BEFORE arming, so the owner is not invited to arm uselessly", () => {
    const v = canForwardTest(account(), { rated: true, now: NOW, paper: { ok: false, reason: "no paper trade" } });
    expect(v.ok === false && v.reason).toBe("no paper trade");
  });

  it("does not gate a demo account on paper trading — that is where paper trading happens", () => {
    expect(canForwardTest(account({ kind: "demo" }), { rated: false, now: NOW, paper: { ok: false } }).ok).toBe(true);
  });
});
