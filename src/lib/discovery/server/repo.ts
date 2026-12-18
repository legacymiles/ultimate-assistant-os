// ---------------------------------------------------------------------------
// Rows in, domain objects out.
//
// The database speaks snake_case and flat columns; the app speaks camelCase and
// nested objects (`where`, `price`, `source`). This file is the only place that
// knows both, which is what keeps `Provenance` a single required object in the
// app while being three columns in Postgres.
//
// It also holds the operations that touch more than one table, because those
// are where correctness actually lives: saving a thing files it into a
// collection AND bumps a counter AND writes a snapshot, and any route that did
// two of those three would leave the library quietly wrong.
// ---------------------------------------------------------------------------

import "server-only";

import { T, isEmpty, readOr } from "./store";
import { AUTO_COLLECTIONS, audienceAllows, autoCollectionName } from "../categories";
import { classifyOffline } from "../classify";
import { canonicalKey } from "../dedupe";
import { hasPassed, offerExpired } from "../provenance";
import { publishable } from "../birthday";
import {
  SEED_BIRTHDAY_OFFERS,
  SEED_DEALS,
  SEED_EVENTS,
  SEED_PLACES,
  SEED_PROVIDERS,
} from "../seed";
import type {
  BirthdayOffer,
  CategoryId,
  Collection,
  CollectionItem,
  Deal,
  DiscoveryEvent,
  FuelReport,
  Membership,
  Place,
  Post,
  Profile,
  Provenance,
  RewardsProvider,
  SourceKind,
  Station,
  Submission,
  TargetKind,
} from "../types";
import { newId } from "./access";

type Row = Record<string, unknown>;

const s = (v: unknown, fallback = ""): string => (typeof v === "string" ? v : fallback);
/**
 * A number from a column, or undefined when there isn't one.
 *
 * The null check is the whole point. `Number(null)` is 0 and `Number("")` is 0,
 * so without it a profile with no saved home came back as home { lat: 0,
 * lng: 0 } — the Gulf of Guinea — and the app then asked for everything "near"
 * a point in the Atlantic and showed an empty map to someone sitting in Ohio.
 * Found in the dev server's log as `GET /api/discovery?lat=0&lng=0`.
 */
const n = (v: unknown): number | undefined => {
  if (v === null || v === undefined || v === "") return undefined;
  const x = Number(v);
  return Number.isFinite(x) ? x : undefined;
};
const b = (v: unknown): boolean => v === true;
const list = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
const iso = (v: unknown): string | undefined => {
  const t = typeof v === "string" ? Date.parse(v) : NaN;
  return Number.isFinite(t) ? new Date(t).toISOString() : undefined;
};

// ----- provenance -------------------------------------------------------------

function sourceFrom(row: Row): Provenance {
  return {
    kind: s(row.source_kind, "community") as SourceKind,
    url: s(row.source_url),
    label: s(row.source_label),
    verifiedAt: iso(row.verified_at),
  };
}

function sourceCols(src: Provenance): Row {
  return {
    source_kind: src.kind,
    source_url: src.url,
    source_label: src.label,
    verified_at: src.verifiedAt ?? null,
  };
}

function priceFrom(row: Row) {
  return {
    tier: s(row.price_tier, "unknown") as Place["price"]["tier"],
    min: n(row.price_min),
    max: n(row.price_max),
    note: s(row.price_note),
  };
}

function priceCols(p: Place["price"]): Row {
  return {
    price_tier: p.tier,
    price_min: p.min ?? null,
    price_max: p.max ?? null,
    price_note: p.note ?? "",
  };
}

// ----- places -------------------------------------------------------------------

export function placeFrom(row: Row): Place {
  return {
    id: s(row.id),
    canonicalKey: s(row.canonical_key),
    name: s(row.name),
    category: s(row.category, "other") as CategoryId,
    subcategory: s(row.subcategory),
    description: s(row.description),
    where: {
      address: s(row.address),
      city: s(row.city),
      state: s(row.state),
      country: s(row.country, "US"),
    },
    coords: { lat: n(row.lat) ?? 0, lng: n(row.lng) ?? 0 },
    phone: s(row.phone),
    website: s(row.website),
    photoUrl: s(row.photo_url) || undefined,
    price: priceFrom(row),
    adultOnly: b(row.adult_only),
    tags: list(row.tags),
    source: sourceFrom(row),
    externalId: s(row.external_id) || undefined,
    submittedBy: s(row.submitted_by) || undefined,
    saveCount: n(row.save_count) ?? 0,
    likeCount: n(row.like_count) ?? 0,
    removed: b(row.removed),
    createdAt: iso(row.created_at) ?? new Date().toISOString(),
    updatedAt: iso(row.updated_at) ?? new Date().toISOString(),
  };
}

export function placeRow(p: Place): Row {
  return {
    id: p.id,
    canonical_key: p.canonicalKey,
    name: p.name,
    category: p.category,
    subcategory: p.subcategory,
    description: p.description,
    address: p.where.address,
    city: p.where.city,
    state: p.where.state,
    country: p.where.country,
    lat: p.coords.lat,
    lng: p.coords.lng,
    phone: p.phone,
    website: p.website,
    photo_url: p.photoUrl ?? null,
    adult_only: p.adultOnly,
    tags: p.tags,
    external_id: p.externalId ?? null,
    submitted_by: p.submittedBy ?? null,
    save_count: p.saveCount,
    like_count: p.likeCount,
    removed: p.removed,
    created_at: p.createdAt,
    updated_at: p.updatedAt,
    ...priceCols(p.price),
    ...sourceCols(p.source),
  };
}

// ----- events ----------------------------------------------------------------------

export function eventFrom(row: Row): DiscoveryEvent {
  const lat = n(row.lat);
  const lng = n(row.lng);
  return {
    id: s(row.id),
    canonicalKey: s(row.canonical_key),
    placeId: s(row.place_id) || undefined,
    title: s(row.title),
    description: s(row.description),
    category: s(row.category, "other") as CategoryId,
    venueName: s(row.venue_name),
    where: {
      address: s(row.address),
      city: s(row.city),
      state: s(row.state),
      country: s(row.country, "US"),
    },
    coords: lat !== undefined && lng !== undefined ? { lat, lng } : undefined,
    recurrence: s(row.recurrence, "once") as DiscoveryEvent["recurrence"],
    scheduleNote: s(row.schedule_note),
    startsAt: iso(row.starts_at),
    endsAt: iso(row.ends_at),
    price: priceFrom(row),
    adultOnly: b(row.adult_only),
    ageNote: s(row.age_note),
    registrationUrl: s(row.registration_url),
    organizer: s(row.organizer),
    photoUrl: s(row.photo_url) || undefined,
    tags: list(row.tags),
    source: sourceFrom(row),
    externalId: s(row.external_id) || undefined,
    cancelledAt: iso(row.cancelled_at),
    expired: b(row.expired),
    submittedBy: s(row.submitted_by) || undefined,
    saveCount: n(row.save_count) ?? 0,
    likeCount: n(row.like_count) ?? 0,
    removed: b(row.removed),
    createdAt: iso(row.created_at) ?? new Date().toISOString(),
    updatedAt: iso(row.updated_at) ?? new Date().toISOString(),
  };
}

export function eventRow(e: DiscoveryEvent): Row {
  return {
    id: e.id,
    canonical_key: e.canonicalKey,
    place_id: e.placeId ?? null,
    title: e.title,
    description: e.description,
    category: e.category,
    venue_name: e.venueName,
    address: e.where.address,
    city: e.where.city,
    state: e.where.state,
    country: e.where.country,
    lat: e.coords?.lat ?? null,
    lng: e.coords?.lng ?? null,
    recurrence: e.recurrence,
    schedule_note: e.scheduleNote,
    starts_at: e.startsAt ?? null,
    ends_at: e.endsAt ?? null,
    adult_only: e.adultOnly,
    age_note: e.ageNote,
    registration_url: e.registrationUrl,
    organizer: e.organizer,
    photo_url: e.photoUrl ?? null,
    tags: e.tags,
    external_id: e.externalId ?? null,
    cancelled_at: e.cancelledAt ?? null,
    expired: e.expired,
    submitted_by: e.submittedBy ?? null,
    save_count: e.saveCount,
    like_count: e.likeCount,
    removed: e.removed,
    created_at: e.createdAt,
    updated_at: e.updatedAt,
    ...priceCols(e.price),
    ...sourceCols(e.source),
  };
}

// ----- deals, offers, providers, stations ---------------------------------------------

export function dealFrom(row: Row): Deal {
  const lat = n(row.lat);
  const lng = n(row.lng);
  return {
    id: s(row.id),
    title: s(row.title),
    merchant: s(row.merchant),
    description: s(row.description),
    category: s(row.category, "shopping") as Deal["category"],
    placeId: s(row.place_id) || undefined,
    city: s(row.city),
    state: s(row.state),
    coords: lat !== undefined && lng !== undefined ? { lat, lng } : undefined,
    discountNote: s(row.discount_note),
    isFree: b(row.is_free),
    startsAt: iso(row.starts_at),
    expiresAt: iso(row.expires_at),
    offerUrl: s(row.offer_url),
    source: sourceFrom(row),
    submittedBy: s(row.submitted_by) || undefined,
    saveCount: n(row.save_count) ?? 0,
    removed: b(row.removed),
    createdAt: iso(row.created_at) ?? new Date().toISOString(),
    updatedAt: iso(row.updated_at) ?? new Date().toISOString(),
  };
}

export function dealRow(d: Deal): Row {
  return {
    id: d.id,
    title: d.title,
    merchant: d.merchant,
    description: d.description,
    category: d.category,
    place_id: d.placeId ?? null,
    city: d.city,
    state: d.state,
    lat: d.coords?.lat ?? null,
    lng: d.coords?.lng ?? null,
    discount_note: d.discountNote,
    is_free: d.isFree,
    starts_at: d.startsAt ?? null,
    expires_at: d.expiresAt ?? null,
    offer_url: d.offerUrl,
    submitted_by: d.submittedBy ?? null,
    save_count: d.saveCount,
    removed: d.removed,
    created_at: d.createdAt,
    updated_at: d.updatedAt,
    ...sourceCols(d.source),
  };
}

export function offerFrom(row: Row): BirthdayOffer {
  const lat = n(row.lat);
  const lng = n(row.lng);
  return {
    id: s(row.id),
    merchant: s(row.merchant),
    whatYouGet: s(row.what_you_get),
    category: s(row.category, "food") as BirthdayOffer["category"],
    isFree: b(row.is_free),
    discountNote: s(row.discount_note),
    loyaltyRequired: b(row.loyalty_required),
    loyaltyName: s(row.loyalty_name),
    signupUrl: s(row.signup_url),
    signupLeadDays: n(row.signup_lead_days) ?? 0,
    advanceRegistration: b(row.advance_registration),
    validDaysBefore: n(row.valid_days_before) ?? 0,
    validDaysAfter: n(row.valid_days_after) ?? 0,
    validNote: s(row.valid_note),
    isNational: b(row.is_national),
    city: s(row.city),
    state: s(row.state),
    coords: lat !== undefined && lng !== undefined ? { lat, lng } : undefined,
    source: sourceFrom(row),
    expiresAt: iso(row.expires_at),
    removed: b(row.removed),
    createdAt: iso(row.created_at) ?? new Date().toISOString(),
    updatedAt: iso(row.updated_at) ?? new Date().toISOString(),
  };
}

export function offerRow(o: BirthdayOffer): Row {
  return {
    id: o.id,
    merchant: o.merchant,
    what_you_get: o.whatYouGet,
    category: o.category,
    is_free: o.isFree,
    discount_note: o.discountNote,
    loyalty_required: o.loyaltyRequired,
    loyalty_name: o.loyaltyName,
    signup_url: o.signupUrl,
    signup_lead_days: o.signupLeadDays,
    advance_registration: o.advanceRegistration,
    valid_days_before: o.validDaysBefore,
    valid_days_after: o.validDaysAfter,
    valid_note: o.validNote,
    is_national: o.isNational,
    city: o.city,
    state: o.state,
    lat: o.coords?.lat ?? null,
    lng: o.coords?.lng ?? null,
    expires_at: o.expiresAt ?? null,
    removed: o.removed,
    created_at: o.createdAt,
    updated_at: o.updatedAt,
    ...sourceCols(o.source),
  };
}

export function providerFrom(row: Row): RewardsProvider {
  return {
    id: s(row.id),
    name: s(row.name),
    category: s(row.category, "other") as RewardsProvider["category"],
    logoUrl: s(row.logo_url) || undefined,
    signupUrl: s(row.signup_url),
    loginUrl: s(row.login_url),
    integration: s(row.integration, "manual") as RewardsProvider["integration"],
    integrationNote: s(row.integration_note),
    hasBirthdayReward: b(row.has_birthday_reward),
  };
}

export function providerRow(p: RewardsProvider): Row {
  return {
    id: p.id,
    name: p.name,
    category: p.category,
    logo_url: p.logoUrl ?? null,
    signup_url: p.signupUrl,
    login_url: p.loginUrl,
    integration: p.integration,
    integration_note: p.integrationNote,
    has_birthday_reward: p.hasBirthdayReward,
  };
}

/** Never returns the cipher — the wallet UI must not receive it. */
export function membershipFrom(row: Row): Membership {
  return {
    id: s(row.id),
    userId: s(row.user_id),
    providerId: s(row.provider_id),
    label: s(row.label),
    hint: s(row.hint),
    points: n(row.points),
    pointsNote: s(row.points_note),
    expiresAt: iso(row.expires_at),
    createdAt: iso(row.created_at) ?? new Date().toISOString(),
    updatedAt: iso(row.updated_at) ?? new Date().toISOString(),
  };
}

export function stationFrom(row: Row): Station {
  return {
    id: s(row.id),
    canonicalKey: s(row.canonical_key),
    name: s(row.name),
    brand: s(row.brand),
    address: s(row.address),
    city: s(row.city),
    state: s(row.state),
    coords: { lat: n(row.lat) ?? 0, lng: n(row.lng) ?? 0 },
    source: sourceFrom(row),
    externalId: s(row.external_id) || undefined,
    removed: b(row.removed),
  };
}

export function stationRow(st: Station): Row {
  return {
    id: st.id,
    canonical_key: st.canonicalKey,
    name: st.name,
    brand: st.brand,
    address: st.address,
    city: st.city,
    state: st.state,
    lat: st.coords.lat,
    lng: st.coords.lng,
    external_id: st.externalId ?? null,
    removed: st.removed,
    updated_at: new Date().toISOString(),
    ...sourceCols(st.source),
  };
}

export function fuelReportFrom(row: Row): FuelReport {
  return {
    id: s(row.id),
    stationId: s(row.station_id),
    userId: s(row.user_id) || undefined,
    grade: s(row.grade, "regular") as FuelReport["grade"],
    price: n(row.price) ?? 0,
    kind: s(row.kind, "user") as FuelReport["kind"],
    reportedAt: iso(row.reported_at) ?? new Date().toISOString(),
  };
}

// ----- profiles ---------------------------------------------------------------------

export function profileFrom(row: Row): Profile {
  const lat = n(row.home_lat);
  const lng = n(row.home_lng);
  return {
    id: s(row.id),
    handle: s(row.handle),
    displayName: s(row.display_name),
    bio: s(row.bio),
    avatarUrl: s(row.avatar_url) || undefined,
    city: s(row.city),
    state: s(row.state),
    country: s(row.country, "US"),
    home: lat !== undefined && lng !== undefined ? { lat, lng } : undefined,
    radiusMi: n(row.radius_mi) ?? 25,
    birthMonth: n(row.birth_month),
    birthDay: n(row.birth_day),
    interests: list(row.interests),
    audiences: list(row.audiences),
    feedScope: s(row.feed_scope, "near") as Profile["feedScope"],
    isPrivate: b(row.is_private),
    createdAt: iso(row.created_at) ?? new Date().toISOString(),
  };
}

export function profileRow(p: Profile): Row {
  return {
    id: p.id,
    handle: p.handle,
    display_name: p.displayName,
    bio: p.bio,
    avatar_url: p.avatarUrl ?? null,
    city: p.city,
    state: p.state,
    country: p.country,
    home_lat: p.home?.lat ?? null,
    home_lng: p.home?.lng ?? null,
    radius_mi: p.radiusMi,
    birth_month: p.birthMonth ?? null,
    birth_day: p.birthDay ?? null,
    interests: p.interests,
    audiences: p.audiences,
    feed_scope: p.feedScope,
    is_private: p.isPrivate,
    created_at: p.createdAt,
    updated_at: new Date().toISOString(),
  };
}

export function collectionFrom(row: Row): Collection {
  return {
    id: s(row.id),
    userId: s(row.user_id),
    name: s(row.name),
    description: s(row.description),
    autoKey: s(row.auto_key) || undefined,
    coverUrl: s(row.cover_url) || undefined,
    isPublic: b(row.is_public),
    copiedFrom: s(row.copied_from) || undefined,
    itemCount: n(row.item_count) ?? 0,
    followCount: n(row.follow_count) ?? 0,
    createdAt: iso(row.created_at) ?? new Date().toISOString(),
    updatedAt: iso(row.updated_at) ?? new Date().toISOString(),
  };
}

export function itemFrom(row: Row): CollectionItem {
  return {
    id: s(row.id),
    collectionId: s(row.collection_id),
    userId: s(row.user_id),
    kind: s(row.kind, "place") as TargetKind,
    targetId: s(row.target_id),
    note: s(row.note),
    snapshot: (row.snapshot && typeof row.snapshot === "object" ? row.snapshot : {}) as Record<string, unknown>,
    createdAt: iso(row.created_at) ?? new Date().toISOString(),
  };
}

export function postFrom(row: Row): Post {
  return {
    id: s(row.id),
    userId: s(row.user_id),
    kind: s(row.kind, "place") as "place" | "event",
    targetId: s(row.target_id),
    body: s(row.body),
    photoUrl: s(row.photo_url) || undefined,
    likeCount: n(row.like_count) ?? 0,
    commentCount: n(row.comment_count) ?? 0,
    removed: b(row.removed),
    createdAt: iso(row.created_at) ?? new Date().toISOString(),
  };
}

export function submissionFrom(row: Row): Submission {
  return {
    id: s(row.id),
    userId: s(row.user_id),
    kind: s(row.kind, "place") as Submission["kind"],
    payload: (row.payload && typeof row.payload === "object" ? row.payload : {}) as Record<string, unknown>,
    status: s(row.status, "pending") as Submission["status"],
    duplicateOf: s(row.duplicate_of) || undefined,
    reviewerId: s(row.reviewer_id) || undefined,
    reviewerNote: s(row.reviewer_note),
    publishedId: s(row.published_id) || undefined,
    createdAt: iso(row.created_at) ?? new Date().toISOString(),
    reviewedAt: iso(row.reviewed_at),
  };
}

// ----- bootstrap --------------------------------------------------------------------------

/**
 * The plant, as a promise rather than a flag.
 *
 * A boolean flag was wrong and the browser found it in thirty seconds: the page
 * opens `/api/discovery` and `/api/discovery/map` at the same moment, the first
 * set the flag and started writing, the second returned from bootstrap
 * instantly and read an empty store. The map came up saying "nothing here yet"
 * over a database that was being filled as it answered.
 *
 * Holding the promise makes the second caller WAIT for the first one's plant,
 * which is what "idempotent" was supposed to mean.
 */
let planting: Promise<void> | null = null;

/**
 * Plant the starter content the first time, so the first screen is a product
 * rather than an empty shell.
 *
 * Idempotent three ways: the shared promise above, an emptiness check per table
 * so a second process does not double-plant, and the canonical-key unique index
 * as the real backstop — a concurrent plant upserts onto the same rows.
 */
export async function bootstrap(): Promise<void> {
  if (!planting) {
    planting = plant().catch((err) => {
      // A failed plant must not take the page down, and must not be remembered
      // as done — the read paths fall back to the same seed set in memory.
      console.error("[discovery] could not plant starter content:", err);
      planting = null;
    });
  }
  await planting;
}

async function plant(): Promise<void> {
  if (await isEmpty(T.places)) await T.places.upsertMany(SEED_PLACES.map(placeRow));
  if (await isEmpty(T.events)) await T.events.upsertMany(SEED_EVENTS.map(eventRow));
  if (await isEmpty(T.deals)) await T.deals.upsertMany(SEED_DEALS.map(dealRow));
  if (await isEmpty(T.birthdayOffers)) {
    // The publish gate applies to our own seed too. An offer that cannot pass
    // it is a bug in the seed, not something to wave through.
    const ok = SEED_BIRTHDAY_OFFERS.filter((o) => {
      const verdict = publishable(o);
      if (!verdict.ok) console.error(`[discovery] seed offer rejected (${o.merchant}): ${verdict.why}`);
      return verdict.ok;
    });
    await T.birthdayOffers.upsertMany(ok.map(offerRow));
  }
  if (await isEmpty(T.providers)) await T.providers.upsertMany(SEED_PROVIDERS.map(providerRow));
}

// ----- reads -----------------------------------------------------------------------------------

export interface NearQuery {
  box?: { south: number; north: number; west: number; east: number };
  categories?: CategoryId[];
  limit?: number;
}

export async function placesNear(q: NearQuery = {}): Promise<Place[]> {
  return readOr(
    async () => {
      const rows = await T.places.list({
        box: q.box,
        in: q.categories?.length ? { category: q.categories } : undefined,
        limit: q.limit ?? 500,
        order: { column: "save_count", ascending: false },
      });
      return rows.map(placeFrom);
    },
    SEED_PLACES,
    "places",
  );
}

export async function eventsNear(q: NearQuery = {}): Promise<DiscoveryEvent[]> {
  return readOr(
    async () => {
      const rows = await T.events.list({
        box: q.box,
        in: q.categories?.length ? { category: q.categories } : undefined,
        limit: q.limit ?? 500,
        order: { column: "starts_at", ascending: true },
      });
      // Events with no coordinates are excluded by a bounding box but are often
      // the community ones that matter most, so they are fetched separately
      // and filtered by town further up.
      const extra = q.box
        ? (await T.events.list({ eq: { lat: null }, limit: 200 })).map(eventFrom)
        : [];
      return [...rows.map(eventFrom), ...extra].filter(
        (e) => !e.expired && !e.cancelledAt && !(e.recurrence === "once" && hasPassed(e.endsAt, e.startsAt)),
      );
    },
    SEED_EVENTS,
    "events",
  );
}

export async function dealsNear(q: NearQuery = {}): Promise<Deal[]> {
  return readOr(
    async () => {
      const rows = await T.deals.list({ box: q.box, limit: q.limit ?? 300 });
      return rows.map(dealFrom).filter((d) => !offerExpired(d.expiresAt));
    },
    SEED_DEALS,
    "deals",
  );
}

export async function allBirthdayOffers(): Promise<BirthdayOffer[]> {
  return readOr(
    async () => (await T.birthdayOffers.list({ limit: 500 })).map(offerFrom),
    SEED_BIRTHDAY_OFFERS,
    "birthday offers",
  );
}

export async function allProviders(): Promise<RewardsProvider[]> {
  return readOr(
    async () => (await T.providers.list({ limit: 200, order: { column: "name" } })).map(providerFrom),
    SEED_PROVIDERS,
    "rewards providers",
  );
}

/**
 * Apply the audience floor.
 *
 * Called by every list read rather than by each renderer. A renderer that
 * forgets is a nightlife venue on a toddler screen, which is the one mistake
 * here with a real-world cost.
 */
export function filterAudience<T extends { category: CategoryId; adultOnly: boolean }>(
  rows: T[],
  requested: CategoryId[] | null,
): T[] {
  if (!requested || requested.length === 0) return rows;
  return rows.filter((r) => requested.some((cat) => audienceAllows(cat, r.adultOnly)));
}

// ----- profile and collections -----------------------------------------------------------------

export async function getProfile(userId: string): Promise<Profile | null> {
  const row = await T.profiles.get(userId);
  return row ? profileFrom(row) : null;
}

/**
 * The profile, creating it and its fifteen automatic collections on first
 * sight. Nothing in the app has to check "has this person been set up".
 */
export async function ensureProfile(userId: string, handle: string): Promise<Profile> {
  const existing = await getProfile(userId);
  if (existing) return existing;

  const profile: Profile = {
    id: userId,
    handle,
    displayName: handle,
    bio: "",
    city: "",
    state: "",
    country: "US",
    radiusMi: 25,
    interests: [],
    audiences: [],
    feedScope: "near",
    isPrivate: false,
    createdAt: new Date().toISOString(),
  };
  await T.profiles.upsert(profileRow(profile));
  await ensureAutoCollections(userId);
  return profile;
}

export async function ensureAutoCollections(userId: string): Promise<Collection[]> {
  const existing = (await T.collections.list({ eq: { user_id: userId }, limit: 200 })).map(collectionFrom);
  const have = new Set(existing.map((c) => c.autoKey).filter(Boolean));
  const missing = AUTO_COLLECTIONS.filter((a) => !have.has(a.key));
  if (missing.length === 0) return existing;

  const now = new Date().toISOString();
  const made: Collection[] = missing.map((a) => ({
    id: newId("coll"),
    userId,
    name: a.name,
    description: "",
    autoKey: a.key,
    isPublic: false,
    itemCount: 0,
    followCount: 0,
    createdAt: now,
    updatedAt: now,
  }));
  await T.collections.upsertMany(
    made.map((c) => ({
      id: c.id,
      user_id: c.userId,
      name: c.name,
      description: c.description,
      auto_key: c.autoKey ?? null,
      is_public: c.isPublic,
      item_count: 0,
      follow_count: 0,
      created_at: c.createdAt,
      updated_at: c.updatedAt,
    })),
  );
  return [...existing, ...made];
}

export async function listCollections(userId: string): Promise<Collection[]> {
  const rows = await T.collections.list({ eq: { user_id: userId }, limit: 300 });
  return rows.map(collectionFrom);
}

export async function listItems(collectionId: string): Promise<CollectionItem[]> {
  const rows = await T.collectionItems.list({
    eq: { collection_id: collectionId },
    limit: 1000,
    order: { column: "created_at", ascending: false },
  });
  return rows.map(itemFrom);
}

export interface SaveRequest {
  userId: string;
  kind: TargetKind;
  targetId: string;
  /** The thing being saved, for the snapshot and the classifier. */
  subject: { name: string; description?: string; category?: CategoryId; city?: string; photoUrl?: string };
  note?: string;
  /** Save into a named collection instead of the automatic one. */
  collectionId?: string;
  travel?: boolean;
}

/**
 * Save anything. One function, because the three steps must happen together.
 *
 * Returns which collection it landed in, so the UI can say "Saved to Date
 * Nights" rather than a bare tick — the feedback that makes automatic filing
 * feel deliberate rather than mysterious.
 */
/**
 * What is actually being saved, read from the row rather than the request.
 *
 * The browser used to send the name, category and town along with the save,
 * and a caller that only knew an id — the map's pin sheet, as it happens —
 * saved "Saved discovery / other / no town" into My Collections. Found by
 * pressing Save on a pin and reading the file afterwards.
 *
 * Reading the row here fixes the snapshot AND closes the smaller hole beside
 * it: the snapshot is stored text, so letting the client write it let anybody
 * put anything in their own library under a real listing's id.
 */
export async function subjectFor(
  kind: TargetKind,
  targetId: string,
): Promise<SaveRequest["subject"] | null> {
  if (kind === "place" || kind === "station") {
    const row = await T.places.get(targetId);
    if (row) {
      const p = placeFrom(row);
      return { name: p.name, description: p.description, category: p.category, city: p.where.city, photoUrl: p.photoUrl };
    }
    const st = await T.stations.get(targetId);
    if (st) {
      const s2 = stationFrom(st);
      return { name: s2.brand || s2.name, category: "gas", city: s2.city };
    }
    return null;
  }
  if (kind === "event") {
    const row = await T.events.get(targetId);
    if (!row) return null;
    const e = eventFrom(row);
    return { name: e.title, description: e.description, category: e.category, city: e.where.city, photoUrl: e.photoUrl };
  }
  if (kind === "deal") {
    const row = await T.deals.get(targetId);
    if (!row) return null;
    const d = dealFrom(row);
    return { name: d.title, description: d.description, category: "deal", city: d.city };
  }
  if (kind === "birthday") {
    const row = await T.birthdayOffers.get(targetId);
    if (!row) return null;
    const o = offerFrom(row);
    return { name: `${o.merchant} — ${o.whatYouGet}`, description: o.validNote, category: "deal", city: o.city };
  }
  return null;
}

export async function saveThing(req: SaveRequest): Promise<{ collection: Collection; item: CollectionItem }> {
  await ensureAutoCollections(req.userId);

  let collection: Collection | undefined;
  if (req.collectionId) {
    const row = await T.collections.get(req.collectionId);
    const found = row ? collectionFrom(row) : undefined;
    if (found && found.userId === req.userId) collection = found;
  }

  if (!collection) {
    const classified = classifyOffline(
      {
        name: req.subject.name,
        description: req.subject.description,
        rawCategory: req.subject.category,
        city: req.subject.city,
      },
      { kindHint: req.kind, travel: req.travel },
    );
    const all = await listCollections(req.userId);
    collection =
      all.find((c) => c.autoKey === classified.autoKey) ??
      all.find((c) => c.autoKey === "other") ??
      all[0];
  }

  if (!collection) throw new Error("No collection to save into.");

  const item: CollectionItem = {
    id: newId("item"),
    collectionId: collection.id,
    userId: req.userId,
    kind: req.kind,
    targetId: req.targetId,
    note: req.note ?? "",
    snapshot: {
      name: req.subject.name,
      category: req.subject.category ?? null,
      city: req.subject.city ?? null,
      photoUrl: req.subject.photoUrl ?? null,
      savedAt: new Date().toISOString(),
    },
    createdAt: new Date().toISOString(),
  };

  await T.collectionItems.upsert({
    id: item.id,
    collection_id: item.collectionId,
    user_id: item.userId,
    kind: item.kind,
    target_id: item.targetId,
    note: item.note,
    snapshot: item.snapshot,
    created_at: item.createdAt,
  });

  const count = await T.collectionItems.count({ eq: { collection_id: collection.id } });
  await T.collections.upsert({
    id: collection.id,
    user_id: collection.userId,
    item_count: count,
    updated_at: new Date().toISOString(),
  });
  await bumpCounter(req.kind, req.targetId, "save_count", 1);

  return { collection: { ...collection, itemCount: count }, item };
}

export async function unsaveThing(userId: string, collectionId: string, kind: string, targetId: string): Promise<void> {
  await T.collectionItems.remove({ collection_id: collectionId, kind, target_id: targetId, user_id: userId });
  const count = await T.collectionItems.count({ eq: { collection_id: collectionId } });
  await T.collections.upsert({ id: collectionId, user_id: userId, item_count: count, updated_at: new Date().toISOString() });
  await bumpCounter(kind, targetId, "save_count", -1);
}

/**
 * Bump a counter on a canonical row.
 *
 * Read-then-write rather than an atomic increment, because PostgREST has no
 * increment and the alternative is a stored procedure per counter. Two
 * simultaneous saves can therefore lose a count — acceptable for a display
 * figure that the ranker compresses logarithmically anyway, and the recount on
 * every save/unsave keeps collection counts exact where it matters.
 */
async function bumpCounter(kind: string, targetId: string, column: string, delta: number): Promise<void> {
  const table =
    kind === "place" ? T.places : kind === "event" ? T.events : kind === "deal" ? T.deals : kind === "post" ? T.posts : null;
  if (!table) return;
  try {
    const row = await table.get(targetId);
    if (!row) return;
    const current = Number(row[column]) || 0;
    await table.upsert({ id: targetId, [column]: Math.max(0, current + delta) });
  } catch (err) {
    // A counter is decoration. Losing one must never fail the save itself.
    console.error("[discovery] counter bump failed:", err);
  }
}

export { bumpCounter };
