// ---------------------------------------------------------------------------
// My Collections — the shelves and what is on them.
//
// GET            — your collections (automatic + your own), with counts
// GET ?id=…      — one collection's items, newest first
// GET ?public=…  — somebody else's public collection, so a shared link opens
//
// The rule the brief is firm about: "A user in Ohio should not see California
// events dominating their normal feed. However, California discoveries must
// remain saved and accessible." That is why nothing here applies a location
// scope. The feed narrows; the library never does. A save you cannot find is
// not a save.
// ---------------------------------------------------------------------------

import { NextResponse } from "next/server";

import { HttpError, caller, errorResponse, str } from "@/lib/discovery/server/access";
import { T } from "@/lib/discovery/server/store";
// Creating, renaming and sharing a collection all go through the main route's
// actions, so there is one place that writes one. This route only reads.
import { bootstrap, collectionFrom, ensureAutoCollections, itemFrom, listItems } from "@/lib/discovery/server/repo";
import { hasPassed } from "@/lib/discovery/provenance";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    await bootstrap();
    const url = new URL(req.url);
    const publicId = str(url.searchParams.get("public"), 120);

    // A shared collection opens for anybody, signed in or not — that is what a
    // share link is for. Only the public flag decides, never the viewer.
    if (publicId) {
      const row = await T.collections.get(publicId);
      if (!row || !row.is_public) throw new HttpError(404, "That collection isn't shared.");
      const collection = collectionFrom(row);
      const items = await listItems(collection.id);
      return NextResponse.json({ shared: true, collection, items: items.map(decorate) });
    }

    const who = await caller();
    if (!who) {
      return NextResponse.json({
        signedIn: false,
        collections: [],
        items: [],
        note: "Sign in and everything you save is filed here automatically — restaurants, date nights, kids' things, travel, deals, the lot.",
      });
    }

    const collections = await ensureAutoCollections(who.id);
    const id = str(url.searchParams.get("id"), 120);
    if (!id) {
      return NextResponse.json({ signedIn: true, collections, items: [], note: "" });
    }

    const mine = collections.find((c) => c.id === id);
    if (!mine) {
      const row = await T.collections.get(id);
      if (!row || String(row.user_id ?? "") !== who.id) throw new HttpError(404, "That collection isn't yours.");
    }
    const items = await listItems(id);
    return NextResponse.json({ signedIn: true, collections, collectionId: id, items: items.map(decorate), note: "" });
  } catch (err) {
    return errorResponse(err, "collections");
  }
}

/**
 * What a saved thing looks like on the shelf.
 *
 * Read off the snapshot rather than the live row, so an item still reads after
 * the place it points at has been hidden — and `gone` says plainly when that
 * happened rather than showing a blank card.
 */
function decorate(item: ReturnType<typeof itemFrom>) {
  const snap = item.snapshot ?? {};
  const startsAt = typeof snap.startsAt === "string" ? snap.startsAt : undefined;
  return {
    ...item,
    title: String(snap.title ?? snap.name ?? "Saved item"),
    category: String(snap.category ?? "other"),
    city: String(snap.city ?? ""),
    photoUrl: typeof snap.photoUrl === "string" ? snap.photoUrl : undefined,
    priceTier: String(snap.priceTier ?? "unknown"),
    scheduleNote: String(snap.scheduleNote ?? ""),
    startsAt,
    adultOnly: Boolean(snap.adultOnly),
    // A past event leaves the upcoming feeds and stays right here. The label is
    // what stops it reading as something still to come.
    past: hasPassed(startsAt, typeof snap.endsAt === "string" ? snap.endsAt : undefined),
  };
}
