import { describe, expect, it } from "vitest";
import { mockupBoard, pickAsk, pickMessage, readPick, shownAsk } from "./mockupPick";

const params = (u: string) => new URL(u, "https://x.test").searchParams;

describe("mockupBoard", () => {
  it("finds the owner's app from the way they say it", () => {
    const b = mockupBoard({ app: "baby no scroll", change: "make the start button huge" });
    expect(b.name).toMatch(/baby no scroll/i);
    expect(params(b.url).get("url")).toBe("/apps/baby-no-scroll");
    expect(params(b.url).get("app")).toBe("baby-no-scroll");
    expect(params(b.url).get("section")).toBe("redesign");
    expect(params(b.url).get("edit")).toBe("make the start button huge");
  });
  it("takes an outside website", () => {
    expect(mockupBoard({ url: "https://roof.test/about", change: "bigger phone number" }).name).toBe("roof.test");
  });
  it("says what is missing instead of opening an empty board", () => {
    expect(() => mockupBoard({ app: "baby no scroll" })).toThrow(/what should change/);
    expect(() => mockupBoard({ change: "make it blue" })).toThrow(/Which page/);
    expect(() => mockupBoard({ app: "zzzz qqqq", change: "make it blue" })).toThrow(/No single app/);
    expect(() => mockupBoard({ url: "javascript:alert(1)", change: "make it blue" })).toThrow(/full address/);
  });
});

describe("the pick coming back", () => {
  const msg = pickMessage({ app: "baby-no-scroll", name: "Baby No Scroll", label: "Bold", brief: "Build exactly this", image: "data:image/png;base64,AA" });
  it("is only taken from this site", () => {
    expect(readPick({ origin: "https://a.test", data: msg }, "https://a.test")).toEqual(msg);
    expect(readPick({ origin: "https://evil.test", data: msg }, "https://a.test")).toBeNull();
    expect(readPick({ origin: "https://a.test", data: { type: "other" } }, "https://a.test")).toBeNull();
  });
  it("shows only the pick in the conversation, and leaves other words alone", () => {
    expect(shownAsk(pickAsk(msg))).toBe('Build the "Bold" mockup I just picked for Baby No Scroll.');
    expect(shownAsk("build me a site\nwith two pages")).toBe("build me a site\nwith two pages");
  });
  it("carries the app and the whole brief to the chat", () => {
    const t = pickAsk(msg);
    expect(t).toContain('app "baby-no-scroll"');
    expect(t).toContain("Build exactly this");
  });
});
