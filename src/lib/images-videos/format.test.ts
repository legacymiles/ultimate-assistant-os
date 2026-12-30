import { describe, expect, it } from "vitest";
import { ago, clock, plural, size } from "./format";

describe("plain numbers", () => {
  it("counts like Drive does", () => {
    expect(size(4_200_000)).toBe("4.2 MB");
    expect(size(2_000_000_000_000)).toBe("2 TB");
    expect(size(0)).toBe("0 bytes");
    expect(size(null)).toBe("unlimited");
  });
  it("shows video time", () => {
    expect(clock(42_900)).toBe("0:42");
    expect(clock(3_729_000)).toBe("1:02:09");
  });
  it("says when in words", () => {
    const now = new Date("2026-12-30T12:00:00Z");
    expect(ago("2026-12-30T11:00:00Z", now)).toBe("1 hour ago");
    expect(ago("2026-12-29T03:00:00Z", now)).toBe("yesterday");
    expect(ago(null, now)).toBe("not yet");
    expect(plural(1, "photo")).toBe("1 photo");
    expect(plural(1200, "photo")).toBe("1,200 photos");
  });
});
