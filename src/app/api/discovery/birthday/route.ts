// ---------------------------------------------------------------------------
// Birthday freebies.
//
// GET                      — every offer, with where it stands for you today
// POST { action: "redeem" | "unredeem", offerId }
//
// The brief: "Do not invent birthday freebies." Every row in this table came
// from a merchant's own page and carries the link; `publishable()` in
// src/lib/discovery/birthday.ts refuses to store one that does not, and the
// store calls it on every write. This route adds nothing — it reads what is
// there and works out what you must DO about it, which is the whole feature:
// an offer needing 14 days' membership, 15 days before your birthday, is a
// thing you must do today and otherwise lose.
// ---------------------------------------------------------------------------

import { NextResponse } from "next/server";

import {
  HttpError,
  caller,
  errorResponse,
  int,
  oneOf,
  readJson,
  requireUser,
  str,
} from "@/lib/discovery/server/access";
import { T } from "@/lib/discovery/server/store";
import { allBirthdayOffers, bootstrap, getProfile } from "@/lib/discovery/server/repo";
import {
  BIRTHDAY_FILTERS,
  birthdayYear,
  daysUntilBirthday,
  matchesFilter,
  offerStatus,
  sortByUrgency,
  urgencySummary,
  type Birthday,
  type BirthdayFilterId,
} from "@/lib/discovery/birthday";
import { expiryWords, provenanceBadge } from "@/lib/discovery/provenance";

export const dynamic = "force-dynamic";

const FILTER_IDS = BIRTHDAY_FILTERS.map((f) => f.id);

export async function GET(req: Request) {
  try {
    await bootstrap();
    const url = new URL(req.url);
    const who = await caller();
    const profile = who ? await getProfile(who.id) : null;

    const bd: Birthday | null =
      profile?.birthMonth && profile?.birthDay ? { month: profile.birthMonth, day: profile.birthDay } : null;

    // Which offers this person has already marked used, per year. Keyed by
    // offer so the status call can answer "you've had this one this year".
    const redeemedByOffer: Record<string, number[]> = {};
    if (who) {
      const rows = await T.redemptions.list({ eq: { user_id: who.id }, limit: 500 });
      for (const row of rows) {
        const id = String(row.offer_id ?? "");
        const year = Number(row.year ?? 0);
        if (!id || !year) continue;
        (redeemedByOffer[id] ??= []).push(year);
      }
    }

    const filter = oneOf<BirthdayFilterId>(url.searchParams.get("filter"), FILTER_IDS, "all");
    const offers = (await allBirthdayOffers()).filter((o) => matchesFilter(o, filter));

    const rows = offers.map((offer) => ({
      offer,
      status: offerStatus(offer, bd, { redeemedYears: redeemedByOffer[offer.id] }),
      badge: provenanceBadge(offer.source, "birthday"),
      expiry: expiryWords(offer.expiresAt),
      redeemedYears: redeemedByOffer[offer.id] ?? [],
    }));

    // sortByUrgency copies the array and keeps the same objects, so the badge
    // and expiry fields ride along; the cast only restores what its narrower
    // return type dropped.
    const sorted = sortByUrgency(rows) as typeof rows;

    return NextResponse.json({
      signedIn: Boolean(who),
      // Month and day only, ever. The year is the part that identifies a person,
      // and this feature does not need it (schema comment says the same).
      birthday: bd,
      daysUntil: bd ? daysUntilBirthday(bd) : null,
      birthdayYear: bd ? birthdayYear(bd) : null,
      filters: BIRTHDAY_FILTERS,
      filter,
      summary: urgencySummary(rows, bd),
      offers: sorted,
      sourceNote:
        "Every offer here links to the business's own page. We don't list a freebie we can't point at — if a merchant changes their offer, the link is how you check before you go.",
    });
  } catch (err) {
    return errorResponse(err, "birthday");
  }
}

export async function POST(req: Request) {
  try {
    await bootstrap();
    const body = await readJson(req);
    const action = oneOf(body.action, ["redeem", "unredeem"] as const, "redeem");
    const who = await requireUser("mark an offer used");

    const offerId = str(body.offerId, 120);
    if (!offerId) throw new HttpError(400, "Which offer?");
    const offer = await T.birthdayOffers.get(offerId);
    if (!offer) throw new HttpError(404, "That offer is not in the list.");

    const profile = await getProfile(who.id);
    const bd: Birthday | null =
      profile?.birthMonth && profile?.birthDay ? { month: profile.birthMonth, day: profile.birthDay } : null;
    // Fall back to the calendar year rather than refusing: somebody can mark an
    // offer used before they have filled in their birthday.
    const year = int(body.year, 2020, 2100, bd ? birthdayYear(bd) : new Date().getFullYear());

    if (action === "unredeem") {
      await T.redemptions.remove({ user_id: who.id, offer_id: offerId, year: String(year) });
      return NextResponse.json({ ok: true, redeemed: false, year });
    }

    await T.redemptions.upsert({
      user_id: who.id,
      offer_id: offerId,
      year,
      redeemed_at: new Date().toISOString(),
    });
    return NextResponse.json({
      ok: true,
      redeemed: true,
      year,
      message: `Marked used for ${year}. It'll come back on your next birthday.`,
    });
  } catch (err) {
    return errorResponse(err, "birthday");
  }
}
