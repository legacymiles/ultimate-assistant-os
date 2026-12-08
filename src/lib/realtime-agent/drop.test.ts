import { describe, expect, it } from "vitest";

import { AGENTS } from "./agents";
import { checkDrop, dropLanded, dropOffer, wearer } from "./drop";

describe("who wears a dropped photo", () => {
  it("names the two agents that can, and no others", () => {
    expect(wearer("anam")).toBe("api-face");
    expect(wearer("gemini")).toBe("gemini-live");
    // The combo agent wears an Anam face, and the SAME stored one the API
    // agent wears — so a photo dropped on either is worn by both.
    expect(wearer("combo")).toBe("own-face");
    expect(wearer("three")).toBeNull();
    expect(wearer("livetalking")).toBeNull();
  });

  it("every agent it names is really an agent", () => {
    for (const a of AGENTS) {
      const w = wearer(a.surface);
      if (w) expect(AGENTS.some((x) => x.id === w)).toBe(true);
    }
  });
});

describe("what came through the door", () => {
  it("takes the three photo types", () => {
    for (const type of ["image/jpeg", "image/png", "image/webp"]) {
      expect(checkDrop({ type, name: "face.jpg" })).toBeNull();
    }
  });

  it("names the extension when something that is not a picture lands", () => {
    const said = checkDrop({ type: "application/pdf", name: "contract.pdf" });
    expect(said).toContain(".pdf");
  });

  it("does not pretend a long tail is an extension", () => {
    const said = checkDrop({ type: "text/plain", name: "notes-from-the-meeting" });
    expect(said).not.toContain(".notes");
    expect(said).toContain("isn't a picture");
  });

  it("refuses an image type the faces do not take, and says what to do", () => {
    const said = checkDrop({ type: "image/heic", name: "IMG_0042.HEIC" });
    expect(said).toContain("JPEG");
  });

  it("says something useful when the drop carried no file at all", () => {
    expect(checkDrop(null)).toContain("Nothing came through");
  });
});

describe("what the page says next", () => {
  it("tells you where the photo went, per agent", () => {
    expect(dropLanded("anam", "me.png")).toContain("Anam");
    expect(dropLanded("gemini", "me.png")).toContain("session opens");
    expect(dropLanded("three", "me.png")).toContain("can't wear a photo");
  });

  it("does not promise the photo was sent when the agent is not set up", () => {
    const said = dropLanded("anam", "me.png", false);
    expect(said).not.toContain("Sending it to Anam");
    expect(said).toContain("kept until then");
    expect(dropLanded("gemini", "me.png", false)).toContain("kept until then");
  });

  it("shortens a long filename rather than letting it run off", () => {
    const said = dropLanded("anam", `${"a".repeat(90)}.png`);
    expect(said).toContain("…");
    expect(said.length).toBeLessThan(90);
  });

  it("offers a way out only when the current agent cannot wear it", () => {
    expect(dropOffer("anam")).toBeNull();
    expect(dropOffer("gemini")).toBeNull();
    expect(dropOffer("combo")).toBeNull();
    expect(dropOffer("three")?.to).toBe("api-face");
    expect(dropOffer("livetalking")?.to).toBe("api-face");
  });

  it("never offers the billed agent as the answer to a dropped file", () => {
    for (const s of ["three", "livetalking"] as const) {
      const offer = dropOffer(s);
      const agent = AGENTS.find((a) => a.id === offer?.to);
      expect(agent?.billed).toBe(false);
    }
  });
});
