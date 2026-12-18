import { describe, expect, it } from "vitest";
import {
  agoWords,
  confidenceNote,
  confidenceOf,
  expiryWords,
  fuelFreshness,
  hasPassed,
  offerExpired,
  provenanceBadge,
  resourceWarning,
} from "./provenance";
import type { Provenance } from "./types";

const NOW = Date.parse("2027-03-15T12:00:00Z");
const ago = (days: number) => new Date(NOW - days * 86_400_000).toISOString();

const official = (verifiedAt?: string): Provenance => ({
  kind: "official",
  url: "https://example.gov/events",
  label: "City of Columbus",
  verifiedAt,
});

describe("confidenceOf", () => {
  it("is confirmed when checked inside the window", () => {
    expect(confidenceOf(official(ago(3)), "event", NOW)).toBe("confirmed");
  });

  it("goes stale once the window passes", () => {
    // Events expire after 30 days.
    expect(confidenceOf(official(ago(45)), "event", NOW)).toBe("stale");
  });

  it("uses a much shorter window for community resources", () => {
    // 20 days is fine for an event and stale for a pantry.
    expect(confidenceOf(official(ago(20)), "event", NOW)).toBe("confirmed");
    expect(confidenceOf(official(ago(20)), "community", NOW)).toBe("stale");
  });

  it("calls an unchecked AI find unverified, never reported", () => {
    const ai: Provenance = { kind: "ai", url: "https://x.test", label: "sweep" };
    expect(confidenceOf(ai, "place", NOW)).toBe("unverified");
  });

  it("calls an unchecked community submission reported", () => {
    const c: Provenance = { kind: "community", url: "", label: "Added by @dana" };
    expect(confidenceOf(c, "place", NOW)).toBe("reported");
  });

  it("treats OpenStreetMap as a machine reading", () => {
    const osm: Provenance = { kind: "osm", url: "https://osm.org/node/1", label: "OpenStreetMap" };
    expect(confidenceOf(osm, "place", NOW)).toBe("unverified");
  });
});

describe("confidenceNote", () => {
  it("always says when something was checked, never just 'verified'", () => {
    const note = confidenceNote(official(ago(2)), "event", NOW);
    expect(note).toMatch(/2 days ago/);
    expect(note).toMatch(/City of Columbus/);
  });

  it("tells people to call ahead when the check has gone stale", () => {
    expect(confidenceNote(official(ago(400)), "event", NOW)).toMatch(/may have changed/i);
  });

  it("says plainly when nobody has checked an automatic find", () => {
    const ai: Provenance = { kind: "ai", url: "https://x.test", label: "a venue page" };
    expect(confidenceNote(ai, "place", NOW)).toMatch(/not yet checked by a person/i);
  });
});

describe("provenanceBadge", () => {
  it("reserves the red hue for the stale case", () => {
    const stale = provenanceBadge(official(ago(900)), "event", NOW);
    const fresh = provenanceBadge(official(ago(1)), "event", NOW);
    expect(stale.level).toBe("stale");
    expect(stale.hue).toBeLessThan(20);
    expect(fresh.hue).toBeGreaterThan(100);
  });

  it("labels a community submission as community", () => {
    const c: Provenance = { kind: "community", url: "", label: "" };
    expect(provenanceBadge(c, "place", NOW).text).toBe("Community");
  });
});

describe("agoWords", () => {
  it("gets vaguer as it gets older, because precision implies freshness", () => {
    expect(agoWords(0.5)).toBe("today");
    expect(agoWords(1.4)).toBe("yesterday");
    expect(agoWords(5)).toBe("5 days ago");
    expect(agoWords(21)).toBe("3 weeks ago");
    expect(agoWords(400)).toBe("13 months ago");
    expect(agoWords(900)).toMatch(/over 2 years ago/);
  });
});

describe("fuelFreshness", () => {
  const at = (hours: number) => new Date(NOW - hours * 3_600_000).toISOString();

  it("never calls a regional average this station's price", () => {
    const f = fuelFreshness({ price: 3.1, kind: "eia-average", reportedAt: at(1) }, NOW);
    expect(f.level).toBe("average");
    expect(f.text).toMatch(/not this station/i);
  });

  it("says how old a pump report is", () => {
    expect(fuelFreshness({ price: 3.1, kind: "user", reportedAt: at(2) }, NOW).level).toBe("fresh");
    expect(fuelFreshness({ price: 3.1, kind: "user", reportedAt: at(20) }, NOW).level).toBe("aging");
    const old = fuelFreshness({ price: 3.1, kind: "user", reportedAt: at(100) }, NOW);
    expect(old.level).toBe("old");
    expect(old.text).toMatch(/likely changed/i);
  });

  it("says nothing was reported rather than inventing a price", () => {
    expect(fuelFreshness(undefined, NOW).level).toBe("none");
  });
});

describe("hasPassed", () => {
  it("uses the end time when there is one", () => {
    expect(hasPassed(new Date(NOW - 1000).toISOString(), undefined, NOW)).toBe(true);
    expect(hasPassed(new Date(NOW + 1000).toISOString(), undefined, NOW)).toBe(false);
  });

  it("assumes three hours when an event has no end time", () => {
    const startedTwoHoursAgo = new Date(NOW - 2 * 3_600_000).toISOString();
    const startedFourHoursAgo = new Date(NOW - 4 * 3_600_000).toISOString();
    expect(hasPassed(undefined, startedTwoHoursAgo, NOW)).toBe(false);
    expect(hasPassed(undefined, startedFourHoursAgo, NOW)).toBe(true);
  });

  it("treats an undated thing as still available", () => {
    expect(hasPassed(undefined, undefined, NOW)).toBe(false);
  });
});

describe("expiry", () => {
  it("does not treat a missing end date as forever", () => {
    expect(expiryWords(undefined, NOW)).toBe("No end date given");
    expect(offerExpired(undefined, NOW)).toBe(false);
  });

  it("counts down in words", () => {
    expect(expiryWords(new Date(NOW + 86_400_000 * 0.5).toISOString(), NOW)).toBe("Ends today");
    expect(expiryWords(new Date(NOW + 86_400_000 * 1.5).toISOString(), NOW)).toBe("Ends tomorrow");
    expect(expiryWords(new Date(NOW + 86_400_000 * 5).toISOString(), NOW)).toMatch(/5 days/);
  });

  it("reports an expired offer as expired", () => {
    const past = new Date(NOW - 86_400_000).toISOString();
    expect(offerExpired(past, NOW)).toBe(true);
    expect(expiryWords(past, NOW)).toBe("Expired");
  });
});

describe("resourceWarning", () => {
  it("warns on an unconfirmed pantry, because a wasted trip costs a bus fare", () => {
    const c: Provenance = { kind: "ai", url: "https://x.test", label: "a listing" };
    expect(resourceWarning(c, "community", NOW)).toMatch(/Call ahead/i);
  });

  it("stays quiet on a recently confirmed one", () => {
    expect(resourceWarning(official(ago(2)), "community", NOW)).toBeNull();
  });

  it("does not apply to restaurants", () => {
    const c: Provenance = { kind: "ai", url: "", label: "" };
    expect(resourceWarning(c, "restaurant", NOW)).toBeNull();
  });
});
