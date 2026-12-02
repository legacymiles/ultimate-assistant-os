// The ingredient engine behind Shop Ingredients.
//
// Recipes store ingredients as people write them: `{ name: "Butter, softened",
// amount: "1 1/2", unit: "tbsp" }`. Shopping needs numbers, so this file turns
// that into a quantity in a known unit, scales it, and merges the same
// ingredient across several recipes. Two cups of milk plus one cup of milk is
// three cups; two tablespoons of butter plus half a cup is ten tablespoons,
// shown as 5/8 cup. Amounts that cannot be added (two cloves of garlic and a
// tablespoon of garlic) stay side by side on one line rather than being
// guessed into one number.
//
// Pure functions only: the same code runs in the browser, on the server and
// in the tests.

import type { Ingredient } from "../types";

export type Dimension = "volume" | "weight" | "count";

interface UnitDef {
  /** What the list shows. */
  label: string;
  plural: string;
  dimension: Dimension;
  /** Size in the dimension's base unit: millilitres, grams, or one item. */
  base: number;
  system: "us" | "metric" | "none";
  /** The spelling Instacart's units table accepts. */
  instacart: string;
}

const U = (
  label: string, plural: string, dimension: Dimension, base: number,
  system: UnitDef["system"], instacart: string,
): UnitDef => ({ label, plural, dimension, base, system, instacart });

const UNITS: Record<string, UnitDef> = {
  tsp: U("tsp", "tsp", "volume", 4.92892, "us", "teaspoon"),
  tbsp: U("tbsp", "tbsp", "volume", 14.7868, "us", "tablespoon"),
  floz: U("fl oz", "fl oz", "volume", 29.5735, "us", "fl oz"),
  cup: U("cup", "cups", "volume", 236.588, "us", "cup"),
  pint: U("pint", "pints", "volume", 473.176, "us", "pint"),
  quart: U("quart", "quarts", "volume", 946.353, "us", "quart"),
  gallon: U("gallon", "gallons", "volume", 3785.41, "us", "gallon"),
  ml: U("ml", "ml", "volume", 1, "metric", "milliliter"),
  l: U("l", "l", "volume", 1000, "metric", "liter"),
  oz: U("oz", "oz", "weight", 28.3495, "us", "ounce"),
  lb: U("lb", "lb", "weight", 453.592, "us", "pound"),
  g: U("g", "g", "weight", 1, "metric", "gram"),
  kg: U("kg", "kg", "weight", 1000, "metric", "kilogram"),
  each: U("", "", "count", 1, "none", "each"),
  clove: U("clove", "cloves", "count", 1, "none", "each"),
  can: U("can", "cans", "count", 1, "none", "can"),
  package: U("package", "packages", "count", 1, "none", "package"),
  bunch: U("bunch", "bunches", "count", 1, "none", "bunch"),
  head: U("head", "heads", "count", 1, "none", "head"),
  slice: U("slice", "slices", "count", 1, "none", "each"),
  stick: U("stick", "sticks", "count", 1, "none", "each"),
  sprig: U("sprig", "sprigs", "count", 1, "none", "each"),
  pinch: U("pinch", "pinches", "count", 1, "none", "each"),
  large: U("large", "large", "count", 1, "none", "large"),
  medium: U("medium", "medium", "count", 1, "none", "medium"),
  small: U("small", "small", "count", 1, "none", "small"),
};

const ALIASES: Record<string, string> = {
  t: "tsp", teaspoon: "tsp", teaspoons: "tsp", tsps: "tsp",
  T: "tbsp", tablespoon: "tbsp", tablespoons: "tbsp", tbs: "tbsp", tbsps: "tbsp", tbl: "tbsp",
  "fl oz": "floz", "fl. oz": "floz", "fluid ounce": "floz", "fluid ounces": "floz",
  c: "cup", cups: "cup",
  pt: "pint", pints: "pint", qt: "quart", quarts: "quart", gal: "gallon", gallons: "gallon",
  milliliter: "ml", milliliters: "ml", millilitre: "ml", millilitres: "ml", mls: "ml",
  liter: "l", liters: "l", litre: "l", litres: "l",
  ounce: "oz", ounces: "oz",
  pound: "lb", pounds: "lb", lbs: "lb",
  gram: "g", grams: "g", gr: "g",
  kilogram: "kg", kilograms: "kg", kgs: "kg",
  "": "each", ea: "each", whole: "each", piece: "each", pieces: "each", pc: "each", pcs: "each",
  cloves: "clove", cans: "can", tin: "can", tins: "can",
  packages: "package", pkg: "package", pack: "package", packs: "package", packet: "package",
  bunches: "bunch", heads: "head", slices: "slice", sticks: "stick", sprigs: "sprig",
  pinches: "pinch", dash: "pinch", dashes: "pinch",
  lg: "large", med: "medium", sm: "small",
};

/** Counts where the "unit" is only a size: they add up with plain counts. */
const SIZE_UNITS = new Set(["each", "large", "medium", "small"]);

/** The unit's key in UNITS, or null for something we do not know ("to taste", "handful"). */
export function unitKey(raw: string | null | undefined): string | null {
  const trimmed = (raw ?? "").trim().replace(/\.$/, "");
  // "T" and "t" are the only case-sensitive spellings cooks use.
  if (trimmed === "T") return "tbsp";
  if (trimmed === "t") return "tsp";
  const lower = trimmed.toLowerCase();
  if (UNITS[lower]) return lower;
  if (lower in ALIASES) return ALIASES[lower];
  return null;
}

const UNICODE_FRACTIONS: Record<string, number> = {
  "½": 0.5, "⅓": 1 / 3, "⅔": 2 / 3, "¼": 0.25, "¾": 0.75, "⅕": 0.2, "⅖": 0.4, "⅗": 0.6,
  "⅘": 0.8, "⅙": 1 / 6, "⅚": 5 / 6, "⅛": 0.125, "⅜": 0.375, "⅝": 0.625, "⅞": 0.875,
};

const WORD_NUMBERS: Record<string, number> = {
  a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8,
  nine: 9, ten: 10, eleven: 11, twelve: 12, dozen: 12, half: 0.5, quarter: 0.25,
};

/**
 * "1 1/2" → 1.5, "½" → 0.5, "2-3" → 3 (a shopper buys for the top of a range),
 * "1.25" → 1.25, "two" → 2. Null when there is no number ("to taste").
 */
export function parseAmount(raw: string | number | null | undefined): number | null {
  if (typeof raw === "number") return Number.isFinite(raw) && raw > 0 ? raw : null;
  if (!raw) return null;
  let s = String(raw).trim().toLowerCase();
  if (!s) return null;
  for (const [glyph, value] of Object.entries(UNICODE_FRACTIONS)) {
    // "1½" and "1 ½" both mean one and a half.
    s = s.replace(new RegExp(`(\\d)\\s*${glyph}`, "g"), (_, d) => `${Number(d) + value}`);
    s = s.replaceAll(glyph, String(value));
  }
  s = s.replace(/⁄/g, "/");
  // "1-1/2" is how some sites write one and a half, not a range.
  s = s.replace(/^(\d+)-(\d+\/\d+)$/, "$1 $2");

  const range = s.split(/\s*(?:-|–|—|\bto\b|\bor\b)\s*/).filter(Boolean);
  const part = range.length > 1 ? range[range.length - 1] : s;

  const single = (p: string): number | null => {
    const t = p.trim();
    if (t in WORD_NUMBERS) return WORD_NUMBERS[t];
    const mixed = t.match(/^(\d+(?:\.\d+)?)\s+(\d+)\/(\d+)$/);
    if (mixed) return Number(mixed[1]) + Number(mixed[2]) / Number(mixed[3]);
    const frac = t.match(/^(\d+)\/(\d+)$/);
    if (frac) return Number(frac[2]) === 0 ? null : Number(frac[1]) / Number(frac[2]);
    const num = t.match(/^\d+(?:\.\d+)?|^\.\d+/);
    return num ? Number(num[0]) : null;
  };

  const value = single(part);
  return value !== null && value > 0 ? value : null;
}

/** Words that describe how to prepare an ingredient, not what to buy. */
const PREP_WORDS = [
  "chopped", "finely", "roughly", "coarsely", "thinly", "minced", "diced", "sliced", "grated",
  "shredded", "crushed", "peeled", "softened", "melted", "room temperature", "at room temperature",
  "divided", "beaten", "lightly", "packed", "sifted", "drained", "rinsed", "trimmed", "halved",
  "quartered", "cubed", "julienned", "zested", "juiced", "cooked", "warm", "cold", "chilled",
  "to taste", "for serving", "for garnish", "optional", "plus more", "as needed",
];

const IRREGULAR_SINGULAR: Record<string, string> = {
  tomatoes: "tomato", potatoes: "potato", leaves: "leaf", loaves: "loaf", knives: "knife",
  berries: "berry", cherries: "cherry", anchovies: "anchovy", chilies: "chili", chillies: "chili",
};

/** Words that end in "s" but are not plurals, so they must keep their s. */
const KEEP_S = new Set([
  "molasses", "hummus", "couscous", "asparagus", "swiss", "brussels", "grits", "oats", "greens",
  "chives", "lentils", "noodles", "peas", "beans", "sprouts", "flakes", "chips", "bass", "cress",
]);

function singular(word: string): string {
  if (IRREGULAR_SINGULAR[word]) return IRREGULAR_SINGULAR[word];
  if (KEEP_S.has(word) || word.length < 4) return word;
  if (word.endsWith("ies")) return `${word.slice(0, -3)}y`;
  if (/(ch|sh|ss|x|z)es$/.test(word)) return word.slice(0, -2);
  if (word.endsWith("s") && !word.endsWith("ss")) return word.slice(0, -1);
  return word;
}

/**
 * The name a shopper buys under: "2 Large Eggs, beaten" and "egg" are the same
 * line. Lowercase, no brackets, no preparation words, last word singular.
 */
export function ingredientKey(name: string): string {
  let s = name.toLowerCase();
  s = s.replace(/\([^)]*\)/g, " ");
  // Everything after the first comma is preparation ("onion, finely chopped").
  s = s.split(",")[0];
  for (const w of PREP_WORDS) s = s.replace(new RegExp(`\\b${w}\\b`, "g"), " ");
  s = s.replace(/[^a-z0-9\s'-]/g, " ").replace(/\s+/g, " ").trim();
  // Size words are units of a count, not part of the ingredient.
  s = s.replace(/^(large|medium|small|extra large|jumbo)\s+/, "");
  const words = s.split(" ").filter(Boolean);
  if (words.length === 0) return name.trim().toLowerCase();
  words[words.length - 1] = singular(words[words.length - 1]);
  return words.join(" ");
}

/** A display name for a merged line: the shortest clean spelling anyone used. */
function displayName(names: string[]): string {
  const cleaned = names.map((n) => n.split(",")[0].replace(/\([^)]*\)/g, "").replace(/\s+/g, " ").trim());
  const best = cleaned.sort((a, b) => a.length - b.length)[0] ?? "";
  return best.charAt(0).toUpperCase() + best.slice(1);
}

export interface ParsedIngredient {
  name: string;
  key: string;
  quantity: number | null;
  /** Key into the unit table, or null for an unknown unit. */
  unit: string | null;
  /** The unit exactly as written when it is not one we know ("handful"). */
  rawUnit: string;
}

export function parseIngredient(ing: Ingredient): ParsedIngredient {
  const unit = unitKey(ing.unit);
  // A size written into the name ("2 large eggs") is the unit when none was given.
  const sized = !ing.unit?.trim() ? ing.name.trim().toLowerCase().match(/^(large|medium|small)\s/) : null;
  return {
    name: ing.name.trim(),
    key: ingredientKey(ing.name),
    quantity: parseAmount(ing.amount),
    unit: sized ? sized[1] : unit,
    rawUnit: (ing.unit ?? "").trim(),
  };
}

/** Scale a recipe's ingredient from its servings to the servings wanted. */
export function scaleIngredient(ing: Ingredient, from: number, to: number): Ingredient {
  const q = parseAmount(ing.amount);
  if (q === null || !from || from === to) return ing;
  return { ...ing, amount: formatQuantity((q * to) / from) };
}

/* ── Formatting ────────────────────────────────────────────────── */

const EIGHTHS = ["", "1/8", "1/4", "3/8", "1/2", "5/8", "3/4", "7/8"];
const THIRDS: Record<number, string> = { 1: "1/3", 2: "2/3" };

/** 1.5 → "1 1/2", 0.333 → "1/3", 2.25 → "2 1/4", 7.3 → "7.3"; whole numbers stay whole. */
export function formatQuantity(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return "";
  const whole = Math.floor(n + 1e-9);
  const rest = n - whole;
  if (rest < 0.02) return String(whole);
  if (rest > 0.98) return String(whole + 1);
  // Thirds come first because recipes are full of them and eighths cannot say them.
  for (const t of [1, 2]) {
    if (Math.abs(rest - t / 3) < 0.02) return whole ? `${whole} ${THIRDS[t]}` : THIRDS[t];
  }
  const eighth = Math.round(rest * 8);
  if (Math.abs(rest - eighth / 8) < 0.03 && eighth > 0 && eighth < 8) {
    return whole ? `${whole} ${EIGHTHS[eighth]}` : EIGHTHS[eighth];
  }
  return String(Math.round(n * 100) / 100);
}

function unitLabel(unit: string | null, quantity: number, rawUnit: string): string {
  if (!unit) return rawUnit;
  const def = UNITS[unit];
  return quantity > 1 + 1e-9 ? def.plural : def.label;
}

/** Pick a friendly unit for a total in base units, in the cook's own system. */
function bestUnit(dimension: Dimension, base: number, system: "us" | "metric"): string {
  if (dimension === "weight") {
    if (system === "metric") return base >= 1000 ? "kg" : "g";
    return base >= UNITS.lb.base ? "lb" : "oz";
  }
  if (system === "metric") return base >= 1000 ? "l" : "ml";
  if (base < UNITS.tbsp.base) return "tsp";
  if (base < UNITS.cup.base / 4) return "tbsp";
  if (base >= UNITS.quart.base * 2) return "quart";
  return "cup";
}

/* ── Consolidation ─────────────────────────────────────────────── */

export interface SourcedIngredient {
  ingredient: Ingredient;
  /** Where it came from, so the list can say "for Alfredo, Cookies". */
  recipeId: string | null;
  recipeTitle: string | null;
}

/** One amount on a shopping line. A line has several only when they cannot be added. */
export interface LineAmount {
  quantity: number | null;
  unit: string | null;
  rawUnit: string;
  dimension: Dimension | null;
}

export interface ShoppingLine {
  key: string;
  name: string;
  amounts: LineAmount[];
  /** "3 cups", or "2 cloves + 1 tbsp", or "" when nothing was measured. */
  display: string;
  recipeIds: string[];
  recipeTitles: string[];
}

/**
 * Merge ingredients from any number of recipes into shopping lines. The same
 * ingredient in compatible units is added up; incompatible amounts stay side
 * by side on the same line; nothing is dropped.
 */
export function consolidate(items: SourcedIngredient[]): ShoppingLine[] {
  interface Bucket {
    names: string[];
    recipeIds: Set<string>;
    recipeTitles: Set<string>;
    /** Per dimension (volume/weight) or per count unit or per unknown unit. */
    sums: Map<string, { quantity: number | null; unit: string | null; rawUnit: string; dimension: Dimension | null; systems: Set<string> }>;
  }
  const buckets = new Map<string, Bucket>();

  for (const item of items) {
    const p = parseIngredient(item.ingredient);
    if (!p.name) continue;
    let b = buckets.get(p.key);
    if (!b) {
      b = { names: [], recipeIds: new Set(), recipeTitles: new Set(), sums: new Map() };
      buckets.set(p.key, b);
    }
    b.names.push(p.name);
    if (item.recipeId) b.recipeIds.add(item.recipeId);
    if (item.recipeTitle) b.recipeTitles.add(item.recipeTitle);

    const def = p.unit ? UNITS[p.unit] : null;
    // Volumes add to volumes and weights to weights; each count unit is its own pile.
    // "2 large eggs" and "1 egg" are both just eggs, so sizes share the plain-count pile.
    const slot = def && def.dimension !== "count"
      ? def.dimension
      : p.unit && SIZE_UNITS.has(p.unit) ? "u:piece" : `u:${p.unit ?? `raw:${p.rawUnit.toLowerCase()}`}`;
    const existing = b.sums.get(slot);
    const addBase = p.quantity !== null && def ? p.quantity * def.base : p.quantity;
    if (!existing) {
      b.sums.set(slot, {
        quantity: addBase,
        unit: p.unit,
        rawUnit: p.rawUnit,
        dimension: def?.dimension ?? null,
        systems: new Set(def ? [def.system] : []),
      });
    } else {
      // An unmeasured mention ("salt, to taste") never erases a measured one.
      existing.quantity = existing.quantity === null ? addBase : addBase === null ? existing.quantity : existing.quantity + addBase;
      if (def) existing.systems.add(def.system);
      if (existing.unit !== p.unit) existing.unit = null; // mixed units in one dimension: pick a best unit below
    }
  }

  const lines: ShoppingLine[] = [];
  for (const [key, b] of buckets) {
    const amounts: LineAmount[] = [];
    for (const [slot, sum] of b.sums) {
      if (sum.dimension === "volume" || sum.dimension === "weight") {
        const system = sum.systems.has("metric") && !sum.systems.has("us") ? "metric" : "us";
        const unit = sum.unit ?? bestUnit(sum.dimension, sum.quantity ?? 0, system);
        amounts.push({
          quantity: sum.quantity === null ? null : sum.quantity / UNITS[unit].base,
          unit,
          rawUnit: "",
          dimension: sum.dimension,
        });
      } else {
        const raw = slot.startsWith("u:raw");
        amounts.push({
          quantity: sum.quantity,
          // Mixed sizes of one thing ("large" and plain) are counted as each.
          unit: raw ? null : sum.unit ?? "each",
          rawUnit: sum.rawUnit,
          dimension: raw ? null : "count",
        });
      }
    }
    lines.push({
      key,
      name: displayName(b.names),
      amounts,
      display: formatAmounts(amounts),
      recipeIds: [...b.recipeIds],
      recipeTitles: [...b.recipeTitles],
    });
  }
  return lines.sort((a, b) => a.name.localeCompare(b.name));
}

export function formatAmounts(amounts: LineAmount[]): string {
  return amounts
    .filter((a) => a.quantity !== null || a.rawUnit)
    .map((a) => {
      if (a.quantity === null) return a.rawUnit;
      const q = formatQuantity(a.quantity);
      const label = unitLabel(a.unit, a.quantity, a.rawUnit);
      return label ? `${q} ${label}` : q;
    })
    .join(" + ");
}

/**
 * The measurements Instacart's shopping-list endpoint accepts for one line:
 * `[{ quantity, unit }]` with units from its published table. Unknown units go
 * out as "each" with no quantity claim beyond one, so Instacart still finds
 * the product rather than rejecting the line.
 */
export function toProviderMeasurements(line: ShoppingLine): { quantity: number; unit: string }[] {
  const out: { quantity: number; unit: string }[] = [];
  for (const a of line.amounts) {
    if (a.quantity === null) continue;
    const def = a.unit ? UNITS[a.unit] : null;
    out.push({ quantity: Math.round(a.quantity * 100) / 100, unit: def?.instacart ?? "each" });
  }
  return out.length ? out : [{ quantity: 1, unit: "each" }];
}

/* ── What most kitchens already have ───────────────────────────── */

/**
 * The ingredients the "what do you already have?" checklist puts first. Only a
 * suggestion of what to show at the top; nothing is ticked for the user.
 */
export const COMMON_STAPLES = [
  "salt", "kosher salt", "sea salt", "black pepper", "pepper", "olive oil", "vegetable oil", "canola oil", "butter",
  "garlic", "onion", "all-purpose flour", "flour", "sugar", "brown sugar", "egg", "milk",
  "baking soda", "baking powder", "vanilla extract", "soy sauce", "vinegar", "rice", "honey",
  "water", "ice",
];

const STAPLE_KEYS = new Set(COMMON_STAPLES.map(ingredientKey));

/** True for things nearly every kitchen has, so the checklist can lead with them. */
export function isCommonStaple(nameOrKey: string): boolean {
  return STAPLE_KEYS.has(ingredientKey(nameOrKey));
}

/** Water is never on a shopping list, whatever the user ticks. */
export function isNeverBought(nameOrKey: string): boolean {
  const k = ingredientKey(nameOrKey);
  return k === "water" || k === "ice water" || k === "hot water" || k === "boiling water";
}
