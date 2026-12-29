import { describe, expect, it } from "vitest";
import { specOf } from "./recipe";
import { isMine, newStyleId, recipeOf, recordFromReading, recordFromWords, styleOfRecord, type MyStyleRecord } from "./mine";
import { VFX_STYLES } from "./styles";
import { canRender, techniqueById, techniquesFromWords } from "./techniques";

const at = "2026-12-27T00:00:00.000Z";
const reading = {
  name: "Harbour Tape", tagline: "Salt and static", description: "Titles stand behind the boats and cuts hide in white silhouettes.",
  techniques: ["scene-locked-type", "silhouette-flash", "made-up-effect", "analog-finish"], strength: "medium", genres: ["Boom Bap"], moods: ["Warm"], palette: ["#f6b808", "gold"],
  seen: ["Gold title behind boats"], notSeen: ["Fire"], bestFootage: "Harbours", editing: "Fast details, one held title",
};

describe("my styles", () => {
  it("keeps only techniques the studio knows, and what was and was not seen", () => {
    const r = recordFromReading(reading, { id: "my-harbour-tape", file: "original.mp4", pace: { cutsPerSec: 1.6, shotSec: 0.6 }, at })!;
    expect(r.techniques).toEqual(["scene-locked-type", "silhouette-flash", "analog-finish"]);
    expect(r.palette).toEqual(["#f6b808"]);
    expect(r.reference).toMatchObject({ file: "original.mp4", seen: ["Gold title behind boats"], notSeen: ["Fire"] });
    expect(r.previewKind).toBe("concept");
  });
  it("refuses a reading with no name or nothing it can make", () => {
    expect(recordFromReading({ ...reading, name: "" }, { id: "my-x", at })).toBeNull();
    expect(recordFromReading({ ...reading, techniques: ["nonsense"] }, { id: "my-x", at })).toBeNull();
    expect(recordFromReading("sorry, I can't", { id: "my-x", at })).toBeNull();
  });
  it("becomes a full style with a recipe that really runs, in its own group", () => {
    const p = styleOfRecord(recordFromReading(reading, { id: "my-harbour-tape", file: "original.mp4", at })!);
    expect(isMine(p)).toBe(true);
    expect(p.vfxStyle!.recipe.steps.length).toBeGreaterThan(0);
    expect(p.vfxStyle!.recipe.joins).toEqual(["silhouette-flash"]);
    for (const s of p.vfxStyle!.recipe.steps) expect(canRender(techniqueById(s.technique)!)).toBe(true);
    expect(specOf(p.vfxStyle!.recipe).length).toBeGreaterThan(8);
    expect(VFX_STYLES.some((x) => x.id === p.id)).toBe(false);
  });
  it("carries the parameters a reference fixes", () => {
    const r: MyStyleRecord = { ...recordFromReading(reading, { id: "my-h", at })!, params: { "scene-locked-type": { face: "serif", color: "#f6b808" } } };
    expect(recipeOf(r).steps.find((s) => s.technique === "scene-locked-type")!.params).toMatchObject({ face: "serif", color: "#f6b808" });
  });
  it("makes a style from a sentence without any model", () => {
    const words = "fire circling me with embers and a glass shatter on the drop";
    const r = recordFromWords(words, techniquesFromWords(words), { id: "my-fire", at })!;
    expect(r.techniques.length).toBeGreaterThan(1);
    expect(styleOfRecord(r).vfxStyle!.recipe.steps.length).toBeGreaterThan(0);
    expect(recordFromWords("make it nice", techniquesFromWords("make it nice"), { id: "my-n", at })).toBeNull();
  });
  it("gives every new style its own id", () => {
    expect(newStyleId("Neon: Rain!", [])).toBe("my-neon-rain");
    expect(newStyleId("Neon Rain", ["my-neon-rain", "my-neon-rain-2"])).toBe("my-neon-rain-3");
  });
});
