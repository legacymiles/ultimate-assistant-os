import { describe, expect, it } from "vitest";
import { applyChange, changePrompt, offlineChange, parseChange, type Recipe } from "./change";
import { GENRES, genreById, searchGenres } from "./genres";

const base: Recipe = { mode: "remix", source: "abc", genre: "ny-drill", genreBpm: 142, caption: "dark piano", voice: "same", strength: 0.5, seconds: 60 };

describe("parseChange", () => {
  it("keeps only the allowed keys and clamps numbers", () => {
    const c = parseChange('Sure! {"say":"Harder drums.","patch":{"captionAdd":"punchier drums","strength":4,"tempo":0.1,"genre":"nope","hack":"x"}}');
    expect(c?.say).toBe("Harder drums.");
    expect(c?.patch).toEqual({ captionAdd: "punchier drums", strength: 0.95, tempo: 0.7 });
  });
  it("accepts a real genre and voice", () => {
    const c = parseChange('{"say":"Afrobeats, female.","patch":{"genre":"afrobeats","voice":"new","newVoice":"female"}}');
    expect(c?.patch).toEqual({ genre: "afrobeats", voice: "new", newVoice: "female" });
  });
  it("returns null for prose with no JSON", () => {
    expect(parseChange("I think the drums should be louder")).toBeNull();
  });
  it("a say with no usable patch becomes a reroll", () => {
    expect(parseChange('{"say":"One more go.","patch":{}}')?.patch).toEqual({ reroll: true });
  });
});

describe("offlineChange", () => {
  it("reads tempo, bass and choir", () => {
    const c = offlineChange("make the 808s hit harder, add a choir and slower");
    expect(c.patch.tempo).toBe(0.88);
    expect(c.patch.captionAdd).toContain("choir");
  });
  it("reads a genre by name", () => {
    expect(offlineChange("try it as amapiano").patch.genre).toBe("amapiano");
  });
  it("reads a voice swap", () => {
    expect(offlineChange("use a female rap voice").patch).toMatchObject({ voice: "new", newVoice: "female-rap" });
  });
  it("never does nothing: unknown words become direction", () => {
    expect(offlineChange("more sparkle").patch.captionAdd).toBe("more sparkle");
  });
});

describe("applyChange", () => {
  it("swaps the genre with its caption and tempo", () => {
    const n = applyChange(base, { genre: "afrobeats" }, 7);
    expect(n.genre).toBe("afrobeats");
    expect(n.genreBpm).toBe(104);
    expect(n.genreCaption).toBe(genreById("afrobeats")?.caption);
    expect(n.seed).toBe(7);
  });
  it("adds to the direction and scales tempo", () => {
    const n = applyChange(base, { captionAdd: "choir", tempo: 0.9 }, 1);
    expect(n.caption).toBe("dark piano, choir");
    expect(n.genreBpm).toBe(128);
  });
  it("a new voice on a mashup re-produces it", () => {
    expect(applyChange({ mode: "mashup", a: "x", b: "y" }, { voice: "new" }, 1).produce).toBe(true);
  });
  it("never mutates the old recipe", () => {
    applyChange(base, { genre: "trap" }, 1);
    expect(base.genre).toBe("ny-drill");
  });
});

describe("genres", () => {
  it("ids are unique and tempos sane", () => {
    expect(new Set(GENRES.map((g) => g.id)).size).toBe(GENRES.length);
    for (const g of GENRES) expect(g.bpm).toBeGreaterThanOrEqual(60);
  });
  it("search finds by vibe and group", () => {
    expect(searchGenres("log drum").map((g) => g.id)).toContain("amapiano");
    expect(searchGenres("rock").length).toBeGreaterThan(2);
  });
  it("prompt carries the ask", () => {
    expect(changePrompt(base, "slower")).toContain("They say: slower");
  });
});

describe("offlineChange says everything it changed", () => {
  it("names the genre and the drums", () => {
    const c = offlineChange("make it amapiano with harder drums");
    expect(c.patch.genre).toBe("amapiano");
    expect(c.patch.captionAdd).toContain("harder drums");
    expect(c.say).toContain("Amapiano");
    expect(c.say).toContain("drums");
  });
});

describe("offlineChange rides the mashup crossfader", () => {
  it("more of the beat pushes the fader to the beat", () => {
    const c = offlineChange("More of the beat");
    expect(c.patch.dominance).toBe(75);
    expect(applyChange({ mode: "mashup", dominance: 50 }, c.patch, 1).dominance).toBe(75);
  });
  it("more of the vocal pulls it back", () => {
    expect(offlineChange("more of the vocal please").patch.dominance).toBe(25);
  });
});
