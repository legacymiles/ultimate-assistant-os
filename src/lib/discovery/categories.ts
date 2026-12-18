// ---------------------------------------------------------------------------
// Categories, map modes and the automatic collections — one list, four uses.
//
// The map's quick modes, the filter chips, the classifier's vocabulary and the
// automatic collections are all projections of CATEGORY_META. Keeping them as
// one table is what stops the classic drift where a category exists on the map
// but has no collection to be filed into, so saving it silently does nothing.
//
// Pure: no React, no fetch. Everything here is data plus total functions.
// ---------------------------------------------------------------------------

import type { CategoryId } from "./types";

export interface CategoryMeta {
  id: CategoryId;
  /** What a person calls it. */
  label: string;
  /** The map mode's label, which is sometimes shorter. */
  modeLabel: string;
  /** Shown on the automatic collection. */
  collectionName: string;
  /** Marker hue, degrees. The map derives every marker colour from this. */
  hue: number;
  /** Whether this category appears as a quick mode on the map. */
  mode: boolean;
  /** Whether an adult-only listing may ever be filed here. */
  allowsAdult: boolean;
  /** Words that pull a listing into this category when no model is available. */
  keywords: string[];
}

/**
 * `allowsAdult: false` on family, kids and baby is the whole of the audience
 * rule that survived. It is read by `audienceAllows` below and by every list
 * read in the store, so a nightlife venue cannot reach a child-oriented feed
 * even if a classifier mis-tags it.
 */
export const CATEGORY_META: CategoryMeta[] = [
  {
    id: "restaurant",
    label: "Restaurants & food",
    modeLabel: "Restaurants",
    collectionName: "Restaurants",
    hue: 18,
    mode: true,
    allowsAdult: false,
    keywords: ["restaurant", "cafe", "coffee", "diner", "bakery", "food truck", "brunch", "pizzeria", "taco", "bbq", "deli", "eatery", "bistro"],
  },
  {
    id: "shopping",
    label: "Shopping & retail",
    modeLabel: "Shopping",
    collectionName: "Shopping",
    hue: 286,
    mode: true,
    allowsAdult: false,
    keywords: ["shop", "store", "mall", "outlet", "boutique", "thrift", "flea market", "market", "clearance", "pop-up", "retail"],
  },
  {
    id: "date-night",
    label: "Date nights",
    modeLabel: "Date nights",
    collectionName: "Date Nights",
    hue: 338,
    mode: true,
    allowsAdult: true,
    keywords: ["date night", "romantic", "wine", "couples", "candlelit", "rooftop", "jazz", "cocktail"],
  },
  {
    id: "family",
    label: "Family activities",
    modeLabel: "Family",
    collectionName: "Family Activities",
    hue: 150,
    mode: true,
    allowsAdult: false,
    keywords: ["family", "all ages", "family friendly", "petting zoo", "aquarium", "children's museum"],
  },
  {
    id: "kids",
    label: "Kids & teens",
    modeLabel: "Kids",
    collectionName: "Kids",
    hue: 168,
    mode: true,
    allowsAdult: false,
    keywords: ["kids", "children", "teen", "playground", "trampoline", "arcade", "skate park", "story time"],
  },
  {
    id: "baby",
    label: "Babies & toddlers",
    modeLabel: "Babies",
    collectionName: "Babies & Toddlers",
    hue: 190,
    mode: true,
    allowsAdult: false,
    keywords: ["baby", "toddler", "infant", "stroller", "nursery", "sensory play", "mommy and me"],
  },
  {
    id: "parks",
    label: "Parks & outdoors",
    modeLabel: "Parks",
    collectionName: "Parks & Outdoors",
    hue: 128,
    mode: true,
    allowsAdult: false,
    keywords: ["park", "trail", "hike", "lake", "garden", "nature", "campground", "reserve", "beach", "waterfall"],
  },
  {
    id: "concert",
    label: "Concerts & music",
    modeLabel: "Concerts",
    collectionName: "Concerts",
    hue: 262,
    mode: true,
    allowsAdult: true,
    keywords: ["concert", "live music", "festival", "tour", "band", "dj", "gig", "symphony", "open mic"],
  },
  {
    id: "sports",
    label: "Sporting events",
    modeLabel: "Sports",
    collectionName: "Sporting Events",
    hue: 36,
    mode: true,
    allowsAdult: false,
    keywords: ["game", "match", "tournament", "stadium", "arena", "race", "meet", "league", "playoff"],
  },
  {
    id: "nightlife",
    label: "Nightlife & adult",
    modeLabel: "Nightlife",
    collectionName: "Nightlife",
    hue: 300,
    mode: true,
    allowsAdult: true,
    keywords: ["bar", "club", "nightclub", "brewery", "lounge", "pub", "21+", "18+", "casino", "distillery", "taproom"],
  },
  {
    id: "church",
    label: "Church & community",
    modeLabel: "Church",
    collectionName: "Church & Community",
    hue: 210,
    mode: true,
    allowsAdult: false,
    keywords: ["church", "service", "worship", "parish", "congregation", "bible study", "fellowship", "mosque", "synagogue", "temple"],
  },
  {
    id: "free",
    label: "Free things",
    modeLabel: "Free things",
    collectionName: "Free Things",
    hue: 96,
    mode: true,
    allowsAdult: false,
    keywords: ["free", "no cost", "free admission", "complimentary", "no charge", "donation"],
  },
  {
    id: "deal",
    label: "Deals & discounts",
    modeLabel: "Deals",
    collectionName: "Deals",
    hue: 48,
    mode: true,
    allowsAdult: false,
    keywords: ["deal", "discount", "sale", "coupon", "% off", "bogo", "clearance", "promo", "special offer"],
  },
  {
    id: "gas",
    label: "Gas stations",
    modeLabel: "Gas",
    collectionName: "Gas Stations",
    hue: 62,
    mode: true,
    allowsAdult: false,
    keywords: ["gas", "fuel", "petrol", "diesel", "station", "pump"],
  },
  {
    id: "community",
    label: "Community resources",
    modeLabel: "Community",
    collectionName: "Church & Community",
    hue: 198,
    mode: true,
    allowsAdult: false,
    keywords: ["food pantry", "pantry", "food bank", "giveaway", "toy drive", "free food", "back to school", "clothing drive", "donation drive", "assistance", "charity", "fundraiser", "free clinic", "school supplies"],
  },
  {
    id: "attraction",
    label: "Attractions & hidden gems",
    modeLabel: "Attractions",
    collectionName: "Other Discoveries",
    hue: 256,
    mode: false,
    allowsAdult: false,
    keywords: ["museum", "zoo", "attraction", "landmark", "observatory", "tour", "gallery", "historic", "hidden gem"],
  },
  {
    id: "class",
    label: "Classes & workshops",
    modeLabel: "Classes",
    collectionName: "Other Discoveries",
    hue: 220,
    mode: false,
    allowsAdult: false,
    keywords: ["class", "workshop", "lesson", "course", "seminar", "clinic", "bootcamp", "training"],
  },
  {
    id: "other",
    label: "Other discoveries",
    modeLabel: "Everything",
    collectionName: "Other Discoveries",
    hue: 205,
    mode: false,
    allowsAdult: true,
    keywords: [],
  },
];

const BY_ID = new Map<CategoryId, CategoryMeta>(CATEGORY_META.map((c) => [c.id, c]));

export function categoryMeta(id: CategoryId): CategoryMeta {
  return BY_ID.get(id) ?? BY_ID.get("other")!;
}

export function categoryLabel(id: CategoryId): string {
  return categoryMeta(id).label;
}

export function categoryHue(id: CategoryId): number {
  return categoryMeta(id).hue;
}

// ----- map modes -------------------------------------------------------------

export interface MapMode {
  id: CategoryId | "everything";
  label: string;
  hue: number;
}

/**
 * The map's quick modes, "Everything" first. Derived from CATEGORY_META so a
 * new category appears here without a second edit.
 */
export const MAP_MODES: MapMode[] = [
  { id: "everything", label: "Everything", hue: 205 },
  ...CATEGORY_META.filter((c) => c.mode).map((c) => ({ id: c.id, label: c.modeLabel, hue: c.hue })),
];

/** Which categories a mode shows. "everything" means no filter at all. */
export function categoriesForMode(mode: MapMode["id"]): CategoryId[] | null {
  if (mode === "everything") return null;
  return [mode];
}

// ----- the audience floor ------------------------------------------------------

/**
 * The whole of the audience rule that survived the feature cut.
 *
 * Returns false when an adult-only listing is being read into a category that
 * children's feeds use. Called by every list read rather than by each renderer,
 * because a renderer that forgets is a nightlife venue on a toddler screen.
 */
export function audienceAllows(category: CategoryId, adultOnly: boolean): boolean {
  if (!adultOnly) return true;
  return categoryMeta(category).allowsAdult;
}

/** The categories that must never show adult-only listings. */
export const CHILD_CATEGORIES: CategoryId[] = CATEGORY_META.filter((c) => !c.allowsAdult).map((c) => c.id);

// ----- automatic collections ------------------------------------------------------

export interface AutoCollection {
  /** Stable key stored on the collection row. */
  key: string;
  name: string;
  /** Which categories file in here. */
  categories: CategoryId[];
}

/**
 * The fifteen collections every account gets, in the brief's order. A save is
 * always filed into exactly one of these, which is what makes "you never
 * organise manually" true — the custom collections are additive, never the
 * place a save has to land.
 */
export const AUTO_COLLECTIONS: AutoCollection[] = [
  { key: "restaurants", name: "Restaurants", categories: ["restaurant"] },
  { key: "shopping", name: "Shopping", categories: ["shopping"] },
  { key: "date-nights", name: "Date Nights", categories: ["date-night"] },
  { key: "family", name: "Family Activities", categories: ["family"] },
  { key: "kids", name: "Kids", categories: ["kids"] },
  { key: "babies", name: "Babies & Toddlers", categories: ["baby"] },
  { key: "parks", name: "Parks & Outdoors", categories: ["parks"] },
  { key: "concerts", name: "Concerts", categories: ["concert"] },
  { key: "sports", name: "Sporting Events", categories: ["sports"] },
  { key: "church", name: "Church & Community", categories: ["church", "community"] },
  { key: "free", name: "Free Things", categories: ["free"] },
  { key: "birthday", name: "Birthday Freebies", categories: [] },
  { key: "travel", name: "Travel Destinations", categories: [] },
  { key: "deals", name: "Deals", categories: ["deal", "gas"] },
  { key: "other", name: "Other Discoveries", categories: ["attraction", "class", "nightlife", "other"] },
];

const AUTO_BY_CATEGORY = new Map<CategoryId, string>();
for (const coll of AUTO_COLLECTIONS) {
  for (const cat of coll.categories) AUTO_BY_CATEGORY.set(cat, coll.key);
}

/**
 * Which automatic collection a saved thing is filed into.
 *
 * `kind` wins over category for the two collections that are about WHAT was
 * saved rather than what it is about: a birthday offer is a birthday freebie
 * whatever its category, and anything saved in a travel destination is travel.
 */
export function autoCollectionFor(
  kind: "place" | "event" | "deal" | "birthday" | "station" | "post" | "collection",
  category: CategoryId,
  opts: { travel?: boolean } = {},
): string {
  if (kind === "birthday") return "birthday";
  if (opts.travel) return "travel";
  if (kind === "station") return "deals";
  return AUTO_BY_CATEGORY.get(category) ?? "other";
}

export function autoCollectionName(key: string): string {
  return AUTO_COLLECTIONS.find((c) => c.key === key)?.name ?? "Other Discoveries";
}
