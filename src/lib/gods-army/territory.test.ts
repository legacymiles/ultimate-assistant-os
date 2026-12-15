import { describe, expect, it } from "vitest";
import { OUTSIDE_TERRITORY, warriorsAllowedIn } from "./territory";

describe("warrior territory", () => {
  it("lists the 27 EU states plus the UK and South Korea", () => {
    expect(OUTSIDE_TERRITORY.size).toBe(29);
    for (const c of ["DE", "FR", "IE", "GB", "KR"]) expect(OUTSIDE_TERRITORY.has(c)).toBe(true);
  });

  it("shows the warriors elsewhere", () => {
    for (const c of ["US", "CA", "NG", "BR", "JP", "NO", "CH"]) expect(warriorsAllowedIn(c)).toBe(true);
  });

  it("hides them in the EU, the UK and South Korea, in any case", () => {
    for (const c of ["de", "Fr", " gb ", "KR"]) expect(warriorsAllowedIn(c)).toBe(false);
  });

  it("allows local dev with no header, refuses Cloudflare's unknown and Tor codes", () => {
    expect(warriorsAllowedIn(null)).toBe(true);
    expect(warriorsAllowedIn("")).toBe(true);
    expect(warriorsAllowedIn("XX")).toBe(false);
    expect(warriorsAllowedIn("T1")).toBe(false);
  });
});
