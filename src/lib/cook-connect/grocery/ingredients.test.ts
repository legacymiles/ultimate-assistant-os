import { describe, it, expect } from "vitest";
import {
  consolidate, formatQuantity, ingredientKey, isCommonStaple, parseAmount, scaleIngredient,
  toProviderMeasurements, unitKey, type SourcedIngredient,
} from "./ingredients";

const from = (recipe: string, name: string, amount: string, unit: string): SourcedIngredient => ({
  ingredient: { name, amount, unit },
  recipeId: recipe,
  recipeTitle: recipe,
});

describe("reading amounts the way cooks write them", () => {
  it.each([
    ["2", 2], ["1/2", 0.5], ["1 1/2", 1.5], ["1-1/2", 1.5], ["½", 0.5], ["1½", 1.5], ["1 ½", 1.5],
    ["2-3", 3], ["2 to 3", 3], ["1.25", 1.25], [".5", 0.5], ["two", 2], ["four", 4], ["a", 1],
  ])("%s → %s", (raw, value) => {
    expect(parseAmount(raw)).toBeCloseTo(value as number);
  });

  it("has no number for 'to taste' or an empty amount", () => {
    expect(parseAmount("to taste")).toBeNull();
    expect(parseAmount("")).toBeNull();
    expect(parseAmount("0")).toBeNull();
  });
});

describe("units", () => {
  it("understands the usual spellings", () => {
    expect(unitKey("Tablespoons")).toBe("tbsp");
    expect(unitKey("T")).toBe("tbsp");
    expect(unitKey("t")).toBe("tsp");
    expect(unitKey("cups")).toBe("cup");
    expect(unitKey("lbs.")).toBe("lb");
    expect(unitKey("")).toBe("each");
    expect(unitKey("handful")).toBeNull();
  });
});

describe("one name per thing you buy", () => {
  it("ignores preparation, brackets, size and plurals", () => {
    expect(ingredientKey("Onion, finely chopped")).toBe("onion");
    expect(ingredientKey("2 large eggs".replace(/^\d+\s/, ""))).toBe("egg");
    expect(ingredientKey("Butter (softened)")).toBe("butter");
    expect(ingredientKey("Tomatoes")).toBe("tomato");
    expect(ingredientKey("Berries")).toBe("berry");
  });

  it("keeps words that only look plural", () => {
    expect(ingredientKey("Molasses")).toBe("molasses");
    expect(ingredientKey("Rolled oats")).toBe("rolled oats");
  });
});

describe("formatting quantities", () => {
  it.each([[3, "3"], [1.5, "1 1/2"], [0.625, "5/8"], [1 / 3, "1/3"], [2.6667, "2 2/3"], [7.3, "7.3"]])(
    "%s → %s", (n, s) => expect(formatQuantity(n as number)).toBe(s),
  );
});

describe("scaling a recipe", () => {
  it("scales from 4 servings to 8", () => {
    expect(scaleIngredient({ name: "milk", amount: "1 1/2", unit: "cups" }, 4, 8).amount).toBe("3");
  });
  it("leaves unmeasured ingredients alone", () => {
    expect(scaleIngredient({ name: "salt", amount: "to taste", unit: "" }, 4, 8).amount).toBe("to taste");
  });
});

describe("combining several recipes into one shopping list", () => {
  it("adds 2 cups of milk and 1 cup of milk into 3 cups", () => {
    const lines = consolidate([
      from("Homemade Alfredo", "Whole milk", "2", "cups"),
      from("Chocolate Chip Cookies", "whole milk", "1", "cup"),
    ]);
    expect(lines).toHaveLength(1);
    expect(lines[0].display).toBe("3 cups");
    expect(lines[0].recipeTitles).toEqual(["Homemade Alfredo", "Chocolate Chip Cookies"]);
  });

  it("converts between spoons and cups for butter", () => {
    const [butter] = consolidate([
      from("Garlic Parmesan Chicken", "Butter", "2", "tbsp"),
      from("Homemade Alfredo", "butter, melted", "1/2", "cup"),
    ]);
    expect(butter.display).toBe("5/8 cup");
  });

  it("adds weights in the cook's own system", () => {
    expect(consolidate([from("a", "Chicken breast", "1", "lb"), from("b", "chicken breasts", "8", "oz")])[0].display)
      .toBe("1 1/2 lb");
    expect(consolidate([from("a", "Flour", "250", "g"), from("b", "flour", "1", "kg")])[0].display).toBe("1 1/4 kg");
  });

  it("keeps amounts that cannot be added side by side instead of guessing", () => {
    const [garlic] = consolidate([
      from("a", "Garlic", "4", "cloves"),
      from("b", "garlic, minced", "1", "tbsp"),
    ]);
    expect(garlic.display).toBe("4 cloves + 1 tbsp");
  });

  it("never lets 'to taste' erase a measured amount", () => {
    const [salt] = consolidate([from("a", "Salt", "1", "tsp"), from("b", "salt", "to taste", "")]);
    expect(salt.display).toBe("1 tsp");
  });

  it("counts eggs", () => {
    const [eggs] = consolidate([from("a", "Large eggs", "2", ""), from("b", "eggs", "1", "")]);
    expect(eggs.name.toLowerCase()).toContain("egg");
    expect(eggs.display).toBe("3");
  });

  it("gives Instacart units from its own table", () => {
    const [milk] = consolidate([from("a", "Milk", "2", "cups"), from("b", "milk", "1", "cup")]);
    expect(toProviderMeasurements(milk)).toEqual([{ quantity: 3, unit: "cup" }]);
  });
});

describe("the already-have checklist", () => {
  it("knows the common staples", () => {
    expect(isCommonStaple("Kosher salt".replace("Kosher ", ""))).toBe(true);
    expect(isCommonStaple("Extra-virgin olive oil")).toBe(false);
    expect(isCommonStaple("Olive oil")).toBe(true);
    expect(isCommonStaple("Saffron")).toBe(false);
  });
});
