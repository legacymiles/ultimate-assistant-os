// The ordering rule, which is the whole point of this module: on the sites
// whose keyless routes are measured dead, go to the PC FIRST instead of
// spending a minute failing through dead pages to earn the right. Measurements
// are in pcVideo.ts's header.
import { describe, expect, it } from "vitest";

import { PC_FIRST_PLATFORMS, askPcFirst, dataUrlFromPcVideo, pcReady, pcWhy } from "./pcVideo";

const ON = { up: true, paired: true };
const OFF = { up: false, paired: false };

describe("which sites go to the PC first", () => {
  it("is Facebook and Instagram — the two whose no-login routes died", () => {
    expect([...PC_FIRST_PLATFORMS].sort()).toEqual(["facebook", "instagram"]);
  });

  it("asks the PC before the server on those", () => {
    expect(askPcFirst("facebook", ON)).toBe(true);
    expect(askPcFirst("instagram", ON)).toBe(true);
  });

  it("leaves the sites whose mirrors still answer on the server route", () => {
    // tikwm and api.fxtwitter.com both verified 2026-12-15: going to the PC
    // first here would make a working, instant path slower for no gain.
    expect(askPcFirst("tiktok", ON)).toBe(false);
    expect(askPcFirst("x", ON)).toBe(false);
    expect(askPcFirst("youtube", ON)).toBe(false);
    expect(askPcFirst("pinterest", ON)).toBe(false);
    expect(askPcFirst("web", ON)).toBe(false);
  });

  it("never sends a phone to a PC that isn't there", () => {
    expect(askPcFirst("facebook", OFF)).toBe(false);
    expect(askPcFirst("facebook", null)).toBe(false);
    expect(askPcFirst("facebook", { up: true, paired: false })).toBe(false);
  });
});

describe("what the owner is told about their PC", () => {
  it("says which button fixes it, not just that it failed", () => {
    expect(pcReady(ON)).toBe(true);
    expect(pcWhy(ON)).toBe("");
    expect(pcWhy(OFF)).toMatch(/Connect to my PC/);
    expect(pcWhy({ up: true, paired: false })).toMatch(/Connect to my PC/);
  });
});

describe("handing the file to a route that takes a data URL", () => {
  it("keeps the content type the helper reported", () => {
    const url = dataUrlFromPcVideo({
      site: "facebook",
      signedIn: false,
      contentType: "video/mp4",
      ext: "mp4",
      size: 10,
      title: "t",
      caption: "c",
      author: "a",
      durationSec: 1,
      width: null,
      height: null,
      thumbnailUrl: null,
      video: "AAAA\nBBBB",
    });
    // The newline matters: the helper's base64 travels as JSON and a stray
    // line break in a data URL is what makes a decoder give up.
    expect(url).toBe("data:video/mp4;base64,AAAABBBB");
  });
});
