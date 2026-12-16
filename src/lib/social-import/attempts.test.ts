import { describe, expect, it } from "vitest";

import {
  KEEP_DAYS,
  MAX_ATTEMPTS,
  addAttempt,
  describeFailures,
  emptyAttempts,
  failures,
  normalizeAttempts,
  prune,
  successRate,
  summarise,
  type AttemptsDoc,
  type DownloadAttempt,
} from "./attempts";

const at = (over: Partial<DownloadAttempt> = {}): DownloadAttempt => ({
  id: over.id ?? "d1",
  at: over.at ?? "2026-12-15T12:00:00.000Z",
  url: over.url ?? "https://www.facebook.com/share/r/156ZPFCBqNn/",
  platform: over.platform ?? "facebook",
  app: over.app ?? "cook-connect",
  where: over.where ?? "server",
  ok: over.ok ?? false,
  ms: over.ms ?? 1200,
  trail: over.trail ?? [],
  ...over,
});

const docOf = (...list: DownloadAttempt[]): AttemptsDoc => ({ attempts: list });

describe("the download log", () => {
  it("keeps newest first", () => {
    const doc = addAttempt(
      addAttempt(emptyAttempts(), at({ id: "old", at: "2026-12-14T00:00:00.000Z" })),
      at({ id: "new", at: "2026-12-15T00:00:00.000Z" }),
    );
    expect(doc.attempts.map((a) => a.id)).toEqual(["new", "old"]);
  });

  it("never grows past the cap", () => {
    let doc = emptyAttempts();
    for (let i = 0; i < MAX_ATTEMPTS + 40; i++) {
      doc = addAttempt(doc, at({ id: `d${i}`, at: new Date(Date.now() - i * 1000).toISOString() }));
    }
    expect(doc.attempts).toHaveLength(MAX_ATTEMPTS);
  });

  it("drops attempts older than the keep window", () => {
    const now = Date.parse("2026-12-15T12:00:00.000Z");
    const old = new Date(now - (KEEP_DAYS + 1) * 86_400_000).toISOString();
    const doc = prune(docOf(at({ id: "stale", at: old }), at({ id: "fresh" })), now);
    expect(doc.attempts.map((a) => a.id)).toEqual(["fresh"]);
  });

  it("replaces an attempt written twice under one id", () => {
    const doc = addAttempt(addAttempt(emptyAttempts(), at({ id: "same", ms: 1 })), at({ id: "same", ms: 99 }));
    expect(doc.attempts).toHaveLength(1);
    expect(doc.attempts[0]?.ms).toBe(99);
  });

  it("survives a stored document from before it existed", () => {
    expect(normalizeAttempts(null)).toEqual(emptyAttempts());
    expect(normalizeAttempts({ attempts: [null as never, at()] }).attempts).toHaveLength(1);
  });
});

describe("what the log says", () => {
  it("groups failures by site and reason, not by link", () => {
    // Two different posts, same reason: one problem, not two.
    const doc = docOf(
      at({ id: "a", url: "https://facebook.com/one", error: "no video on the page" }),
      at({ id: "b", url: "https://facebook.com/two", error: "no video on the page" }),
      at({ id: "c", platform: "tiktok", error: "something else" }),
    );
    const groups = summarise(doc);
    expect(groups).toHaveLength(2);
    expect(groups[0]).toMatchObject({ platform: "facebook", count: 2 });
  });

  it("keeps the most recent link of a group, so it can be retried without asking anyone", () => {
    const doc = docOf(
      at({ id: "a", at: "2026-12-10T00:00:00.000Z", url: "https://facebook.com/older", error: "same" }),
      at({ id: "b", at: "2026-12-15T00:00:00.000Z", url: "https://facebook.com/newer", error: "same" }),
    );
    expect(summarise(doc)[0]?.lastUrl).toBe("https://facebook.com/newer");
  });

  it("names every app that hit the same wall", () => {
    const doc = docOf(
      at({ id: "a", app: "cook-connect", error: "same" }),
      at({ id: "b", app: "dance-studio", error: "same" }),
      at({ id: "c", app: "cook-connect", error: "same" }),
    );
    expect(summarise(doc)[0]?.apps).toEqual(["cook-connect", "dance-studio"]);
  });

  it("says when the PC was never asked — the thing that was actually wrong", () => {
    const serverOnly = docOf(at({ id: "a", error: "same", where: "server" }));
    expect(summarise(serverOnly)[0]?.askedPc).toBe(false);
    const asked = docOf(at({ id: "a", error: "same", where: "server" }), at({ id: "b", error: "same", where: "pc" }));
    expect(summarise(asked)[0]?.askedPc).toBe(true);
  });

  it("counts successes against the whole log", () => {
    const doc = docOf(at({ id: "a", ok: true }), at({ id: "b", ok: false }), at({ id: "c", ok: true }));
    expect(successRate(doc)).toEqual({ ok: 2, total: 3 });
    expect(failures(doc).map((a) => a.id)).toEqual(["b"]);
  });

  it("worst first", () => {
    const doc = docOf(
      at({ id: "a", platform: "tiktok", error: "rare" }),
      at({ id: "b", error: "common" }),
      at({ id: "c", error: "common" }),
      at({ id: "d", error: "common" }),
    );
    expect(summarise(doc)[0]?.count).toBe(3);
  });
});

describe("what an agent reads through the connector", () => {
  it("says so plainly when nothing has been recorded", () => {
    expect(describeFailures(emptyAttempts())).toMatch(/No social-link downloads/);
  });

  it("reports a clean run as no failures", () => {
    expect(describeFailures(docOf(at({ id: "a", ok: true })))).toMatch(/No failures/);
  });

  it("carries the link, the count and the reason — so nobody has to resend anything", () => {
    const said = describeFailures(
      docOf(
        at({ id: "a", url: "https://facebook.com/one", error: "the page came back with no video" }),
        at({ id: "b", url: "https://facebook.com/one", error: "the page came back with no video" }),
      ),
    );
    expect(said).toContain("facebook ×2");
    expect(said).toContain("the page came back with no video");
    expect(said).toContain("https://facebook.com/one");
    expect(said).toContain("the PC was never asked");
  });
});
