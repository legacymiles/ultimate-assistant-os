import { describe, expect, it } from "vitest";
import {
  EMPTY_VIEWER,
  distanceScore,
  freshnessScore,
  imminenceScore,
  isHiddenGem,
  popularityScore,
  rankFeed,
  relevanceScore,
  scoreRow,
  verificationScore,
  type Rankable,
  type Viewer,
} from "./rank";
import type { CategoryId, Provenance } from "./types";

const NOW = Date.parse("2027-03-15T12:00:00Z");
const ago = (days: number) => new Date(NOW - days * 86_400_000).toISOString();
const ahead = (hours: number) => new Date(NOW + hours * 3_600_000).toISOString();

const src = (kind: Provenance["kind"], verifiedAt?: string): Provenance => ({
  kind,
  url: "https://example.test",
  label: "a source",
  verifiedAt,
});

function row(over: Partial<Rankable> = {}): Rankable {
  return {
    id: over.id ?? "r1",
    category: over.category ?? "restaurant",
    source: over.source ?? src("community"),
    saveCount: over.saveCount ?? 0,
    likeCount: over.likeCount ?? 0,
    createdAt: over.createdAt ?? ago(30),
    startsAt: over.startsAt,
    price: over.price,
    adultOnly: over.adultOnly,
  };
}

describe("popularityScore", () => {
  it("is capped, so popularity can never dominate", () => {
    expect(popularityScore(100_000, 100_000)).toBeLessThanOrEqual(1);
  });

  it("rewards the first few saves far more than the last thousand", () => {
    const early = popularityScore(20, 0) - popularityScore(2, 0);
    const late = popularityScore(2000, 0) - popularityScore(200, 0);
    expect(early).toBeGreaterThan(late);
  });

  it("is zero with no engagement", () => {
    expect(popularityScore(0, 0)).toBe(0);
  });
});

describe("freshnessScore", () => {
  it("gives a full week at the top", () => {
    expect(freshnessScore(ago(1), NOW)).toBe(1);
    expect(freshnessScore(ago(7), NOW)).toBe(1);
  });

  it("decays after that and bottoms out", () => {
    expect(freshnessScore(ago(30), NOW)).toBeLessThan(1);
    expect(freshnessScore(ago(30), NOW)).toBeGreaterThan(freshnessScore(ago(80), NOW));
    expect(freshnessScore(ago(400), NOW)).toBeCloseTo(0.1, 5);
  });
});

describe("relevanceScore", () => {
  const viewer: Viewer = { ...EMPTY_VIEWER, interests: ["concert", "parks", "restaurant"] };

  it("ranks the first interest highest", () => {
    expect(relevanceScore(row({ category: "concert" }), viewer)).toBeGreaterThan(
      relevanceScore(row({ category: "restaurant" }), viewer),
    );
  });

  it("does not bury a category they have not named", () => {
    expect(relevanceScore(row({ category: "sports" }), viewer)).toBeGreaterThan(0);
  });

  it("is neutral for a brand-new account with no interests", () => {
    expect(relevanceScore(row(), EMPTY_VIEWER)).toBe(0.5);
  });
});

describe("verificationScore", () => {
  it("puts a stale listing well below an unchecked one", () => {
    const stale = verificationScore(row({ source: src("official", ago(400)) }), "event", NOW);
    const unchecked = verificationScore(row({ source: src("ai") }), "event", NOW);
    expect(stale).toBeLessThan(unchecked);
  });

  it("does not suppress an AI find entirely — that is how obscure things surface", () => {
    expect(verificationScore(row({ source: src("ai") }), "place", NOW)).toBeGreaterThanOrEqual(0.5);
  });
});

describe("distanceScore", () => {
  it("falls off gently, so the 24th mile is not a cliff", () => {
    const close = distanceScore(1, 25);
    const far = distanceScore(24, 25);
    expect(close).toBe(1);
    expect(far).toBeGreaterThan(0.4);
  });

  it("is neutral when distance is unknown", () => {
    expect(distanceScore(undefined, 25)).toBe(0.6);
  });
});

describe("imminenceScore", () => {
  it("peaks a few hours to a few days out", () => {
    expect(imminenceScore(ahead(6), NOW)).toBe(1);
    expect(imminenceScore(ahead(48), NOW)).toBe(1);
  });

  it("scores down something starting in forty minutes — too late to act on", () => {
    expect(imminenceScore(ahead(0.7), NOW)).toBeLessThan(0.5);
  });

  it("is zero once it has started", () => {
    expect(imminenceScore(ahead(-1), NOW)).toBe(0);
  });

  it("fades for something two months away", () => {
    expect(imminenceScore(ahead(24 * 70), NOW)).toBeLessThan(0.3);
  });
});

describe("scoreRow", () => {
  it("lets a fresh relevant find beat a popular stale landmark", () => {
    const viewer: Viewer = { ...EMPTY_VIEWER, interests: ["parks"] };
    const gem = scoreRow(
      row({ id: "gem", category: "parks", createdAt: ago(2), source: src("official", ago(1)) }),
      viewer,
      { distanceMi: 3, now: NOW },
    );
    const landmark = scoreRow(
      row({ id: "old", category: "restaurant", saveCount: 5000, likeCount: 5000, createdAt: ago(600), source: src("official", ago(500)) }),
      viewer,
      { distanceMi: 3, now: NOW },
    );
    expect(gem.score).toBeGreaterThan(landmark.score);
  });

  it("makes one followed save outweigh a hundred strangers", () => {
    const plain = scoreRow(row({ saveCount: 100 }), EMPTY_VIEWER, { now: NOW });
    const followed = scoreRow(row({ saveCount: 0 }), EMPTY_VIEWER, { followedSaves: 1, now: NOW });
    expect(followed.score).toBeGreaterThan(plain.score);
    expect(followed.reasons).toContain("Someone you follow saved this");
  });

  it("punishes a category the viewer keeps dismissing", () => {
    const viewer: Viewer = { ...EMPTY_VIEWER, dismissed: { restaurant: 3 } };
    const dismissed = scoreRow(row({ category: "restaurant" }), viewer, { now: NOW });
    const fine = scoreRow(row({ category: "restaurant" }), EMPTY_VIEWER, { now: NOW });
    expect(dismissed.score).toBeLessThan(fine.score);
  });

  it("demotes something already shown, because repetition is the complaint", () => {
    const viewer: Viewer = { ...EMPTY_VIEWER, recentlyShown: ["seen"] };
    const seen = scoreRow(row({ id: "seen" }), viewer, { now: NOW });
    const unseen = scoreRow(row({ id: "fresh" }), viewer, { now: NOW });
    expect(seen.score).toBeLessThan(unseen.score);
  });

  it("always explains itself in at most three reasons", () => {
    const viewer: Viewer = { ...EMPTY_VIEWER, interests: ["concert"] };
    const scored = scoreRow(
      row({ category: "concert", createdAt: ago(1), saveCount: 300, price: { tier: "free" }, source: src("official", ago(1)), startsAt: ahead(10) }),
      viewer,
      { distanceMi: 1, followedSaves: 2, now: NOW },
    );
    expect(scored.reasons.length).toBeGreaterThan(0);
    expect(scored.reasons.length).toBeLessThanOrEqual(3);
  });
});

describe("rankFeed", () => {
  it("breaks up a run of one category instead of opening with six restaurants", () => {
    // Six restaurants scoring highest, plus enough of other kinds that a
    // diverse opening is actually achievable. (With only two non-restaurants
    // available, any first five must contain three restaurants — so a test
    // asserting otherwise would be asserting arithmetic, not behaviour.)
    const rows = [
      ...Array.from({ length: 6 }, (_, i) => ({
        row: row({ id: `rest${i}`, category: "restaurant" as CategoryId, createdAt: ago(1), saveCount: 50 - i }),
        distanceMi: 1,
      })),
      ...Array.from({ length: 3 }, (_, i) => ({
        row: row({ id: `park${i}`, category: "parks" as CategoryId, createdAt: ago(40), saveCount: 1 }),
        distanceMi: 9,
      })),
      ...Array.from({ length: 3 }, (_, i) => ({
        row: row({ id: `gig${i}`, category: "concert" as CategoryId, createdAt: ago(40), saveCount: 1 }),
        distanceMi: 9,
      })),
    ];
    const ranked = rankFeed(rows, EMPTY_VIEWER, { now: NOW });
    const restaurants = ranked.slice(0, 5).filter((r) => r.row.category === "restaurant").length;
    expect(restaurants).toBeLessThanOrEqual(2);
  });

  it("holds the no-more-than-two-in-five rule while diversity lasts", () => {
    const rows = [
      ...Array.from({ length: 8 }, (_, i) => ({ row: row({ id: `a${i}`, category: "restaurant" as CategoryId, saveCount: 90 - i }), distanceMi: 1 })),
      ...Array.from({ length: 8 }, (_, i) => ({ row: row({ id: `b${i}`, category: "parks" as CategoryId, saveCount: 50 - i }), distanceMi: 1 })),
      ...Array.from({ length: 8 }, (_, i) => ({ row: row({ id: `c${i}`, category: "concert" as CategoryId, saveCount: 10 - i }), distanceMi: 1 })),
    ];
    const ranked = rankFeed(rows, EMPTY_VIEWER, { now: NOW });
    // Checked over the opening — several screens' worth, which is the part a
    // person experiences as "the feed". The tail cannot satisfy the rule once
    // only one category is left to place, and the implementation degrades to
    // score order there rather than dropping rows.
    const opening = ranked.slice(0, 15).map((r) => r.row.category);
    for (let i = 0; i + 5 <= opening.length; i += 1) {
      const window = opening.slice(i, i + 5);
      for (const cat of new Set(window)) {
        expect(window.filter((c) => c === cat).length).toBeLessThanOrEqual(2);
      }
    }
  });

  it("keeps every row — diversification reorders, never drops", () => {
    const rows = Array.from({ length: 9 }, (_, i) => ({
      row: row({ id: `r${i}`, category: "restaurant" as CategoryId }),
      distanceMi: 2,
    }));
    expect(rankFeed(rows, EMPTY_VIEWER, { now: NOW })).toHaveLength(9);
  });

  it("can be asked for a plain score order", () => {
    const rows = Array.from({ length: 6 }, (_, i) => ({
      row: row({ id: `r${i}`, category: "restaurant" as CategoryId, saveCount: i }),
      distanceMi: 2,
    }));
    const plain = rankFeed(rows, EMPTY_VIEWER, { now: NOW, diversify: false });
    for (let i = 1; i < plain.length; i += 1) expect(plain[i - 1].score).toBeGreaterThanOrEqual(plain[i].score);
  });
});

describe("isHiddenGem", () => {
  it("needs low reach AND some corroboration", () => {
    expect(isHiddenGem(row({ saveCount: 3, likeCount: 3, createdAt: ago(40) }), NOW)).toBe(true);
    // Popular: not hidden.
    expect(isHiddenGem(row({ saveCount: 400, source: src("official", ago(1)), createdAt: ago(40) }), NOW)).toBe(false);
    // Nobody has vouched for it at all.
    expect(isHiddenGem(row({ saveCount: 0, likeCount: 0, source: src("ai"), createdAt: ago(40) }), NOW)).toBe(false);
  });

  it("excludes something added yesterday — that is 'new', not 'hidden'", () => {
    expect(isHiddenGem(row({ saveCount: 1, likeCount: 3, createdAt: ago(1) }), NOW)).toBe(false);
  });
});
