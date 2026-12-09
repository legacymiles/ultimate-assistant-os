import { describe, expect, it } from "vitest";
import live from "./fixtures/accounts.json";
import {
  dayOf,
  errorsOf,
  guessType,
  mapAccount,
  mapAccounts,
  mapTransactions,
  mapTxn,
  money,
  type SimpleFinAccount,
  type SimpleFinSet,
} from "./map";
import { decodeSetupToken, isAccessUrl, redactAccessUrl } from "./client";

const SET = live as unknown as SimpleFinSet;

describe("money", () => {
  it("reads the decimal strings SimpleFIN actually sends", () => {
    expect(money("-40.00")).toBe(-40);
    expect(money("114405.51")).toBe(114405.51);
    expect(money(0)).toBe(0);
  });

  it("returns null instead of NaN, so one bad row cannot poison a total", () => {
    expect(money("")).toBeNull();
    expect(money(null)).toBeNull();
    expect(money("not money")).toBeNull();
    expect(money(undefined)).toBeNull();
  });
});

describe("dayOf", () => {
  it("reads a unix second stamp as a UTC calendar day", () => {
    expect(dayOf(1796716800)).toBe("2026-12-08");
  });

  // Pinned on purpose. A stamp is read in UTC, so a timestamp at midnight UTC
  // belongs to that UTC day even though it is the previous evening in Ohio.
  // That is the deterministic choice: the alternative is a server and a browser
  // in different zones writing different days for one charge, which matches an
  // occurrence to the wrong month. If a bank is ever seen to date rows by local
  // midnight instead, THIS is the test to change.
  it("puts a midnight-UTC stamp on the UTC day", () => {
    expect(dayOf(1796774400)).toBe("2026-12-09");
  });

  it("has no answer for a missing or zero stamp, rather than 1970", () => {
    expect(dayOf(0)).toBeNull();
    expect(dayOf(null)).toBeNull();
    expect(dayOf(undefined)).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// The one that matters most. SimpleFIN sends money OUT as negative; this app's
// Txn.amount is documented "Positive = money out" and Plaid already matches
// that. If this test ever goes green with the sign passed through, bills stop
// matching their payments entirely and deposits start looking like payments.
// ---------------------------------------------------------------------------
describe("the sign of an amount", () => {
  it("flips SimpleFIN's negative-is-spending into our positive-is-spending", () => {
    const spend = mapTxn(
      { id: "t1", posted: 1796716800, amount: "-40.00", payee: "John's Fishin Shack" },
      "acct",
      "USD",
    )!;
    expect(spend.amount).toBe(40);
    expect(spend.amount).toBeGreaterThan(0);
  });

  it("makes money coming IN negative", () => {
    const paycheck = mapTxn(
      { id: "t2", posted: 1796716800, amount: "2500.00", payee: "Employer" },
      "acct",
      "USD",
    )!;
    expect(paycheck.amount).toBe(-2500);
  });

  it("maps every spending row in the live fixture as positive", () => {
    const txns = mapTransactions(SET);
    expect(txns.length).toBeGreaterThan(0);
    // Every demo transaction is a purchase, so every one must come out positive.
    expect(txns.every((t) => t.amount > 0)).toBe(true);
  });
});

describe("mapTxn", () => {
  it("prefers the clean payee over the raw bank description", () => {
    const t = mapTxn(
      {
        id: "t1",
        posted: 1796716800,
        amount: "-52.23",
        payee: "John's Fishin Shack",
        description: "Fishing bait",
        memo: "JOHNS FISHIN SHACK BAIT",
      },
      "acct",
      "USD",
    )!;
    expect(t.merchantRaw).toBe("John's Fishin Shack");
    expect(t.merchantNorm.length).toBeGreaterThan(0);
  });

  it("falls back through description then memo when there is no payee", () => {
    expect(mapTxn({ id: "a", posted: 1, amount: "-1", description: "Desc" }, "x", "USD")!.merchantRaw).toBe("Desc");
    expect(mapTxn({ id: "b", posted: 1, amount: "-1", memo: "Memo" }, "x", "USD")!.merchantRaw).toBe("Memo");
  });

  it("dates a pending row by transacted_at when posted is 0", () => {
    const t = mapTxn(
      { id: "p1", posted: 0, transacted_at: 1796716800, amount: "-19.99", payee: "Netflix", pending: true },
      "acct",
      "USD",
    )!;
    expect(t.date).toBe("2026-12-08");
    expect(t.pending).toBe(true);
  });

  // A dated row can be matched to an occurrence; an undated one cannot, and
  // defaulting it to today would settle the wrong month's bill.
  it("drops a row with no date at all rather than assuming today", () => {
    expect(mapTxn({ id: "x", amount: "-5.00", payee: "Nowhere" }, "acct", "USD")).toBeNull();
  });

  it("drops a row whose amount cannot be read", () => {
    expect(mapTxn({ id: "x", posted: 1796716800, amount: "" }, "acct", "USD")).toBeNull();
  });

  it("claims no category and no pending link, because SimpleFIN publishes neither", () => {
    const t = mapTxn({ id: "t", posted: 1796716800, amount: "-1.00", payee: "X" }, "acct", "USD")!;
    expect(t.category).toBeNull();
    expect(t.pendingTxnId).toBeNull();
  });
});

describe("mapAccount", () => {
  it("maps the live fixture's accounts", () => {
    const accounts = mapAccounts(SET.accounts as SimpleFinAccount[]);
    expect(accounts).toHaveLength(4);
    const savings = accounts.find((a) => a.providerAccountId === "Demo Savings")!;
    expect(savings.name).toBe("SimpleFIN Savings");
    expect(savings.balanceCurrent).toBe(114405.51);
    expect(savings.currency).toBe("USD");
  });

  it("never invents a masked account number, because SimpleFIN sends none", () => {
    for (const a of mapAccounts(SET.accounts as SimpleFinAccount[])) {
      expect(a.mask).toBeNull();
    }
  });

  // cardStatements is false for this provider, so no account may claim its
  // dates came from the bank — that is what makes the card panel ask.
  it("leaves every account's dates as typed", () => {
    for (const a of mapAccounts(SET.accounts as SimpleFinAccount[])) {
      expect(a.datesSource).toBe("typed");
      expect(a.statementNextClosingEstimated).toBe(false);
    }
  });

  it("falls back to the id when an account has no name", () => {
    expect(mapAccount({ id: "Only An Id" })!.name).toBe("Only An Id");
  });

  it("has nothing to map without an id", () => {
    expect(mapAccount({ id: "" })).toBeNull();
  });
});

describe("guessType", () => {
  it("reads the card words as a card", () => {
    for (const n of ["SimpleFIN Credit Card", "Visa Signature", "AMEX Gold", "Discover it"]) {
      expect(guessType(n)).toBe("credit");
    }
  });

  it("treats everything else as a bank account", () => {
    for (const n of ["SimpleFIN Savings", "Navy Federal Checking", "PNC Virtual Wallet"]) {
      expect(guessType(n)).toBe("depository");
    }
  });
});

// The Bridge's guide documents an `errors` array; the live API sends `errlist`.
// Reading only the documented name silently swallows a bank that failed to
// refresh, which is the single most important thing to surface.
describe("errorsOf", () => {
  it("reads the live API's errlist", () => {
    expect(errorsOf({ errlist: ["PNC needs re-authentication"] })).toEqual([
      "PNC needs re-authentication",
    ]);
  });

  it("also reads the documented errors key", () => {
    expect(errorsOf({ errors: ["something"] })).toEqual(["something"]);
  });

  it("says nothing when the live fixture reported nothing", () => {
    expect(errorsOf(SET)).toEqual([]);
  });

  it("does not list the same problem twice", () => {
    expect(errorsOf({ errlist: ["dupe"], errors: ["dupe"] })).toEqual(["dupe"]);
  });
});

describe("tokens and secrets", () => {
  it("decodes a real setup token to its claim URL", () => {
    const token = Buffer.from("https://beta-bridge.simplefin.org/simplefin/claim/ABC123").toString("base64");
    expect(decodeSetupToken(token)).toBe("https://beta-bridge.simplefin.org/simplefin/claim/ABC123");
  });

  it("refuses a token that decodes to anything but a URL", () => {
    expect(decodeSetupToken("")).toBeNull();
    expect(decodeSetupToken("plainly not base64 of a url")).toBeNull();
    expect(decodeSetupToken(Buffer.from("hello").toString("base64"))).toBeNull();
  });

  it("recognises an access URL by its embedded credentials", () => {
    expect(isAccessUrl("https://user:pass@beta-bridge.simplefin.org/simplefin")).toBe(true);
    // The commonest paste error: the setup token where the access URL goes.
    expect(isAccessUrl("https://beta-bridge.simplefin.org/simplefin")).toBe(false);
    expect(isAccessUrl("http://user:pass@example.com")).toBe(false);
    expect(isAccessUrl("garbage")).toBe(false);
  });

  // The access URL carries live bank credentials. It must never reach a log.
  it("redacts the credentials out of an access URL", () => {
    const shown = redactAccessUrl("https://abc123:secret456@beta-bridge.simplefin.org/simplefin");
    expect(shown).toBe("https://***@beta-bridge.simplefin.org/simplefin");
    expect(shown).not.toContain("secret456");
    expect(shown).not.toContain("abc123");
  });
});
