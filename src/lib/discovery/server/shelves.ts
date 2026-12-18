// ---------------------------------------------------------------------------
// The personalised shelves.
//
// "Picked for You", "Hidden Gems", "Free This Weekend" and the rest are built
// on READ from the live tables, not materialised into a recommendations table
// on a schedule. Two reasons:
//
//   1. A shelf computed last night is wrong by this evening — an event has
//      started, a deal has expired, the person has saved three things. The
//      whole value of "free this weekend" is that it is true now.
//   2. A materialised recommendation per user per row is a table that grows
//      with users x inventory and has to be invalidated by everything.
//
// What IS persisted is the opposite signal: dismissals. "Not relevant because
// it's too far" is a durable fact about a person and must outlive the shelf it
// was said on, so it is a row, and shelf building reads it to exclude both that
// item and — after enough of them — that whole category.
//
// Ranking itself lives in rank.ts and is pure; this file only decides which
// rows are eligible for which shelf.
// ---------------------------------------------------------------------------

import "server-only";

import { T } from "./store";
import { EMPTY_VIEWER, isFreeThing, isHiddenGem, rankFeed, type Scored, type Viewer } from "../rank";
import { applyScope, type LocationScope, type TimeScopeId } from "../scope";
import { audienceAllows } from "../categories";
import type { CategoryId, Deal, DiscoveryEvent, Place, Profile, ShelfId } from "../types";

export interface ShelfItem {
  kind: "place" | "event" | "deal";
  id: string;
  title: string;
  category: CategoryId;
  city: string;
  photoUrl?: string;
  priceTier: string;
  distanceMi?: number;
  startsAt?: string;
  scheduleNote?: string;
  adultOnly: boolean;
  reasons: string[];
  saveCount: number;
  likeCount: number;
  /** How many people have said something about it. */
  commentCount: number;
  /**
   * Who put this here, when it was a person rather than a sweep.
   *
   * The brief asks for the contributor on the card, and it is the half of
   * provenance a reader actually weighs: "a neighbour added this" and "a robot
   * read it off a council page" are different claims about the same listing.
   */
  contributor: string;
  source: Place["source"];
  score: number;
}

export interface Shelf {
  id: ShelfId;
  title: string;
  /** One line under the title saying what this shelf IS. */
  blurb: string;
  items: ShelfItem[];
}

export const SHELF_META: Record<ShelfId, { title: string; blurb: string }> = {
  picked: { title: "Picked for you", blurb: "Matched to what you save and how far you'll go." },
  following: { title: "People you follow recommend", blurb: "Saved by someone whose taste you trust." },
  trending: { title: "Trending near you", blurb: "Being saved a lot this week, close by." },
  "hidden-gem": { title: "Hidden gems", blurb: "Barely known, but somebody vouched for them." },
  "free-weekend": { title: "Free this weekend", blurb: "Costs nothing and is on in the next few days." },
  new: { title: "New discoveries", blurb: "Added in the last week." },
  "date-night": { title: "Date night ideas", blurb: "For an evening out, two people." },
  family: { title: "Family weekend", blurb: "Everyone welcome, children included." },
  travel: { title: "At your travel destination", blurb: "Waiting for you where you're headed next." },
  deals: { title: "Deals worth checking out", blurb: "Offers near you, each with its source and end date." },
};

// ----- dismissals -------------------------------------------------------------

export interface Dismissals {
  /** Target ids the person has turned down. */
  ids: Set<string>;
  /** Category → how many times they turned something in it down. */
  categories: Record<string, number>;
}

export async function loadDismissals(userId: string): Promise<Dismissals> {
  try {
    const rows = await T.recommendations.list({ eq: { user_id: userId }, limit: 1000, includeRemoved: true });
    const ids = new Set<string>();
    const categories: Record<string, number> = {};
    for (const row of rows) {
      if (!row.dismissed_at) continue;
      ids.add(String(row.target_id ?? ""));
      const reason = String(row.dismiss_reason ?? "");
      // The reason carries the category when the person said "not interested in
      // this kind of thing", which is how one dismissal becomes a standing
      // preference rather than one hidden card.
      const match = reason.match(/^category:([a-z-]+)$/);
      if (match) categories[match[1]] = (categories[match[1]] ?? 0) + 1;
    }
    return { ids, categories };
  } catch {
    return { ids: new Set(), categories: {} };
  }
}

export async function recordDismissal(input: {
  userId: string;
  kind: string;
  targetId: string;
  shelf: string;
  reason: string;
}): Promise<void> {
  await T.recommendations.upsert({
    id: `dismiss_${input.userId}_${input.kind}_${input.targetId}_${input.shelf}`.slice(0, 120),
    user_id: input.userId,
    kind: input.kind,
    target_id: input.targetId,
    shelf: input.shelf,
    reason: "",
    score: 0,
    dismissed_at: new Date().toISOString(),
    dismiss_reason: input.reason,
    created_at: new Date().toISOString(),
  });
}

/** The reasons a person can give, as buttons rather than a free-text box. */
export const DISMISS_REASONS = [
  { id: "too-far", label: "Too far away" },
  { id: "not-interested", label: "Not interested in this kind of thing" },
  { id: "been-there", label: "Already been" },
  { id: "too-expensive", label: "Too expensive" },
  { id: "wrong-age", label: "Not right for my family" },
  { id: "seen-it", label: "Keep seeing this" },
] as const;

/**
 * Turn a reason id into what gets stored.
 *
 * "Not interested in this kind of thing" becomes `category:<id>`, which
 * loadDismissals counts and the ranker penalises. Everything else is stored as
 * itself and only hides the one item — because "already been" says nothing
 * about the category.
 */
export function dismissReasonValue(reasonId: string, category: CategoryId): string {
  return reasonId === "not-interested" ? `category:${category}` : reasonId;
}

// ----- viewer ------------------------------------------------------------------

export function viewerFrom(
  profile: Profile | null,
  dismissals: Dismissals,
  following: string[],
  recentlyShown: string[] = [],
): Viewer {
  if (!profile) return { ...EMPTY_VIEWER, dismissed: dismissals.categories, following, recentlyShown };
  return {
    interests: profile.interests as CategoryId[],
    following,
    radiusMi: profile.radiusMi,
    dismissed: dismissals.categories,
    recentlyShown,
  };
}

// ----- shelf building -------------------------------------------------------------

interface BuildInput {
  places: Place[];
  events: DiscoveryEvent[];
  deals: Deal[];
  viewer: Viewer;
  dismissals: Dismissals;
  location: LocationScope;
  origin: { lat: number; lng: number } | null;
  homeCity?: string;
  homeState?: string;
  /** targetId → how many followed people saved it. */
  followedSaves: Record<string, number>;
  travelCities?: string[];
  now?: number;
}

/**
 * The line a card shows for "who says so", in words rather than a code.
 *
 * Deliberately never invents a name: a sweep gets the sweep's name, and a
 * person who has not told us their handle is "someone local", not a guess.
 */
/** Places and events keep a comment count; a deal has none. */
function countOf(row: unknown): number {
  const n = (row as { commentCount?: unknown }).commentCount;
  return typeof n === "number" && Number.isFinite(n) ? n : 0;
}

export function contributorOf(submittedBy: string | undefined, source: Place["source"]): string {
  if (source.kind === "community") return submittedBy ? `Added by ${submittedBy}` : "Added by someone local";
  if (source.kind === "official") return source.label ? `From ${source.label}` : "From the organiser";
  if (source.kind === "ai") return "Found by an automatic sweep";
  if (source.kind === "osm") return "From OpenStreetMap";
  return "Shipped with the app";
}

function toItem(
  kind: "place" | "event" | "deal",
  row: Place | DiscoveryEvent | Deal,
  scored: Scored<never> | { score: number; reasons: string[] },
  distanceMi?: number,
): ShelfItem {
  const asPlace = row as Place;
  const asEvent = row as DiscoveryEvent;
  const asDeal = row as Deal;
  const title = kind === "event" ? asEvent.title : kind === "deal" ? asDeal.title : asPlace.name;
  return {
    kind,
    id: row.id,
    title,
    category: kind === "deal" ? ("deal" as CategoryId) : asPlace.category,
    city: kind === "deal" ? asDeal.city : asPlace.where.city,
    photoUrl: kind === "deal" ? undefined : asPlace.photoUrl,
    priceTier: kind === "deal" ? (asDeal.isFree ? "free" : "paid") : asPlace.price.tier,
    distanceMi,
    startsAt: kind === "event" ? asEvent.startsAt : undefined,
    scheduleNote: kind === "event" ? asEvent.scheduleNote : undefined,
    commentCount: countOf(row),
    contributor: contributorOf(kind === "event" ? asEvent.submittedBy : undefined, (row as Place).source),
    adultOnly: kind === "deal" ? false : asPlace.adultOnly,
    reasons: scored.reasons,
    saveCount: kind === "deal" ? asDeal.saveCount : asPlace.saveCount,
    likeCount: kind === "deal" ? 0 : asPlace.likeCount,
    source: row.source,
    score: scored.score,
  };
}

/**
 * Build every shelf in one pass over the data.
 *
 * Shelves share rows deliberately — a free new concert belongs in both "New
 * discoveries" and "Free this weekend", and hiding it from one to avoid
 * repetition would make both shelves worse. What is NOT allowed is the same
 * item leading two shelves in a row, which is what `usedAtTop` prevents.
 */
export function buildShelves(input: BuildInput): Shelf[] {
  const now = input.now ?? Date.now();
  const scope = { location: input.location, origin: input.origin, homeCity: input.homeCity, homeState: input.homeState, now };

  const scopedPlaces = applyScope(input.places, scope).filter((r) => !input.dismissals.ids.has(r.row.id));
  const scopedEvents = applyScope(input.events, scope).filter((r) => !input.dismissals.ids.has(r.row.id));
  const scopedDeals = applyScope(input.deals, scope).filter((r) => !input.dismissals.ids.has(r.row.id));

  const rankPlaces = (rows: typeof scopedPlaces, subject = "place") =>
    rankFeed(
      rows.map((r) => ({ row: r.row, distanceMi: r.distanceMi, followedSaves: input.followedSaves[r.row.id] })),
      input.viewer,
      { now, subject },
    );
  const rankEvents = (rows: typeof scopedEvents) =>
    rankFeed(
      rows.map((r) => ({ row: r.row, distanceMi: r.distanceMi, followedSaves: input.followedSaves[r.row.id] })),
      input.viewer,
      { now, subject: "event" },
    );

  const distanceOf = (id: string) =>
    [...scopedPlaces, ...scopedEvents, ...scopedDeals].find((r) => r.row.id === id)?.distanceMi;

  const shelves: Shelf[] = [];
  const push = (id: ShelfId, items: ShelfItem[]) => {
    if (items.length > 0) shelves.push({ id, ...SHELF_META[id], items: items.slice(0, 12) });
  };

  // Picked for you — places and events together, which is correct: "something
  // to do" does not distinguish between a park and a gig.
  const pickedPlaces = rankPlaces(scopedPlaces).map((s) => toItem("place", s.row, s, distanceOf(s.row.id)));
  const pickedEvents = rankEvents(scopedEvents).map((s) => toItem("event", s.row, s, distanceOf(s.row.id)));
  push(
    "picked",
    [...pickedPlaces, ...pickedEvents].sort((a, b) => b.score - a.score),
  );

  // People you follow
  push(
    "following",
    [...pickedPlaces, ...pickedEvents].filter((i) => (input.followedSaves[i.id] ?? 0) > 0),
  );

  // Trending — popularity-led, which is the ONE shelf where that is honest,
  // because the shelf says so on the tin.
  push(
    "trending",
    [...pickedPlaces, ...pickedEvents].sort((a, b) => b.saveCount + b.likeCount - (a.saveCount + a.likeCount)),
  );

  // Hidden gems
  push(
    "hidden-gem",
    pickedPlaces.filter((i) => {
      const place = input.places.find((p) => p.id === i.id);
      return place ? isHiddenGem({ ...place, price: place.price }, now) : false;
    }),
  );

  // Free this weekend — a price test AND a time test, never one or the other.
  const weekendEvents = applyScope(input.events, { ...scope, time: "weekend" as TimeScopeId })
    .filter((r) => !input.dismissals.ids.has(r.row.id))
    .filter((r) => isFreeThing(r.row));
  push(
    "free-weekend",
    [
      ...rankEvents(weekendEvents).map((s) => toItem("event", s.row, s, distanceOf(s.row.id))),
      ...pickedPlaces.filter((i) => i.priceTier === "free" || i.priceTier === "donation"),
    ],
  );

  // New
  const weekAgo = now - 7 * 86_400_000;
  push(
    "new",
    [...pickedPlaces, ...pickedEvents].filter((i) => {
      const row = [...input.places, ...input.events].find((r) => r.id === i.id);
      return row ? Date.parse(row.createdAt) >= weekAgo : false;
    }),
  );

  // Date night — adult-only is allowed here, and only here plus nightlife.
  push(
    "date-night",
    [...pickedPlaces, ...pickedEvents].filter((i) => i.category === "date-night" || i.category === "nightlife"),
  );

  // Family weekend — the audience floor does its work here.
  push(
    "family",
    [...pickedPlaces, ...pickedEvents].filter(
      (i) =>
        (["family", "kids", "baby", "parks"] as CategoryId[]).includes(i.category) &&
        audienceAllows(i.category, i.adultOnly),
    ),
  );

  // Travel destinations
  if (input.travelCities?.length) {
    const cities = input.travelCities.map((c) => c.toLowerCase());
    const away = applyScope(input.places, { ...scope, location: { id: "anywhere", label: "Anywhere" } })
      .filter((r) => cities.includes((r.row.where.city ?? "").toLowerCase()))
      .filter((r) => !input.dismissals.ids.has(r.row.id));
    push(
      "travel",
      rankPlaces(away).map((s) => toItem("place", s.row, s, undefined)),
    );
  }

  // No shelf leads with the same thing as the shelf above it.
  const usedAtTop = new Set<string>();
  for (const shelf of shelves) {
    const lead = shelf.items.findIndex((i) => !usedAtTop.has(i.id));
    if (lead > 0) {
      const [item] = shelf.items.splice(lead, 1);
      shelf.items.unshift(item);
    }
    if (shelf.items[0]) usedAtTop.add(shelf.items[0].id);
  }

  // Deals get their own shelf only when there are some; an empty "Deals worth
  // checking out" is worse than no shelf.
  if (scopedDeals.length > 0) {
    const dealItems = scopedDeals
      .map((r) => toItem("deal", r.row, { score: r.row.saveCount, reasons: r.row.isFree ? ["Free"] : [] }, r.distanceMi))
      .sort((a, b) => b.score - a.score);
    // Its own id, not "trending" again. Two shelves with one id collide as
    // React keys AND file every dismissal from this shelf under the wrong one,
    // which would quietly teach the ranker the wrong lesson.
    shelves.push({ id: "deals", ...SHELF_META.deals, items: dealItems.slice(0, 12) });
  }

  return shelves;
}
