import { describe, expect, it } from "vitest";

import { findChoice, personaChoices, personaLabel, studioLink } from "./personas";

const board = {
  personas: [
    { id: "p1", name: "Mika", nickname: "Trolling agent", username: "@mika.live", avatar: "data:image/png;base64,x" },
    { id: "p2", name: "Rhea", nickname: "Fitness influencer", username: "rheafit", avatar: null },
  ],
};

describe("personaChoices", () => {
  it("reads the studio's board", () => {
    const got = personaChoices(board);
    expect(got).toHaveLength(2);
    expect(got[0]).toMatchObject({ id: "p1", name: "Mika", group: "Trolling agent", handle: "mika.live" });
    expect(got[1].avatar).toBeNull();
  });

  it("survives a board from an older build", () => {
    expect(personaChoices(null)).toEqual([]);
    expect(personaChoices({})).toEqual([]);
    expect(personaChoices({ personas: "nope" as never })).toEqual([]);
  });

  it("skips a persona nobody could pick, and never lists one twice", () => {
    const got = personaChoices({
      personas: [
        { id: "", name: "No id" },
        { id: "p9", name: "   " },
        { id: "p1", name: "Mika" },
        { id: "p1", name: "Mika again" },
      ],
    });
    expect(got.map((c) => c.id)).toEqual(["p1"]);
  });

  it("falls back to the handle when a persona has no name", () => {
    expect(personaChoices({ personas: [{ id: "p3", username: "silentone" }] })[0].name).toBe("silentone");
  });
});

describe("personaLabel", () => {
  const choices = personaChoices(board);

  it("names the persona a clip is filed under", () => {
    expect(personaLabel(choices, { personaId: "p2" })).toBe("Rhea");
  });

  it("keeps showing a persona that was deleted in the studio", () => {
    // The owner filed it for a reason; quietly unfiling it would be a lie.
    expect(personaLabel(choices, { personaId: "gone", personaName: "Old Mika" })).toBe("Old Mika");
  });

  it("prefers the board's current name over the one saved on the clip", () => {
    expect(personaLabel(choices, { personaId: "p1", personaName: "Stale name" })).toBe("Mika");
  });

  it("says nothing when a clip is for nobody yet", () => {
    expect(personaLabel(choices, {})).toBe("");
    expect(findChoice(choices, undefined)).toBeNull();
  });
});

describe("studioLink", () => {
  it("opens the persona when there is one", () => {
    expect(studioLink("p1")).toBe("/apps/personas-studio?persona=p1");
  });

  it("opens the studio home otherwise", () => {
    expect(studioLink()).toBe("/apps/personas-studio");
  });

  it("escapes an id that would break the address", () => {
    expect(studioLink("a b&c")).toBe("/apps/personas-studio?persona=a%20b%26c");
  });
});
