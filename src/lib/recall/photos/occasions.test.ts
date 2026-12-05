import { describe, expect, it } from "vitest";
import { asOccasion, occasionsOf, ownVocabulary, rememberWord } from "./occasions";

describe("the owner's own occasion words", () => {
  it("remembers a word so it is an occasion next time", () => {
    const at = rememberWord(null, "Game night");
    expect(at.words).toEqual(["Game night"]);
    expect(asOccasion("game night", ownVocabulary(at))?.id).toBe("game-night");
  });

  it("does not let a word in twice, however it was typed", () => {
    const at = rememberWord(rememberWord(null, "Game night"), "game  NIGHT");
    expect(at.words).toHaveLength(1);
  });

  it("ignores a word that is nothing but punctuation", () => {
    expect(rememberWord(null, "  ???  ").words).toEqual([]);
  });

  it("leaves a person's name out of the vocabulary", () => {
    // The defect this list exists for: tags are one flat array, so reading the
    // vocabulary off every tag in the library made "isaiah" an occasion.
    const vocab = ownVocabulary(null);
    expect(asOccasion("isaiah", vocab)).toBeNull();
    expect(occasionsOf(["isaiah", "thanksgiving"], vocab).map((o) => o.id)).toEqual(["thanksgiving"]);
  });
});
