import { describe, expect, it } from "vitest";
import { SITE_COOKIES, __test } from "./video-grab.mjs";

const { siteOf, explainFailure, FORMAT, compareVersions, versionAgeDays, isStale } = __test;

describe("which site a link belongs to", () => {
  it("covers every shape the share sheets hand out", () => {
    expect(siteOf("https://www.facebook.com/share/r/1MatczN2ou/")).toBe("facebook");
    expect(siteOf("https://fb.watch/abc/")).toBe("facebook");
    expect(siteOf("https://m.facebook.com/reel/123")).toBe("facebook");
    expect(siteOf("https://www.instagram.com/reel/abc/")).toBe("instagram");
    expect(siteOf("https://youtu.be/abc")).toBe("youtube");
    expect(siteOf("https://vt.tiktok.com/abc/")).toBe("tiktok");
    expect(siteOf("https://x.com/a/status/1")).toBe("x");
    expect(siteOf("https://twitter.com/a/status/1")).toBe("x");
  });

  it("does not claim a site because its name is in the path", () => {
    // The cookie jar is picked from this, so a lookalike host must not match.
    expect(siteOf("https://evil.example.com/facebook.com/reel/1")).toBeNull();
    expect(siteOf("https://notfacebook.com/reel/1")).toBeNull();
    expect(siteOf("not a url")).toBeNull();
  });

  it("has cookie domains for every site it names", () => {
    for (const site of ["facebook", "instagram", "youtube", "tiktok", "x"]) {
      expect(SITE_COOKIES[site]?.length, site).toBeGreaterThan(0);
    }
  });
});

describe("why it failed, in words the owner can act on", () => {
  it("turns yt-dlp's wall into sign in HERE, once", () => {
    // Measured 2026-12-09 on the owner's link: this is the exact stderr for a
    // gated Facebook post, and it used to surface as "try again later".
    const stderr = "ERROR: [facebook] 2254566015943107: Cannot parse data; please report this issue on https://github.com/yt-dlp/yt-dlp/issues?q= , filling out the appropriate issue template.";
    const out = explainFailure(stderr, "", false, "facebook");
    expect(out.needsLogin).toBe(true);
    expect(out.error).toMatch(/Facebook only shows this to a signed-in account/);
    expect(out.error).toMatch(/sign in/i);
    // Never the advice that cannot come true for a gated post.
    expect(out.error).not.toMatch(/try again later/i);
  });

  it("says something different once the PC IS signed in and it still failed", () => {
    const out = explainFailure("ERROR: [facebook] x: Cannot parse data", "", true, "facebook");
    expect(out.needsLogin).toBe(true);
    expect(out.error).toMatch(/still wouldn't hand it over/);
    expect(out.error).toMatch(/deleted|narrower|age/);
  });

  it("passes an ordinary failure through without inventing a login problem", () => {
    const out = explainFailure("ERROR: [generic] Unable to download webpage: HTTP Error 404", "", false, null);
    expect(out.needsLogin).toBe(false);
    expect(out.error).toMatch(/404/);
  });

  it("falls back to the thrown message when there is no ERROR line", () => {
    expect(explainFailure("", "spawn ENOENT", false, null).error).toBe("spawn ENOENT");
    expect(explainFailure("", "", false, null).error).toBe("yt-dlp failed.");
  });
});

describe("the format ladder", () => {
  it("asks for one muxed MP4 first, and never leaves audio behind on DASH", () => {
    // Facebook reels are DASH: separate streams. Without a +ba fallback the
    // clip comes back silent, which is worse than a clear failure.
    expect(FORMAT.startsWith("b[ext=mp4][vcodec^=avc1][height<=1080]")).toBe(true);
    expect(FORMAT).toMatch(/\+ba/);
  });
});

// The helper on the owner's PC pinned yt-dlp to 2026.08.19 while the current
// release was 2026.12.12 — four months of extractor fixes missing, which was
// the single biggest cause of "it works one time in five". The pin is gone and
// an installed copy is now kept only while it is current, so "current" has to
// be exact. Mirrors src/lib/social-import/ytdlpVersion.test.ts; a change here
// belongs there too.
describe("choosing which yt-dlp to run", () => {
  it("orders date-stamped releases, including across a year", () => {
    expect(compareVersions("2026.08.19", "2026.12.12")).toBe(-1);
    expect(compareVersions("2026.12.12", "2027.01.02")).toBe(-1);
    expect(compareVersions("2026.12.12", "2026.12.12")).toBe(0);
  });

  it("reads a nightly as newer than its release", () => {
    expect(compareVersions("2026.12.12", "2026.12.12.232934")).toBe(-1);
  });

  it("counts how far behind a copy is", () => {
    expect(versionAgeDays("2026.08.19", "2026.12.12")).toBe(115);
    expect(versionAgeDays("2026.12.12", "2026.08.19")).toBe(0);
  });

  it("replaces the four-month-old copy and leaves a days-old one alone", () => {
    expect(isStale("2026.08.19", "2026.12.12")).toBe(true);
    expect(isStale("2026.12.08", "2026.12.12")).toBe(false);
  });

  it("never replaces anything when GitHub couldn't be reached", () => {
    expect(isStale("2026.08.19", null)).toBe(false);
  });
});
