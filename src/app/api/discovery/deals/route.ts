// ---------------------------------------------------------------------------
// Deals and local offers.
//
// GET ?lat&lng&scope&category&free
//
// Freshness matters more here than anywhere else in the app: a deal is the one
// listing people act on immediately, so the verification window is seven days
// (VERIFY_TTL_DAYS.deal) and an offer with no end date says "no end date
// given" rather than looking open-ended.
// ---------------------------------------------------------------------------

import { NextResponse } from "next/server";

import { caller, errorResponse, num, oneOf, str } from "@/lib/discovery/server/access";
import { bootstrap, dealsNear, getProfile } from "@/lib/discovery/server/repo";
import { LOCATION_SCOPES, applyScope, effectiveScopeId, scopeFor, scopeSummary } from "@/lib/discovery/scope";
import { expiryWords, offerExpired, provenanceBadge, sourceLabel } from "@/lib/discovery/provenance";
import { boundingBox } from "@/lib/friends-night-out/geo";
import type { LocationScope, LocationScopeId } from "@/lib/discovery/scope";
import type { DealCategory } from "@/lib/discovery/types";

export const dynamic = "force-dynamic";

const SCOPE_IDS = LOCATION_SCOPES.map((s) => s.id);
const DEAL_CATEGORIES = ["food", "restaurant", "shopping", "entertainment", "beauty", "experience", "gas", "other"] as const;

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
    const wantedScope = oneOf<LocationScopeId>(url.searchParams.get("scope"), SCOPE_IDS as LocationScopeId[], "mi25");
    const location: LocationScope = scopeFor(effectiveScopeId(wantedScope, origin, profile?.city));

    const category = str(url.searchParams.get("category"), 30);
    const wanted = (DEAL_CATEGORIES as readonly string[]).includes(category) ? (category as DealCategory) : null;
    const freeOnly = url.searchParams.get("free") === "1";

    const box = origin ? boundingBox({ lat: origin.lat, lon: origin.lng }, Math.max(profile?.radiusMi ?? 25, 110)) : undefined;
    const all = await dealsNear({ box, limit: 400 });

    const scoped = applyScope(all, { location, origin, homeCity: profile?.city, homeState: profile?.state });

    const rows = scoped
      .filter(({ row }) => (!wanted || row.category === wanted) && (!freeOnly || row.isFree))
      // An expired offer is dropped, not greyed out: a deal you cannot use is
      // not a deal, and leaving it on the page is what makes a list feel dead.
      .filter(({ row }) => !offerExpired(row.expiresAt))
      .map(({ row, distanceMi }) => ({
        deal: row,
        distanceMi,
        badge: provenanceBadge(row.source, "deal"),
        origin: sourceLabel(row.source.kind),
        expiry: expiryWords(row.expiresAt),
      }));

    return NextResponse.json({
      deals: rows,
      categories: DEAL_CATEGORIES,
      scopes: LOCATION_SCOPES,
      scope: location,
      summary: scopeSummary(location, undefined, {
        homeCity: profile?.city,
        count: rows.length,
        hasOrigin: Boolean(origin),
      }),
      note:
        rows.length === 0
          ? "No live offers around here yet. Deals are added by the community and by the owner, and anything past its end date drops off by itself."
          : "",
    });
  } catch (err) {
    return errorResponse(err, "deals");
  }
}
