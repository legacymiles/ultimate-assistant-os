// Why these exist: on 2026-12-15 every app's social-link download was failing
// about four times in five, and the single biggest cause was that both this
// repo and the PC helper pinned yt-dlp to 2026.08.19 while the current release
// was 2026.12.12. The rule that replaced the pin is "use the installed copy
// while it is current", so "current" has to be exact rather than eyeballed.
import { describe, expect, it } from "vitest";

import { compareVersions, isStale, versionAgeDays } from "./ytdlp";

describe("comparing yt-dlp releases", () => {
  it("orders date-stamped releases", () => {
    expect(compareVersions("2026.08.19", "2026.12.12")).toBe(-1);
    expect(compareVersions("2026.12.12", "2026.08.19")).toBe(1);
    expect(compareVersions("2026.12.12", "2026.12.12")).toBe(0);
  });

  it("orders across a year boundary rather than by string", () => {
    expect(compareVersions("2026.12.12", "2027.01.02")).toBe(-1);
  });

  it("reads a nightly as newer than the release it builds on", () => {
    expect(compareVersions("2026.12.12", "2026.12.12.232934")).toBe(-1);
  });

  it("calls anything unreadable equal, so an odd build is never replaced", () => {
    expect(compareVersions("dev", "2026.12.12")).toBe(0);
    expect(compareVersions(null, "2026.12.12")).toBe(0);
  });
});

describe("how far behind a copy is", () => {
  it("counts the days between two releases", () => {
    expect(versionAgeDays("2026.12.01", "2026.12.12")).toBe(11);
    expect(versionAgeDays("2026.08.19", "2026.12.12")).toBe(115);
  });

  it("is zero when the local copy is the newer one", () => {
    expect(versionAgeDays("2026.12.12", "2026.08.19")).toBe(0);
  });
});

describe("deciding to replace the installed copy", () => {
  it("replaces the four-month-old copy that caused this", () => {
    expect(isStale("2026.08.19", "2026.12.12")).toBe(true);
  });

  it("leaves a copy that is only days behind alone — a 40 MB download for two days is waste", () => {
    expect(isStale("2026.12.08", "2026.12.12")).toBe(false);
  });

  it("replaces one a fortnight behind", () => {
    expect(isStale("2026.11.28", "2026.12.12")).toBe(true);
  });

  it("never replaces when GitHub couldn't be reached", () => {
    expect(isStale("2026.08.19", null)).toBe(false);
  });

  it("never replaces when nothing is installed to compare", () => {
    expect(isStale(null, "2026.12.12")).toBe(false);
  });
});
