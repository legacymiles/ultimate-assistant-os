// ---------------------------------------------------------------------------
// Events, as a list rather than as shelves.
//
// GET ?lat&lng&scope&time&category&free — what's on, nearest and soonest first
//
// Every row says where it came from: community submitted, officially sourced,
// or found by the scout. The brief is explicit that these must be told apart
// and that nothing unverified may read as confirmed, so `badge` is computed
// here from the provenance and the age of the last check — never stored as a
// flag somebody could set by hand.
// ---------------------------------------------------------------------------

import { NextResponse } from "next/server";

import { caller, errorResponse, num, oneOf, str } from "@/lib/discovery/server/access";
import { bootstrap, eventsNear, filterAudience, getProfile } from "@/lib/discovery/server/repo";
import { LOCATION_SCOPES, TIME_SCOPES, applyScope, effectiveScopeId, scopeFor, scopeSummary } from "@/lib/discovery/scope";
import { agoWords, daysSince, hasPassed, provenanceBadge, sourceLabel } from "@/lib/discovery/provenance";
import { CATEGORY_IDS } from "@/lib/discovery/types";
import { boundingBox } from "@/lib/friends-night-out/geo";
import type { LocationScope, LocationScopeId, TimeScopeId } from "@/lib/discovery/scope";
import type { CategoryId } from "@/lib/discovery/types";

export const dynamic = "force-dynamic";

const SCOPE_IDS = LOCATION_SCOPES.map((s) => s.id);
const TIME_IDS = TIME_SCOPES.map((t) => t.id);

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

    const timeParam = url.searchParams.get("time");
    const time = timeParam && (TIME_IDS as string[]).includes(timeParam) ? (timeParam as TimeScopeId) : undefined;

    const category = str(url.searchParams.get("category"), 40);
    const categories = (CATEGORY_IDS as readonly string[]).includes(category) ? [category as CategoryId] : undefined;
    const freeOnly = url.searchParams.get("free") === "1";

    const box = origin ? boundingBox({ lat: origin.lat, lon: origin.lng }, Math.max(profile?.radiusMi ?? 25, 110)) : undefined;
    const raw = await eventsNear({ box, categories, limit: 600 });
    const allowed = filterAudience(raw, categories ?? null);

    const scoped = applyScope(
      allowed.map((e) => ({ ...e, coords: e.coords })),
      { location, origin, time, homeCity: profile?.city, homeState: profile?.state },
    );

    const rows = scoped
      .filter(({ row }) => !freeOnly || row.price.tier === "free")
      .map(({ row, distanceMi }) => ({
        event: row,
        distanceMi,
        badge: provenanceBadge(row.source, "event"),
        // Said in words rather than implied by an icon: these three are what
        // the brief asks to be told apart.
        origin: sourceLabel(row.source.kind),
        checked: row.source.verifiedAt ? agoWords(daysSince(row.source.verifiedAt) ?? 0) : "",
        passed: hasPassed(row.startsAt, row.endsAt),
      }))
      .sort((a, b) => {
        // Soonest first; undated and recurring after the dated ones, because a
        // "every Saturday" has no single date to sort against.
        const at = a.event.startsAt ? Date.parse(a.event.startsAt) : Infinity;
        const bt = b.event.startsAt ? Date.parse(b.event.startsAt) : Infinity;
        if (at !== bt) return at - bt;
        return (a.distanceMi ?? 999) - (b.distanceMi ?? 999);
      });

    return NextResponse.json({
      events: rows,
      scope: location,
      time: time ?? null,
      summary: scopeSummary(location, time, {
        homeCity: profile?.city,
        count: rows.length,
        hasOrigin: Boolean(origin),
      }),
      scopes: LOCATION_SCOPES,
      timeScopes: TIME_SCOPES,
      note:
        rows.length === 0
          ? "Nothing on in that window. Try a wider distance or a different time — and the Community tab is where you add one yourself."
          : "",
    });
  } catch (err) {
    return errorResponse(err, "events");
  }
}
