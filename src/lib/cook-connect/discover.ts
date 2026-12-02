// Discovery rules for the Cookbook home: Meal of the Day, the daily picks,
// holidays coming up, collections, cuisines, and search with filters.
//
// Pure functions over recipes, so the same rules run on house recipes,
// community recipes and the in-browser demo, and are tested without a DB.

import type { Course, Difficulty, Feature, Recipe } from "./types";
import type { OccasionSlug } from "./house/recipes";
import { ingredientKey } from "./grocery/ingredients";

/** A recipe as discovery sees it: any recipe, plus the house-only extras when present. */
export type DiscoverRecipe = Recipe & { occasions?: OccasionSlug[]; season?: number[] };

/* ── Dates ─────────────────────────────────────────────────────── */

/** YYYY-MM-DD in the viewer's own calendar, so "today" flips at their midnight. */
export function dayKey(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** A stable 32-bit hash, so the same day always picks the same dish. */
function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h;
}

/* ── Meal of the Day ───────────────────────────────────────────── */

export interface MealWeights { rating: number; season: number; activity: number }
export const DEFAULT_WEIGHTS: MealWeights = { rating: 0.45, season: 0.3, activity: 0.25 };

/** 0-1: how well a recipe suits this month (all-year dishes sit in the middle). */
export function seasonScore(r: DiscoverRecipe, month: number): number {
  const s = r.season ?? [];
  if (s.length === 0) return 0.5;
  if (s.includes(month)) return 1;
  const near = s.some((m) => Math.min(Math.abs(m - month), 12 - Math.abs(m - month)) === 1);
  return near ? 0.35 : 0;
}

/** 0-1 quality: Bayesian-damped rating, so one 5-star review does not beat forty 4.8s. */
export function qualityScore(r: Recipe): number {
  const count = r.rating_count ?? 0;
  const avg = r.rating_avg ?? 0;
  const prior = 4.2;
  const k = 5;
  const damped = (avg * count + prior * k) / (count + k);
  return Math.max(0, Math.min(1, (damped - 3) / 2));
}

/** 0-1 community activity: saves and recreations, log-scaled. */
export function activityScore(r: Recipe): number {
  const n = (r.save_count ?? 0) + 2 * (r.made_count ?? 0);
  return Math.min(1, Math.log10(1 + n) / 2);
}

/** True when a recipe has a photo; Meal of the Day is a photograph first. */
const hasPhoto = (r: Recipe) => !!r.image_url;

/**
 * Pick one recipe for a day and a slot. A staff pick for that day wins.
 * Otherwise the top third by weighted score is the pool, and the day's hash
 * chooses within it, so the choice rotates daily but always from good,
 * in-season dishes, and never repeats yesterday's pick when there is a choice.
 */
export function pickForDay(
  recipes: DiscoverRecipe[],
  date: Date,
  slot: string,
  opts: { features?: Feature[]; weights?: MealWeights; course?: Course | Course[] } = {},
): DiscoverRecipe | null {
  const key = dayKey(date);
  const staff = opts.features?.find((f) => f.slot === slot && f.for_date === key && f.recipe_id);
  if (staff) {
    const hit = recipes.find((r) => r.id === staff.recipe_id);
    if (hit) return hit;
  }

  const courses = opts.course ? (Array.isArray(opts.course) ? opts.course : [opts.course]) : null;
  const month = date.getMonth() + 1;
  const eligible = recipes.filter((r) => hasPhoto(r) && r.status !== "hidden" && r.status !== "removed"
    && (!courses || (r.course && courses.includes(r.course))));
  // Strawberry shortcake does not headline in December while anything else fits.
  const inSeason = eligible.filter((r) => seasonScore(r, month) > 0);
  const pool = inSeason.length >= 2 ? inSeason : eligible;
  if (pool.length === 0) return null;

  const w = opts.weights ?? DEFAULT_WEIGHTS;
  const scored = pool
    .map((r) => ({ r, s: w.rating * qualityScore(r) + w.season * seasonScore(r, month) + w.activity * activityScore(r) }))
    .sort((a, b) => b.s - a.s || a.r.id.localeCompare(b.r.id));
  const top = scored.slice(0, Math.max(3, Math.ceil(scored.length / 3)));

  const pickIndex = (d: Date) => hash(`${dayKey(d)}:${slot}`) % top.length;
  let i = pickIndex(date);
  const yesterday = new Date(date);
  yesterday.setDate(date.getDate() - 1);
  if (top.length > 1 && i === pickIndex(yesterday)) i = (i + 1) % top.length;
  return top[i].r;
}

export interface DailyPicks {
  meal: DiscoverRecipe | null;
  breakfast: DiscoverRecipe | null;
  lunch: DiscoverRecipe | null;
  dinner: DiscoverRecipe | null;
  dessert: DiscoverRecipe | null;
}

export function dailyPicks(recipes: DiscoverRecipe[], date: Date, features: Feature[] = [], weights?: MealWeights): DailyPicks {
  const meal = pickForDay(recipes, date, "meal_of_day", { features, weights, course: ["dinner", "main", "lunch"] });
  // The daily four never repeat the hero.
  const rest = recipes.filter((r) => r.id !== meal?.id);
  return {
    meal,
    breakfast: pickForDay(rest, date, "breakfast", { features, weights, course: "breakfast" }),
    lunch: pickForDay(rest, date, "lunch", { features, weights, course: ["lunch", "side", "appetizer"] }),
    dinner: pickForDay(rest, date, "dinner", { features, weights, course: ["dinner", "main"] }),
    dessert: pickForDay(rest, date, "dessert", { features, weights, course: ["dessert", "drink"] }),
  };
}

/* ── Holidays and occasions ────────────────────────────────────── */

export interface OccasionDef {
  slug: OccasionSlug;
  name: string;
  blurb: string;
  /** Returns the occasion's date in a given year, or null for occasions with no date. */
  dateIn: ((year: number) => Date) | null;
  accent: string;
}

/** The nth weekday (0 = Sunday) of a month; n = -1 is the last one. */
function nthWeekday(year: number, month: number, weekday: number, n: number): Date {
  if (n > 0) {
    const first = new Date(year, month - 1, 1);
    const offset = (weekday - first.getDay() + 7) % 7;
    return new Date(year, month - 1, 1 + offset + 7 * (n - 1));
  }
  const last = new Date(year, month, 0);
  const offset = (last.getDay() - weekday + 7) % 7;
  return new Date(year, month - 1, last.getDate() - offset);
}

/** Western Easter Sunday (Anonymous Gregorian algorithm). */
export function easter(year: number): Date {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(year, month - 1, day);
}

const fixed = (month: number, day: number) => (y: number) => new Date(y, month - 1, day);

export const OCCASIONS: OccasionDef[] = [
  { slug: "thanksgiving", name: "Thanksgiving", blurb: "The turkey, the sides everyone fights over, and pie.", dateIn: (y) => nthWeekday(y, 11, 4, 4), accent: "#9a4a1c" },
  { slug: "christmas", name: "Christmas", blurb: "Roasts, sides, cookies for the tin and a punch for the crowd.", dateIn: fixed(12, 25), accent: "#7a1f1b" },
  { slug: "new-years", name: "New Year's Eve", blurb: "Bites, a big main and something sparkling at midnight.", dateIn: fixed(12, 31), accent: "#2d2a4a" },
  { slug: "super-bowl", name: "Super Bowl", blurb: "Dips, wings and burgers built for the couch.", dateIn: (y) => nthWeekday(y, 2, 0, 2), accent: "#1f4a2e" },
  { slug: "valentines", name: "Valentine's Day", blurb: "Dinner for two that feels like a night out.", dateIn: fixed(2, 14), accent: "#8a1c3a" },
  { slug: "easter", name: "Easter", blurb: "Spring lunch, a glazed centrepiece and something sweet.", dateIn: easter, accent: "#5d6b2a" },
  { slug: "mothers-day", name: "Mother's Day", blurb: "Brunch in bed and a cake she didn't have to make.", dateIn: (y) => nthWeekday(y, 5, 0, 2), accent: "#a0466a" },
  { slug: "fathers-day", name: "Father's Day", blurb: "Steaks, burgers and a big breakfast.", dateIn: (y) => nthWeekday(y, 6, 0, 3), accent: "#3d4a5a" },
  { slug: "fourth-of-july", name: "Fourth of July", blurb: "Grill food, cold sides and red-white-and-blue desserts.", dateIn: fixed(7, 4), accent: "#1d3a6b" },
  { slug: "halloween", name: "Halloween", blurb: "Pumpkin everything and party food for small hands.", dateIn: fixed(10, 31), accent: "#b5541a" },
  { slug: "summer-cookout", name: "Summer cookouts", blurb: "Burgers, salads and desserts that travel.", dateIn: (y) => nthWeekday(y, 5, 1, -1), accent: "#c2741d" },
  { slug: "birthday", name: "Birthdays", blurb: "Party mains, crowd snacks and the cake.", dateIn: null, accent: "#a03c5c" },
  { slug: "graduation", name: "Graduation parties", blurb: "Big-batch food for a backyard full of people.", dateIn: (y) => new Date(y, 4, 30), accent: "#2f4f6b" },
  { slug: "family-gathering", name: "Family gatherings", blurb: "Dishes that feed a table and please every age.", dateIn: null, accent: "#6b4a2a" },
];

export interface UpcomingOccasion extends OccasionDef {
  date: Date | null;
  daysAway: number | null;
}

/** Whole days from `from` (at its midnight) to `to` (at its midnight). */
export function daysBetween(from: Date, to: Date): number {
  const a = Date.UTC(from.getFullYear(), from.getMonth(), from.getDate());
  const b = Date.UTC(to.getFullYear(), to.getMonth(), to.getDate());
  return Math.round((b - a) / 86_400_000);
}

/** The next date of each occasion from `today` (today itself counts), soonest first; undated ones last. */
export function upcomingOccasions(today: Date): UpcomingOccasion[] {
  const year = today.getFullYear();
  const dated: UpcomingOccasion[] = [];
  const undated: UpcomingOccasion[] = [];
  for (const o of OCCASIONS) {
    if (!o.dateIn) {
      undated.push({ ...o, date: null, daysAway: null });
      continue;
    }
    let date = o.dateIn(year);
    if (daysBetween(today, date) < 0) date = o.dateIn(year + 1);
    dated.push({ ...o, date, daysAway: daysBetween(today, date) });
  }
  dated.sort((a, b) => (a.daysAway ?? 0) - (b.daysAway ?? 0));
  return [...dated, ...undated];
}

export const occasionBySlug = (slug: string) => OCCASIONS.find((o) => o.slug === slug) ?? null;

/* ── Collections ───────────────────────────────────────────────── */

export interface CollectionDef { id: string; name: string; blurb: string; test: (r: DiscoverRecipe) => boolean }

const totalTime = (r: Recipe) => (r.prep_time ?? 0) + (r.cook_time ?? 0);
const inCollection = (r: DiscoverRecipe, id: string) => (r.collections ?? []).includes(id) || (r.tags ?? []).includes(id);

export const COLLECTIONS: CollectionDef[] = [
  { id: "quick", name: "Quick & easy", blurb: "On the table in 30 minutes", test: (r) => inCollection(r, "quick") || (totalTime(r) > 0 && totalTime(r) <= 30) },
  { id: "budget", name: "Budget-friendly", blurb: "Pantry staples, big flavour", test: (r) => inCollection(r, "budget") },
  { id: "healthy", name: "Healthy", blurb: "Light, bright and filling", test: (r) => inCollection(r, "healthy") },
  { id: "high-protein", name: "High-protein", blurb: "30 g or more a serving", test: (r) => inCollection(r, "high-protein") || (r.nutrition?.protein_g ?? 0) >= 30 },
  { id: "comfort", name: "Comfort food", blurb: "The ones you crave", test: (r) => inCollection(r, "comfort") },
  { id: "family", name: "Family favourites", blurb: "Every age clears the plate", test: (r) => inCollection(r, "family") },
  { id: "copycat", name: "Restaurant copycats", blurb: "Better than takeout", test: (r) => inCollection(r, "copycat") },
];

/* ── Search and filters ────────────────────────────────────────── */

export interface RecipeFilters {
  text?: string;
  /** Ingredients the cook has: recipes using more of them rank first. */
  ingredients?: string[];
  cuisine?: string | null;
  course?: Course | null;
  maxMinutes?: number | null;
  difficulty?: Difficulty | null;
  diets?: string[];
  method?: string | null;
  collection?: string | null;
  occasion?: OccasionSlug | null;
}

export const isFiltering = (f: RecipeFilters) =>
  !!(f.text?.trim() || f.ingredients?.length || f.cuisine || f.course || f.maxMinutes || f.difficulty
    || f.diets?.length || f.method || f.collection || f.occasion);

const norm = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").trim();

/**
 * Split a search like "chicken and rice" or "chicken, rice" into ingredient
 * words when every word is an ingredient some recipe uses; otherwise it is a
 * plain text search.
 */
export function parseQuery(text: string, knownIngredients: Set<string>): { text: string; ingredients: string[] } {
  const parts = norm(text).split(/\s*(?:,|\band\b|\bwith\b|\+|&)\s*/).map((p) => p.trim()).filter(Boolean);
  if (parts.length >= 2 && parts.every((p) => knownIngredients.has(ingredientKey(p)) || [...knownIngredients].some((k) => k.endsWith(` ${ingredientKey(p)}`) || k.startsWith(`${ingredientKey(p)} `)))) {
    return { text: "", ingredients: parts };
  }
  return { text: norm(text), ingredients: [] };
}

export function ingredientKeysOf(recipes: Recipe[]): Set<string> {
  const keys = new Set<string>();
  for (const r of recipes) for (const i of r.ingredients ?? []) keys.add(ingredientKey(i.name));
  return keys;
}

/** How many of the wanted ingredients a recipe uses (a word match on its ingredient names). */
export function ingredientMatches(r: Recipe, wanted: string[]): number {
  const names = (r.ingredients ?? []).map((i) => ingredientKey(i.name));
  return wanted.filter((w) => {
    const k = ingredientKey(w);
    return names.some((n) => n === k || n.split(" ").includes(k) || n.includes(k));
  }).length;
}

export function filterRecipes<T extends DiscoverRecipe>(recipes: T[], f: RecipeFilters): T[] {
  const text = f.text ? norm(f.text) : "";
  const wanted = f.ingredients ?? [];
  const col = f.collection ? COLLECTIONS.find((c) => c.id === f.collection) : null;

  const out = recipes.filter((r) => {
    if (r.status === "hidden" || r.status === "removed") return false;
    if (f.cuisine && norm(r.cuisine ?? "") !== norm(f.cuisine)) return false;
    if (f.course && r.course !== f.course && !(r.tags ?? []).includes(f.course)) return false;
    if (f.maxMinutes && (totalTime(r) === 0 || totalTime(r) > f.maxMinutes)) return false;
    if (f.difficulty && r.difficulty !== f.difficulty) return false;
    if (f.diets?.length && !f.diets.every((d) => (r.diets ?? []).includes(d) || (r.tags ?? []).includes(d))) return false;
    if (f.method && !(r.methods ?? []).includes(f.method)) return false;
    if (col && !col.test(r)) return false;
    if (f.occasion && !(r.occasions ?? []).includes(f.occasion) && !(r.tags ?? []).includes(f.occasion)) return false;
    if (wanted.length && ingredientMatches(r, wanted) === 0) return false;
    if (text) {
      const hay = norm([
        r.title, r.description ?? "", r.cuisine ?? "", r.course ?? "",
        ...(r.tags ?? []), ...(r.diets ?? []), ...(r.methods ?? []),
        ...(r.ingredients ?? []).map((i) => i.name),
      ].join(" "));
      if (!text.split(/\s+/).every((w) => hay.includes(w))) return false;
    }
    return true;
  });

  if (wanted.length) {
    // Most of what you have first, then fewest extra ingredients to buy.
    return out.sort((a, b) => ingredientMatches(b, wanted) - ingredientMatches(a, wanted)
      || (a.ingredients?.length ?? 0) - (b.ingredients?.length ?? 0));
  }
  if (text) {
    return out.sort((a, b) => Number(norm(b.title).includes(text)) - Number(norm(a.title).includes(text)));
  }
  return out;
}

/* ── Rails ─────────────────────────────────────────────────────── */

/** Cuisines ordered by how many recipes they have. */
export function popularCuisines(recipes: Recipe[], limit = 10): { name: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const r of recipes) if (r.cuisine) counts.set(r.cuisine, (counts.get(r.cuisine) ?? 0) + 1);
  return [...counts].map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)).slice(0, limit);
}

/** Recipes with real community activity, busiest first. Empty when nobody has saved or made anything yet. */
export function trending(recipes: Recipe[], limit = 12): Recipe[] {
  return recipes.filter((r) => activityScore(r) > 0)
    .sort((a, b) => activityScore(b) - activityScore(a) || qualityScore(b) - qualityScore(a)).slice(0, limit);
}

export function newest<T extends Recipe>(recipes: T[], limit = 12): T[] {
  return [...recipes].sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, limit);
}

export const COURSES: { id: Course; label: string }[] = [
  { id: "breakfast", label: "Breakfast" }, { id: "lunch", label: "Lunch" }, { id: "dinner", label: "Dinner" },
  { id: "appetizer", label: "Appetizers" }, { id: "side", label: "Sides" }, { id: "dessert", label: "Desserts" },
  { id: "snack", label: "Snacks" }, { id: "drink", label: "Drinks" },
];

export const DIETS = ["vegetarian", "vegan", "gluten-free", "dairy-free"];
export const METHODS = ["oven", "stovetop", "skillet", "cast-iron", "griddle", "stir-fry", "braise", "broiler", "no-cook", "no-bake", "one-pan", "one-pot"];
export const TIME_LIMITS = [15, 30, 45, 60];
