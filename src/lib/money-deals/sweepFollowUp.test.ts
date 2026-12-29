import { describe, expect, it } from "vitest";
import type { Source } from "./sources";
import { followUpQueries, onListOnly, toSweepRows } from "./sweep";

const src = (id: string, url: string, scope: Source["scope"], paused = false): Source => ({
  id, app: "property", name: id, url, category: "tax-deed", scope, needsAccount: false, why: "", origin: "seed", paused,
} as Source);

const pool = [
  src("county", "https://cuyahogacounty.gov", "county"),
  src("b4a", "https://www.bid4assets.com", "national"),
  src("hud", "https://www.hudhomestore.gov", "national"),
  src("ohio", "https://ohio.realforeclose.com", "state"),
  src("off", "https://paused.example.com", "national", true),
];

describe("onListOnly", () => {
  it("drops rows from sites that are not on the source list", () => {
    const rows = toSweepRows(
      [
        { title: "ZIP Code 44105 Map", url: "https://www.unitedstateszipcodes.org/44105/", description: "" },
        { title: "Cuyahoga tax deed sale", url: "https://www.bid4assets.com/auction/1", description: "$1,000" },
      ],
      pool,
    );
    expect(onListOnly(rows).map((r) => r.host)).toEqual(["bid4assets.com"]);
  });
});

describe("followUpQueries", () => {
  it("asks national, then state, then county sites one at a time, skipping paused and found ones", () => {
    const rows = toSweepRows([{ title: "x", url: "https://www.bid4assets.com/a", description: "" }], pool);
    const qs = followUpQueries(pool, " 44105 Cleveland ", rows, 3);
    expect(qs.map((q) => q.q)).toEqual([
      "44105 Cleveland site:hudhomestore.gov",
      "44105 Cleveland site:ohio.realforeclose.com",
      "44105 Cleveland site:cuyahogacounty.gov",
    ]);
  });

  it("stops at the limit", () => {
    expect(followUpQueries(pool, "44105", [], 2)).toHaveLength(2);
  });
});
