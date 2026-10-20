import { describe, expect, it } from "vitest";
import { dictated, dictationError } from "./dictation";

describe("dictated", () => {
  it("fills an empty box, capitalised", () => {
    expect(dictated("", " make me a landing page")).toBe("Make me a landing page");
  });

  it("adds after typed text with one space, mid-sentence stays lower case", () => {
    expect(dictated("A video of", "  my dog surfing ")).toBe("A video of my dog surfing");
  });

  it("starts a new sentence after a full stop", () => {
    expect(dictated("A 30s ad. ", "make it funny")).toBe("A 30s ad. Make it funny");
  });

  it("shows interim words after the final ones", () => {
    expect(dictated("", "build a", "booking app")).toBe("Build a booking app");
  });

  it("leaves the box alone when nothing was heard", () => {
    expect(dictated("typed  ", "", "  ")).toBe("typed  ");
  });
});

describe("dictationError", () => {
  it("is silent on no-speech and plain English otherwise", () => {
    expect(dictationError("no-speech")).toBe("");
    expect(dictationError("not-allowed")).toMatch(/allow it/);
  });
});
