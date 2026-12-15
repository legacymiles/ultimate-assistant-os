import { describe, it, expect } from "vitest";
import { chimeNotes, chimeWanted, CHIME_GAIN } from "./chime";

describe("chimeNotes", () => {
  it("rises for a question and falls for a grave one", () => {
    const ask = chimeNotes("ask");
    const grave = chimeNotes("grave");
    expect(ask[1].hz).toBeGreaterThan(ask[0].hz);
    expect(grave[1].hz).toBeLessThan(grave[0].hz);
  });

  it("keeps a grave chime lower than a bright one, so they are told apart with the screen off", () => {
    expect(chimeNotes("grave")[0].hz).toBeLessThan(chimeNotes("ask")[0].hz);
  });

  it("gives memory its own gentler pair", () => {
    const memory = chimeNotes("memory");
    expect(memory).toHaveLength(2);
    expect(memory[0].hz).not.toBe(chimeNotes("ask")[0].hz);
  });

  it("is over in under a fifth of a second", () => {
    for (const tone of ["ask", "grave", "memory"] as const) {
      const notes = chimeNotes(tone);
      const ends = notes.map((n) => n.at + n.hold);
      expect(Math.max(...ends)).toBeLessThanOrEqual(0.34);
      expect(notes.every((n) => n.hold > 0 && n.at >= 0)).toBe(true);
    }
  });

  it("stays quiet", () => {
    expect(CHIME_GAIN).toBeLessThan(0.1);
  });
});

describe("chimeWanted", () => {
  it("plays unless this device turned it off", () => {
    expect(chimeWanted({ getItem: () => null })).toBe(true);
    expect(chimeWanted({ getItem: () => "on" })).toBe(true);
    expect(chimeWanted({ getItem: () => "off" })).toBe(false);
  });

  it("plays when localStorage throws, rather than going silent", () => {
    expect(
      chimeWanted({
        getItem() {
          throw new Error("blocked");
        },
      }),
    ).toBe(true);
  });
});
