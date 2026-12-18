import { describe, expect, it } from "vitest";
import {
  DEFAULT_VEHICLE,
  bestReport,
  detourCost,
  detourMinutes,
  fillCost,
  fuelPicks,
  haversineMi,
  netSaving,
  offRoute,
  osrmUrl,
  parseOsrm,
  pickExplanation,
  pointToSegment,
  polylineMi,
  stationsOnRoute,
  straightLine,
  tripCost,
} from "./fuel";
import type { FuelReport, Station } from "./types";

const COLUMBUS = { lat: 39.9612, lng: -82.9988 };
const CINCINNATI = { lat: 39.1031, lng: -84.512 };
const NOW = Date.parse("2027-03-15T12:00:00Z");
const at = (hours: number) => new Date(NOW - hours * 3_600_000).toISOString();

function station(id: string, lat: number, lng: number, brand = "Shell"): Station {
  return {
    id,
    canonicalKey: `${id}@${lat},${lng}`,
    name: `${brand} ${id}`,
    brand,
    address: "",
    city: "",
    state: "OH",
    coords: { lat, lng },
    source: { kind: "osm", url: "", label: "OpenStreetMap" },
    removed: false,
  };
}

function report(stationId: string, price: number, hours: number, kind: FuelReport["kind"] = "user"): FuelReport {
  return { id: `${stationId}-${price}`, stationId, grade: "regular", price, kind, reportedAt: at(hours) };
}

describe("haversineMi", () => {
  it("measures Columbus to Cincinnati at about 100 miles", () => {
    const mi = haversineMi(COLUMBUS, CINCINNATI);
    expect(mi).toBeGreaterThan(90);
    expect(mi).toBeLessThan(110);
  });

  it("is zero for the same point", () => {
    expect(haversineMi(COLUMBUS, COLUMBUS)).toBe(0);
  });
});

describe("pointToSegment", () => {
  const a = { lat: 40, lng: -83 };
  const b = { lat: 40, lng: -82 };

  it("finds a point sitting on the line", () => {
    const { mi, t } = pointToSegment({ lat: 40, lng: -82.5 }, a, b);
    expect(mi).toBeLessThan(0.01);
    expect(t).toBeCloseTo(0.5, 1);
  });

  it("scales longitude by latitude — the classic bug", () => {
    // One degree of longitude at 40°N is ~53 miles, not ~69.
    const { mi } = pointToSegment({ lat: 40, lng: -84 }, a, b);
    expect(mi).toBeGreaterThan(45);
    expect(mi).toBeLessThan(60);
  });

  it("clamps past the ends instead of extending the line", () => {
    expect(pointToSegment({ lat: 40, lng: -85 }, a, b).t).toBe(0);
    expect(pointToSegment({ lat: 40, lng: -80 }, a, b).t).toBe(1);
  });

  it("handles a zero-length segment", () => {
    const { mi } = pointToSegment({ lat: 41, lng: -83 }, a, a);
    expect(mi).toBeGreaterThan(60);
  });
});

describe("offRoute", () => {
  const route = straightLine(COLUMBUS, CINCINNATI);

  it("puts a station on the line at nearly zero detour", () => {
    const mid = route.points[Math.floor(route.points.length / 2)];
    const { detourMi } = offRoute(mid, route);
    expect(detourMi).toBeLessThan(0.5);
  });

  it("reports how far along the drive a station sits", () => {
    const early = offRoute(route.points[1], route);
    const late = offRoute(route.points[route.points.length - 2], route);
    expect(early.progress).toBeLessThan(0.3);
    expect(late.progress).toBeGreaterThan(0.7);
  });

  it("measures a station well off the corridor", () => {
    const { detourMi } = offRoute({ lat: 41.5, lng: -81.7 }, route); // Cleveland
    expect(detourMi).toBeGreaterThan(50);
  });
});

describe("detourMinutes", () => {
  it("is zero for a station on the route", () => {
    expect(detourMinutes(0.05)).toBe(0);
  });

  it("doubles the distance and adds a stop, so it is not optimistic", () => {
    // 2 miles off: 4 miles at 30 mph = 8 min, plus 3.
    expect(detourMinutes(2)).toBe(11);
  });
});

describe("the money", () => {
  it("costs a fill", () => {
    expect(fillCost(3.219, 14)).toBeCloseTo(45.07, 2);
  });

  it("charges the detour at the station's own price", () => {
    // 4 miles round trip at 26 mpg = 0.1538 gal.
    expect(detourCost(2, DEFAULT_VEHICLE, 3.2)).toBeCloseTo(0.49, 2);
  });

  it("reports savings net of the detour", () => {
    const { gross, detour, net } = netSaving(3.0, 3.2, 3, DEFAULT_VEHICLE);
    expect(gross).toBeCloseTo(2.8, 2); // 20c x 14 gal
    expect(detour).toBeGreaterThan(0);
    expect(net).toBeCloseTo(gross - detour, 2);
  });

  it("can report a negative net saving — the whole point of the feature", () => {
    // 2 cents cheaper, 12 miles off the route.
    const { net } = netSaving(3.18, 3.2, 12, DEFAULT_VEHICLE);
    expect(net).toBeLessThan(0);
  });

  it("costs a trip", () => {
    const route = straightLine(COLUMBUS, CINCINNATI);
    expect(tripCost(route, DEFAULT_VEHICLE, 3.2)).toBeGreaterThan(10);
  });
});

describe("bestReport", () => {
  it("prefers a recent pump report over a regional average", () => {
    const got = bestReport([report("s", 3.3, 100, "eia-average"), report("s", 3.1, 5)], "regular", NOW);
    expect(got?.kind).toBe("user");
    expect(got?.price).toBe(3.1);
  });

  it("prefers the newest pump report", () => {
    const got = bestReport([report("s", 3.4, 40), report("s", 3.1, 2)], "regular", NOW);
    expect(got?.price).toBe(3.1);
  });

  it("falls back to the average once a pump report is ancient", () => {
    const got = bestReport([report("s", 3.1, 24 * 30), report("s", 3.3, 2, "eia-average")], "regular", NOW);
    expect(got?.kind).toBe("eia-average");
  });

  it("returns nothing for a grade nobody reported", () => {
    expect(bestReport([report("s", 3.1, 1)], "diesel", NOW)).toBeUndefined();
  });
});

describe("stationsOnRoute", () => {
  const route = straightLine(COLUMBUS, CINCINNATI);
  const mid = route.points[Math.floor(route.points.length / 2)];
  const stations = [
    station("on-route", mid.lat, mid.lng),
    station("near-start", COLUMBUS.lat + 0.004, COLUMBUS.lng),
    station("miles-away", 41.5, -81.7),
  ];
  const reports = {
    "on-route": [report("on-route", 3.05, 3)],
    "near-start": [report("near-start", 3.35, 2)],
    "miles-away": [report("miles-away", 2.5, 1)],
  };

  it("excludes stations outside the corridor however cheap they are", () => {
    const out = stationsOnRoute(stations, reports, route, { grade: "regular", now: NOW });
    expect(out.map((s) => s.station.id)).not.toContain("miles-away");
  });

  it("orders along the drive, not by price", () => {
    const out = stationsOnRoute(stations, reports, route, { grade: "regular", now: NOW });
    expect(out.map((s) => s.station.id)).toEqual(["near-start", "on-route"]);
  });

  it("computes savings against the dearest station you would pass", () => {
    const out = stationsOnRoute(stations, reports, route, { grade: "regular", now: NOW });
    const cheap = out.find((s) => s.station.id === "on-route")!;
    expect(cheap.savings).toBeGreaterThan(0);
    expect(cheap.netSavings).toBeLessThanOrEqual(cheap.savings!);
  });

  it("leaves savings undefined when only one station has a price", () => {
    const out = stationsOnRoute(stations, { "on-route": reports["on-route"] }, route, { grade: "regular", now: NOW });
    expect(out.every((s) => s.savings === undefined)).toBe(true);
  });

  it("skips removed stations", () => {
    const removed = [{ ...stations[0], removed: true }];
    expect(stationsOnRoute(removed, reports, route, { grade: "regular", now: NOW })).toHaveLength(0);
  });

  it("still lists a station with no price at all", () => {
    const out = stationsOnRoute([stations[0]], {}, route, { grade: "regular", now: NOW });
    expect(out).toHaveLength(1);
    expect(out[0].price).toBeUndefined();
  });
});

describe("fuelPicks", () => {
  const route = straightLine(COLUMBUS, CINCINNATI);
  const mid = route.points[Math.floor(route.points.length / 2)];
  const late = route.points[route.points.length - 2];

  it("answers the four different questions separately", () => {
    const stations = [
      station("cheap-far", mid.lat + 0.05, mid.lng), // cheap but off the route
      station("onway", mid.lat, mid.lng), // on the route, dearer
      station("late", late.lat, late.lng),
    ];
    const reports = {
      "cheap-far": [report("cheap-far", 2.95, 2)],
      onway: [report("onway", 3.15, 2)],
      late: [report("late", 3.25, 2)],
    };
    const onRoute = stationsOnRoute(stations, reports, route, { grade: "regular", maxDetourMi: 8, now: NOW });
    const picks = fuelPicks(onRoute);
    expect(picks.cheapest?.station.id).toBe("cheap-far");
    expect(picks.cheapestOnWay?.station.id).toBe("onway");
    expect(picks.nearDestination?.station.id).toBe("late");
    expect(picks.bestValue).toBeDefined();
  });

  it("returns nothing rather than a guess when no station has a price", () => {
    const onRoute = stationsOnRoute([station("x", mid.lat, mid.lng)], {}, route, { grade: "regular", now: NOW });
    expect(fuelPicks(onRoute)).toEqual({});
  });
});

describe("pickExplanation", () => {
  it("names the trade-off when the detour eats the saving", () => {
    const pick = {
      station: station("far", 39.5, -83.8),
      price: report("far", 3.0, 2),
      detourMi: 9,
      detourMin: 39,
      progress: 0.5,
      savings: 2.8,
      netSavings: 0.5,
    };
    expect(pickExplanation(pick, "cheapest")).toMatch(/detour eats/i);
  });

  it("says plainly when you drive past the door", () => {
    const pick = {
      station: station("on", 39.5, -83.8),
      price: report("on", 3.0, 2),
      detourMi: 0.1,
      detourMin: 0,
      progress: 0.5,
    };
    expect(pickExplanation(pick, "cheapestOnWay")).toMatch(/past the door/i);
  });

  it("does not invent a price when there is none", () => {
    const pick = { station: station("x", 39.5, -83.8), detourMi: 1, detourMin: 7, progress: 0.3 };
    expect(pickExplanation(pick, "cheapest")).toMatch(/No price reported/i);
  });
});

describe("routing", () => {
  it("builds an OSRM url in lng,lat order", () => {
    const url = osrmUrl(COLUMBUS, CINCINNATI);
    expect(url).toContain(`${COLUMBUS.lng},${COLUMBUS.lat}`);
    expect(url).toContain("geometries=geojson");
  });

  it("parses a real-shaped OSRM answer", () => {
    const got = parseOsrm({
      routes: [
        {
          geometry: { coordinates: [[-82.99, 39.96], [-83.5, 39.6], [-84.51, 39.1]] },
          distance: 170_000,
          duration: 7200,
        },
      ],
    });
    expect(got?.exact).toBe(true);
    expect(got?.points).toHaveLength(3);
    expect(got?.distanceMi).toBeCloseTo(105.6, 0);
    expect(got?.durationMin).toBe(120);
  });

  it("returns null on a shape it does not recognise, rather than throwing", () => {
    expect(parseOsrm({})).toBeNull();
    expect(parseOsrm({ routes: [] })).toBeNull();
    expect(parseOsrm({ routes: [{ geometry: { coordinates: [[-82.99, 39.96]] } }] })).toBeNull();
    expect(parseOsrm(null)).toBeNull();
  });

  it("marks the straight-line fallback as not exact", () => {
    const line = straightLine(COLUMBUS, CINCINNATI);
    expect(line.exact).toBe(false);
    expect(line.points.length).toBeGreaterThan(2);
    expect(polylineMi(line.points)).toBeCloseTo(haversineMi(COLUMBUS, CINCINNATI), 0);
  });
});
