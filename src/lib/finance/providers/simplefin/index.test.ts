import { beforeEach, describe, expect, it } from "vitest";
import live from "./fixtures/accounts.json";
import {
  SIMPLEFIN_CAPABILITIES,
  clearSnapshot,
  fetchAccounts,
  fetchProblems,
  fetchTransactions,
  planWindow,
  simplefinProvider,
} from "./index";
import { MAX_WINDOW_DAYS, OVERLAP_DAYS, REQUEST_WINDOW_DAYS } from "./client";
import type { Connection } from "../types";

const NOW = new Date("2026-12-08T12:00:00.000Z");
const NOW_S = Math.floor(NOW.getTime() / 1000);
const DAY = 86400;

const CONN: Connection = {
  id: "conn-1",
  accessToken: "https://user:pass@beta-bridge.simplefin.org/simplefin",
  cursor: null,
};

/** A fetch that counts its calls and records the URLs it was given. */
function fakeFetch(body: unknown = live) {
  const urls: string[] = [];
  const impl = (async (url: string | URL) => {
    urls.push(String(url));
    return new Response(JSON.stringify(body), { status: 200 });
  }) as unknown as typeof fetch;
  return { impl, urls };
}

beforeEach(() => clearSnapshot());

describe("capabilities, stated honestly", () => {
  it("claims no statement dates, and offers no card-terms call to match", () => {
    expect(SIMPLEFIN_CAPABILITIES.cardStatements).toBe(false);
    expect(simplefinProvider.fetchCardTerms).toBeUndefined();
  });

  it("is a polling provider with the Bridge's published daily ceiling", () => {
    expect(SIMPLEFIN_CAPABILITIES.sync).toBe("poll");
    expect(SIMPLEFIN_CAPABILITIES.maxCallsPerDay).toBe(24);
  });
});

describe("planWindow", () => {
  const FLOOR = NOW_S - MAX_WINDOW_DAYS * DAY;

  // 45, not 90: a live 90-day request answers "exceeds recommended range of 45
  // days. In the future, this may be capped." Measured, not read off the docs.
  it("never asks for more than the recommended window in one request", () => {
    const first = planWindow(null, NOW);
    expect((first.endDate - first.startDate) / DAY).toBeLessThanOrEqual(REQUEST_WINDOW_DAYS);
  });

  it("starts at the most recent window, so the tab is useful at once", () => {
    const first = planWindow(null, NOW);
    expect(first.endDate).toBe(NOW_S);
    expect(first.startDate).toBe(NOW_S - REQUEST_WINDOW_DAYS * DAY);
    expect(first.hasMore).toBe(true);
  });

  it("then walks backwards to fill in history, and stops at the limit", () => {
    let plan = planWindow(null, NOW);
    const windows: [number, number][] = [[plan.startDate, plan.endDate]];
    let guard = 0;
    while (plan.hasMore && guard < 10) {
      plan = planWindow(plan.cursor, NOW);
      windows.push([plan.startDate, plan.endDate]);
      guard += 1;
      if (plan.startDate <= FLOOR) break;
    }
    // Back-fill reaches the limit and no further.
    expect(plan.startDate).toBe(FLOOR);
    for (const [a, b] of windows) {
      expect((b - a) / DAY).toBeLessThanOrEqual(REQUEST_WINDOW_DAYS);
      expect(a).toBeGreaterThanOrEqual(FLOOR);
    }
  });

  // A charge can post with a date earlier than the day it shows up. Without the
  // overlap it is never seen, and the bill it paid is reported missed.
  it("re-reads the last few days once history is filled in", () => {
    const lastSync = NOW_S - 2 * DAY;
    const plan = planWindow(`${lastSync}:${FLOOR}`, NOW);
    expect(plan.startDate).toBe(lastSync - OVERLAP_DAYS * DAY);
    expect(plan.endDate).toBe(NOW_S);
    expect(plan.hasMore).toBe(false);
  });

  // An existing stored cursor from before back-filling existed is a bare
  // number. It must keep working, and must not re-read 90 days.
  it("reads a bare number cursor as forward-only", () => {
    const lastSync = NOW_S - 2 * DAY;
    const plan = planWindow(String(lastSync), NOW);
    expect(plan.startDate).toBe(lastSync - OVERLAP_DAYS * DAY);
    expect(plan.hasMore).toBe(false);
  });

  it("pages forward in allowed steps for a connection left unsynced for months", () => {
    const stale = NOW_S - 300 * DAY;
    const plan = planWindow(`${stale}:${FLOOR}`, NOW);
    expect(plan.startDate).toBe(FLOOR);
    expect((plan.endDate - plan.startDate) / DAY).toBeLessThanOrEqual(REQUEST_WINDOW_DAYS);
    // More to come, rather than one oversized request.
    expect(plan.hasMore).toBe(true);
  });

  it("treats a nonsense cursor as a first sync rather than NaN", () => {
    for (const bad of ["", "abc", "0", "-5", ":", "abc:def"]) {
      const plan = planWindow(bad, NOW);
      expect(Number.isFinite(plan.startDate)).toBe(true);
      expect(plan.endDate).toBe(NOW_S);
      expect(plan.startDate).toBe(NOW_S - REQUEST_WINDOW_DAYS * DAY);
    }
  });

  it("always walks to the limit in a bounded number of pages", () => {
    let plan = planWindow(null, NOW);
    let pages = 1;
    while (plan.hasMore && pages < 50) {
      plan = planWindow(plan.cursor, NOW);
      pages += 1;
    }
    expect(plan.hasMore).toBe(false);
    // 90 days of history in 45-day steps, then the forward pass.
    expect(pages).toBeLessThanOrEqual(4);
  });
});

describe("one sync is one HTTP call", () => {
  // Two calls would spend two of a 24/day budget, and — the real problem — read
  // accounts and transactions from two different snapshots, so a transaction
  // could name an account the first call never mentioned.
  it("serves accounts and transactions from a single request", async () => {
    const { impl, urls } = fakeFetch();
    const accounts = await fetchAccounts(CONN, NOW, impl);
    const page = await fetchTransactions(CONN, NOW, impl);
    expect(urls).toHaveLength(1);
    expect(accounts.length).toBeGreaterThan(0);
    expect(page.added.length).toBeGreaterThan(0);
  });

  it("asks for the pending rows and the versioned payload", async () => {
    const { impl, urls } = fakeFetch();
    await fetchAccounts(CONN, NOW, impl);
    expect(urls[0]).toContain("version=2");
    expect(urls[0]).toContain("pending=1");
    expect(urls[0]).toContain("start-date=");
    expect(urls[0]).toContain("end-date=");
  });

  it("does not let two connections share one snapshot", async () => {
    const { impl, urls } = fakeFetch();
    await fetchAccounts(CONN, NOW, impl);
    await fetchAccounts({ ...CONN, id: "conn-2", accessToken: "https://a:b@example.org/simplefin" }, NOW, impl);
    expect(urls).toHaveLength(2);
  });
});

describe("fetchTransactions", () => {
  it("never reports a modified row, because SimpleFIN cannot say one changed", async () => {
    const { impl } = fakeFetch();
    expect((await fetchTransactions(CONN, NOW, impl)).modified).toEqual([]);
  });

  // SimpleFIN cannot tell us a transaction disappeared. Claiming otherwise
  // would soft-delete rows an alert may already cite.
  it("never claims a transaction was removed", async () => {
    const { impl } = fakeFetch();
    expect((await fetchTransactions(CONN, NOW, impl)).removed).toEqual([]);
  });

  it("advances the cursor to the end of the window it read", async () => {
    const { impl } = fakeFetch();
    const page = await fetchTransactions(CONN, NOW, impl);
    expect((page.cursor ?? "").startsWith(`${NOW_S}:`)).toBe(true);
  });

  // The memo is keyed by window, not just by URL. Keyed by URL alone, page two
  // would be served page one's rows and the sync would never finish.
  it("fetches again for the next page rather than replaying the last one", async () => {
    const { impl, urls } = fakeFetch();
    const first = await fetchTransactions(CONN, NOW, impl);
    expect(first.hasMore).toBe(true);
    const second = await fetchTransactions({ ...CONN, cursor: first.cursor }, NOW, impl);
    expect(urls).toHaveLength(2);
    expect(urls[0]).not.toBe(urls[1]);
    expect(second.cursor).not.toBe(first.cursor);
  });

  it("carries the sign flip through to the page", async () => {
    const { impl } = fakeFetch();
    const page = await fetchTransactions(CONN, NOW, impl);
    // Every row in the fixture is a purchase, so every amount must be positive.
    expect(page.added.every((t) => t.amount > 0)).toBe(true);
  });
});

describe("partial failures", () => {
  it("surfaces one bank failing while the others worked", async () => {
    const { impl } = fakeFetch({
      ...(live as object),
      errlist: ["Connection to PNC needs attention"],
    });
    expect(await fetchProblems(CONN, NOW, impl)).toEqual(["Connection to PNC needs attention"]);
  });

  it("says nothing when the Bridge reported nothing", async () => {
    const { impl } = fakeFetch();
    expect(await fetchProblems(CONN, NOW, impl)).toEqual([]);
  });
});
