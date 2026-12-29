import { describe, expect, it } from "vitest";
import {
  cleanAddress,
  contourPaths,
  geocodeQuery,
  groupSources,
  hashSeed,
  milesLabel,
  plotPoint,
  scanRadius,
  shortDate,
  sweepParams,
} from "./scan";
import type { Source } from "./sources";

const src = (p: Partial<Source>): Source => ({
  id: p.id ?? "x",
  app: p.app ?? "property",
  name: p.name ?? "X",
  url: p.url ?? "https://x.example",
  category: p.category ?? "land-bank",
  scope: "county",
  needsAccount: false,
  why: "",
  origin: "seed",
  ...p,
});

describe("scan map", () => {
  it("draws the same terrain for the same zip and a different one for another", () => {
    expect(hashSeed("44105")).toBe(hashSeed("44105"));
    const a = contourPaths("44105");
    expect(a.length).toBeGreaterThan(4);
    expect(contourPaths("44105").map((p) => p.d)).toEqual(a.map((p) => p.d));
    expect(contourPaths("90210")[0].d).not.toBe(a[0].d);
    expect(a.some((p) => p.index)).toBe(true);
  });

  it("puts the centre in the middle and north up", () => {
    const c = { lat: 41.45, lng: -81.62 };
    expect(plotPoint(c, c, 2, 1)).toEqual({ x: 50, y: 50 });
    const north = plotPoint(c, { lat: 41.46, lng: -81.62 }, 2, 1);
    expect(north.y).toBeLessThan(50);
    const east = plotPoint(c, { lat: 41.45, lng: -81.6 }, 2, 1);
    expect(east.x).toBeGreaterThan(50);
    // Far away is clamped onto the stage.
    expect(plotPoint(c, { lat: 45, lng: -70 }, 2, 1)).toEqual({ x: 94, y: 6 });
  });

  it("picks a readable radius that fits every point", () => {
    const c = { lat: 41.45, lng: -81.62 };
    expect(scanRadius(c, [])).toBe(1);
    const r = scanRadius(c, [{ lat: 41.47, lng: -81.62 }]);
    expect([1.5, 2]).toContain(r);
    expect(milesLabel(0.5)).toBe("½ MI");
    expect(milesLabel(1.5)).toBe("1.5 MI");
  });
});

describe("sweep params", () => {
  it("adds the strategy's words and narrows only to a category that has sources", () => {
    expect(sweepParams("44105", "Cleveland", "all", ["land-bank"])).toEqual({
      kind: "sweep",
      app: "property",
      q: "44105 Cleveland",
    });
    const lb = sweepParams("44105", "Cleveland", "land-bank", ["land-bank"]);
    expect(lb.category).toBe("land-bank");
    expect(lb.q).toBe("44105 Cleveland land bank property");
    const flip = sweepParams("44105", null, "fix-and-flip", ["land-bank"]);
    expect(flip.category).toBeUndefined();
    expect(flip.q).toBe("44105 fixer upper as-is");
  });
});

describe("every source for a zip", () => {
  it("groups live property sources by kind, filled links first, paused and deals-side left out", () => {
    const groups = groupSources(
      [
        src({ id: "a", name: "Front door only", category: "land-bank" }),
        src({
          id: "b",
          name: "Searches the zip",
          category: "land-bank",
          searchUrl: "https://lb.example/?zip={zip}",
        }),
        src({ id: "c", name: "Paused", category: "tax-deed", paused: true }),
        src({ id: "d", name: "Deals side", app: "deals", category: "free" }),
        src({
          id: "e",
          name: "Tax lien",
          category: "tax-lien",
          searchUrl: "https://{county}.example.com",
        }),
        src({ id: "f", name: "Comps", category: "comps" }),
      ],
      { zip: "44105", county: "Cuyahoga", state: "OH" },
    );
    expect(groups.map((g) => g.id)).toEqual(["tax-lien", "land-bank", "comps"]);
    const lb = groups.find((g) => g.id === "land-bank")!;
    expect(lb.links[0].source.id).toBe("b");
    expect(lb.links[0].href).toBe("https://lb.example/?zip=44105");
    expect(lb.links[0].searched).toBe(true);
    expect(lb.links[1].searched).toBe(false);
    expect(groups[0].links[0].href).toBe("https://cuyahoga.example.com");
    expect(groups.find((g) => g.id === "comps")!.label).toMatch(/Sold comps/);
  });

  it("falls back to the front door when the county is not known", () => {
    const [g] = groupSources(
      [
        src({
          category: "tax-lien",
          searchUrl: "https://{county}.example.com",
        }),
      ],
      { zip: "44105" },
    );
    expect(g.links[0]).toMatchObject({
      href: "https://x.example",
      searched: false,
    });
  });
});

describe("shortDate", () => {
  it("drops the year only for this year", () => {
    const now = new Date("2026-12-27T12:00:00");
    expect(shortDate("2026-12-30", now)).toBe("Dec 30");
    expect(shortDate("2027-01-14", now)).toBe("Jan 14 2027");
  });
});

describe("addresses for the map lookup", () => {
  it("drops a trailing country and adds the zip only when missing", () => {
    expect(
      cleanAddress("11908 Saywell Ave CLEVELAND, OH 44108 United States"),
    ).toBe("11908 Saywell Ave CLEVELAND, OH 44108");
    expect(cleanAddress("1 Main St,  Akron, OH, USA")).toBe(
      "1 Main St, Akron, OH",
    );
    expect(cleanAddress("   ")).toBeNull();
    expect(cleanAddress(null)).toBeNull();
    expect(
      geocodeQuery(
        "11908 Saywell Ave, Cleveland, OH 44108, United States",
        "44108",
      ),
    ).toBe("11908 Saywell Ave, Cleveland, OH 44108");
    expect(geocodeQuery("3417 E 116th St", "44105")).toBe(
      "3417 E 116th St 44105",
    );
  });
});
