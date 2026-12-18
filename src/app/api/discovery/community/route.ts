// ---------------------------------------------------------------------------
// Community — the resources board, the people, and what you've sent in.
//
// GET ?lat&lng&scope
//
// Community resources are food pantries, toy drives, back-to-school giveaways,
// free clothing. The brief: "Prioritize timely information. Flag outdated
// listings." So these carry the shortest verification window in the app — two
// weeks — and anything past it comes back with a warning written for somebody
// who might otherwise drive across town to a closed door.
// ---------------------------------------------------------------------------

import { NextResponse } from "next/server";

import { caller, errorResponse, num, oneOf } from "@/lib/discovery/server/access";
import { T } from "@/lib/discovery/server/store";
import { bootstrap, getProfile, placesNear, profileFrom, submissionFrom } from "@/lib/discovery/server/repo";
import { LOCATION_SCOPES, applyScope, effectiveScopeId, scopeFor, scopeSummary } from "@/lib/discovery/scope";
import { provenanceBadge, resourceWarning, sourceLabel } from "@/lib/discovery/provenance";
import { CATEGORY_META } from "@/lib/discovery/categories";
import { boundingBox } from "@/lib/friends-night-out/geo";
import type { LocationScope, LocationScopeId } from "@/lib/discovery/scope";

export const dynamic = "force-dynamic";

const SCOPE_IDS = LOCATION_SCOPES.map((s) => s.id);

export async function GET(req: Request) {
  try {
    await bootstrap();
    const url = new URL(req.url);
    const who = await caller();
    const profile = who ? await getProfile(who.id) : null;

    const lat = num(url.searchParams.get("lat"), -90, 90, NaN);
    const lng = num(url.searchParams.get("lng"), -180, 180, NaN);
    const origin = Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : (profile?.home ?? null);

    // A distance band with no point to measure from empties the screen, so it
    // widens to everywhere until the person says where they are.
    const wanted = oneOf<LocationScopeId>(url.searchParams.get("scope"), SCOPE_IDS as LocationScopeId[], "mi25");
    const location: LocationScope = scopeFor(effectiveScopeId(wanted, origin, profile?.city));

    const box = origin ? boundingBox({ lat: origin.lat, lon: origin.lng }, Math.max(profile?.radiusMi ?? 25, 110)) : undefined;
    const places = await placesNear({ box, categories: ["community", "church"], limit: 300 });

    const resources = applyScope(places, {
      location,
      origin,
      homeCity: profile?.city,
      homeState: profile?.state,
    }).map(({ row, distanceMi }) => ({
      place: row,
      distanceMi,
      badge: provenanceBadge(row.source, "community"),
      origin: sourceLabel(row.source.kind),
      // null when it is current. A warning that appears on everything is a
      // warning nobody reads.
      warning: resourceWarning(row.source, row.category),
    }));

    // People to follow: whoever has a public profile, most recently joined
    // first. Small, honest, and no recommendation engine pretending to know
    // whose taste matches yours before anybody has saved anything.
    const peopleRows = await T.profiles.list({
      eq: { is_private: false },
      order: { column: "created_at", ascending: false },
      limit: 24,
    });
    const people = peopleRows
      .map(profileFrom)
      .filter((p) => p.id !== who?.id)
      .map((p) => ({
        id: p.id,
        handle: p.handle,
        displayName: p.displayName,
        bio: p.bio,
        city: p.city,
        avatarUrl: p.avatarUrl,
        interests: p.interests,
      }));

    let following: string[] = [];
    let mine: ReturnType<typeof submissionFrom>[] = [];
    if (who) {
      const [followRows, subRows] = await Promise.all([
        T.follows.list({ eq: { follower_id: who.id, target_kind: "user" }, limit: 500 }),
        T.submissions.list({ eq: { user_id: who.id }, order: { column: "created_at", ascending: false }, limit: 50 }),
      ]);
      following = followRows.map((r) => String(r.target_id ?? ""));
      mine = subRows.map(submissionFrom);
    }

    return NextResponse.json({
      signedIn: Boolean(who),
      profile,
      resources,
      people,
      following,
      submissions: mine,
      scopes: LOCATION_SCOPES,
      summary: scopeSummary(location, undefined, {
        homeCity: profile?.city,
        count: resources.length,
        hasOrigin: Boolean(origin),
      }),
      // What you can send in, named rather than left to a dropdown's labels.
      kinds: [
        { id: "place", label: "A place", hint: "A shop, park, restaurant, anything with an address" },
        { id: "event", label: "An event", hint: "One-off or recurring — say which" },
        { id: "resource", label: "A community resource", hint: "Food pantry, giveaway, free clothing" },
        { id: "deal", label: "A deal", hint: "An offer with an end date" },
        { id: "station", label: "A fuel station", hint: "One that isn't on the map yet" },
      ],
      categories: CATEGORY_META.map((c) => ({ id: c.id, label: c.label })),
      moderationNote:
        "Everything sent in is checked before it appears, and we tell you if we already have it. Nothing you add goes live straight away.",
    });
  } catch (err) {
    return errorResponse(err, "community");
  }
}
