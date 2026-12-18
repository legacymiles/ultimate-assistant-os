import { describe, expect, it } from "vitest";
import { applyScope, distanceFrom, effectiveScopeId, firstUsablePlace, inLocationScope, inTimeScope, scopeFor, scopeSummary, timeWindow, type LocationScope } from "./scope";

// Built in LOCAL time on purpose: the weekend and today windows are computed in
// the viewer's own timezone, so a UTC literal would make these tests pass or
// fail depending on where they run.
const MONDAY_NOON = new Date(2027, 2, 15, 12, 0, 0).getTime(); // Mon 15 Mar 2027
const localIso = (y: number, m: number, d: number, h = 12) => new Date(y, m, d, h).toISOString();

const COLUMBUS = { lat: 39.9612, lng: -82.9988 };
const CINCINNATI = { lat: 39.1031, lng: -84.512 }; // ~100 mi from Columbus
const DAYTON = { lat: 39.7589, lng: -84.1916 }; // ~65 mi from Columbus
const LOS_ANGELES = { lat: 34.0522, lng: -118.2437 };

const scope = (id: LocationScope["id"], extra: Partial<LocationScope> = {}): LocationScope => ({
  id,
  label: id,
  ...extra,
});

describe("inLocationScope — the Ohio/California rule", () => {
  const laEvent = { coords: LOS_ANGELES, city: "Los Angeles", state: "CA" };
  const localEvent = { coords: COLUMBUS, city: "Columbus", state: "OH" };

  it("keeps California out of an Ohio feed", () => {
    const near = scope("near");
    expect(inLocationScope(localEvent, near, COLUMBUS, { defaultRadiusMi: 25 })).toBe(true);
    expect(inLocationScope(laEvent, near, COLUMBUS, { defaultRadiusMi: 25 })).toBe(false);
  });

  it("but never hides a California save from the library", () => {
    expect(inLocationScope(laEvent, scope("saved"), COLUMBUS)).toBe(true);
    expect(inLocationScope(laEvent, scope("anywhere"), COLUMBUS)).toBe(true);
    expect(inLocationScope(laEvent, scope("travel"), COLUMBUS)).toBe(true);
  });

  it("honours each radius band", () => {
    // Dayton is ~65 mi out: inside the 100 band, outside the 50 and 25 bands.
    expect(inLocationScope({ coords: DAYTON }, scope("mi25", { radiusMi: 25 }), COLUMBUS)).toBe(false);
    expect(inLocationScope({ coords: DAYTON }, scope("mi50", { radiusMi: 50 }), COLUMBUS)).toBe(false);
    expect(inLocationScope({ coords: DAYTON }, scope("mi100", { radiusMi: 100 }), COLUMBUS)).toBe(true);
    // Cincinnati is just over 100 mi, so it falls outside even the widest band.
    expect(inLocationScope({ coords: CINCINNATI }, scope("mi100", { radiusMi: 100 }), COLUMBUS)).toBe(false);
  });

  it("matches by town for the city scope", () => {
    const s = scope("city");
    expect(inLocationScope(localEvent, s, COLUMBUS, { homeCity: "Columbus", homeState: "OH" })).toBe(true);
    expect(inLocationScope(laEvent, s, COLUMBUS, { homeCity: "Columbus", homeState: "OH" })).toBe(false);
  });

  it("browses another city without moving home", () => {
    const s = scope("place", { city: "Los Angeles", state: "CA" });
    expect(inLocationScope(laEvent, s, COLUMBUS)).toBe(true);
    expect(inLocationScope(localEvent, s, COLUMBUS)).toBe(false);
  });

  it("shows everything rather than nothing when location is unknown", () => {
    expect(inLocationScope(laEvent, scope("near"), null)).toBe(true);
  });

  it("keeps a submission that has not been geocoded yet", () => {
    expect(inLocationScope({ city: "" }, scope("near"), COLUMBUS, { defaultRadiusMi: 5 })).toBe(true);
  });
});

describe("timeWindow", () => {
  it("points at the Friday coming when asked on a Monday", () => {
    const w = timeWindow("weekend", MONDAY_NOON);
    const from = new Date(w.from);
    expect(from.getDay()).toBe(5); // Friday
    expect(from.getDate()).toBe(19);
  });

  it("means today and tomorrow when asked on a Saturday", () => {
    const saturday = new Date(2027, 2, 20, 12).getTime();
    const w = timeWindow("weekend", saturday);
    expect(new Date(w.from).getDate()).toBe(20);
    expect(Math.round((w.to - w.from) / 86_400_000)).toBe(2);
  });

  it("means today alone on a Sunday, so the list is not empty", () => {
    const sunday = new Date(2027, 2, 21, 20).getTime();
    const w = timeWindow("weekend", sunday);
    expect(new Date(w.from).getDate()).toBe(21);
    expect(w.to).toBeGreaterThan(sunday);
  });

  it("has no upper bound for upcoming", () => {
    expect(timeWindow("upcoming", MONDAY_NOON).to).toBe(Number.POSITIVE_INFINITY);
  });
});

describe("inTimeScope", () => {
  const saturdayGig = { startsAt: localIso(2027, 2, 20, 20), recurrence: "once" };
  const wednesdayGig = { startsAt: localIso(2027, 2, 17, 20), recurrence: "once" };
  const lastWeek = { startsAt: localIso(2027, 2, 8, 20), recurrence: "once" };
  const market = { recurrence: "weekly" };
  const iceRink = { recurrence: "ongoing" };

  it("puts Saturday in the weekend and Wednesday outside it", () => {
    expect(inTimeScope(saturdayGig, "weekend", MONDAY_NOON)).toBe(true);
    expect(inTimeScope(wednesdayGig, "weekend", MONDAY_NOON)).toBe(false);
  });

  it("puts both inside this week", () => {
    expect(inTimeScope(saturdayGig, "week", MONDAY_NOON)).toBe(true);
    expect(inTimeScope(wednesdayGig, "week", MONDAY_NOON)).toBe(true);
  });

  it("drops a finished one-time event from every forward scope", () => {
    expect(inTimeScope(lastWeek, "today", MONDAY_NOON)).toBe(false);
    expect(inTimeScope(lastWeek, "week", MONDAY_NOON)).toBe(false);
    expect(inTimeScope(lastWeek, "upcoming", MONDAY_NOON)).toBe(false);
  });

  it("but keeps it in history, so a save is not lost", () => {
    expect(inTimeScope(lastWeek, "past", MONDAY_NOON)).toBe(true);
  });

  it("treats a recurring market as available in every forward window", () => {
    expect(inTimeScope(market, "today", MONDAY_NOON)).toBe(true);
    expect(inTimeScope(market, "weekend", MONDAY_NOON)).toBe(true);
    expect(inTimeScope(market, "recurring", MONDAY_NOON)).toBe(true);
    expect(inTimeScope(market, "past", MONDAY_NOON)).toBe(false);
  });

  it("answers 'what is on' with an undated ongoing activity", () => {
    expect(inTimeScope(iceRink, "weekend", MONDAY_NOON)).toBe(true);
  });

  it("separates undated from recurring", () => {
    expect(inTimeScope({}, "undated", MONDAY_NOON)).toBe(true);
    expect(inTimeScope(market, "undated", MONDAY_NOON)).toBe(false);
  });
});

describe("applyScope", () => {
  const rows = [
    { id: "near-sat", coords: COLUMBUS, city: "Columbus", state: "OH", startsAt: localIso(2027, 2, 20, 20), recurrence: "once" },
    { id: "far-sat", coords: LOS_ANGELES, city: "Los Angeles", state: "CA", startsAt: localIso(2027, 2, 20, 20), recurrence: "once" },
    { id: "near-wed", coords: COLUMBUS, city: "Columbus", state: "OH", startsAt: localIso(2027, 2, 17, 20), recurrence: "once" },
  ];

  it("filters on both axes at once", () => {
    const out = applyScope(rows, {
      location: scope("near"),
      time: "weekend",
      origin: COLUMBUS,
      defaultRadiusMi: 25,
      now: MONDAY_NOON,
    });
    expect(out.map((o) => o.row.id)).toEqual(["near-sat"]);
  });

  it("decorates each row with its distance", () => {
    const out = applyScope(rows, { location: scope("anywhere"), origin: COLUMBUS, now: MONDAY_NOON });
    const la = out.find((o) => o.row.id === "far-sat");
    expect(la?.distanceMi).toBeGreaterThan(1800);
  });
});

describe("distanceFrom", () => {
  it("is undefined when either end is unknown", () => {
    expect(distanceFrom(null, { coords: COLUMBUS })).toBeUndefined();
    expect(distanceFrom(COLUMBUS, {})).toBeUndefined();
  });

  it("measures roughly right between two known cities", () => {
    const mi = distanceFrom(COLUMBUS, { coords: CINCINNATI })!;
    expect(mi).toBeGreaterThan(90);
    expect(mi).toBeLessThan(110);
  });
});

describe("scopeSummary", () => {
  it("explains an empty list rather than leaving it blank", () => {
    const line = scopeSummary(scope("near"), "weekend", { count: 0, hasOrigin: true });
    expect(line).toMatch(/0 things/);
    expect(line).toMatch(/near you/);
  });

  it("says when location has not been set", () => {
    expect(scopeSummary(scope("near"), undefined, { count: 9, hasOrigin: false })).toMatch(/location not set/i);
  });
});

// ---------------------------------------------------------------------------
// Found live on three screens at once: a visitor who has not shared a location
// saw "0 things near you" on the feed, the deals tab and the events list,
// because a distance band with nothing to measure from filters out everything.
// ---------------------------------------------------------------------------

describe("the scope that can actually be answered", () => {
  const point = { lat: 39.9612, lng: -82.9988 };

  it("widens every distance band to anywhere when there is no point", () => {
    for (const id of ["near", "mi10", "mi25", "mi50", "mi100"] as const) {
      expect(effectiveScopeId(id, null)).toBe("anywhere");
    }
  });

  it("keeps the band the person chose once there is a point", () => {
    expect(effectiveScopeId("mi25", point)).toBe("mi25");
    expect(effectiveScopeId("near", point)).toBe("near");
  });

  it("needs a home town for the city band, not a point", () => {
    expect(effectiveScopeId("city", null)).toBe("anywhere");
    expect(effectiveScopeId("city", null, "Columbus")).toBe("city");
    expect(effectiveScopeId("city", point)).toBe("anywhere");
  });

  it("leaves the bands that never needed a point alone", () => {
    // A save is a save wherever you are standing — that is the Ohio/California
    // rule, and it must not be touched by this.
    for (const id of ["saved", "travel", "anywhere"] as const) {
      expect(effectiveScopeId(id, null)).toBe(id);
    }
  });

  it("builds the scope object for an id", () => {
    expect(scopeFor("mi50")).toEqual({ id: "mi50", label: "Within 50 miles", radiusMi: 50 });
    expect(scopeFor("anywhere").radiusMi).toBeUndefined();
  });
});

describe("firstUsablePlace", () => {
  // The bug this exists for: the hook read `center` off a response that only
  // ever had `results`, so every town anyone typed came back "we couldn't find
  // that" while the server had already found it.
  it("takes the first result that has a real point", () => {
    const got = firstUsablePlace([
      { label: "Dayton, Montgomery County, Ohio", coords: { lat: 39.7589478, lng: -84.1916069 } },
      { label: "Dayton, Nevada", coords: { lat: 39.2374, lng: -119.5951 } },
    ]);
    expect(got?.label).toBe("Dayton, Montgomery County, Ohio");
  });

  it("skips a row with no point and takes the next one", () => {
    const got = firstUsablePlace([{ label: "Nowhere" }, { label: "Columbus", coords: { lat: 39.96, lng: -83 } }]);
    expect(got?.label).toBe("Columbus");
  });

  it("skips a point that is not a number or is off the planet", () => {
    expect(firstUsablePlace([{ coords: { lat: Number.NaN, lng: 0 } }])).toBeNull();
    expect(firstUsablePlace([{ coords: { lat: 200, lng: 0 } }])).toBeNull();
    expect(firstUsablePlace([{ coords: { lat: 0, lng: 400 } }])).toBeNull();
  });

  it("answers null for nothing, rather than throwing", () => {
    expect(firstUsablePlace(undefined)).toBeNull();
    expect(firstUsablePlace(null)).toBeNull();
    expect(firstUsablePlace([])).toBeNull();
  });

  it("keeps a genuine 0,0 — the Gulf of Guinea is a place", () => {
    expect(firstUsablePlace([{ coords: { lat: 0, lng: 0 } }])).not.toBeNull();
  });
});
