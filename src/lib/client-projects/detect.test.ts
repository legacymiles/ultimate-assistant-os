import { describe, expect, it } from "vitest";

import { cleanName, detectClient, matchClient, normalizeClient } from "./detect";

describe("detectClient — the owner saying it is for someone else", () => {
  it("reads the plain ways they say it", () => {
    for (const text of [
      "I'm building a website for a client.",
      "This is for another business.",
      "Build an app for my customer.",
      "Make a client website — booking, menu, the lot.",
      "New site, it's for one of my clients",
      "Redesign this for someone else",
      "this is for a client",
    ]) {
      expect(detectClient(text).forClient, text).toBe(true);
    }
  });

  it("names the client when the words name one", () => {
    const cases: [string, string][] = [
      ["I'm building a website for my client Rosa's Bakery", "Rosa's Bakery"],
      ["Build a site for a client called Dan Ruiz", "Dan Ruiz"],
      ["client: Harbour Dental", "Harbour Dental"],
      ["Client is Northside Gym", "Northside Gym"],
      ["New site for Rosa's Bakery, a client of mine", "Rosa's Bakery"],
      ["A client website for Harbour Dental with online booking", "Harbour Dental"],
      ["for another business called Lumen Coffee", "Lumen Coffee"],
      ["Make a landing page for Dan's Garage, another business", "Dan's Garage"],
    ];
    for (const [text, name] of cases) {
      const out = detectClient(text);
      expect(out.forClient, text).toBe(true);
      expect(out.name, text).toBe(name);
      expect(out.kind, text).toBe("named");
    }
  });

  it("says unnamed rather than guessing a name", () => {
    const out = detectClient("I'm building a website for a client.");
    expect(out.forClient).toBe(true);
    expect(out.name).toBe("");
    expect(out.kind).toBe("unnamed");
  });

  it("keeps the owner's own projects out of it", () => {
    for (const text of [
      "Build me a dashboard for my trading bots",
      "A website for my portfolio",
      "Make a personal site for me",
      "Add a page to the hub",
      "Build a recipe app",
      "",
      "I want my own site redesigned",
    ]) {
      expect(detectClient(text).forClient, text).toBe(false);
    }
  });

  it("is not fooled by software clients", () => {
    for (const text of [
      "Add a client-side cache to the search box",
      "Rotate the client secret for the Google login",
      "Write an API client for the Cloudflare endpoints",
      "Fix the email client preview",
      "Store the client id in .env.local",
      "Make the client component render on the server",
    ]) {
      expect(detectClient(text).forClient, text).toBe(false);
    }
  });

  it("lets the owner cancel it outright", () => {
    expect(detectClient("A client-style dashboard, but not for a client — it's mine").forClient).toBe(false);
    expect(detectClient("Build it for myself, same as a client site").forClient).toBe(false);
  });

  it("takes an explicit name as said, whatever the text looks like", () => {
    const out = detectClient("just a quick landing page", { name: "Rosa's Bakery" });
    expect(out).toMatchObject({ forClient: true, name: "Rosa's Bakery", kind: "named" });
  });

  it("finds the name when the caller already knows it is a client", () => {
    const out = detectClient("the new site for Lumen Coffee", { forClient: true });
    expect(out.forClient).toBe(true);
    expect(out.name).toBe("Lumen Coffee");
  });

  it("an explicit no wins over the words", () => {
    expect(detectClient("for my client Rosa's Bakery", { forClient: false })).toMatchObject({ forClient: false });
  });
});

describe("cleanName", () => {
  it("drops what is about the job, not the client", () => {
    expect(cleanName("Rosa's Bakery website redesign")).toBe("Rosa's Bakery");
    expect(cleanName("the Harbour Dental site")).toBe("Harbour Dental");
    expect(cleanName('"Lumen Coffee",')).toBe("Lumen Coffee");
  });

  it("refuses what is not a name", () => {
    for (const bad of ["", "a", "the client", "them", "someone else", "x", "a".repeat(70), "one two three four five six"]) {
      expect(cleanName(bad), bad).toBe("");
    }
  });
});

describe("matchClient — one folder per client", () => {
  const existing = ["Rosa's Bakery", "Harbour Dental", "Northside Gym LLC"];

  it("finds the existing spelling", () => {
    expect(matchClient("rosas bakery", existing)).toBe("Rosa's Bakery");
    expect(matchClient("ROSA'S BAKERY", existing)).toBe("Rosa's Bakery");
    expect(matchClient("Northside Gym", existing)).toBe("Northside Gym LLC");
    expect(matchClient("Rosa", existing)).toBe("Rosa's Bakery");
  });

  it("does not match a different client", () => {
    expect(matchClient("Lumen Coffee", existing)).toBe("");
    expect(matchClient("", existing)).toBe("");
    expect(matchClient("R", existing)).toBe("");
  });

  it("normalises legal suffixes and punctuation away", () => {
    expect(normalizeClient("Rosa's Bakery, LLC")).toBe("rosas bakery");
    expect(normalizeClient("Smith & Sons Inc.")).toBe("smith and sons");
  });
});
