import { describe, expect, it } from "vitest";
import { mockupsFirst } from "./frontDoor";

const goes = (s: string) => mockupsFirst(s)?.args.app ?? null;

describe("mockupsFirst", () => {
  it("opens the board for the sentence that failed live", () => {
    expect(mockupsFirst("Make the Baby No Scroll start button huge")).toEqual({
      name: "show_mockups",
      args: { app: "baby-no-scroll", change: "Make the Baby No Scroll start button huge" },
    });
  });
  it("opens it for other plain look changes", () => {
    expect(goes("edit my baby no scroll app, make the unlock bar bigger")).toBe("baby-no-scroll");
    expect(goes("Show me the mockups for making the Baby No Scroll start button huge")).toBe("baby-no-scroll");
    expect(goes("change the background colour in Cook Connect")).toBe("cook-connect");
  });
  it("leaves everything else to the model", () => {
    for (const s of [
      "Where is my Baby No Scroll app?",
      "What colour is the Baby No Scroll button?",
      "quick, make the Baby No Scroll button huge",
      "make the Baby No Scroll button huge, no mockups",
      "fix the Baby No Scroll start button, it's broken",
      "make a new app like Baby No Scroll with a dark background",
      "make the Baby No Scroll button huge and email it to Dana",
      "make the button huge",
      "make the buttons in Baby No Scroll and Cook Connect huge",
      "add a login to Baby No Scroll",
      'Build the "Huge" mockup I just picked for Baby No Scroll.\nStart it now with work_start',
    ])
      expect(goes(s), s).toBeNull();
  });
});
