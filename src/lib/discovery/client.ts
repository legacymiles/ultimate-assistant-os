// ---------------------------------------------------------------------------
// The browser's side of Discovery: one fetch helper and the shapes the screens
// read. No React here, so the shapes can be used by anything.
//
// Every call goes to a route that already applied the audience rule, the
// provenance badges and the scope filters on the server. The browser never
// re-decides whether something may be shown — it only draws it.
// ---------------------------------------------------------------------------

import type {
  BirthdayOffer,
  Collection,
  CollectionItem,
  Deal,
  DiscoveryEvent,
  Membership,
  Place,
  Profile,
  Provenance,
  RewardsProvider,
  SourceHealth,
  Submission,
} from "./types";
import type { Shelf } from "./server/shelves";
import type { OfferStatus } from "./birthday";
import type { LocationScope, LocationScopeId, TimeScopeId } from "./scope";
import { reportCaught } from "@/lib/site-errors/client";

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

/**
 * One fetch for the whole app.
 *
 * Errors come back as a message a person can read, because every route here
 * writes one (access.ts errorResponse). A screen showing "500" is a dead end;
 * checklist rule R4 again.
 */
async function call<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      ...init,
      headers: init?.body ? { "content-type": "application/json", ...(init?.headers ?? {}) } : init?.headers,
    });
  } catch (err) {
    // The network itself. Logged, because the owner reading the crash log is
    // how a broken route gets found before a user has to mention it.
    reportCaught(err, `discovery${route(path)}/offline`);
    throw new ApiError("Couldn't reach Discovery. Check your connection and try again.", 0);
  }

  const text = await res.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }
  if (!res.ok) {
    const message =
      (data && typeof data === "object" && "error" in data && typeof (data as { error: unknown }).error === "string"
        ? (data as { error: string }).error
        : "") || `Something went wrong (${res.status}).`;
    // Our fault, not the caller's: a 400 means the request was wrong and the
    // screen is about to say so in words, which is the system working.
    if (res.status >= 500) reportCaught(new Error(message), `discovery${route(path)}/${res.status}`);
    throw new ApiError(message, res.status);
  }
  return data as T;
}

/** The route's own path, with query strings and ids stripped, for grouping. */
function route(path: string): string {
  return path.split("?")[0].replace(/^\/api\/discovery/, "") || "/";
}

export function get<T>(path: string): Promise<T> {
  return call<T>(path);
}

export function post<T>(path: string, body: Record<string, unknown>): Promise<T> {
  return call<T>(path, { method: "POST", body: JSON.stringify(body) });
}

// ----- the feed ----------------------------------------------------------------

export interface FeedResponse {
  signedIn: boolean;
  owner: boolean;
  local: boolean;
  profile: Profile | null;
  collections: Collection[];
  shelves: Shelf[];
  following: string[];
  time: TimeScopeId | null;
  summary: string;
  scopes: { id: LocationScopeId; label: string; radiusMi?: number }[];
  timeScopes: { id: TimeScopeId; label: string }[];
  modes: { id: string; label: string; categories: string[] }[];
  dismissReasons: readonly { id: string; label: string }[];
  counts: { places: number; events: number; deals: number };
}

export interface MapMarker {
  kind: "place" | "event" | "deal" | "station";
  id: string;
  title: string;
  category: string;
  hue: number;
  lat: number;
  lng: number;
  city: string;
  priceTier: string;
  distanceMi?: number;
  when?: string;
  confidence: string;
  adultOnly: boolean;
}

export interface MapResponse {
  markers: MapMarker[];
  capped: boolean;
  total: number;
  note: string;
  mode: string;
  center?: { lat: number; lng: number; label?: string };
}

// ----- fuel --------------------------------------------------------------------

export interface FuelStationView {
  id: string;
  name: string;
  brand: string;
  city: string;
  lat: number;
  lng: number;
  price: number | null;
  priceKind: string | null;
  freshness: string;
  detourMi: number;
  detourMin: number;
  progress: number;
  savings: number | null;
  netSavings: number | null;
}

export interface FuelPickView {
  key: string;
  stationId: string;
  name: string;
  city: string;
  price: number | null;
  priceKind: string | null;
  detourMi: number;
  detourMin: number;
  savings: number | null;
  netSavings: number | null;
  explanation: string;
}

export interface RouteResponse {
  from: { lat: number; lng: number; label: string };
  to: { lat: number; lng: number; label: string };
  route: { points: { lat: number; lng: number }[]; distanceMi: number; durationMin: number; exact: boolean; note: string };
  tripCostAtCheapest: number | null;
  stations: FuelStationView[];
  picks: FuelPickView[];
  priceNote: string;
  message: string;
}

// ----- birthday ----------------------------------------------------------------

export interface OfferRow {
  offer: BirthdayOffer;
  status: OfferStatus;
  badge: { text: string; level: string; hue: number };
  expiry: string;
  redeemedYears: number[];
}

export interface BirthdayResponse {
  signedIn: boolean;
  birthday: { month: number; day: number } | null;
  daysUntil: number | null;
  birthdayYear: number | null;
  filters: readonly { id: string; label: string }[];
  filter: string;
  summary: string;
  offers: OfferRow[];
  sourceNote: string;
}

// ----- wallet ------------------------------------------------------------------

export interface WalletResponse {
  providers: RewardsProvider[];
  memberships: Membership[];
  encryption: { on: boolean; note: string };
  syncNote: string;
  passwordNote: string;
}

// ----- admin -------------------------------------------------------------------

export interface AdminResponse {
  status: string;
  submissions: Submission[];
  reports: { id: string; kind: string; targetId: string; reason: string; note: string; createdAt: string }[];
  sources: SourceHealth[];
  counts: Record<string, number>;
  wiring: Record<string, { on: boolean; note: string }>;
}

// ----- shared view shapes ------------------------------------------------------

/** Anything the cards can draw. The three entities share just enough. */
export type AnyListing = Place | DiscoveryEvent | Deal;

export interface SaveResult {
  collection: Collection;
  item: CollectionItem;
  message: string;
}

export function isEvent(row: AnyListing): row is DiscoveryEvent {
  return "title" in row && "recurrence" in row;
}

export function isDeal(row: AnyListing): row is Deal {
  return "merchant" in row && "offerUrl" in row;
}

/** The provenance line, built the same way on every card. */
export function sourceLine(source: Provenance): string {
  if (source.verifiedAt) return `${source.label || "Checked"} · verified`;
  return source.label || "Source not named";
}

/**
 * Whether anybody has actually checked it — the half of provenance the
 * contributor line does NOT say.
 *
 * On a feed card the contributor already names the source ("From The
 * Connection"), so repeating the label beside it read as "From The Connection
 * · The Connection". What a reader still needs there is whether that claim has
 * been checked, and when.
 */
export function checkedLine(source: Provenance): string {
  if (!source.verifiedAt) return "Not checked yet";
  const when = new Date(source.verifiedAt);
  if (Number.isNaN(when.getTime())) return "Checked";
  return `Checked ${when.toLocaleDateString()}`;
}

export type { LocationScope };
