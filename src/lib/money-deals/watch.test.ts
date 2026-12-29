import { describe, expect, it } from "vitest";
import { recordCheck, type SavedSearch } from "./board";
import { agoText, checkWatchForm, defaultLabel, freshRows, isDue, pushTrace, rowKey, sweepParams, sweepTerms, tracePoints } from "./watch";

const search = (over: Partial<SavedSearch> = {}): SavedSearch => ({
  id: "ss-1",
  app: "property",
  label: "Land bank houses",
  zip: "44105",
  q: "",
  category: "land-bank",
  seen: [],
  newCount: 0,
  checkedAt: null,
  createdAt: "2026-12-20T00:00:00Z",
  ...over,
});

const NOW = Date.parse("2026-12-27T12:00:00Z");

describe("when a watch is due", () => {
  it("is due when never checked or older than 12 hours", () => {
    expect(isDue(search(), NOW)).toBe(true);
    expect(isDue(search({ checkedAt: "2026-12-27T06:00:00Z" }), NOW)).toBe(false);
    expect(isDue(search({ checkedAt: "2026-12-26T23:59:00Z" }), NOW)).toBe(true);
    expect(isDue(search({ checkedAt: "garbage" }), NOW)).toBe(true);
  });
});

describe("what a watch searches for", () => {
  it("uses the words, else the kind, and adds the zip for property", () => {
    expect(sweepTerms(search())).toBe("Land bank property 44105");
    expect(sweepTerms(search({ q: "3 bed" }))).toBe("3 bed 44105");
    expect(sweepTerms(search({ app: "deals", q: "trailer", category: "equipment" }))).toBe("trailer");
    expect(sweepTerms(search({ category: "tax-lien" }))).toBe("Delinquent tax sale 44105");
    expect(sweepParams(search({ app: "deals", q: "truck", category: "" }))).toEqual({ kind: "sweep", app: "deals", q: "truck" });
    expect(sweepParams(search())).toMatchObject({ category: "land-bank" });
  });

  it("names a watch from what it watches", () => {
    expect(defaultLabel("property", "sheriff-sale", "44105", "")).toBe("Sheriff sale in 44105");
    expect(defaultLabel("deals", "equipment", null, "trailer")).toBe("trailer");
  });
});

describe("new rows", () => {
  const rows = [
    { url: "https://a.com/1?utm=x", title: "One" },
    { url: "https://a.com/2", title: "Two" },
  ];

  it("counts nothing as new on the first look, then only unseen links", () => {
    const s0 = search();
    expect(freshRows(s0, rows)).toEqual([]);
    const s1 = recordCheck(s0, rows.map(rowKey), "2026-12-27T00:00:00Z");
    expect(freshRows(s1, rows)).toEqual([]);
    const more = [...rows, { url: "https://a.com/3", title: "Three" }];
    expect(freshRows(s1, more).map((r) => r.title)).toEqual(["Three"]);
    expect(rowKey(rows[0])).toBe("https://a.com/1");
  });
});

describe("the add form", () => {
  it("needs a zip for property and words or a kind for deals, and refuses a duplicate", () => {
    const base = { app: "property" as const, zip: "", q: "", category: "land-bank", label: "" };
    expect(checkWatchForm(base, []).zip).toBeTruthy();
    expect(checkWatchForm({ ...base, zip: "441" }, []).zip).toBeTruthy();
    expect(checkWatchForm({ ...base, zip: "44105" }, [])).toEqual({});
    expect(checkWatchForm({ ...base, zip: "44105" }, [search()]).q).toMatch(/already/);
    expect(checkWatchForm({ app: "deals", zip: "", q: "", category: "", label: "" }, []).q).toBeTruthy();
    expect(checkWatchForm({ app: "deals", zip: "", q: "trailer", category: "", label: "" }, [])).toEqual({});
  });
});

describe("trace and time", () => {
  it("keeps the last 14 checks", () => {
    let t: number[] = [];
    for (let i = 0; i < 20; i++) t = pushTrace(t, i);
    expect(t).toHaveLength(14);
    expect(t[13]).toBe(19);
    expect(tracePoints([])).toEqual([]);
    const pts = tracePoints([0, 4]);
    expect(pts[0]).toEqual([0, 40]);
    expect(pts[1]).toEqual([200, 4]);
  });

  it("says how long ago in plain words", () => {
    expect(agoText(null, NOW)).toBe("never");
    expect(agoText("2026-12-27T11:59:40Z", NOW)).toBe("just now");
    expect(agoText("2026-12-27T11:56:00Z", NOW)).toBe("4 min ago");
    expect(agoText("2026-12-27T09:00:00Z", NOW)).toBe("3 h ago");
    expect(agoText("2026-12-24T12:00:00Z", NOW)).toBe("3 days ago");
  });
});
