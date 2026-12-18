// ---------------------------------------------------------------------------
// Owner's desk: moderation, verification, source health, numbers.
//
// GET                                        — the queue and the dashboard
// POST { action: "approve" | "reject" | "duplicate" | "verify" | "remove"
//                | "restore" | "resolve-report" | "offer" }
//
// Owner only, twice over: requireOwner() here, and /api/discovery/admin is
// owner-gated in middleware. Nothing on this route is reachable by a signed-in
// stranger.
//
// The one thing this desk cannot do: mark something verified that nobody
// checked. "verify" writes verifiedAt with the owner's name on it, which is
// what every badge in the app reads. That is why it is a deliberate button on
// one listing at a time, and not a bulk action.
// ---------------------------------------------------------------------------

import { NextResponse } from "next/server";

import {
  HttpError,
  bool,
  errorResponse,
  isoDate,
  newId,
  oneOf,
  num,
  readJson,
  requireOwner,
  str,
  webUrl,
} from "@/lib/discovery/server/access";
import { T } from "@/lib/discovery/server/store";
import {
  bootstrap,
  dealRow,
  eventRow,
  offerRow,
  placeRow,
  stationRow,
  submissionFrom,
} from "@/lib/discovery/server/repo";
import { listHealth, sourceStatuses } from "@/lib/discovery/server/sources";
import { scoutEvents } from "@/lib/discovery/server/eventScout";
import { publishable } from "@/lib/discovery/birthday";
import { canonicalKey } from "@/lib/discovery/dedupe";
import { eiaConfigured } from "@/lib/discovery/server/fuelPrices";
import { walletConfigured } from "@/lib/discovery/server/wallet";
import { remoteConfigured } from "@/lib/discovery/server/store";
import type { CategoryId, Coords, DealCategory, Locality, Price, Provenance, Recurrence } from "@/lib/discovery/types";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    await bootstrap();
    await requireOwner();
    const url = new URL(req.url);
    const status = oneOf(url.searchParams.get("status"), ["pending", "duplicate", "approved", "rejected"] as const, "pending");

    const [subs, reports, health, counts] = await Promise.all([
      T.submissions.list({ eq: { status }, order: { column: "created_at", ascending: false }, limit: 200 }),
      T.reports.list({ eq: { status: "open" }, order: { column: "created_at", ascending: false }, limit: 200 }),
      listHealth(),
      Promise.all([
        T.places.count(),
        T.events.count(),
        T.deals.count(),
        T.birthdayOffers.count(),
        T.stations.count(),
        T.fuelReports.count(),
        T.profiles.count(),
        T.collectionItems.count(),
        T.submissions.count({ eq: { status: "pending" } }),
      ]),
    ]);

    // Health rows we have never run sit beside the ones we have, so the page
    // shows every source and what each one needs — not only the ones that ran.
    const known = new Map(health.map((h) => [h.id, h]));
    const listed = new Set(sourceStatuses().map((s) => s.id));
    const sources = [
      ...sourceStatuses().map((s) => known.get(s.id) ?? s),
      // A source that only exists once it has run — the Event Scout's feed
      // discovery and the calendars it found — is still a source, and leaving
      // it off this table is how the sweep looked like it had done nothing.
      // `scout-feeds` is the scout's own memo of which calendars answered, not
      // a source anybody needs to read — its note field holds a JSON list.
      ...health.filter((h) => !listed.has(h.id) && h.id !== "scout-feeds"),
    ];

    return NextResponse.json({
      status,
      submissions: subs.map(submissionFrom),
      reports: reports.map((r) => ({
        id: String(r.id ?? ""),
        kind: String(r.kind ?? ""),
        targetId: String(r.target_id ?? ""),
        reason: String(r.reason ?? ""),
        note: String(r.note ?? ""),
        createdAt: String(r.created_at ?? ""),
      })),
      sources,
      counts: {
        places: counts[0],
        events: counts[1],
        deals: counts[2],
        birthdayOffers: counts[3],
        stations: counts[4],
        fuelReports: counts[5],
        people: counts[6],
        saves: counts[7],
        pending: counts[8],
      },
      // What is switched on, in the owner's words rather than env-var names.
      wiring: {
        database: remoteConfigured()
          ? { on: true, note: "Supabase is connected." }
          : { on: false, note: "No Supabase keys, so everything is saved to files under .data/discovery on this machine. Fine for one person; set SUPABASE_SERVICE_ROLE_KEY before anyone else uses it." },
        wallet: walletConfigured()
          ? { on: true, note: "Rewards numbers are encrypted." }
          : { on: false, note: "Set DISCOVERY_WALLET_KEY (any 16+ character secret) before anyone saves a rewards card." },
        fuelAverages: eiaConfigured()
          ? { on: true, note: "Regional fuel averages are live from the EIA." }
          : { on: false, note: "Set EIA_API_KEY (free from eia.gov/opendata) to show regional averages where nobody has reported a pump price." },
      },
    });
  } catch (err) {
    return errorResponse(err, "admin");
  }
}

export async function POST(req: Request) {
  try {
    await bootstrap();
    const who = await requireOwner();
    const body = await readJson(req);
    const action = oneOf(
      body.action,
      ["approve", "reject", "duplicate", "verify", "remove", "restore", "resolve-report", "offer", "scout"] as const,
      "approve",
    );

    switch (action) {
      case "approve":
        return await approve(who.id, body);
      case "reject":
      case "duplicate":
        return await setStatus(who.id, body, action === "reject" ? "rejected" : "duplicate");
      case "verify":
        return await verify(who.id, body);
      case "remove":
      case "restore":
        return await setRemoved(body, action === "remove");
      case "resolve-report":
        return await resolveReport(who.id, body);
      case "offer":
        return await addOffer(who.id, body);
      case "scout":
        return await runScout(body);
    }
  } catch (err) {
    return errorResponse(err, "admin");
  }
}

/**
 * Run the Event Scout over an area.
 *
 * Owner-only and never on a timer: a sweep is a lot of other people's
 * bandwidth, and the owner should be the one who decides when it happens and
 * sees what it brought back. Nothing it files is marked confirmed.
 */
async function runScout(body: Record<string, unknown>) {
  const lat = num(body.lat, -90, 90, 0);
  const lng = num(body.lng, -180, 180, 0);
  if (lat === 0 && lng === 0) {
    throw new HttpError(400, "Say where to look: the scout reads calendars published around a point.");
  }
  const radiusMi = num(body.radiusMi, 1, 60, 25);
  const result = await scoutEvents({ lat, lng }, radiusMi);
  return NextResponse.json({ ok: true, ...result });
}

/** Which table a listing kind lives in. One map, so nothing can disagree. */
const TABLES = {
  place: T.places,
  event: T.events,
  deal: T.deals,
  birthday: T.birthdayOffers,
  station: T.stations,
} as const;

type ListingKind = keyof typeof TABLES;
const LISTING_KINDS = Object.keys(TABLES) as ListingKind[];

/** The TTL subject a kind is judged against. Mirrors VERIFY_TTL_DAYS. */
function subjectOf(kind: ListingKind): string {
  return kind === "birthday" ? "birthday" : kind;
}

async function approve(reviewerId: string, body: Record<string, unknown>) {
  const id = str(body.id, 120);
  const row = await T.submissions.get(id);
  if (!row) throw new HttpError(404, "That submission is gone.");
  const sub = submissionFrom(row);
  if (sub.status === "approved") throw new HttpError(400, "That one is already published.");

  const p = sub.payload;
  const now = new Date().toISOString();
  const coords = (p.coords ?? undefined) as Coords | undefined;
  const where: Locality = {
    address: String(p.address ?? ""),
    city: String(p.city ?? ""),
    state: String(p.state ?? ""),
    country: String(p.country ?? "US"),
  };
  const price: Price = {
    tier: (String(p.priceTier ?? "unknown") as Price["tier"]) || "unknown",
    note: String(p.priceNote ?? ""),
  };
  // The person who sent it is the source. Published, not confirmed: the owner
  // pressing Approve says "worth showing", and Verify is the separate button
  // that says "I checked it". Conflating the two is how unverified information
  // ends up presented as fact.
  const source: Provenance = {
    kind: "community",
    url: String(p.sourceUrl ?? ""),
    label: `Added by a member`,
    verifiedAt: bool(body.alsoVerify) ? now : undefined,
  };

  let publishedId = "";
  if (sub.kind === "event") {
    publishedId = newId("ev");
    await T.events.upsert(
      eventRow({
        id: publishedId,
        canonicalKey: String(p.canonicalKey ?? publishedId),
        title: String(p.name ?? ""),
        description: String(p.description ?? ""),
        category: String(p.category ?? "event") as CategoryId,
        venueName: String(p.venueName ?? ""),
        where,
        coords,
        recurrence: String(p.recurrence ?? "once") as Recurrence,
        scheduleNote: String(p.scheduleNote ?? ""),
        startsAt: String(p.startsAt ?? "") || undefined,
        endsAt: String(p.endsAt ?? "") || undefined,
        price,
        adultOnly: Boolean(p.adultOnly),
        ageNote: String(p.ageNote ?? ""),
        registrationUrl: String(p.registrationUrl ?? ""),
        organizer: String(p.organizer ?? ""),
        photoUrl: String(p.photoUrl ?? "") || undefined,
        tags: Array.isArray(p.tags) ? (p.tags as string[]) : [],
        source,
        expired: false,
        submittedBy: sub.userId,
        saveCount: 0,
        likeCount: 0,
        removed: false,
        createdAt: now,
        updatedAt: now,
      }),
    );
  } else if (sub.kind === "deal") {
    publishedId = newId("deal");
    await T.deals.upsert(
      dealRow({
        id: publishedId,
        title: String(p.name ?? ""),
        merchant: String(p.organizer ?? p.name ?? ""),
        description: String(p.description ?? ""),
        category: (String(p.category ?? "other") as DealCategory) || "other",
        city: where.city,
        state: where.state,
        coords,
        discountNote: String(p.priceNote ?? ""),
        isFree: String(p.priceTier ?? "") === "free",
        expiresAt: String(p.endsAt ?? "") || undefined,
        offerUrl: String(p.sourceUrl ?? p.website ?? ""),
        source,
        submittedBy: sub.userId,
        saveCount: 0,
        removed: false,
        createdAt: now,
        updatedAt: now,
      }),
    );
  } else if (sub.kind === "station") {
    if (!coords) throw new HttpError(400, "A station needs coordinates before it can go on the map.");
    publishedId = newId("stn");
    await T.stations.upsert(
      stationRow({
        id: publishedId,
        canonicalKey: String(p.canonicalKey ?? canonicalKey(String(p.name ?? ""), coords)),
        name: String(p.name ?? ""),
        brand: String(p.organizer ?? ""),
        address: where.address,
        city: where.city,
        state: where.state,
        coords,
        source,
        removed: false,
      }),
    );
  } else {
    // place and resource both publish as places; "resource" is the category,
    // not a different entity. One place spine, as the brief asks.
    if (!coords) throw new HttpError(400, "A place needs coordinates before it can go on the map.");
    publishedId = newId("pl");
    await T.places.upsert(
      placeRow({
        id: publishedId,
        canonicalKey: String(p.canonicalKey ?? canonicalKey(String(p.name ?? ""), coords)),
        name: String(p.name ?? ""),
        category: (sub.kind === "resource" ? "community" : String(p.category ?? "food")) as CategoryId,
        subcategory: "",
        description: String(p.description ?? ""),
        where,
        coords,
        phone: "",
        website: String(p.website ?? ""),
        photoUrl: String(p.photoUrl ?? "") || undefined,
        price,
        adultOnly: Boolean(p.adultOnly),
        tags: Array.isArray(p.tags) ? (p.tags as string[]) : [],
        source,
        submittedBy: sub.userId,
        saveCount: 0,
        likeCount: 0,
        removed: false,
        createdAt: now,
        updatedAt: now,
      }),
    );
  }

  await T.submissions.upsert({
    ...row,
    status: "approved",
    reviewer_id: reviewerId,
    reviewer_note: str(body.note, 400) || String(row.reviewer_note ?? ""),
    published_id: publishedId,
    reviewed_at: now,
  });

  return NextResponse.json({
    ok: true,
    publishedId,
    verified: bool(body.alsoVerify),
    message: bool(body.alsoVerify)
      ? "Published and marked as checked by you."
      : "Published. It shows as community-reported until you verify it.",
  });
}

async function setStatus(reviewerId: string, body: Record<string, unknown>, status: "rejected" | "duplicate") {
  const id = str(body.id, 120);
  const row = await T.submissions.get(id);
  if (!row) throw new HttpError(404, "That submission is gone.");
  await T.submissions.upsert({
    ...row,
    status,
    reviewer_id: reviewerId,
    reviewer_note: str(body.note, 400) || String(row.reviewer_note ?? ""),
    duplicate_of: status === "duplicate" ? str(body.duplicateOf, 120) || row.duplicate_of || null : row.duplicate_of ?? null,
    reviewed_at: new Date().toISOString(),
  });
  return NextResponse.json({ ok: true, status });
}

async function verify(reviewerId: string, body: Record<string, unknown>) {
  const kind = oneOf<ListingKind>(body.kind, LISTING_KINDS, "place");
  const id = str(body.id, 120);
  const table = TABLES[kind];
  const row = await table.get(id);
  if (!row) throw new HttpError(404, "That listing is gone.");

  const source = (row.source && typeof row.source === "object" ? row.source : {}) as Record<string, unknown>;
  const now = new Date().toISOString();
  await table.upsert({
    ...row,
    source: { ...source, verifiedAt: now, label: String(source.label ?? "") },
    verified_at: now,
    updated_at: now,
  });

  return NextResponse.json({
    ok: true,
    verifiedAt: now,
    reviewerId,
    // The badge is time-limited on purpose. Saying so here is what stops this
    // being read as "verified forever".
    message: `Marked checked today. It reads as checked for the next ${{ community: 14, deal: 7, birthday: 120, event: 30, place: 180, station: 365 }[subjectOf(kind)] ?? 180} days, then asks to be looked at again.`,
  });
}

async function setRemoved(body: Record<string, unknown>, removed: boolean) {
  const kind = oneOf<ListingKind>(body.kind, LISTING_KINDS, "place");
  const id = str(body.id, 120);
  const table = TABLES[kind];
  const row = await table.get(id);
  if (!row) throw new HttpError(404, "That listing is gone.");
  // Hidden, never deleted: somebody may have it saved, and a save that silently
  // empties is worse than a listing marked gone.
  await table.upsert({ ...row, removed, updated_at: new Date().toISOString() });
  return NextResponse.json({ ok: true, removed });
}

async function resolveReport(reviewerId: string, body: Record<string, unknown>) {
  const id = str(body.id, 120);
  const row = await T.reports.get(id);
  if (!row) throw new HttpError(404, "That report is gone.");
  await T.reports.upsert({
    ...row,
    status: oneOf(body.outcome, ["resolved", "dismissed"] as const, "resolved"),
    reviewer_id: reviewerId,
    reviewer_note: str(body.note, 400),
    reviewed_at: new Date().toISOString(),
  });
  return NextResponse.json({ ok: true });
}

/**
 * Add a birthday offer by hand.
 *
 * The publish gate runs first and the route cannot route around it: no
 * merchant, no benefit or no source link means no offer. That is the brief's
 * "do not invent birthday freebies", enforced on the owner too.
 */
async function addOffer(reviewerId: string, body: Record<string, unknown>) {
  const now = new Date().toISOString();
  const sourceUrl = webUrl(body.sourceUrl);
  const offer = {
    id: newId("bd"),
    merchant: str(body.merchant, 120),
    whatYouGet: str(body.whatYouGet, 300),
    category: oneOf(
      body.category,
      ["food", "restaurant", "shopping", "entertainment", "beauty", "experience"] as const,
      "food",
    ),
    isFree: bool(body.isFree, true),
    discountNote: str(body.discountNote, 200),
    loyaltyRequired: bool(body.loyaltyRequired),
    loyaltyName: str(body.loyaltyName, 120),
    signupUrl: webUrl(body.signupUrl),
    // How many days BEFORE the birthday you must already be a member. This is
    // the number the whole "sign up today or miss it" state is computed from,
    // so a wrong one here is a missed freebie, not a cosmetic error.
    signupLeadDays: Math.max(0, Math.min(365, Number(body.signupLeadDays ?? 0) || 0)),
    advanceRegistration: bool(body.advanceRegistration),
    validDaysBefore: Math.max(0, Math.min(365, Number(body.validDaysBefore ?? 0) || 0)),
    validDaysAfter: Math.max(0, Math.min(365, Number(body.validDaysAfter ?? 0) || 0)),
    validNote: str(body.validNote, 300),
    isNational: bool(body.isNational, true),
    city: str(body.city, 80),
    state: str(body.state, 40),
    source: {
      kind: "official" as const,
      url: sourceUrl,
      label: str(body.sourceLabel, 120) || "The merchant's own page",
      verifiedAt: now,
    },
    expiresAt: isoDate(body.expiresAt),
    removed: false,
    createdAt: now,
    updatedAt: now,
  };

  const verdict = publishable(offer);
  if (!verdict.ok) throw new HttpError(400, verdict.why);

  await T.birthdayOffers.upsert(offerRow(offer));
  return NextResponse.json({ ok: true, id: offer.id, reviewerId });
}
