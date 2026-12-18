// ---------------------------------------------------------------------------
// Discovery's main door: the feed on GET, every social action on POST.
//
// One route with an `action` discriminator rather than fifteen files, because
// every one of these needs the same four lines of caller resolution and the
// same error shape, and fifteen copies of that is where one of them ends up
// missing the ownership check.
//
// Only route handlers are exported from this file. Anything else exported from
// a route module passes `tsc --noEmit` and then fails `next build`, which has
// opened a red PR in this repo before.
// ---------------------------------------------------------------------------

import { NextResponse } from "next/server";

import {
  HttpError,
  bool,
  caller,
  coords as asCoords,
  errorResponse,
  int,
  newId,
  oneOf,
  readJson,
  requireUser,
  str,
  strList,
  webUrl,
} from "@/lib/discovery/server/access";
import { T } from "@/lib/discovery/server/store";
import {
  bootstrap,
  collectionFrom,
  dealsNear,
  ensureAutoCollections,
  ensureProfile,
  eventsNear,
  getProfile,
  listCollections,
  listItems,
  placesNear,
  postFrom,
  profileRow,
  saveThing,
  subjectFor,
  unsaveThing,
  bumpCounter,
} from "@/lib/discovery/server/repo";
import {
  DISMISS_REASONS,
  buildShelves,
  dismissReasonValue,
  loadDismissals,
  recordDismissal,
  viewerFrom,
} from "@/lib/discovery/server/shelves";
import { reverseGeocode } from "@/lib/discovery/server/routing";
import { canonicalKey, eventKey, findDuplicate } from "@/lib/discovery/dedupe";
import { classifyOffline } from "@/lib/discovery/classify";
import { MAP_MODES } from "@/lib/discovery/categories";
import { LOCATION_SCOPES, TIME_SCOPES, effectiveScopeId, inTimeScope, scopeFor, scopeSummary } from "@/lib/discovery/scope";
import { boundingBox } from "@/lib/friends-night-out/geo";
import { CATEGORY_IDS } from "@/lib/discovery/types";
import type { CategoryId, Profile } from "@/lib/discovery/types";
import type { LocationScope, LocationScopeId, TimeScopeId } from "@/lib/discovery/scope";

export const dynamic = "force-dynamic";

const SCOPE_IDS = LOCATION_SCOPES.map((s) => s.id);
const TIME_IDS = TIME_SCOPES.map((t) => t.id);


// ----- GET: the feed -----------------------------------------------------------

export async function GET(req: Request) {
  try {
    await bootstrap();
    const url = new URL(req.url);
    const who = await caller();

    // `Number(null)` is 0, so reading an ABSENT lat/lng straight through
    // Number() put every location-less visitor at 0°N 0°E and answered them
    // with "0 things near you". The params have to be checked for existence
    // first, not just for finiteness.
    const origin = coordParam(url, "lat", "lng");

    const profile = who ? await getProfile(who.id) : null;
    const point = origin ?? profile?.home ?? null;
    const radiusMi = profile?.radiusMi ?? 25;

    const scopeId = oneOf<LocationScopeId>(
      url.searchParams.get("scope"),
      SCOPE_IDS as LocationScopeId[],
      (profile?.feedScope === "city" ? "city" : "near") as LocationScopeId,
    );
    // With no point at all, a distance band cannot mean anything. Rather than
    // filtering everything away and showing an empty first screen, the feed
    // widens to everywhere — the location ask stays on the page. Same rule in
    // the deals, events and community routes, from the same helper.
    const location: LocationScope = scopeFor(effectiveScopeId(scopeId, point, profile?.city));

    // The bounding box is a cheap pre-filter in SQL; exact distance happens in
    // applyScope. A box wide enough for the widest band keeps one query for
    // every scope rather than one per band.
    const box = point ? boundingBox({ lat: point.lat, lon: point.lng }, Math.max(radiusMi, 110)) : undefined;

    // The time filter applies to the dated things only. A place has no date, so
    // filtering places by "this weekend" would empty the feed of everything that
    // is open every day — which is most of it.
    const timeParam = url.searchParams.get("time");
    const time: TimeScopeId | undefined = timeParam && TIME_IDS.includes(timeParam as TimeScopeId)
      ? (timeParam as TimeScopeId)
      : undefined;

    const [places, allEvents, deals] = await Promise.all([
      placesNear({ box }),
      eventsNear({ box }),
      dealsNear({ box }),
    ]);
    const events = time ? allEvents.filter((e) => inTimeScope(e, time)) : allEvents;

    let following: string[] = [];
    let followedSaves: Record<string, number> = {};
    const dismissals = who ? await loadDismissals(who.id) : { ids: new Set<string>(), categories: {} };

    if (who) {
      const followRows = await T.follows.list({ eq: { follower_id: who.id, target_kind: "user" }, limit: 500 });
      following = followRows.map((r) => String(r.target_id ?? ""));
      if (following.length > 0) {
        // What the people they follow have saved. Chunked for the same URL
        // length reason as everywhere else.
        const saved: Record<string, number> = {};
        for (let i = 0; i < following.length; i += 50) {
          const rows = await T.collectionItems.list({ in: { user_id: following.slice(i, i + 50) }, limit: 2000 });
          for (const row of rows) {
            const id = String(row.target_id ?? "");
            saved[id] = (saved[id] ?? 0) + 1;
          }
        }
        followedSaves = saved;
      }
    }

    const viewer = viewerFrom(profile, dismissals, following);
    const shelves = buildShelves({
      places,
      events,
      deals,
      viewer,
      dismissals,
      location,
      origin: point,
      homeCity: profile?.city,
      homeState: profile?.state,
      followedSaves,
    });

    const collections = who ? await listCollections(who.id) : [];
    const totalShown = shelves.reduce((n, s) => n + s.items.length, 0);

    return NextResponse.json({
      signedIn: Boolean(who),
      owner: who?.owner ?? false,
      local: who?.local ?? false,
      profile,
      collections,
      shelves,
      following,
      time: time ?? null,
      summary: scopeSummary(location, time, {
        homeCity: profile?.city,
        count: totalShown,
        hasOrigin: Boolean(point),
      }),
      scopes: LOCATION_SCOPES,
      timeScopes: TIME_SCOPES,
      modes: MAP_MODES,
      dismissReasons: DISMISS_REASONS,
      counts: { places: places.length, events: events.length, deals: deals.length },
    });
  } catch (err) {
    return errorResponse(err, "feed");
  }
}

// ----- POST: actions ---------------------------------------------------------------

export async function POST(req: Request) {
  try {
    await bootstrap();
    const body = await readJson(req);
    const action = str(body.action, 40);

    switch (action) {
      case "profile":
        return await saveProfile(body);
      case "save":
        return await save(body);
      case "unsave":
        return await unsave(body);
      case "collection":
        return await createCollection(body);
      case "copy-collection":
        return await copyCollection(body);
      case "like":
        return await like(body);
      case "follow":
        return await follow(body);
      case "comment":
        return await comment(body);
      case "post":
        return await writePost(body);
      case "submit":
        return await submit(body);
      case "report":
        return await report(body);
      case "dismiss":
        return await dismiss(body);
      default:
        throw new HttpError(400, `Unknown action "${action || "(none)"}".`);
    }
  } catch (err) {
    return errorResponse(err, "feed");
  }
}

// ----- the actions ----------------------------------------------------------------------
//
// Each is a local function, not an export: see the header on why a route module
// exports only handlers.

async function saveProfile(body: Record<string, unknown>) {
  const who = await requireUser("save your profile");
  const current = (await getProfile(who.id)) ?? (await ensureProfile(who.id, who.handle));
  const home = asCoords(body.home);

  const next: Profile = {
    ...current,
    displayName: str(body.displayName, 60) || current.displayName,
    handle: str(body.handle, 24).replace(/[^a-zA-Z0-9._-]/g, "") || current.handle,
    bio: str(body.bio, 400),
    city: str(body.city, 80),
    state: str(body.state, 40),
    country: str(body.country, 2).toUpperCase() || "US",
    home: home ?? current.home,
    radiusMi: int(body.radiusMi, 1, 500, current.radiusMi),
    // Month and day only — the year is never asked for or stored.
    birthMonth: body.birthMonth === null ? undefined : int(body.birthMonth, 1, 12, current.birthMonth ?? 0) || undefined,
    birthDay: body.birthDay === null ? undefined : int(body.birthDay, 1, 31, current.birthDay ?? 0) || undefined,
    interests: strList(body.interests, 20, 30).filter((i) => (CATEGORY_IDS as readonly string[]).includes(i)),
    audiences: strList(body.audiences, 20, 30),
    feedScope: oneOf(body.feedScope, ["near", "city", "following", "anywhere"] as const, current.feedScope),
    isPrivate: bool(body.isPrivate, current.isPrivate),
  };

  await T.profiles.upsert(profileRow(next));
  await ensureAutoCollections(who.id);
  return NextResponse.json({ profile: next });
}

async function save(body: Record<string, unknown>) {
  const who = await requireUser("save things");
  await ensureProfile(who.id, who.handle);
  const kind = oneOf(body.kind, ["place", "event", "deal", "birthday", "station", "post"] as const, "place");
  const targetId = str(body.targetId, 120);
  if (!targetId) throw new HttpError(400, "Nothing was named to save.");

  // The row is the authority. The body is only a fallback for the kinds that
  // have no table of their own (a post), and for a listing that has since been
  // removed — a save should not fail because the thing behind it went away.
  const subject = (await subjectFor(kind, targetId)) ?? {
    name: str(body.name, 200) || "Saved discovery",
    description: str(body.description, 1000),
    category: oneOf(body.category, CATEGORY_IDS, "other" as CategoryId),
    city: str(body.city, 80),
    photoUrl: webUrl(body.photoUrl) || undefined,
  };

  const result = await saveThing({
    userId: who.id,
    kind,
    targetId,
    subject,
    note: str(body.note, 1000),
    collectionId: str(body.collectionId, 120) || undefined,
    travel: bool(body.travel),
  });

  return NextResponse.json({
    saved: true,
    collection: result.collection,
    item: result.item,
    // The UI says "Saved to Date Nights", not a bare tick — automatic filing
    // only feels deliberate if it tells you where it put things.
    message: `Saved to ${result.collection.name}`,
  });
}

async function unsave(body: Record<string, unknown>) {
  const who = await requireUser("change your saves");
  const collectionId = str(body.collectionId, 120);
  const targetId = str(body.targetId, 120);
  const kind = str(body.kind, 20) || "place";
  if (!collectionId || !targetId) throw new HttpError(400, "Which save should be removed?");
  await unsaveThing(who.id, collectionId, kind, targetId);
  return NextResponse.json({ removed: true });
}

async function createCollection(body: Record<string, unknown>) {
  const who = await requireUser("make a collection");
  const name = str(body.name, 80);
  if (!name) throw new HttpError(400, "A collection needs a name.");
  const now = new Date().toISOString();
  const id = newId("coll");
  await T.collections.upsert({
    id,
    user_id: who.id,
    name,
    description: str(body.description, 400),
    auto_key: null,
    is_public: bool(body.isPublic),
    item_count: 0,
    follow_count: 0,
    created_at: now,
    updated_at: now,
  });
  return NextResponse.json({ collection: { id, name, userId: who.id, itemCount: 0 } });
}

/**
 * Copy somebody else's public collection into your own.
 *
 * The copy records `copiedFrom`, so the original keeps its credit and its
 * follower count still means something.
 */
async function copyCollection(body: Record<string, unknown>) {
  const who = await requireUser("copy a collection");
  const sourceId = str(body.collectionId, 120);
  const row = await T.collections.get(sourceId);
  if (!row) throw new HttpError(404, "That collection no longer exists.");
  const source = collectionFrom(row);
  if (!source.isPublic && source.userId !== who.id) {
    throw new HttpError(403, "That collection is private.");
  }

  const now = new Date().toISOString();
  const id = newId("coll");
  await T.collections.upsert({
    id,
    user_id: who.id,
    name: str(body.name, 80) || source.name,
    description: source.description,
    auto_key: null,
    cover_url: source.coverUrl ?? null,
    is_public: false,
    copied_from: source.id,
    item_count: 0,
    follow_count: 0,
    created_at: now,
    updated_at: now,
  });

  const items = await listItems(source.id);
  await T.collectionItems.upsertMany(
    items.map((it) => ({
      id: newId("item"),
      collection_id: id,
      user_id: who.id,
      kind: it.kind,
      target_id: it.targetId,
      note: "",
      snapshot: it.snapshot,
      created_at: now,
    })),
  );
  await T.collections.upsert({ id, user_id: who.id, item_count: items.length, updated_at: now });

  return NextResponse.json({ collection: { id, name: source.name, itemCount: items.length }, copied: items.length });
}

/** Like is a toggle — the same call twice removes it. */
async function like(body: Record<string, unknown>) {
  const who = await requireUser("like things");
  const kind = oneOf(body.kind, ["place", "event", "post", "collection", "deal"] as const, "place");
  const targetId = str(body.targetId, 120);
  if (!targetId) throw new HttpError(400, "Nothing was named to like.");

  const existing = await T.reactions.list({
    eq: { user_id: who.id, kind, target_id: targetId },
    limit: 1,
    includeRemoved: true,
  });

  if (existing.length > 0) {
    await T.reactions.remove({ user_id: who.id, kind, target_id: targetId });
    await bumpCounter(kind, targetId, "like_count", -1);
    return NextResponse.json({ liked: false });
  }

  await T.reactions.upsert({ user_id: who.id, kind, target_id: targetId, created_at: new Date().toISOString() });
  await bumpCounter(kind, targetId, "like_count", 1);
  return NextResponse.json({ liked: true });
}

async function follow(body: Record<string, unknown>) {
  const who = await requireUser("follow people");
  const targetKind = oneOf(body.targetKind, ["user", "collection"] as const, "user");
  const targetId = str(body.targetId, 120);
  if (!targetId) throw new HttpError(400, "Nobody was named to follow.");
  if (targetKind === "user" && targetId === who.id) throw new HttpError(400, "You already have your own saves.");

  const existing = await T.follows.list({
    eq: { follower_id: who.id, target_kind: targetKind, target_id: targetId },
    limit: 1,
    includeRemoved: true,
  });

  if (existing.length > 0) {
    await T.follows.remove({ follower_id: who.id, target_kind: targetKind, target_id: targetId });
    return NextResponse.json({ following: false });
  }
  await T.follows.upsert({
    follower_id: who.id,
    target_kind: targetKind,
    target_id: targetId,
    created_at: new Date().toISOString(),
  });
  return NextResponse.json({ following: true });
}

async function comment(body: Record<string, unknown>) {
  const who = await requireUser("comment");
  await ensureProfile(who.id, who.handle);
  const text = str(body.body, 2000);
  if (!text) throw new HttpError(400, "A comment needs some words.");
  const kind = oneOf(body.kind, ["place", "event", "post"] as const, "place");
  const targetId = str(body.targetId, 120);
  const id = newId("cmt");
  await T.comments.upsert({
    id,
    user_id: who.id,
    kind,
    target_id: targetId,
    body: text,
    removed: false,
    created_at: new Date().toISOString(),
  });
  if (kind === "post") await bumpCounter("post", targetId, "comment_count", 1);
  return NextResponse.json({ id });
}

async function writePost(body: Record<string, unknown>) {
  const who = await requireUser("recommend something");
  await ensureProfile(who.id, who.handle);
  const kind = oneOf(body.kind, ["place", "event"] as const, "place");
  const targetId = str(body.targetId, 120);
  if (!targetId) throw new HttpError(400, "Which place or event is this about?");
  const id = newId("post");
  await T.posts.upsert({
    id,
    user_id: who.id,
    kind,
    target_id: targetId,
    body: str(body.body, 2000),
    photo_url: webUrl(body.photoUrl) || null,
    like_count: 0,
    comment_count: 0,
    removed: false,
    created_at: new Date().toISOString(),
  });
  const row = await T.posts.get(id);
  return NextResponse.json({ post: row ? postFrom(row) : { id } });
}

/**
 * A community submission.
 *
 * Nothing goes live here. It lands as `pending` with a duplicate check already
 * run, and the owner's moderation queue decides. The brief asks for moderation
 * AND duplicate detection, and doing the detection now — while the submitter is
 * still present — is what lets the response say "we already have this one".
 */
async function submit(body: Record<string, unknown>) {
  const who = await requireUser("add a place or event");
  await ensureProfile(who.id, who.handle);

  const kind = oneOf(body.kind, ["place", "event", "deal", "birthday", "resource", "station"] as const, "place");
  const name = str(body.name, 200);
  if (!name) throw new HttpError(400, "It needs a name.");
  const point = asCoords(body.coords);

  // Fill in the town from the coordinates so the location scopes work on it.
  let city = str(body.city, 80);
  let state = str(body.state, 40);
  let address = str(body.address, 200);
  if (point && !city) {
    const place = await reverseGeocode(point);
    if (place) {
      city = city || place.city;
      state = state || place.state;
      address = address || place.address;
    }
  }

  const classified = classifyOffline(
    { name, description: str(body.description, 2000), rawCategory: str(body.category, 40), city },
    { kindHint: kind === "event" || kind === "place" ? kind : undefined },
  );

  // Duplicate check against what we already hold nearby.
  let duplicateOf: string | undefined;
  let duplicateWhy = "";
  if (point && (kind === "place" || kind === "resource")) {
    const box = boundingBox({ lat: point.lat, lon: point.lng }, 1);
    const nearby = (await placesNear({ box })).map((p) => ({ id: p.id, name: p.name, coords: p.coords }));
    const hit = findDuplicate({ name, coords: point }, nearby);
    if (hit) {
      duplicateOf = hit.row.id;
      duplicateWhy = hit.why;
    }
  }

  const id = newId("sub");
  await T.submissions.upsert({
    id,
    user_id: who.id,
    kind,
    payload: {
      name,
      description: str(body.description, 2000),
      category: classified.category,
      address,
      city,
      state,
      country: str(body.country, 2).toUpperCase() || "US",
      coords: point,
      priceTier: classified.priceTier,
      priceNote: str(body.priceNote, 200),
      adultOnly: classified.adultOnly || bool(body.adultOnly),
      ageNote: str(body.ageNote, 200),
      startsAt: str(body.startsAt, 40),
      endsAt: str(body.endsAt, 40),
      scheduleNote: str(body.scheduleNote, 200),
      recurrence: classified.recurrence,
      registrationUrl: webUrl(body.registrationUrl),
      organizer: str(body.organizer, 120),
      website: webUrl(body.website),
      photoUrl: webUrl(body.photoUrl),
      sourceUrl: webUrl(body.sourceUrl),
      tags: classified.tags,
      canonicalKey:
        point && (kind === "place" || kind === "resource" || kind === "station")
          ? canonicalKey(name, point)
          : eventKey(name, { startsAt: str(body.startsAt, 40), scheduleNote: str(body.scheduleNote, 200), coords: point ?? undefined, city }),
    },
    status: duplicateOf ? "duplicate" : "pending",
    duplicate_of: duplicateOf ?? null,
    reviewer_note: duplicateWhy,
    created_at: new Date().toISOString(),
  });

  return NextResponse.json({
    id,
    status: duplicateOf ? "duplicate" : "pending",
    duplicateOf: duplicateOf ?? null,
    message: duplicateOf
      ? `Thanks — we already have this one (${duplicateWhy}), so it's been linked to the existing listing rather than added twice.`
      : "Thanks — it's in the queue and will appear once it's been checked.",
  });
}

async function report(body: Record<string, unknown>) {
  const who = await requireUser("report something");
  const targetId = str(body.targetId, 120);
  if (!targetId) throw new HttpError(400, "What is being reported?");
  const id = newId("rep");
  await T.reports.upsert({
    id,
    user_id: who.id,
    kind: str(body.kind, 20) || "place",
    target_id: targetId,
    reason: oneOf(
      body.reason,
      ["wrong", "closed", "expired", "spam", "unsafe", "duplicate", "other"] as const,
      "other",
    ),
    detail: str(body.detail, 1000),
    status: "open",
    created_at: new Date().toISOString(),
  });
  return NextResponse.json({ id, message: "Thanks — we'll check it." });
}

async function dismiss(body: Record<string, unknown>) {
  const who = await requireUser("tune your recommendations");
  const targetId = str(body.targetId, 120);
  const reasonId = str(body.reason, 40);
  if (!targetId) throw new HttpError(400, "Which suggestion?");
  const category = oneOf(body.category, CATEGORY_IDS, "other" as CategoryId);
  await recordDismissal({
    userId: who.id,
    kind: str(body.kind, 20) || "place",
    targetId,
    shelf: str(body.shelf, 30) || "picked",
    reason: dismissReasonValue(reasonId, category),
  });
  return NextResponse.json({
    dismissed: true,
    message:
      reasonId === "not-interested"
        ? "Noted — you'll see less of that kind of thing."
        : "Noted — that one won't come back.",
  });
}

/**
 * A lat/lng pair from the query string, or null when it wasn't sent.
 *
 * Written out because the obvious one-liner is wrong: `Number(null)` is 0 and
 * `Number.isFinite(0)` is true, so a request with no location at all reads as
 * a request about the Gulf of Guinea.
 */
function coordParam(url: URL, latKey: string, lngKey: string): { lat: number; lng: number } | null {
  const rawLat = url.searchParams.get(latKey);
  const rawLng = url.searchParams.get(lngKey);
  if (rawLat === null || rawLng === null || rawLat === "" || rawLng === "") return null;
  const lat = Number(rawLat);
  const lng = Number(rawLng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
  return { lat, lng };
}
