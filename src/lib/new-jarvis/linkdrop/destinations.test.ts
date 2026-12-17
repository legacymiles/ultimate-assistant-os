import { describe, expect, it } from "vitest";

import { DROPS, describeLink, dropById, guessCategory, readDrop } from "./destinations";

describe("the registry", () => {
  it("has one entry per app, each with a real route", () => {
    const ids = DROPS.map((d) => d.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const d of DROPS) {
      expect(d.href.startsWith("/apps/")).toBe(true);
      expect(d.placeholder.length).toBeGreaterThan(0);
      expect(d.goes.length).toBeGreaterThan(0);
    }
  });

  it("carries the link through to the app it opens", () => {
    const cc = dropById("cook-connect");
    expect(cc.openWith("https://www.tiktok.com/@a/video/7")).toContain(
      encodeURIComponent("https://www.tiktok.com/@a/video/7"),
    );
  });
});

describe("readDrop", () => {
  it("refuses a paste with no link in it", () => {
    expect(readDrop("that steak thing you sent me")).toEqual({ ok: false, reason: "nothing" });
    expect(readDrop("   ")).toEqual({ ok: false, reason: "nothing" });
  });

  it("pulls the link out of a share sheet's sentence", () => {
    const r = readDrop("Look at this! https://www.tiktok.com/@chef/video/7391 via TikTok");
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.url).toBe("https://www.tiktok.com/@chef/video/7391");
    expect(r.extra).toBe(0);
    expect(r.parsed?.platform).toBe("tiktok");
  });

  it("takes the first of several and says how many were left", () => {
    const r = readDrop("https://youtu.be/aaaaaaaaaaa\nhttps://youtu.be/bbbbbbbbbbb");
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.extra).toBe(1);
  });

  it("accepts an ordinary page, rather than calling it nothing", () => {
    // An ordinary recipe site is a perfectly good drop for Cook Connect; the
    // video parser answers for it too, as platform "web".
    const r = readDrop("https://www.seriouseats.com/garlic-butter-steak-bites");
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.parsed?.platform).toBe("web");
    expect(r.url).toContain("seriouseats.com");
  });
});

describe("describeLink", () => {
  it("calls an unrecognised address a page, not a video", () => {
    // parseLink gives any address platform "web" and kind "video"; repeating
    // that here would tell the owner their recipe link was a video.
    const r = readDrop("https://www.seriouseats.com/garlic-butter-steak-bites");
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(describeLink(r.parsed, r.url)).toBe("A page on seriouseats.com");
    expect(describeLink(null, "https://www.seriouseats.com/x")).toBe("A page on seriouseats.com");
  });

  it("falls back to a plain word on a URL it cannot even parse", () => {
    expect(describeLink(null, "not a url at all")).toBe("A link");
  });

  it("names what it recognised", () => {
    const r = readDrop("https://www.tiktok.com/@chef/video/7391");
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(describeLink(r.parsed, r.url)).toContain("tiktok.com");
  });
});

describe("guessCategory", () => {
  it("opens short-form clips on dances", () => {
    const r = readDrop("https://www.tiktok.com/@chef/video/7391");
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(guessCategory(r.parsed)).toBe("dances");
  });

  it("falls back to audio when there is nothing to go on", () => {
    expect(guessCategory(null)).toBe("audio");
    const r = readDrop("https://www.seriouseats.com/x");
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(guessCategory(r.parsed)).toBe("audio");
  });
});
