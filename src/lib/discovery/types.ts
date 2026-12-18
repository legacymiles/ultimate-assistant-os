// ---------------------------------------------------------------------------
// Discovery — shared types.
//
// The one structural decision everything else follows: a PLACE and an EVENT are
// separate types, never one type with a nullable date. A place is open or shut
// right now; an event is upcoming or past. Collapsing them loses the question
// each is answering, and every screen would then have to re-derive which kind
// it is holding.
//
// The second decision: `Provenance` is a required field, not an optional one.
// The brief's hardest rule is that nothing unverified may read as confirmed, so
// a listing that arrives without a source cannot be constructed.
// ---------------------------------------------------------------------------

/** What kind of thing a saved item, reaction or report points at. */
export type TargetKind = "place" | "event" | "deal" | "birthday" | "station" | "post" | "collection";

// ----- provenance ------------------------------------------------------------

/**
 * Where a claim came from. Four kinds, and they are not interchangeable:
 *
 *   official  — a venue's or a city's own page said so
 *   community — a person typed it
 *   ai        — a model read a page and extracted it
 *   osm       — OpenStreetMap, for locations only (never opening hours or prices)
 *   seed      — shipped with the app as an example
 *
 * `verifiedAt` is what turns a claim into a confirmed one, and only a human
 * reviewer or a successful source re-check sets it.
 */
export type SourceKind = "community" | "official" | "ai" | "seed" | "osm";

export interface Provenance {
  kind: SourceKind;
  /** Link back to where this came from. Empty for a pure community submission. */
  url: string;
  /** Human label: "City of Columbus events", "Ticketmaster", "Added by @dana". */
  label: string;
  /** ISO. Set only when a human or a source re-check confirmed it. */
  verifiedAt?: string;
}

/** How confident the UI is allowed to sound. Derived, never stored. */
export type Confidence = "confirmed" | "reported" | "unverified" | "stale";

// ----- price -------------------------------------------------------------------

/**
 * `unknown` is a real state rather than a default to "paid".
 *
 * Community calendars almost never state a price. Rendering a guess is worse
 * than rendering nothing: someone who shows up at a $40 door expecting free is
 * more annoyed than someone who was told to check. So unknown gets its own grey
 * treatment everywhere and never borrows another tier's colour.
 */
export type PriceTier = "free" | "paid" | "donation" | "unknown";

export interface Price {
  tier: PriceTier;
  min?: number;
  max?: number;
  /** Free text straight from the source — "$10 at the door", "pay what you can". */
  note?: string;
}

// ----- geography ------------------------------------------------------------------

export interface Coords {
  lat: number;
  lng: number;
}

export interface Locality {
  address: string;
  city: string;
  state: string;
  country: string;
}

// ----- the spine ---------------------------------------------------------------------

export interface Place {
  id: string;
  /** Normalised name + rounded coords. Equal keys are the same place. */
  canonicalKey: string;
  name: string;
  category: CategoryId;
  subcategory: string;
  description: string;
  where: Locality;
  coords: Coords;
  phone: string;
  website: string;
  photoUrl?: string;
  price: Price;
  /**
   * The single audience rule kept after the 11-band filtering feature was cut:
   * an adult-only venue is excluded from family and kids reads. Two lines of
   * logic rather than a filtering system, but the platform carries toddler
   * activities and nightlife in one database, so it is not optional.
   */
  adultOnly: boolean;
  tags: string[];
  source: Provenance;
  externalId?: string;
  submittedBy?: string;
  saveCount: number;
  likeCount: number;
  removed: boolean;
  createdAt: string;
  updatedAt: string;
}

export type Recurrence = "once" | "weekly" | "monthly" | "seasonal" | "ongoing" | "limited";

export interface DiscoveryEvent {
  id: string;
  canonicalKey: string;
  placeId?: string;
  title: string;
  description: string;
  category: CategoryId;
  venueName: string;
  where: Locality;
  coords?: Coords;
  recurrence: Recurrence;
  /** "Every Saturday 9am-1pm" — shown for the recurring kinds. */
  scheduleNote: string;
  startsAt?: string;
  endsAt?: string;
  price: Price;
  adultOnly: boolean;
  ageNote: string;
  registrationUrl: string;
  organizer: string;
  photoUrl?: string;
  tags: string[];
  source: Provenance;
  externalId?: string;
  cancelledAt?: string;
  expired: boolean;
  submittedBy?: string;
  saveCount: number;
  likeCount: number;
  removed: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Occurrence {
  id: string;
  eventId: string;
  startsAt: string;
  endsAt?: string;
  cancelled: boolean;
}

// ----- deals and offers -------------------------------------------------------------

export type DealCategory =
  | "shopping"
  | "food"
  | "entertainment"
  | "service"
  | "giveaway"
  | "clearance";

export interface Deal {
  id: string;
  title: string;
  merchant: string;
  description: string;
  category: DealCategory;
  placeId?: string;
  city: string;
  state: string;
  coords?: Coords;
  discountNote: string;
  isFree: boolean;
  startsAt?: string;
  /** Absent renders as "no end date given", never as "runs forever". */
  expiresAt?: string;
  offerUrl: string;
  source: Provenance;
  submittedBy?: string;
  saveCount: number;
  removed: boolean;
  createdAt: string;
  updatedAt: string;
}

export type BirthdayCategory =
  | "food"
  | "restaurant"
  | "shopping"
  | "entertainment"
  | "beauty"
  | "experience";

/**
 * A birthday offer carries requirements no other offer has, which is why it is
 * its own type: whether you must already be a loyalty member, how far ahead you
 * had to join, and the window either side of the date.
 *
 * `source.url` must be non-empty for one of these to publish. The brief says
 * "do not invent birthday freebies" and that is enforced at the store, not left
 * to whoever is writing the seed data.
 */
export interface BirthdayOffer {
  id: string;
  merchant: string;
  whatYouGet: string;
  category: BirthdayCategory;
  isFree: boolean;
  discountNote: string;
  loyaltyRequired: boolean;
  loyaltyName: string;
  signupUrl: string;
  signupLeadDays: number;
  advanceRegistration: boolean;
  validDaysBefore: number;
  validDaysAfter: number;
  validNote: string;
  isNational: boolean;
  city: string;
  state: string;
  coords?: Coords;
  source: Provenance;
  expiresAt?: string;
  removed: boolean;
  createdAt: string;
  updatedAt: string;
}

// ----- rewards -------------------------------------------------------------------------

export type ProviderCategory = "gas" | "grocery" | "restaurant" | "retail" | "pharmacy" | "other";

/**
 * `integration` is a promise to the user, so it is deliberately narrow:
 *
 *   manual — we store what you type and nothing syncs
 *   oauth  — the provider has real account linking
 *   api    — the provider has a published API we can read a balance from
 *
 * Almost every fuel brand is `manual`, because no public loyalty API exists.
 * Saying otherwise in the UI would be the "promised automatic synchronisation"
 * the brief forbids.
 */
export interface RewardsProvider {
  id: string;
  name: string;
  category: ProviderCategory;
  logoUrl?: string;
  signupUrl: string;
  loginUrl: string;
  integration: "manual" | "oauth" | "api";
  integrationNote: string;
  hasBirthdayReward: boolean;
}

export interface Membership {
  id: string;
  userId: string;
  providerId: string;
  label: string;
  /** Last four of the member number, for recognition without decrypting. */
  hint: string;
  /** Typed by the user. Always rendered as self-reported. */
  points?: number;
  pointsNote: string;
  expiresAt?: string;
  createdAt: string;
  updatedAt: string;
}

// ----- fuel ----------------------------------------------------------------------------

export type FuelGrade = "regular" | "midgrade" | "premium" | "diesel" | "e85";

export const FUEL_GRADES: FuelGrade[] = ["regular", "midgrade", "premium", "diesel", "e85"];

export interface Station {
  id: string;
  canonicalKey: string;
  name: string;
  brand: string;
  address: string;
  city: string;
  state: string;
  coords: Coords;
  source: Provenance;
  externalId?: string;
  removed: boolean;
}

/**
 * `kind` is the honesty field. A `user` report is somebody who stood at the
 * pump; an `eia-average` is a regional average standing in for an unknown
 * station price and the UI says those words. There is no "live" kind because
 * there is no live source.
 */
export interface FuelReport {
  id: string;
  stationId: string;
  userId?: string;
  grade: FuelGrade;
  price: number;
  kind: "user" | "eia-average" | "official";
  reportedAt: string;
}

/** A station as the route planner presents it: price, detour and what it saves. */
export interface StationOnRoute {
  station: Station;
  price?: FuelReport;
  /** Miles from the route line to the station. */
  detourMi: number;
  /** Rough extra driving minutes, there and back. */
  detourMin: number;
  /** How far along the route it sits, 0-1. */
  progress: number;
  /** Dollars saved versus the most expensive option on this route. */
  savings?: number;
  /** Savings minus the fuel burned on the detour. Can be negative. */
  netSavings?: number;
}

// ----- people -------------------------------------------------------------------------------

export type FeedScope = "near" | "city" | "following" | "anywhere";

export interface Profile {
  id: string;
  handle: string;
  displayName: string;
  bio: string;
  avatarUrl?: string;
  city: string;
  state: string;
  country: string;
  home?: Coords;
  radiusMi: number;
  /** Month and day only. The year is what makes a birth date identity material. */
  birthMonth?: number;
  birthDay?: number;
  interests: string[];
  audiences: string[];
  feedScope: FeedScope;
  isPrivate: boolean;
  createdAt: string;
}

// ----- collections -------------------------------------------------------------------------------

export interface Collection {
  id: string;
  userId: string;
  name: string;
  description: string;
  /** Set on the automatic ones. The user cannot rename or delete those. */
  autoKey?: string;
  coverUrl?: string;
  isPublic: boolean;
  copiedFrom?: string;
  itemCount: number;
  followCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface CollectionItem {
  id: string;
  collectionId: string;
  userId: string;
  kind: TargetKind;
  targetId: string;
  note: string;
  /** What was saved, so the item still reads if the canonical row is removed. */
  snapshot: Record<string, unknown>;
  createdAt: string;
}

// ----- categories ---------------------------------------------------------------------------------

/**
 * One list, used by the map modes, the filters, the classifier and the
 * automatic collections. Adding a category here puts it in all four.
 */
export const CATEGORY_IDS = [
  "restaurant",
  "shopping",
  "date-night",
  "family",
  "kids",
  "baby",
  "parks",
  "concert",
  "sports",
  "nightlife",
  "church",
  "free",
  "deal",
  "gas",
  "community",
  "attraction",
  "class",
  "other",
] as const;

export type CategoryId = (typeof CATEGORY_IDS)[number];

// ----- social -----------------------------------------------------------------------------------------

export interface Post {
  id: string;
  userId: string;
  kind: "place" | "event";
  targetId: string;
  body: string;
  photoUrl?: string;
  likeCount: number;
  commentCount: number;
  removed: boolean;
  createdAt: string;
}

export interface Comment {
  id: string;
  userId: string;
  kind: "place" | "event" | "post";
  targetId: string;
  body: string;
  removed: boolean;
  createdAt: string;
}

// ----- recommendations ---------------------------------------------------------------------------------

export type ShelfId =
  | "picked"
  | "following"
  | "trending"
  | "hidden-gem"
  | "free-weekend"
  | "new"
  | "date-night"
  | "family"
  | "travel"
  | "deals";

export interface Recommendation {
  id: string;
  userId: string;
  kind: "place" | "event" | "deal" | "birthday" | "collection";
  targetId: string;
  shelf: ShelfId;
  /** Why, in words, shown to the person. Unexplained picks get ignored. */
  reason: string;
  score: number;
  dismissedAt?: string;
  dismissReason: string;
  shownAt?: string;
  createdAt: string;
}

// ----- moderation -----------------------------------------------------------------------------------------

export type SubmissionStatus = "pending" | "approved" | "rejected" | "duplicate";

export interface Submission {
  id: string;
  userId: string;
  kind: "place" | "event" | "deal" | "birthday" | "resource" | "station";
  payload: Record<string, unknown>;
  status: SubmissionStatus;
  duplicateOf?: string;
  reviewerId?: string;
  reviewerNote: string;
  publishedId?: string;
  createdAt: string;
  reviewedAt?: string;
}

export interface SourceHealth {
  id: string;
  label: string;
  ok: boolean;
  /** Shown verbatim: "needs TICKETMASTER_API_KEY". */
  reason: string;
  lastRunAt?: string;
  lastCount: number;
  lastError: string;
}
