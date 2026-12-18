import { describe, expect, it } from "vitest";
import { profileFrom } from "./repo";

// ---------------------------------------------------------------------------
// Found in the dev server's log, not in a test: `GET /api/discovery?lat=0&lng=0`.
//
// A profile with no saved home came back as home { lat: 0, lng: 0 } — a point
// in the Atlantic — because `Number(null)` is 0 and the reader only checked
// `Number.isFinite`. Someone in Ohio got an empty map and no explanation.
// ---------------------------------------------------------------------------

const base = {
  id: "u1",
  handle: "you",
  display_name: "you",
  radius_mi: 25,
  feed_scope: "near",
  created_at: "2026-12-17T00:00:00.000Z",
  updated_at: "2026-12-17T00:00:00.000Z",
};

describe("a profile with no home", () => {
  it("has no home, rather than one at zero/zero", () => {
    const p = profileFrom({ ...base, home_lat: null, home_lng: null });
    expect(p.home).toBeUndefined();
  });

  it("treats an empty string the same way", () => {
    const p = profileFrom({ ...base, home_lat: "", home_lng: "" });
    expect(p.home).toBeUndefined();
  });

  it("still reads a real home", () => {
    const p = profileFrom({ ...base, home_lat: 39.9612, home_lng: -82.9988 });
    expect(p.home).toEqual({ lat: 39.9612, lng: -82.9988 });
  });

  it("keeps a genuine zero coordinate", () => {
    // 0°N 0°E is a real place. The rule is "no value", not "not zero".
    const p = profileFrom({ ...base, home_lat: 0, home_lng: 0 });
    expect(p.home).toEqual({ lat: 0, lng: 0 });
  });
});
