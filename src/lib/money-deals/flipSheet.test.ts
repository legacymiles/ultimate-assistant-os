import { describe, expect, it } from "vitest";
import { SELL_CHANNELS, itemFlip } from "./math";
import { costRail, flipOf, flipVerdict, parseAmount, railTicks, roiText, type FlipNumbers } from "./flipSheet";
import { RESALE_STORE_KEY, readResales, resaleKey, writeResale, type ResaleRead } from "./flipResale";
import { findMarks, markText, moneyPattern, splitPaste } from "./flipText";
import type { Listing } from "./analyze";

const trailer: FlipNumbers = { ask: 5_000, resale: 20_000, premiumPct: 10, taxPct: 0, transport: 800, repairs: 0, days: 30 };
const local = SELL_CHANNELS[0];
const ebay = SELL_CHANNELS[1];

describe("flip sheet", () => {
  it("matches itemFlip exactly", () => {
    expect(flipOf(trailer, local)).toEqual(itemFlip({ ask: 5_000, resale: 20_000, buyerPremiumPct: 10, taxPct: 0, transport: 800, repairs: 0, channel: local, days: 30 }));
    expect(flipOf(trailer, local).profit).toBe(13_700);
  });
  it("splits the sale price into the rail and the segments add up to it", () => {
    const r = costRail(trailer, ebay);
    const sum = r.segs.reduce((n, s) => n + s.value, 0);
    expect(Math.round(sum)).toBe(20_000);
    expect(Math.round(r.segs.reduce((n, s) => n + s.pct, 0))).toBe(100);
    expect(r.resaleAt).toBe(100);
    expect(r.segs.find((s) => s.id === "fees")!.value).toBeCloseTo(2_720.4);
  });
  it("a losing flip runs past the resale mark and shows no profit block", () => {
    const r = costRail({ ...trailer, ask: 25_000 }, local);
    expect(r.profit).toBeLessThan(0);
    expect(r.segs.find((s) => s.id === "profit")!.pct).toBe(0);
    expect(r.resaleAt).toBeLessThan(100);
  });
  it("labels the premium + tax and transport + repairs blocks when both are there", () => {
    const r = costRail({ ...trailer, taxPct: 8, repairs: 300 }, local);
    expect(r.segs[1].label).toBe("Premium + tax");
    expect(r.segs[2].label).toBe("Transport + repairs");
  });
  it("puts ruler labels on whole steps", () => {
    const t = railTicks(20_000);
    expect(t[0]).toEqual({ at: 0, major: true, label: "$0" });
    expect(t.some((x) => x.label === "$5k")).toBe(true);
    expect(t.length).toBeLessThan(45);
    expect(railTicks(180).length).toBeGreaterThan(5);
  });
  it("says the verdict in words, and waits when no resale is known", () => {
    expect(flipVerdict(trailer, local, 30)).toMatch(/^Grade A — doubles your money/);
    expect(flipVerdict({ ...trailer, resale: 0 }, local, 30)).toMatch(/No resale yet/);
    expect(flipVerdict({ ...trailer, ask: 19_000 }, local, 30)).toMatch(/over the max bid/);
  });
  it("reads typed amounts", () => {
    expect(parseAmount("$5,000")).toBe(5_000);
    expect(parseAmount("5k")).toBe(5_000);
    expect(parseAmount("12.5%")).toBe(12.5);
    expect(parseAmount("")).toBeNull();
    expect(parseAmount("abc")).toBeNull();
    expect(roiText(9999)).toBe("∞");
  });
});

describe("session resale cache", () => {
  const mem = () => {
    const m = new Map<string, string>();
    return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), m };
  };
  const read = (title: string, at = "2026-12-27T00:00:00Z"): ResaleRead => ({ title, resale: null, checks: [], why: null, typed: null, at });
  it("keys by the title's words", () => {
    expect(resaleKey("2016 Utility  Dry-Van!")).toBe("2016 utility dry van");
  });
  it("writes and reads back; a broken store reads as empty", () => {
    const s = mem();
    const all = writeResale(s, {}, read("Nikon camera"));
    expect(readResales(s)).toEqual(all);
    s.m.set(RESALE_STORE_KEY, "{not json");
    expect(readResales(s)).toEqual({});
    expect(readResales(null)).toEqual({});
  });
  it("keeps only the newest 200", () => {
    let all: Record<string, ResaleRead> = {};
    for (let i = 0; i < 205; i++) all = writeResale(null, all, read(`item ${i}`, new Date(1_800_000_000_000 + i * 1000).toISOString()));
    expect(Object.keys(all).length).toBe(200);
    expect(all[resaleKey("item 0")]).toBeUndefined();
    expect(all[resaleKey("item 204")]).toBeDefined();
  });
});

describe("analyzer marks", () => {
  const text = "INVESTOR SPECIAL — 3 bd 1 ba, 1,180 sqft. 3911 E 143rd St, Cleveland OH 44128. Asking $39,900. Zestimate $86,500. Tenant occupied, rents for $1,100/mo. Sold as-is, cash only.";
  const l: Listing = {
    kind: "property",
    title: "3911 E 143rd St",
    category: "fix-and-flip",
    price: 39_900,
    value: 86_500,
    valueSource: "Zestimate",
    rent: 1_100,
    beds: 3,
    baths: 1,
    sqft: 1_180,
    address: "3911 E 143rd St",
    zip: "44128",
    year: null,
    flags: ["Sold as-is — price the repairs.", "Cash only — no loan.", "Occupied — you may need an eviction."],
    reader: "ai",
  };
  it("finds each stated fact where it is written", () => {
    const marks = findMarks(text, l);
    const at = (label: string) => marks.find((m) => m.label === label);
    expect(text.slice(at("01")!.start, at("01")!.end)).toBe("INVESTOR SPECIAL");
    expect(text.slice(at("02")!.start, at("02")!.end)).toBe("$39,900");
    expect(text.slice(at("03")!.start, at("03")!.end)).toBe("$86,500");
    expect(text.slice(at("05")!.start, at("05")!.end)).toBe("$1,100");
    expect(text.slice(at("07")!.start, at("07")!.end)).toBe("3911 E 143rd St");
    expect(marks.filter((m) => m.flag).map((m) => m.label).sort()).toEqual(["F1", "F2", "F3"]);
  });
  it("never overlaps two marks and rebuilds the exact text", () => {
    const pieces = markText(text, l);
    expect(pieces.map((p) => p.text).join("")).toBe(text);
    const marks = findMarks(text, l);
    for (let i = 1; i < marks.length; i++) expect(marks[i].start).toBeGreaterThanOrEqual(marks[i - 1].end);
  });
  it("marks the sale-type words for a motivated seller", () => {
    const m = findMarks("Motivated seller, bring offers.", { ...l, category: "motivated-seller", price: null, value: null, rent: null, beds: null, sqft: null, address: null, zip: null, flags: [] });
    expect(m.map((x) => x.label)).toEqual(["01"]);
  });
  it("marks nothing the words do not say", () => {
    expect(findMarks("A plain sentence.", { ...l, category: "probate", flags: [] })).toEqual([]);
  });
  it("matches money written several ways", () => {
    expect(moneyPattern(86_500).test("$86,500")).toBe(true);
    expect(moneyPattern(86_500).test("86500")).toBe(true);
    expect(moneyPattern(4_500).test("$4.5k")).toBe(true);
    expect(moneyPattern(500).test("$1,500")).toBe(false);
  });
  it("splits a pasted link from the words after it", () => {
    expect(splitPaste("https://a.com/x  more words")).toEqual({ url: "https://a.com/x", text: "more words" });
    expect(splitPaste("just words")).toEqual({ url: null, text: "just words" });
  });
});
