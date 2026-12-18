// ---------------------------------------------------------------------------
// What Discovery ships with, so the first screen is not an empty shell.
//
// An empty first screen is the single biggest reason a finished app reads as a
// demo, so there is starter content for every surface: places, events, deals,
// community resources, birthday offers, rewards providers and fuel stations.
//
// THE HONESTY RULE APPLIED TO OURSELVES
//
// Every row here is `source_kind: 'seed'` with a real link and NO `verifiedAt`.
// That is not a shortcut — it is the correct provenance. These are starter
// entries that shipped with the app and nobody has checked today, so
// confidenceOf() resolves them to "reported" and the UI says "Not
// independently checked" with the link to look for yourself.
//
// It would have been easy to stamp verifiedAt and make the badges green. That
// would be exactly the thing the brief forbids, applied to our own data rather
// than somebody else's.
//
// The birthday offers in particular are long-running public programmes, but a
// merchant can end one at any time, so each carries the brand's own page as its
// source and the owner can confirm each from the admin queue — which is what
// turns one green.
//
// Geography: centred on central Ohio because the brief's own examples are
// Columbus and Cincinnati. Coordinates are real.
// ---------------------------------------------------------------------------

import type {
  BirthdayOffer,
  Deal,
  DiscoveryEvent,
  Place,
  Provenance,
  RewardsProvider,
} from "./types";
import { canonicalKey, eventKey } from "./dedupe";

/**
 * When this starter content shipped. A real past date, deliberately.
 *
 * It read 2027-01-02 — two weeks in the FUTURE — which made every seeded row
 * "added" tomorrow: the New discoveries shelf ranked all of them top and the
 * freshness wording counted backwards. Spotted in the birthday API's output.
 */
const SEED_AT = "2026-12-17T00:00:00.000Z";

function seedSource(label: string, url: string): Provenance {
  // No verifiedAt. See the header.
  return { kind: "seed", url, label: `${label} (shipped with the app — not checked today)` };
}

function place(
  name: string,
  category: Place["category"],
  lat: number,
  lng: number,
  over: Partial<Place> & { sourceLabel: string; sourceUrl: string },
): Place {
  return {
    id: `seed_place_${name.toLowerCase().replace(/[^a-z0-9]+/g, "_").slice(0, 28)}`,
    canonicalKey: canonicalKey(name, { lat, lng }),
    name,
    category,
    subcategory: over.subcategory ?? "",
    description: over.description ?? "",
    where: over.where ?? { address: "", city: "Columbus", state: "OH", country: "US" },
    coords: { lat, lng },
    phone: over.phone ?? "",
    website: over.website ?? over.sourceUrl,
    photoUrl: over.photoUrl,
    price: over.price ?? { tier: "unknown" },
    adultOnly: over.adultOnly ?? false,
    tags: over.tags ?? [],
    source: seedSource(over.sourceLabel, over.sourceUrl),
    saveCount: over.saveCount ?? 0,
    likeCount: over.likeCount ?? 0,
    removed: false,
    createdAt: SEED_AT,
    updatedAt: SEED_AT,
  };
}

// ----- places ---------------------------------------------------------------

export const SEED_PLACES: Place[] = [
  place("North Market", "restaurant", 39.9714, -83.0048, {
    sourceLabel: "North Market",
    sourceUrl: "https://northmarket.org/",
    description:
      "Two floors of independent food stalls in a 1876 market house — Vietnamese, Polish, Indian, ice cream made on site.",
    where: { address: "59 Spruce St", city: "Columbus", state: "OH", country: "US" },
    price: { tier: "paid", min: 8, max: 25, note: "Most stalls $8-$25" },
    tags: ["family-friendly", "indoor"],
    saveCount: 41,
    likeCount: 18,
  }),
  place("Franklin Park Conservatory", "attraction", 39.9664, -82.9631, {
    sourceLabel: "Franklin Park Conservatory",
    sourceUrl: "https://www.fpconservatory.org/",
    description: "Glasshouse biomes, a Chihuly glass collection and 13 acres of gardens.",
    where: { address: "1777 E Broad St", city: "Columbus", state: "OH", country: "US" },
    price: { tier: "paid", note: "Check the site — free days are listed there" },
    tags: ["family-friendly", "indoor", "educational"],
    saveCount: 33,
    likeCount: 21,
  }),
  place("Highbanks Metro Park", "parks", 40.1495, -83.0247, {
    sourceLabel: "Columbus Metro Parks",
    sourceUrl: "https://www.metroparks.net/parks-and-trails/highbanks/",
    description: "Ravines, shale bluffs over the Olentangy and an easy loop that suits a pushchair.",
    where: { address: "9466 Columbus Pike", city: "Lewis Center", state: "OH", country: "US" },
    price: { tier: "free" },
    tags: ["free", "outdoor", "family-friendly", "parking"],
    saveCount: 58,
    likeCount: 30,
  }),
  place("Scioto Mile Fountain", "family", 39.9594, -83.0036, {
    sourceLabel: "Columbus Recreation and Parks",
    sourceUrl: "https://www.columbus.gov/recreationandparks/parks/Scioto-Mile/",
    description: "An interactive fountain children can run through all summer, right on the riverfront.",
    where: { address: "233 S Civic Center Dr", city: "Columbus", state: "OH", country: "US" },
    price: { tier: "free" },
    tags: ["free", "outdoor", "family-friendly"],
    saveCount: 27,
    likeCount: 14,
  }),
  place("COSI", "kids", 39.9566, -83.0075, {
    sourceLabel: "COSI",
    sourceUrl: "https://cosi.org/",
    description: "Hands-on science centre with a dinosaur gallery and a little-kids area for under-fives.",
    where: { address: "333 W Broad St", city: "Columbus", state: "OH", country: "US" },
    price: { tier: "paid" },
    tags: ["educational", "indoor", "family-friendly"],
    saveCount: 64,
    likeCount: 38,
  }),
  place("Book Loft", "shopping", 39.9458, -83.0046, {
    sourceLabel: "The Book Loft",
    sourceUrl: "https://www.bookloft.com/",
    description: "32 rooms of books in a pre-Civil-War building in German Village. Easy to lose an afternoon.",
    where: { address: "631 S 3rd St", city: "Columbus", state: "OH", country: "US" },
    price: { tier: "paid" },
    tags: ["indoor"],
    saveCount: 22,
    likeCount: 19,
  }),
  place("Wyandotte Winery", "date-night", 40.0876, -82.8568, {
    sourceLabel: "Wyandotte Winery",
    sourceUrl: "https://www.wyandottewinery.com/",
    description: "Columbus's oldest winery — small, candlelit, live music some evenings.",
    where: { address: "4640 Wyandotte Dr", city: "Columbus", state: "OH", country: "US" },
    price: { tier: "paid" },
    adultOnly: true,
    tags: ["romantic", "indoor"],
    saveCount: 15,
    likeCount: 11,
  }),
  place("Mid-Ohio Food Collective", "community", 39.9034, -83.1026, {
    sourceLabel: "Mid-Ohio Food Collective",
    sourceUrl: "https://mofc.org/",
    description:
      "The region's food bank. Their site lists partner pantries and mobile markets by postcode — start here rather than guessing.",
    where: { address: "3960 Brookham Dr", city: "Grove City", state: "OH", country: "US" },
    price: { tier: "free" },
    tags: ["free"],
    saveCount: 12,
    likeCount: 9,
  }),
  place("Topiary Park", "parks", 39.9607, -82.9872, {
    sourceLabel: "Columbus Recreation and Parks",
    sourceUrl: "https://www.columbus.gov/recreationandparks/parks/Topiary-Park/",
    description: "A Seurat painting rendered in clipped yew. Quiet, free, and genuinely strange.",
    where: { address: "480 E Town St", city: "Columbus", state: "OH", country: "US" },
    price: { tier: "free" },
    tags: ["free", "outdoor"],
    saveCount: 19,
    likeCount: 16,
  }),
  place("Hocking Hills State Park", "parks", 39.4256, -82.5399, {
    sourceLabel: "Ohio Department of Natural Resources",
    sourceUrl: "https://ohiodnr.gov/go-and-do/plan-a-visit/find-a-property/hocking-hills-state-park",
    description: "Old Man's Cave, Ash Cave and Cedar Falls — an hour south and worth the drive.",
    where: { address: "19852 OH-664", city: "Logan", state: "OH", country: "US" },
    price: { tier: "free", note: "Park entry free; some activities cost" },
    tags: ["free", "outdoor", "adventure"],
    saveCount: 77,
    likeCount: 52,
  }),
];

// ----- events ----------------------------------------------------------------

function event(
  title: string,
  category: DiscoveryEvent["category"],
  over: Partial<DiscoveryEvent> & { sourceLabel: string; sourceUrl: string },
): DiscoveryEvent {
  const coords = over.coords;
  const key = eventKey(title, {
    startsAt: over.startsAt,
    scheduleNote: over.scheduleNote,
    coords,
    city: over.where?.city,
  });
  return {
    id: `seed_event_${title.toLowerCase().replace(/[^a-z0-9]+/g, "_").slice(0, 28)}`,
    canonicalKey: key,
    title,
    description: over.description ?? "",
    category,
    venueName: over.venueName ?? "",
    where: over.where ?? { address: "", city: "Columbus", state: "OH", country: "US" },
    coords,
    recurrence: over.recurrence ?? "ongoing",
    scheduleNote: over.scheduleNote ?? "",
    startsAt: over.startsAt,
    endsAt: over.endsAt,
    price: over.price ?? { tier: "unknown" },
    adultOnly: over.adultOnly ?? false,
    ageNote: over.ageNote ?? "",
    registrationUrl: over.registrationUrl ?? "",
    organizer: over.organizer ?? over.sourceLabel,
    photoUrl: over.photoUrl,
    tags: over.tags ?? [],
    source: seedSource(over.sourceLabel, over.sourceUrl),
    expired: false,
    saveCount: over.saveCount ?? 0,
    likeCount: over.likeCount ?? 0,
    removed: false,
    createdAt: SEED_AT,
    updatedAt: SEED_AT,
  };
}

/**
 * Recurring by design. A seeded one-time event is stale the week after it
 * ships and then sits in the feed as a dead listing, which is the exact failure
 * the expiry machinery exists to prevent — so the starter set is things that
 * are genuinely always on, each with its own schedule and its own link.
 */
export const SEED_EVENTS: DiscoveryEvent[] = [
  event("Worthington Farmers Market", "community", {
    sourceLabel: "Worthington Farmers Market",
    sourceUrl: "https://worthingtonfarmersmarket.com/",
    description: "Year-round market — outdoors on the Village Green in summer, indoors in winter.",
    venueName: "Village Green",
    where: { address: "High St & W Stafford Ave", city: "Worthington", state: "OH", country: "US" },
    coords: { lat: 40.0934, lng: -83.0179 },
    recurrence: "weekly",
    scheduleNote: "Saturdays, 9am-12pm",
    price: { tier: "free", note: "Free to browse" },
    tags: ["free", "outdoor", "family-friendly"],
    saveCount: 44,
    likeCount: 23,
  }),
  event("Columbus Museum of Art — free Sundays", "attraction", {
    sourceLabel: "Columbus Museum of Art",
    sourceUrl: "https://www.columbusmuseum.org/visit/",
    description:
      "General admission is free on Sundays. Check the link before you go — the museum sets the policy and it has changed before.",
    venueName: "Columbus Museum of Art",
    where: { address: "480 E Broad St", city: "Columbus", state: "OH", country: "US" },
    coords: { lat: 39.9644, lng: -82.9857 },
    recurrence: "weekly",
    scheduleNote: "Sundays",
    price: { tier: "free" },
    tags: ["free", "indoor", "educational", "family-friendly"],
    saveCount: 51,
    likeCount: 34,
  }),
  event("Short North Gallery Hop", "community", {
    sourceLabel: "Short North Alliance",
    sourceUrl: "https://shortnorth.org/gallery-hop/",
    description: "Galleries stay open late, the street fills up, most of it costs nothing.",
    venueName: "Short North Arts District",
    where: { address: "N High St", city: "Columbus", state: "OH", country: "US" },
    coords: { lat: 39.9784, lng: -83.0028 },
    recurrence: "monthly",
    scheduleNote: "First Saturday of the month, 4pm-10pm",
    price: { tier: "free" },
    tags: ["free", "outdoor"],
    saveCount: 38,
    likeCount: 27,
  }),
  event("Story time at Columbus Metropolitan Library", "baby", {
    sourceLabel: "Columbus Metropolitan Library",
    sourceUrl: "https://www.columbuslibrary.org/events/",
    description:
      "Free story and rhyme sessions for babies and toddlers across every branch. Times differ by branch — the events page has each one.",
    venueName: "Columbus Metropolitan Library",
    where: { address: "96 S Grant Ave", city: "Columbus", state: "OH", country: "US" },
    coords: { lat: 39.9584, lng: -82.9897 },
    recurrence: "weekly",
    scheduleNote: "Most weekdays, times vary by branch",
    price: { tier: "free" },
    ageNote: "Babies and toddlers, with a grown-up",
    tags: ["free", "indoor", "educational", "family-friendly"],
    saveCount: 29,
    likeCount: 18,
  }),
  event("Ohio Stadium home games", "sports", {
    sourceLabel: "Ohio State Buckeyes",
    sourceUrl: "https://ohiostatebuckeyes.com/sports/football/schedule/",
    description: "Home football at the Horseshoe. Dates and tickets on the official schedule.",
    venueName: "Ohio Stadium",
    where: { address: "411 Woody Hayes Dr", city: "Columbus", state: "OH", country: "US" },
    coords: { lat: 40.0017, lng: -83.0197 },
    recurrence: "seasonal",
    scheduleNote: "Autumn Saturdays",
    price: { tier: "paid" },
    tags: ["outdoor"],
    saveCount: 66,
    likeCount: 41,
  }),
];

// ----- deals -------------------------------------------------------------------

export const SEED_DEALS: Deal[] = [
  {
    id: "seed_deal_metroparks",
    title: "Every Metro Park, free, every day",
    merchant: "Columbus and Franklin County Metro Parks",
    description:
      "All 20 Metro Parks have free entry and free parking. Not a limited offer — it is simply how they are funded.",
    category: "entertainment",
    city: "Columbus",
    state: "OH",
    coords: { lat: 39.9612, lng: -82.9988 },
    discountNote: "Free entry and parking",
    isFree: true,
    offerUrl: "https://www.metroparks.net/",
    source: seedSource("Columbus Metro Parks", "https://www.metroparks.net/"),
    saveCount: 31,
    removed: false,
    createdAt: SEED_AT,
    updatedAt: SEED_AT,
  },
  {
    id: "seed_deal_library_passes",
    title: "Museum passes on your library card",
    merchant: "Columbus Metropolitan Library",
    description:
      "The library lends passes to local attractions. Availability changes constantly, so check the page rather than turning up.",
    category: "entertainment",
    city: "Columbus",
    state: "OH",
    coords: { lat: 39.9584, lng: -82.9897 },
    discountNote: "Free with a library card",
    isFree: true,
    offerUrl: "https://www.columbuslibrary.org/",
    source: seedSource("Columbus Metropolitan Library", "https://www.columbuslibrary.org/"),
    saveCount: 24,
    removed: false,
    createdAt: SEED_AT,
    updatedAt: SEED_AT,
  },
];

// ----- birthday offers -------------------------------------------------------------
//
// Long-running public programmes, each with the brand's own page as its source
// and none of them verified today. See the header: these render as "Not
// independently checked" until the owner confirms one from the admin queue.

function bday(over: Partial<BirthdayOffer> & { merchant: string; whatYouGet: string; sourceUrl: string }): BirthdayOffer {
  return {
    id: `seed_bday_${over.merchant.toLowerCase().replace(/[^a-z0-9]+/g, "_").slice(0, 24)}`,
    merchant: over.merchant,
    whatYouGet: over.whatYouGet,
    category: over.category ?? "food",
    isFree: over.isFree ?? true,
    discountNote: over.discountNote ?? "",
    loyaltyRequired: over.loyaltyRequired ?? false,
    loyaltyName: over.loyaltyName ?? "",
    signupUrl: over.signupUrl ?? over.sourceUrl,
    signupLeadDays: over.signupLeadDays ?? 0,
    advanceRegistration: over.advanceRegistration ?? false,
    validDaysBefore: over.validDaysBefore ?? 0,
    validDaysAfter: over.validDaysAfter ?? 0,
    validNote: over.validNote ?? "",
    isNational: over.isNational ?? true,
    city: over.city ?? "",
    state: over.state ?? "",
    coords: over.coords,
    source: seedSource(over.merchant, over.sourceUrl),
    removed: false,
    createdAt: SEED_AT,
    updatedAt: SEED_AT,
  };
}

export const SEED_BIRTHDAY_OFFERS: BirthdayOffer[] = [
  bday({
    merchant: "Denny's",
    whatYouGet: "Free Grand Slam on your birthday",
    category: "restaurant",
    sourceUrl: "https://www.dennys.com/rewards",
    loyaltyRequired: true,
    loyaltyName: "Denny's Rewards",
    signupLeadDays: 1,
    validNote: "Dine-in, with ID. Terms are on their rewards page.",
  }),
  bday({
    merchant: "IHOP",
    whatYouGet: "Free stack of pancakes",
    category: "restaurant",
    sourceUrl: "https://www.ihop.com/en/rewards",
    loyaltyRequired: true,
    loyaltyName: "International Bank of Pancakes",
    signupLeadDays: 1,
    validNote: "Check their rewards terms for the current window.",
  }),
  bday({
    merchant: "Starbucks",
    whatYouGet: "Free drink or food item",
    category: "food",
    sourceUrl: "https://www.starbucks.com/rewards/",
    loyaltyRequired: true,
    loyaltyName: "Starbucks Rewards",
    signupLeadDays: 7,
    validNote: "Members must join at least a week ahead — the exact rule is on their page.",
  }),
  bday({
    merchant: "Sephora",
    whatYouGet: "Birthday gift set",
    category: "beauty",
    sourceUrl: "https://www.sephora.com/beauty-insider",
    loyaltyRequired: true,
    loyaltyName: "Beauty Insider",
    validDaysBefore: 0,
    validDaysAfter: 30,
    validNote: "Usually claimable through your birthday month, in store or online.",
  }),
  bday({
    merchant: "Baskin-Robbins",
    whatYouGet: "Free scoop",
    category: "food",
    sourceUrl: "https://www.baskinrobbins.com/en/rewards",
    loyaltyRequired: true,
    loyaltyName: "Baskin-Robbins Rewards",
    signupLeadDays: 1,
  }),
  bday({
    merchant: "Red Robin",
    whatYouGet: "Free burger",
    category: "restaurant",
    sourceUrl: "https://www.redrobin.com/royalty",
    loyaltyRequired: true,
    loyaltyName: "Red Robin Royalty",
    signupLeadDays: 1,
  }),
  bday({
    merchant: "DSW",
    whatYouGet: "Birthday reward points",
    category: "shopping",
    isFree: false,
    discountNote: "Points toward a discount, not a free item",
    sourceUrl: "https://www.dsw.com/en/us/content/vip",
    loyaltyRequired: true,
    loyaltyName: "DSW VIP",
    validDaysAfter: 30,
  }),
  bday({
    merchant: "Dunkin'",
    whatYouGet: "Free drink",
    category: "food",
    sourceUrl: "https://www.dunkindonuts.com/en/dd-perks",
    loyaltyRequired: true,
    loyaltyName: "Dunkin' Rewards",
    signupLeadDays: 3,
  }),
];

// ----- rewards providers ---------------------------------------------------------
//
// `integration` is a promise. Almost every fuel brand is `manual`, because no
// public loyalty API exists for them — saying anything else here would be the
// "promised automatic synchronisation" the brief forbids.

export const SEED_PROVIDERS: RewardsProvider[] = [
  {
    id: "sheetz",
    name: "Sheetz",
    category: "gas",
    signupUrl: "https://www.sheetz.com/rewards",
    loginUrl: "https://www.sheetz.com/login",
    integration: "manual",
    integrationNote: "No public API. Your card number is stored encrypted; balances are whatever you type in.",
    hasBirthdayReward: true,
  },
  {
    id: "marathon",
    name: "Marathon",
    category: "gas",
    signupUrl: "https://www.marathonbrand.com/Rewards/",
    loginUrl: "https://www.marathonbrand.com/Rewards/",
    integration: "manual",
    integrationNote: "No public API. Stored encrypted, balances self-reported.",
    hasBirthdayReward: false,
  },
  {
    id: "speedway",
    name: "Speedway",
    category: "gas",
    signupUrl: "https://www.speedway.com/SpeedyRewards",
    loginUrl: "https://www.speedway.com/SpeedyRewards",
    integration: "manual",
    integrationNote: "No public API. Stored encrypted, balances self-reported.",
    hasBirthdayReward: true,
  },
  {
    id: "kroger",
    name: "Kroger",
    category: "grocery",
    signupUrl: "https://www.kroger.com/signin?redirectUrl=/account/create",
    loginUrl: "https://www.kroger.com/signin",
    integration: "manual",
    integrationNote:
      "Kroger publishes a developer API for products and locations, but not loyalty balances — so this one is manual too.",
    hasBirthdayReward: false,
  },
  {
    id: "giant-eagle",
    name: "Giant Eagle",
    category: "grocery",
    signupUrl: "https://www.gianteagle.com/advantage-card",
    loginUrl: "https://www.gianteagle.com/login",
    integration: "manual",
    integrationNote: "No public API. Stored encrypted, balances self-reported.",
    hasBirthdayReward: false,
  },
  {
    id: "starbucks",
    name: "Starbucks",
    category: "restaurant",
    signupUrl: "https://www.starbucks.com/rewards/",
    loginUrl: "https://www.starbucks.com/account/signin",
    integration: "manual",
    integrationNote: "No public API for member balances. Stored encrypted, balances self-reported.",
    hasBirthdayReward: true,
  },
  {
    id: "cvs",
    name: "CVS ExtraCare",
    category: "pharmacy",
    signupUrl: "https://www.cvs.com/extracare/home",
    loginUrl: "https://www.cvs.com/account/login",
    integration: "manual",
    integrationNote: "No public API. Stored encrypted, balances self-reported.",
    hasBirthdayReward: false,
  },
];

/** Everything a brand-new install shows. */
export function seedEverything() {
  return {
    places: SEED_PLACES,
    events: SEED_EVENTS,
    deals: SEED_DEALS,
    birthdayOffers: SEED_BIRTHDAY_OFFERS,
    providers: SEED_PROVIDERS,
  };
}

export function isSeedId(id: string): boolean {
  return id.startsWith("seed_");
}
