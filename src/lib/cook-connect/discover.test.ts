import { describe, expect, it } from "vitest";
import {
  COLLECTIONS, dailyPicks, daysBetween, easter, filterRecipes, ingredientKeysOf, parseQuery,
  pickForDay, popularCuisines, trending, upcomingOccasions,
} from "./discover";
import { HOUSE_RECIPES } from "./house/recipes";
import type { Feature } from "./types";

const day = (y: number, m: number, d: number) => new Date(y, m - 1, d);

describe("the house library", () => {
  it("is complete, cookable data with a photo for every recipe", () => {
    expect(HOUSE_RECIPES.length).toBeGreaterThanOrEqual(20);
    for (const r of HOUSE_RECIPES) {
      expect(r.ingredients.length, r.title).toBeGreaterThan(2);
      expect(r.instructions.length, r.title).toBeGreaterThan(2);
      expect(r.image_url).toMatch(/^\/cook-connect\/house\/[a-z0-9-]+\.webp$/);
      expect(r.course).toBeTruthy();
      // House recipes never carry invented community numbers.
      expect(r.rating_count).toBe(0);
      expect(r.made_count).toBe(0);
    }
    expect(new Set(HOUSE_RECIPES.map((r) => r.id)).size).toBe(HOUSE_RECIPES.length);
  });
});

describe("Meal of the Day", () => {
  it("gives the same dish all day and a different one the next", () => {
    const a = pickForDay(HOUSE_RECIPES, day(2026, 12, 2), "meal_of_day");
    const again = pickForDay(HOUSE_RECIPES, new Date(2026, 11, 2, 23, 59), "meal_of_day");
    const next = pickForDay(HOUSE_RECIPES, day(2026, 12, 3), "meal_of_day");
    expect(a?.id).toBe(again?.id);
    expect(next?.id).not.toBe(a?.id);
  });

  it("lets a staff pick for the day win", () => {
    const pick: Feature = {
      id: "f1", slot: "meal_of_day", recipe_id: "house:classic-tiramisu", profile_id: null,
      for_date: "2026-12-02", position: 0, note: null, created_by: null, created_at: "",
    };
    expect(pickForDay(HOUSE_RECIPES, day(2026, 12, 2), "meal_of_day", { features: [pick] })?.id)
      .toBe("house:classic-tiramisu");
  });

  it("prefers dishes in season", () => {
    const december = new Set<string>();
    for (let d = 1; d <= 31; d++) december.add(pickForDay(HOUSE_RECIPES, day(2026, 12, d), "x", { course: "dessert" })!.id.replace("house:", ""));
    expect(december.has("strawberry-shortcake")).toBe(false);
  });

  it("fills every daily slot from the right course, without repeating the hero", () => {
    const p = dailyPicks(HOUSE_RECIPES, day(2026, 12, 2));
    expect(p.breakfast?.course).toBe("breakfast");
    expect(["dessert", "drink"]).toContain(p.dessert?.course);
    const ids = [p.meal, p.breakfast, p.lunch, p.dinner, p.dessert].map((r) => r?.id);
    expect(ids.filter((id) => id === p.meal?.id)).toHaveLength(1);
  });

  it("returns nothing rather than inventing a pick when there are no recipes", () => {
    expect(dailyPicks([], day(2026, 12, 2)).meal).toBeNull();
  });
});

describe("holidays", () => {
  it("knows the moving dates", () => {
    expect(easter(2027).toDateString()).toBe(day(2027, 3, 28).toDateString());
    expect(easter(2026).toDateString()).toBe(day(2026, 4, 5).toDateString());
    const thanksgiving = upcomingOccasions(day(2026, 11, 1)).find((o) => o.slug === "thanksgiving")!;
    expect(thanksgiving.date!.toDateString()).toBe(day(2026, 11, 26).toDateString());
  });

  it("puts the next one first and rolls past dates into next year", () => {
    const list = upcomingOccasions(day(2026, 12, 2));
    expect(list[0].slug).toBe("christmas");
    expect(list[0].daysAway).toBe(23);
    const tg = list.find((o) => o.slug === "thanksgiving")!;
    expect(tg.date!.getFullYear()).toBe(2027);
    expect(list.at(-1)!.date).toBeNull();
  });

  it("counts today as zero days away", () => {
    expect(daysBetween(day(2026, 12, 25), day(2026, 12, 25))).toBe(0);
    expect(upcomingOccasions(day(2026, 12, 25))[0].daysAway).toBe(0);
  });
});

describe("search and filters", () => {
  const keys = ingredientKeysOf(HOUSE_RECIPES);

  it("reads 'chicken and rice' as ingredients and ranks recipes using both first", () => {
    const q = parseQuery("chicken and rice", keys);
    expect(q.ingredients).toEqual(["chicken", "rice"]);
    const hits = filterRecipes(HOUSE_RECIPES, { ingredients: q.ingredients });
    expect(hits[0].slug).toBe("chicken-fried-rice");
  });

  it("treats other words as a text search over title, cuisine and ingredients", () => {
    expect(parseQuery("tiramisu", keys)).toEqual({ text: "tiramisu", ingredients: [] });
    expect(filterRecipes(HOUSE_RECIPES, { text: "mexican" }).map((r) => r.slug)).toContain("birria-tacos");
    expect(filterRecipes(HOUSE_RECIPES, { text: "mascarpone" }).map((r) => r.slug)).toEqual(["classic-tiramisu"]);
  });

  it("combines time, difficulty, diet, course and method", () => {
    const quickVeg = filterRecipes(HOUSE_RECIPES, { maxMinutes: 30, diets: ["vegetarian"], difficulty: "easy" });
    expect(quickVeg.length).toBeGreaterThan(0);
    for (const r of quickVeg) {
      expect((r.prep_time ?? 0) + (r.cook_time ?? 0)).toBeLessThanOrEqual(30);
      expect(r.diets).toContain("vegetarian");
    }
    expect(filterRecipes(HOUSE_RECIPES, { method: "wok" }).map((r) => r.slug)).toEqual(["chicken-fried-rice"]);
    expect(filterRecipes(HOUSE_RECIPES, { course: "drink" }).map((r) => r.slug)).toEqual(["sparkling-cranberry-punch"]);
  });

  it("finds a holiday's recipes", () => {
    const xmas = filterRecipes(HOUSE_RECIPES, { occasion: "christmas" }).map((r) => r.slug);
    expect(xmas).toContain("herb-roasted-turkey-breast");
    expect(xmas).not.toContain("smash-burgers");
  });

  it("has something in every collection", () => {
    for (const c of COLLECTIONS) expect(HOUSE_RECIPES.filter(c.test).length, c.id).toBeGreaterThan(1);
  });
});

describe("rails", () => {
  it("shows no trending rail until real people have saved or made something", () => {
    expect(trending(HOUSE_RECIPES)).toEqual([]);
    const busy = { ...HOUSE_RECIPES[3], made_count: 4 };
    expect(trending([...HOUSE_RECIPES, busy])[0].id).toBe(busy.id);
  });

  it("orders cuisines by how many recipes they have", () => {
    expect(popularCuisines(HOUSE_RECIPES)[0].name).toBe("American");
  });
});
