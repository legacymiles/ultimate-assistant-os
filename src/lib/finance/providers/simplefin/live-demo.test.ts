// ---------------------------------------------------------------------------
// The network path, end to end, against SimpleFIN's public demo org.
//
// SKIPPED unless SIMPLEFIN_LIVE=1. It talks to the real Bridge, so it has no
// business in CI: it would be flaky, and every run spends a real (if free)
// setup token, which is single-use.
//
// What it proves that no offline test can: that the setup-token claim actually
// works, that the access URL it returns is usable, and that a live payload
// still maps the way the recorded fixture says it does. Run it with:
//
//   SIMPLEFIN_LIVE=1 npx vitest run src/lib/finance/providers/simplefin/live-demo.test.ts
// ---------------------------------------------------------------------------

import { describe, expect, it } from "vitest";
import { claimSetupToken, isAccessUrl, redactAccessUrl } from "./client";
import { clearSnapshot, fetchAccounts, fetchProblems, fetchTransactions } from "./index";
import type { Connection } from "../types";

const LIVE = process.env.SIMPLEFIN_LIVE === "1";
const DEV_PAGE = "https://beta-bridge.simplefin.org/info/developers";

/** Scrape a fresh demo setup token off the Bridge's own developer page. */
async function demoSetupToken(): Promise<string> {
  const html = await (await fetch(DEV_PAGE)).text();
  const candidates = [...html.matchAll(/([A-Za-z0-9+/=]{60,})/g)].map((m) => m[1]);
  for (const c of candidates) {
    try {
      if (Buffer.from(c, "base64").toString("utf8").startsWith("http")) return c;
    } catch {
      /* not base64 — keep looking */
    }
  }
  throw new Error("No demo setup token found on the developer page.");
}

describe.skipIf(!LIVE)("SimpleFIN, live against the demo org", () => {
  it("claims a setup token and reads real accounts and transactions", async () => {
    const token = await demoSetupToken();

    const accessUrl = await claimSetupToken(token);
    expect(isAccessUrl(accessUrl)).toBe(true);
    // Nothing in this test may print the credentials.
    expect(redactAccessUrl(accessUrl)).not.toContain("@beta-bridge.simplefin.org/simplefin:");

    clearSnapshot();
    const conn: Connection = { id: "live", accessToken: accessUrl, cursor: null };

    const accounts = await fetchAccounts(conn);
    expect(accounts.length).toBeGreaterThan(0);
    for (const a of accounts) {
      expect(a.currency).toBeTruthy();
      // This provider publishes no statement data, live or otherwise.
      expect(a.datesSource).toBe("typed");
      expect(a.mask).toBeNull();
    }

    // Walk the pages the way syncConnection does. A first sync reads the most
    // recent window, then back-fills, so this also proves the 45-day paging
    // the live API asked for actually terminates against real data.
    const added: { amount: number; date: string; merchantRaw: string }[] = [];
    let cursor: string | null = null;
    let pages = 0;
    for (; pages < 10; ) {
      const page = await fetchTransactions({ ...conn, cursor });
      pages += 1;
      expect(page.removed).toEqual([]);
      expect(page.modified).toEqual([]);
      added.push(...page.added);
      cursor = page.cursor;
      expect(Number((cursor ?? "").split(":")[0])).toBeGreaterThan(0);
      if (!page.hasMore) break;
    }
    // It must finish, and in the handful of pages planWindow promises.
    expect(pages).toBeLessThanOrEqual(4);

    // Over a 90-day history the demo org sends both purchases and a recurring
    // deposit from payee "You". Seeing BOTH signs is the point: it proves the
    // inversion end to end, which a window of purchases alone cannot.
    expect(added.length).toBeGreaterThan(0);
    expect(added.some((t) => t.amount > 0)).toBe(true);
    expect(added.some((t) => t.amount < 0)).toBe(true);
    for (const t of added) {
      expect(Number.isFinite(t.amount)).toBe(true);
      expect(t.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(t.merchantRaw.length).toBeGreaterThan(0);
    }
    // Buying things is money out, being paid is money in. Named payees, so a
    // future change to the demo data fails loudly rather than silently.
    expect(added.find((t) => t.merchantRaw.includes("Grocery"))?.amount).toBeGreaterThan(0);
    expect(added.find((t) => t.merchantRaw === "You")?.amount).toBeLessThan(0);

    expect(await fetchProblems(conn)).toEqual([]);
  }, 60_000);
});
