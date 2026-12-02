// The house recipe library — Cook Connect Kitchen's own recipes.
//
// Discovery needs real dishes on day one, before the community has published
// anything, and it needs them in the in-browser demo too. So the house
// recipes ship with the app as data rather than as database rows: every one is
// a complete, cookable recipe (real amounts, real steps), labelled as a house
// recipe wherever it shows. Photos are drawn locally on WanGP (Flux 2 Klein)
// and live in public/cook-connect/house/<slug>.webp.
//
// Nothing here pretends to be community activity: house recipes carry no
// ratings, saves or "made this" counts. Those only ever come from real rows.

import type { Course, Difficulty, Ingredient, Recipe, Step } from "../types";

export const HOUSE_AUTHOR_ID = "house-kitchen";
export const HOUSE_COOKBOOK_ID = "house";
export const HOUSE_AUTHOR_NAME = "Cook Connect Kitchen";
export const HOUSE_PREFIX = "house:";

export const isHouseId = (id: string | null | undefined): boolean => !!id && id.startsWith(HOUSE_PREFIX);

/** Occasions a recipe belongs to; matches `OCCASIONS` slugs in ../discover. */
export type OccasionSlug =
  | "thanksgiving" | "christmas" | "new-years" | "super-bowl" | "valentines" | "easter"
  | "mothers-day" | "fathers-day" | "fourth-of-july" | "halloween" | "summer-cookout"
  | "birthday" | "graduation" | "family-gathering";

export interface HouseRecipe extends Recipe {
  slug: string;
  occasions: OccasionSlug[];
  /** Months (1-12) the dish is at its best, for Meal of the Day's seasonal weight. Empty = all year. */
  season: number[];
}

type Ing = [amount: string, unit: string, name: string];

const ing = (rows: Ing[]): Ingredient[] => rows.map(([amount, unit, name]) => ({ amount, unit, name }));
const steps = (rows: string[]): Step[] => rows.map((text, i) => ({ step: i + 1, text }));

interface Def {
  slug: string;
  title: string;
  description: string;
  course: Course;
  cuisine: string;
  difficulty: Difficulty;
  prep: number;
  cook: number;
  servings: number;
  ingredients: Ing[];
  steps: string[];
  diets?: string[];
  methods?: string[];
  collections?: string[];
  equipment?: string[];
  substitutions?: { ingredient: string; swap: string; note?: string }[];
  notes?: string;
  nutrition?: Recipe["nutrition"];
  occasions?: OccasionSlug[];
  season?: number[];
  tags?: string[];
  /** Days after the library's launch date, so "New" has a real order. */
  added: number;
}

const LAUNCH = Date.UTC(2026, 10, 1); // 1 Nov 2026

function build(d: Def): HouseRecipe {
  const created = new Date(LAUNCH + d.added * 86_400_000).toISOString();
  return {
    id: `${HOUSE_PREFIX}${d.slug}`,
    slug: d.slug,
    cookbook_id: HOUSE_COOKBOOK_ID,
    author_id: HOUSE_AUTHOR_ID,
    title: d.title,
    description: d.description,
    ingredients: ing(d.ingredients),
    instructions: steps(d.steps),
    tags: d.tags ?? [d.course, d.cuisine.toLowerCase()],
    image_url: `/cook-connect/house/${d.slug}.webp`,
    prep_time: d.prep,
    cook_time: d.cook,
    servings: d.servings,
    position: 0,
    created_at: created,
    updated_at: created,
    cuisine: d.cuisine,
    course: d.course,
    difficulty: d.difficulty,
    methods: d.methods ?? [],
    diets: d.diets ?? [],
    collections: d.collections ?? [],
    nutrition: d.nutrition ?? null,
    equipment: d.equipment ?? [],
    substitutions: d.substitutions ?? [],
    notes: d.notes ?? null,
    video_url: null,
    source_url: null,
    status: "published",
    is_house: true,
    rating_avg: 0,
    rating_count: 0,
    made_count: 0,
    save_count: 0,
    occasions: d.occasions ?? [],
    season: d.season ?? [],
  };
}

const DEFS: Def[] = [
  {
    slug: "garlic-parmesan-chicken", added: 30,
    title: "Garlic Parmesan Chicken",
    description: "Crisp-edged chicken thighs in a garlicky parmesan butter, finished under the broiler. A weeknight dinner that tastes like Sunday.",
    course: "dinner", cuisine: "American", difficulty: "easy", prep: 10, cook: 25, servings: 4,
    methods: ["oven", "skillet"], collections: ["comfort", "family", "high-protein", "copycat"],
    equipment: ["Oven-safe skillet", "Small bowl"],
    ingredients: [
      ["6", "", "boneless skinless chicken thighs"], ["1", "tsp", "kosher salt"], ["1/2", "tsp", "black pepper"],
      ["1", "tbsp", "olive oil"], ["4", "tbsp", "butter"], ["5", "cloves", "garlic, minced"],
      ["3/4", "cup", "parmesan, finely grated"], ["1/3", "cup", "panko breadcrumbs"],
      ["1/2", "tsp", "smoked paprika"], ["1", "", "lemon"], ["2", "tbsp", "parsley, chopped"],
    ],
    steps: [
      "Heat the oven to 425°F (220°C) with a rack in the upper third. Pat the chicken dry and season both sides with the salt and pepper.",
      "Heat the oil in an oven-safe skillet over medium-high. Sear the chicken smooth side down until deep golden, about 5 minutes, then turn it.",
      "Melt the butter with the garlic in a small pan for 1 minute, until fragrant but not brown. Stir in the parmesan, panko and paprika.",
      "Spoon the parmesan mixture over each thigh and press it on. Roast for 15 minutes, until the chicken reaches 175°F (80°C).",
      "Switch to the broiler for 2 to 3 minutes, watching closely, until the crust is bubbling and browned at the edges.",
      "Squeeze half the lemon over the pan, scatter the parsley and serve with the rest of the lemon in wedges.",
    ],
    substitutions: [
      { ingredient: "Chicken thighs", swap: "Chicken breasts, halved horizontally", note: "Roast 12 minutes; breasts dry out faster." },
      { ingredient: "Panko", swap: "Crushed pork rinds", note: "Keeps it low-carb and gluten-free." },
    ],
    nutrition: { calories: 410, protein_g: 38, carbs_g: 8, fat_g: 25, basis: "per serving" },
    notes: "The broiler step is what makes the crust — stay by the oven, it turns from golden to burnt in under a minute.",
  },
  {
    slug: "homemade-alfredo", added: 29,
    title: "Homemade Alfredo",
    description: "Silky fettuccine in a sauce of butter, cream and real parmesan — ready in the time it takes the pasta to cook.",
    course: "dinner", cuisine: "Italian", difficulty: "easy", prep: 5, cook: 20, servings: 4,
    diets: ["vegetarian"], methods: ["stovetop"], collections: ["comfort", "family", "budget", "quick", "copycat"],
    equipment: ["Large pot", "Wide skillet", "Microplane or fine grater"],
    ingredients: [
      ["1", "lb", "fettuccine"], ["2", "tbsp", "kosher salt"], ["4", "tbsp", "butter"], ["3", "cloves", "garlic, minced"],
      ["1 1/2", "cups", "heavy cream"], ["1/2", "cup", "whole milk"], ["1 1/2", "cups", "parmesan, finely grated"],
      ["1/4", "tsp", "nutmeg"], ["1/2", "tsp", "black pepper"], ["2", "tbsp", "parsley, chopped"],
    ],
    steps: [
      "Bring a large pot of water to a boil with the salt. Cook the fettuccine 1 minute short of the packet time and save 1 cup of the pasta water.",
      "Meanwhile, melt the butter in a wide skillet over medium. Add the garlic and cook for 1 minute without letting it brown.",
      "Pour in the cream and milk and simmer gently for 4 minutes, until it coats a spoon.",
      "Lower the heat and stir in the parmesan a handful at a time, letting each melt before adding more. Season with the nutmeg and pepper.",
      "Toss the drained pasta in the sauce, loosening with splashes of pasta water until glossy. Finish with parsley and serve at once.",
    ],
    substitutions: [
      { ingredient: "Heavy cream", swap: "Half-and-half plus 1 tbsp cornstarch", note: "Lighter; whisk the cornstarch in cold before heating." },
    ],
    nutrition: { calories: 780, protein_g: 26, carbs_g: 86, fat_g: 38, basis: "per serving" },
    notes: "Grate the parmesan yourself. Pre-grated cheese has anti-caking powder that turns the sauce grainy.",
  },
  {
    slug: "brown-butter-chocolate-chip-cookies", added: 28,
    title: "Brown Butter Chocolate Chip Cookies",
    description: "Toffee-deep brown butter, chopped dark chocolate and a pinch of flaky salt. Crisp edges, soft middles.",
    course: "dessert", cuisine: "American", difficulty: "medium", prep: 25, cook: 12, servings: 18,
    diets: ["vegetarian"], methods: ["oven", "baking"], collections: ["family"],
    occasions: ["christmas", "birthday", "family-gathering"],
    equipment: ["Light-coloured saucepan", "Stand or hand mixer", "2 baking sheets", "Parchment paper"],
    ingredients: [
      ["1", "cup", "unsalted butter"], ["1", "cup", "brown sugar, packed"], ["1/2", "cup", "granulated sugar"],
      ["2", "", "large eggs"], ["2", "tsp", "vanilla extract"], ["2 1/4", "cups", "all-purpose flour"],
      ["1", "tsp", "baking soda"], ["1", "tsp", "kosher salt"], ["10", "oz", "dark chocolate, chopped"],
      ["1", "tsp", "flaky sea salt"],
    ],
    steps: [
      "Melt the butter in a light-coloured saucepan over medium, swirling, until it foams and smells nutty with brown flecks, about 6 minutes. Pour into a bowl and cool for 15 minutes.",
      "Beat the brown butter with both sugars for 2 minutes. Beat in the eggs and vanilla until glossy.",
      "Whisk the flour, baking soda and salt, then fold into the butter mixture with the chocolate until just combined.",
      "Chill the dough for at least 30 minutes. Heat the oven to 350°F (175°C) and line two sheets with parchment.",
      "Scoop 2-tablespoon balls 3 inches apart. Bake 10 to 12 minutes, until the edges are golden and the middles look slightly underdone.",
      "Sprinkle with flaky salt straight out of the oven and cool on the sheet for 5 minutes before moving.",
    ],
    notes: "Chilling overnight gives a deeper caramel flavour and thicker cookies.",
    season: [11, 12, 1],
  },
  {
    slug: "shakshuka", added: 27,
    title: "Shakshuka with Feta",
    description: "Eggs poached in a smoky, cumin-spiced tomato and pepper sauce, finished with salty feta and herbs.",
    course: "breakfast", cuisine: "Middle Eastern", difficulty: "easy", prep: 10, cook: 20, servings: 4,
    diets: ["vegetarian", "gluten-free"], methods: ["stovetop", "one-pan"], collections: ["healthy", "budget", "quick"],
    equipment: ["12-inch skillet with a lid"],
    ingredients: [
      ["2", "tbsp", "olive oil"], ["1", "", "onion, diced"], ["1", "", "red bell pepper, diced"], ["3", "cloves", "garlic, minced"],
      ["1", "tsp", "ground cumin"], ["1", "tsp", "smoked paprika"], ["1/4", "tsp", "chili flakes"],
      ["28", "oz", "crushed tomatoes"], ["1/2", "tsp", "kosher salt"], ["6", "", "large eggs"],
      ["1/2", "cup", "feta, crumbled"], ["2", "tbsp", "cilantro, chopped"],
    ],
    steps: [
      "Warm the oil in a skillet over medium. Cook the onion and pepper until soft, about 8 minutes.",
      "Add the garlic, cumin, paprika and chili flakes and stir for 1 minute.",
      "Pour in the tomatoes and salt and simmer for 8 minutes, until thick enough to hold a well.",
      "Make six wells with a spoon and crack an egg into each. Cover and cook on low for 5 to 7 minutes, until the whites are set and the yolks still soft.",
      "Scatter with feta and cilantro and serve from the pan with warm bread.",
    ],
    nutrition: { calories: 260, protein_g: 14, carbs_g: 16, fat_g: 16, basis: "per serving" },
  },
  {
    slug: "buttermilk-pancakes", added: 26,
    title: "Buttermilk Pancakes",
    description: "Tall, tender diner-style pancakes with a golden crust. The batter comes together in one bowl.",
    course: "breakfast", cuisine: "American", difficulty: "easy", prep: 10, cook: 15, servings: 4,
    diets: ["vegetarian"], methods: ["griddle"], collections: ["family", "budget", "quick", "copycat"],
    occasions: ["mothers-day", "fathers-day", "birthday"],
    equipment: ["Griddle or large nonstick pan", "Whisk"],
    ingredients: [
      ["2", "cups", "all-purpose flour"], ["2", "tbsp", "sugar"], ["1 1/2", "tsp", "baking powder"],
      ["1/2", "tsp", "baking soda"], ["1/2", "tsp", "kosher salt"], ["2", "cups", "buttermilk"],
      ["2", "", "large eggs"], ["3", "tbsp", "butter, melted"], ["1", "tsp", "vanilla extract"],
      ["1/2", "cup", "maple syrup"], ["1", "cup", "mixed berries"],
    ],
    steps: [
      "Whisk the flour, sugar, baking powder, baking soda and salt in a large bowl.",
      "Whisk the buttermilk, eggs, melted butter and vanilla together, pour into the dry ingredients and stir until just combined. Lumps are good. Rest 5 minutes.",
      "Heat a griddle over medium and brush with butter. Pour 1/3 cup of batter per pancake.",
      "Flip when bubbles cover the surface and the edges look set, about 2 minutes, then cook 1 minute more.",
      "Serve stacked with butter, maple syrup and berries.",
    ],
    substitutions: [
      { ingredient: "Buttermilk", swap: "2 cups milk + 2 tbsp lemon juice, rested 5 minutes" },
    ],
  },
  {
    slug: "lemon-herb-grain-bowl", added: 25,
    title: "Lemon Herb Grain Bowl",
    description: "Quinoa, crisp vegetables and chickpeas under a bright lemon-herb dressing. Packs well for lunch.",
    course: "lunch", cuisine: "Mediterranean", difficulty: "easy", prep: 15, cook: 15, servings: 4,
    diets: ["vegetarian", "gluten-free"], methods: ["stovetop", "no-cook"], collections: ["healthy", "quick", "budget"],
    equipment: ["Saucepan", "Jar for shaking dressing"],
    ingredients: [
      ["1", "cup", "quinoa"], ["2", "cups", "water"], ["15", "oz", "chickpeas, drained"], ["1", "", "cucumber, diced"],
      ["1", "pint", "cherry tomatoes, halved"], ["1", "", "avocado, sliced"], ["1/2", "cup", "feta, crumbled"],
      ["1/4", "cup", "olive oil"], ["1", "", "lemon"], ["1", "clove", "garlic, grated"],
      ["1/4", "cup", "parsley, chopped"], ["2", "tbsp", "dill, chopped"], ["1/2", "tsp", "kosher salt"],
    ],
    steps: [
      "Rinse the quinoa, then simmer it in the water, covered, for 15 minutes. Rest off the heat for 5 minutes and fluff.",
      "Shake the olive oil, the lemon's zest and juice, garlic, half the herbs and the salt in a jar.",
      "Divide the quinoa between bowls and top with chickpeas, cucumber, tomatoes, avocado and feta.",
      "Spoon over the dressing and finish with the rest of the herbs.",
    ],
    nutrition: { calories: 470, protein_g: 16, carbs_g: 49, fat_g: 25, fiber_g: 12, basis: "per serving" },
  },
  {
    slug: "miso-glazed-salmon", added: 24,
    title: "Miso-Glazed Salmon",
    description: "Sweet-salty white miso glaze caramelised under the broiler, with sesame bok choy and rice.",
    course: "dinner", cuisine: "Japanese", difficulty: "easy", prep: 10, cook: 12, servings: 4,
    diets: ["dairy-free"], methods: ["broiler", "oven"], collections: ["healthy", "quick", "high-protein"],
    equipment: ["Foil-lined sheet pan"],
    ingredients: [
      ["4", "", "salmon fillets (6 oz each)"], ["3", "tbsp", "white miso"], ["2", "tbsp", "mirin"],
      ["1", "tbsp", "soy sauce"], ["1", "tbsp", "honey"], ["1", "tsp", "ginger, grated"],
      ["4", "heads", "baby bok choy, halved"], ["1", "tbsp", "sesame oil"], ["1", "tbsp", "sesame seeds"],
      ["2", "", "scallions, sliced"], ["2", "cups", "cooked rice"],
    ],
    steps: [
      "Heat the broiler with a rack 6 inches below it. Whisk the miso, mirin, soy sauce, honey and ginger.",
      "Lay the salmon skin side down on a foil-lined sheet pan, toss the bok choy with the sesame oil around it, and brush the glaze thickly over the salmon.",
      "Broil for 7 to 9 minutes, until the glaze is deeply caramelised and the salmon flakes at the thickest point.",
      "Sprinkle with sesame seeds and scallions and serve over rice with the bok choy.",
    ],
    nutrition: { calories: 450, protein_g: 37, carbs_g: 33, fat_g: 18, basis: "per serving" },
  },
  {
    slug: "birria-tacos", added: 23,
    title: "Birria Tacos",
    description: "Chile-braised beef, tortillas crisped in the braising fat and a cup of rich consommé for dipping.",
    course: "dinner", cuisine: "Mexican", difficulty: "hard", prep: 30, cook: 180, servings: 6,
    diets: ["dairy-free"], methods: ["braise", "dutch-oven", "griddle"], collections: ["comfort", "copycat"],
    occasions: ["super-bowl", "family-gathering", "birthday"],
    equipment: ["Dutch oven", "Blender", "Griddle"],
    ingredients: [
      ["3", "lb", "beef chuck, in 3-inch pieces"], ["2", "tsp", "kosher salt"], ["6", "", "guajillo chiles, seeded"],
      ["3", "", "ancho chiles, seeded"], ["2", "", "chiles de árbol"], ["1", "", "onion, quartered"],
      ["6", "cloves", "garlic"], ["2", "", "roma tomatoes"], ["1", "tsp", "ground cumin"], ["1", "tsp", "dried oregano"],
      ["2", "", "bay leaves"], ["1", "", "cinnamon stick"], ["2", "tbsp", "apple cider vinegar"], ["4", "cups", "beef broth"],
      ["18", "", "corn tortillas"], ["2", "cups", "Oaxaca cheese, shredded"], ["1/2", "cup", "white onion, diced"],
      ["1/2", "cup", "cilantro, chopped"], ["3", "", "limes"],
    ],
    steps: [
      "Season the beef with the salt. Toast the chiles in a dry pan for 30 seconds a side, then soak them in hot water for 15 minutes.",
      "Blend the chiles with the onion, garlic, tomatoes, cumin, oregano, vinegar and 1 cup of the broth until smooth.",
      "Pour the sauce through a sieve into a Dutch oven. Add the beef, remaining broth, bay leaves and cinnamon. Cover and braise at 325°F (165°C) for 3 hours, until the beef falls apart.",
      "Shred the beef. Skim the red fat off the top of the consommé into a bowl.",
      "Dip each tortilla in the fat, lay it on a hot griddle, top with cheese and beef, fold and cook until crisp on both sides.",
      "Serve with onion, cilantro, lime and cups of hot consommé for dipping.",
    ],
    notes: "Braise a day ahead: the flavour improves and the fat is easier to lift off once chilled.",
    season: [10, 11, 12, 1, 2],
  },
  {
    slug: "smash-burgers", added: 22,
    title: "Smash Burgers",
    description: "Thin patties smashed onto a screaming-hot pan for lacy, crackling edges and melted American cheese.",
    course: "dinner", cuisine: "American", difficulty: "medium", prep: 10, cook: 10, servings: 4,
    methods: ["griddle", "cast-iron"], collections: ["quick", "copycat", "family", "comfort"],
    occasions: ["super-bowl", "fourth-of-july", "summer-cookout", "fathers-day", "graduation"],
    equipment: ["Cast-iron skillet or griddle", "Stiff metal spatula", "Parchment squares"],
    ingredients: [
      ["1 1/2", "lb", "ground beef (80/20)"], ["1", "tsp", "kosher salt"], ["1/2", "tsp", "black pepper"],
      ["8", "slices", "American cheese"], ["4", "", "potato buns"], ["2", "tbsp", "butter"],
      ["1/2", "", "white onion, very thinly sliced"], ["1/2", "cup", "dill pickle chips"],
      ["1/4", "cup", "mayonnaise"], ["2", "tbsp", "ketchup"], ["1", "tbsp", "yellow mustard"],
    ],
    steps: [
      "Divide the beef into eight 3-ounce balls without packing them. Stir the mayonnaise, ketchup and mustard into a sauce.",
      "Butter and toast the buns cut side down in the skillet, then set aside. Turn the heat to high until the pan smokes.",
      "Add two balls, cover each with parchment and smash flat with the spatula in one hard press. Season with salt and pepper.",
      "Cook 90 seconds, until the edges are deeply browned, scrape under each patty, flip, and top with cheese for 30 seconds.",
      "Stack two patties per bun with sauce, onion and pickles.",
    ],
    season: [5, 6, 7, 8, 9],
  },
  {
    slug: "chickpea-coconut-curry", added: 21,
    title: "Chickpea Coconut Curry",
    description: "Pantry chickpeas simmered in a gingery coconut tomato sauce with spinach. Feeds four for very little.",
    course: "dinner", cuisine: "Indian", difficulty: "easy", prep: 10, cook: 25, servings: 4,
    diets: ["vegan", "vegetarian", "gluten-free", "dairy-free"], methods: ["stovetop", "one-pot"],
    collections: ["budget", "healthy", "quick"],
    equipment: ["Large deep skillet or pot"],
    ingredients: [
      ["2", "tbsp", "coconut oil"], ["1", "", "onion, diced"], ["4", "cloves", "garlic, minced"], ["1", "tbsp", "ginger, grated"],
      ["2", "tbsp", "curry powder"], ["1", "tsp", "garam masala"], ["14", "oz", "crushed tomatoes"],
      ["14", "oz", "coconut milk"], ["30", "oz", "chickpeas, drained"], ["5", "oz", "baby spinach"],
      ["1", "tsp", "kosher salt"], ["1", "", "lime"], ["1/4", "cup", "cilantro, chopped"], ["3", "cups", "cooked basmati rice"],
    ],
    steps: [
      "Melt the coconut oil over medium and cook the onion until golden, about 8 minutes.",
      "Stir in the garlic, ginger, curry powder and garam masala for 1 minute, until fragrant.",
      "Add the tomatoes, coconut milk, chickpeas and salt. Simmer for 15 minutes, until thickened.",
      "Stir in the spinach until wilted, then squeeze in the lime.",
      "Serve over basmati rice with cilantro.",
    ],
    nutrition: { calories: 520, protein_g: 15, carbs_g: 62, fat_g: 25, fiber_g: 13, basis: "per serving, with rice" },
  },
  {
    slug: "classic-tiramisu", added: 20,
    title: "Classic Tiramisu",
    description: "Espresso-soaked ladyfingers between clouds of mascarpone cream, finished with bitter cocoa.",
    course: "dessert", cuisine: "Italian", difficulty: "medium", prep: 40, cook: 0, servings: 8,
    diets: ["vegetarian"], methods: ["no-bake"], collections: ["copycat"],
    occasions: ["valentines", "birthday", "new-years", "family-gathering"],
    equipment: ["9x9-inch dish", "Mixer", "Heatproof bowl"],
    ingredients: [
      ["4", "", "egg yolks"], ["1/2", "cup", "sugar"], ["16", "oz", "mascarpone, cold"], ["1", "cup", "heavy cream"],
      ["1 1/2", "cups", "strong espresso, cooled"], ["2", "tbsp", "coffee liqueur"], ["24", "", "ladyfingers"],
      ["2", "tbsp", "cocoa powder"],
    ],
    steps: [
      "Whisk the yolks and sugar over a pan of barely simmering water until pale, thick and 160°F (70°C), about 5 minutes. Cool.",
      "Beat the mascarpone until smooth, then fold in the yolk mixture. Whip the cream to soft peaks and fold it in.",
      "Mix the espresso with the liqueur. Dip each ladyfinger for one second a side and line the dish with half of them.",
      "Spread over half the cream, repeat with the remaining ladyfingers and cream, and smooth the top.",
      "Chill for at least 6 hours, then dust with cocoa just before serving.",
    ],
    substitutions: [{ ingredient: "Coffee liqueur", swap: "Leave it out", note: "Add 1 tbsp sugar to the espresso instead." }],
  },
  {
    slug: "roasted-butternut-soup", added: 19,
    title: "Roasted Butternut Soup",
    description: "Squash roasted until caramelised, blended velvety with sage and a little cream.",
    course: "lunch", cuisine: "American", difficulty: "easy", prep: 15, cook: 45, servings: 6,
    diets: ["vegetarian", "gluten-free"], methods: ["oven", "blender"], collections: ["healthy", "comfort", "budget"],
    occasions: ["thanksgiving", "halloween"],
    equipment: ["Sheet pan", "Large pot", "Blender or stick blender"],
    ingredients: [
      ["1", "", "butternut squash (about 3 lb), peeled and cubed"], ["1", "", "onion, quartered"], ["4", "cloves", "garlic"],
      ["3", "tbsp", "olive oil"], ["1", "tsp", "kosher salt"], ["4", "cups", "vegetable broth"], ["6", "", "sage leaves"],
      ["1/2", "cup", "heavy cream"], ["1/4", "tsp", "nutmeg"], ["1/4", "cup", "pumpkin seeds, toasted"],
    ],
    steps: [
      "Heat the oven to 425°F (220°C). Toss the squash, onion and garlic with the oil and salt and roast for 35 minutes, turning once, until browned.",
      "Move everything to a pot with the broth and sage and simmer for 10 minutes.",
      "Blend until completely smooth, then stir in the cream and nutmeg. Thin with broth if needed.",
      "Serve with a swirl of cream and toasted pumpkin seeds.",
    ],
    substitutions: [{ ingredient: "Heavy cream", swap: "Coconut milk", note: "Makes it vegan with vegetable broth." }],
    season: [9, 10, 11, 12, 1, 2],
  },
  {
    slug: "herb-roasted-turkey-breast", added: 18,
    title: "Herb-Roasted Turkey Breast",
    description: "All the holiday flavour without the whole bird — crisp herb-butter skin and juicy slices in under two hours.",
    course: "dinner", cuisine: "American", difficulty: "medium", prep: 20, cook: 90, servings: 8,
    diets: ["gluten-free"], methods: ["oven", "roast"], collections: ["high-protein", "family"],
    occasions: ["thanksgiving", "christmas", "family-gathering"],
    equipment: ["Roasting pan with rack", "Instant-read thermometer"],
    ingredients: [
      ["1", "", "bone-in turkey breast (6 to 7 lb)"], ["6", "tbsp", "butter, softened"], ["4", "cloves", "garlic, minced"],
      ["1", "tbsp", "rosemary, chopped"], ["1", "tbsp", "thyme leaves"], ["1", "tbsp", "sage, chopped"],
      ["1", "", "lemon"], ["2", "tsp", "kosher salt"], ["1", "tsp", "black pepper"], ["6", "", "shallots, halved"],
      ["1", "cup", "chicken broth"],
    ],
    steps: [
      "Take the turkey out of the fridge an hour ahead. Heat the oven to 425°F (220°C).",
      "Mash the butter with the garlic, herbs, lemon zest, salt and pepper. Loosen the skin and push half the butter underneath, then rub the rest over the top.",
      "Set the breast on a rack in the pan with the shallots and broth around it. Roast 30 minutes.",
      "Lower the heat to 350°F (175°C) and roast 50 to 60 minutes more, until the thickest part reads 160°F (71°C).",
      "Rest for 20 minutes under loose foil, then slice across the grain and spoon the pan juices over.",
    ],
    nutrition: { calories: 390, protein_g: 54, carbs_g: 3, fat_g: 17, basis: "per serving" },
    season: [11, 12],
  },
  {
    slug: "cranberry-brie-bites", added: 17,
    title: "Cranberry Brie Bites",
    description: "Melting brie and tart cranberry in buttery puff pastry cups. Twenty minutes, start to finish.",
    course: "appetizer", cuisine: "American", difficulty: "easy", prep: 10, cook: 15, servings: 24,
    diets: ["vegetarian"], methods: ["oven", "baking"], collections: ["quick"],
    occasions: ["christmas", "thanksgiving", "new-years", "family-gathering"],
    equipment: ["24-cup mini muffin tin"],
    ingredients: [
      ["1", "sheet", "puff pastry, thawed"], ["8", "oz", "brie"], ["1/2", "cup", "cranberry sauce"],
      ["2", "tbsp", "pecans, chopped"], ["1", "tbsp", "rosemary, finely chopped"], ["1", "tbsp", "honey"],
    ],
    steps: [
      "Heat the oven to 375°F (190°C) and grease a mini muffin tin.",
      "Roll the pastry slightly, cut into 24 squares and press each into a cup.",
      "Fill each with a cube of brie and a teaspoon of cranberry sauce, then a few pecans.",
      "Bake 15 minutes, until puffed and golden. Drizzle with honey and sprinkle with rosemary.",
    ],
    season: [11, 12, 1],
  },
  {
    slug: "buffalo-chicken-dip", added: 16,
    title: "Buffalo Chicken Dip",
    description: "Hot, creamy and tangy — shredded chicken in buffalo sauce under a layer of bubbling cheese.",
    course: "appetizer", cuisine: "American", difficulty: "easy", prep: 10, cook: 20, servings: 10,
    diets: ["gluten-free"], methods: ["oven"], collections: ["comfort", "high-protein", "quick"],
    occasions: ["super-bowl", "graduation", "birthday"],
    equipment: ["10-inch cast-iron skillet or baking dish"],
    ingredients: [
      ["3", "cups", "cooked chicken, shredded"], ["8", "oz", "cream cheese, softened"], ["1/2", "cup", "hot sauce"],
      ["1/2", "cup", "ranch dressing"], ["1 1/2", "cups", "cheddar, shredded"], ["2", "", "scallions, sliced"],
      ["1", "bunch", "celery, cut into sticks"], ["1", "bag", "tortilla chips"],
    ],
    steps: [
      "Heat the oven to 350°F (175°C).",
      "Stir the cream cheese, hot sauce and ranch until smooth, then fold in the chicken and 1 cup of the cheddar.",
      "Spread in the skillet, top with the rest of the cheddar and bake 20 minutes, until bubbling.",
      "Scatter the scallions over and serve with celery and chips.",
    ],
    season: [1, 2],
  },
  {
    slug: "garlic-mashed-potatoes", added: 15,
    title: "Garlic Mashed Potatoes",
    description: "Buttery Yukon Golds whipped with roasted garlic and warm cream. The side everyone goes back for.",
    course: "side", cuisine: "American", difficulty: "easy", prep: 15, cook: 25, servings: 8,
    diets: ["vegetarian", "gluten-free"], methods: ["stovetop"], collections: ["comfort", "family", "budget"],
    occasions: ["thanksgiving", "christmas", "easter", "family-gathering"],
    equipment: ["Large pot", "Potato masher or ricer"],
    ingredients: [
      ["3", "lb", "Yukon Gold potatoes, peeled and cubed"], ["1", "tbsp", "kosher salt"], ["8", "cloves", "garlic"],
      ["1", "cup", "heavy cream"], ["6", "tbsp", "butter"], ["1/2", "tsp", "black pepper"], ["2", "tbsp", "chives, chopped"],
    ],
    steps: [
      "Cover the potatoes and garlic with cold water, add the salt and bring to a boil. Simmer 15 minutes, until a knife slides in easily.",
      "Warm the cream and butter together until the butter melts.",
      "Drain well, return to the pot over low heat for 1 minute to steam off moisture, then mash with the garlic.",
      "Fold in the warm cream mixture and pepper. Top with chives and an extra pat of butter.",
    ],
    season: [10, 11, 12, 1, 2, 3, 4],
  },
  {
    slug: "chicken-fried-rice", added: 14,
    title: "Chicken Fried Rice",
    description: "Better than takeout: day-old rice, juicy chicken and egg tossed hot in a wok with soy and sesame.",
    course: "dinner", cuisine: "Chinese", difficulty: "easy", prep: 10, cook: 12, servings: 4,
    diets: ["dairy-free"], methods: ["stir-fry", "wok"], collections: ["quick", "budget", "copycat", "high-protein", "family"],
    equipment: ["Wok or large skillet"],
    ingredients: [
      ["1", "lb", "boneless chicken thighs, diced"], ["2", "tbsp", "soy sauce"], ["1", "tsp", "cornstarch"],
      ["3", "tbsp", "vegetable oil"], ["3", "", "large eggs, beaten"], ["4", "cups", "cooked rice, chilled"],
      ["1", "cup", "frozen peas and carrots"], ["3", "cloves", "garlic, minced"], ["4", "", "scallions, sliced"],
      ["1", "tbsp", "oyster sauce"], ["2", "tsp", "sesame oil"], ["1/4", "tsp", "white pepper"],
    ],
    steps: [
      "Toss the chicken with 1 tablespoon soy sauce and the cornstarch.",
      "Heat 1 tablespoon oil in a wok until smoking. Scramble the eggs softly, then move to a plate.",
      "Add another tablespoon of oil and stir-fry the chicken until browned and cooked through, about 5 minutes. Set aside with the eggs.",
      "Add the last of the oil, the garlic and the white parts of the scallions, then the rice. Press and toss until the grains crackle, about 3 minutes.",
      "Add the peas and carrots, chicken, eggs, remaining soy sauce, oyster sauce, sesame oil and white pepper. Toss 2 minutes and finish with the green scallions.",
    ],
    nutrition: { calories: 520, protein_g: 33, carbs_g: 52, fat_g: 19, basis: "per serving" },
    notes: "Cold rice from the day before is the secret — fresh rice steams and clumps.",
  },
  {
    slug: "strawberry-shortcake", added: 13,
    title: "Strawberry Shortcake",
    description: "Flaky cream biscuits, sweet juicy strawberries and softly whipped cream. Summer on a plate.",
    course: "dessert", cuisine: "American", difficulty: "medium", prep: 25, cook: 18, servings: 8,
    diets: ["vegetarian"], methods: ["oven", "baking"], collections: ["family"],
    occasions: ["fourth-of-july", "mothers-day", "summer-cookout", "easter"],
    equipment: ["Baking sheet", "Pastry cutter or fork", "Mixer"],
    ingredients: [
      ["2", "lb", "strawberries, hulled and sliced"], ["1/3", "cup", "sugar"], ["2", "cups", "all-purpose flour"],
      ["1", "tbsp", "baking powder"], ["1/2", "tsp", "kosher salt"], ["6", "tbsp", "cold butter, cubed"],
      ["1 1/2", "cups", "heavy cream"], ["1", "tsp", "vanilla extract"],
    ],
    steps: [
      "Toss the strawberries with 3 tablespoons of the sugar and leave for 30 minutes to turn juicy.",
      "Heat the oven to 425°F (220°C). Whisk the flour, baking powder, salt and 2 tablespoons sugar, then cut in the butter until pea-sized.",
      "Stir in 3/4 cup of the cream until just combined. Pat out 1 inch thick, cut 8 rounds and bake 15 to 18 minutes, until golden.",
      "Whip the remaining cream with the vanilla and remaining sugar to soft peaks.",
      "Split the biscuits and fill with strawberries, their juices and whipped cream.",
    ],
    season: [5, 6, 7],
  },
  {
    slug: "sparkling-cranberry-punch", added: 12,
    title: "Sparkling Cranberry Punch",
    description: "A ruby, not-too-sweet party punch with orange and rosemary. Alcohol-free, with an easy grown-up option.",
    course: "drink", cuisine: "American", difficulty: "easy", prep: 10, cook: 0, servings: 12,
    diets: ["vegan", "gluten-free", "dairy-free"], methods: ["no-cook"], collections: ["quick", "family"],
    occasions: ["christmas", "new-years", "thanksgiving", "family-gathering", "graduation"],
    equipment: ["Punch bowl or large pitcher"],
    ingredients: [
      ["4", "cups", "cranberry juice, chilled"], ["2", "cups", "orange juice, chilled"], ["1", "liter", "ginger ale, chilled"],
      ["1", "liter", "sparkling water, chilled"], ["1", "cup", "fresh cranberries"], ["1", "", "orange, sliced"],
      ["4", "sprigs", "rosemary"], ["4", "cups", "ice"],
    ],
    steps: [
      "Stir the cranberry and orange juices in a punch bowl.",
      "Just before serving, pour in the ginger ale and sparkling water and stir once.",
      "Add the ice, cranberries, orange slices and rosemary.",
    ],
    substitutions: [{ ingredient: "Sparkling water", swap: "Prosecco", note: "For an adults-only bowl." }],
    season: [11, 12, 1],
  },
  {
    slug: "garlic-butter-steak", added: 11,
    title: "Garlic Butter Steak",
    description: "A ribeye seared hard in cast iron and basted with garlic, thyme and foaming butter. Steakhouse at home.",
    course: "dinner", cuisine: "American", difficulty: "medium", prep: 5, cook: 15, servings: 2,
    diets: ["gluten-free"], methods: ["cast-iron", "skillet"], collections: ["high-protein", "copycat"],
    occasions: ["valentines", "fathers-day", "new-years"],
    equipment: ["Cast-iron skillet", "Instant-read thermometer", "Large spoon"],
    ingredients: [
      ["1", "", "ribeye steak (1 1/2 inches thick, about 20 oz)"], ["1 1/2", "tsp", "kosher salt"],
      ["1", "tsp", "black pepper"], ["1", "tbsp", "vegetable oil"], ["3", "tbsp", "butter"],
      ["4", "cloves", "garlic, smashed"], ["4", "sprigs", "thyme"], ["1", "sprig", "rosemary"],
    ],
    steps: [
      "Season the steak all over with salt and pepper 45 minutes ahead and leave it at room temperature.",
      "Heat the oil in a cast-iron skillet over high until it just smokes. Sear the steak 3 minutes without moving it.",
      "Flip, add the butter, garlic and herbs. Tilt the pan and baste the steak with the foaming butter for 3 to 4 minutes.",
      "Pull the steak at 125°F (52°C) for medium-rare. Rest 8 minutes, then slice against the grain and pour the pan butter over.",
    ],
    nutrition: { calories: 720, protein_g: 52, carbs_g: 2, fat_g: 57, basis: "per serving" },
  },
];

export const HOUSE_RECIPES: HouseRecipe[] = DEFS.map(build);

export function houseRecipe(id: string): HouseRecipe | null {
  return HOUSE_RECIPES.find((r) => r.id === id || r.slug === id) ?? null;
}
