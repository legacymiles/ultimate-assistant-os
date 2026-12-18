// ---------------------------------------------------------------------------
// The rewards wallet.
//
// GET                     — the providers, and this person's cards
// POST { action: "add" | "update" | "remove" | "reveal" }
//
// Two rules from the brief are enforced here in code, not in a comment:
//
//  1  "Never store provider passwords in plain text or ask users to share
//     passwords with the AI agent."  rejectSecrets() REFUSES the whole request
//     when a password-shaped field is present, and says which field. There is
//     no password column to write one into, so there is no quiet path either.
//
//  2  "Do not promise automatic synchronization for providers that do not
//     support it."  Every provider here is integration: "manual" and says so.
//     Nothing in this app logs into Sheetz or Kroger for you, and no part of
//     this response implies that it does. Points are what YOU typed, labelled
//     as what you typed, with the date you typed it.
//
// The member number is sealed with AES-256-GCM (server/wallet.ts) and comes
// back only on an explicit reveal. Everything else sees the last four.
// ---------------------------------------------------------------------------

import { NextResponse } from "next/server";

import {
  HttpError,
  errorResponse,
  isoDate,
  num,
  oneOf,
  readJson,
  requireUser,
  str,
} from "@/lib/discovery/server/access";
import { T } from "@/lib/discovery/server/store";
import { allProviders, bootstrap, membershipFrom } from "@/lib/discovery/server/repo";
import {
  NO_KEY_NOTE,
  cleanMemberNumber,
  hintOf,
  looksLikePaymentCard,
  open as openSealed,
  rejectSecrets,
  seal,
  walletConfigured,
} from "@/lib/discovery/server/wallet";
import { newId } from "@/lib/discovery/server/access";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await bootstrap();
    const who = await requireUser("open your wallet");

    const [providers, rows] = await Promise.all([
      allProviders(),
      T.memberships.list({ eq: { user_id: who.id }, order: { column: "created_at", ascending: false }, limit: 200 }),
    ]);
    const memberships = rows.map(membershipFrom);

    return NextResponse.json({
      providers,
      memberships,
      encryption: walletConfigured()
        ? { on: true, note: "Member numbers are encrypted on the server. Only you can reveal one." }
        : { on: false, note: NO_KEY_NOTE },
      // Said once, plainly, rather than implied by an absence.
      syncNote:
        "None of these programs offer a way for an app to read your balance, so nothing here syncs by itself. Your card number is stored so you can pull it up at the till; any points figure is one you typed, shown with the date you typed it.",
      passwordNote: "We never ask for a provider password, and there is nowhere here to put one.",
    });
  } catch (err) {
    return errorResponse(err, "wallet");
  }
}

export async function POST(req: Request) {
  try {
    await bootstrap();
    const body = await readJson(req);

    // Before anything else. A password-shaped field anywhere in the body fails
    // the whole request, loudly, naming the field — rather than being quietly
    // dropped, which teaches people it was fine to send.
    const refused = rejectSecrets(body);
    if (refused) throw new HttpError(400, refused);

    const who = await requireUser("change your wallet");
    const action = oneOf(body.action, ["add", "update", "remove", "reveal"] as const, "add");

    switch (action) {
      case "add":
        return await addCard(who.id, body);
      case "update":
        return await updateCard(who.id, body);
      case "remove":
        return await removeCard(who.id, body);
      case "reveal":
        return await revealCard(who.id, body);
    }
  } catch (err) {
    return errorResponse(err, "wallet");
  }
}

/** The card the caller asked about, or 404 — never somebody else's. */
async function ownCard(userId: string, body: Record<string, unknown>) {
  const id = str(body.id, 120);
  if (!id) throw new HttpError(400, "Which card?");
  const row = await T.memberships.get(id);
  if (!row || String(row.user_id ?? "") !== userId) throw new HttpError(404, "That card isn't in your wallet.");
  return row;
}

async function addCard(userId: string, body: Record<string, unknown>) {
  const providerId = str(body.providerId, 120);
  if (!providerId) throw new HttpError(400, "Which rewards program?");
  const provider = await T.providers.get(providerId);
  if (!provider) throw new HttpError(404, "We don't have that program on file yet.");

  const raw = cleanMemberNumber(str(body.memberNumber, 64));
  if (!raw) throw new HttpError(400, "Add the member or card number from your card.");
  if (looksLikePaymentCard(raw)) {
    throw new HttpError(
      400,
      "That looks like a payment card number, not a loyalty number. This wallet is for loyalty cards only — never put a bank or credit card here.",
    );
  }
  // No wallet key is NOT a refusal. The note already said "your programmes,
  // labels and balances still save" while the route answered 503 and saved
  // nothing — the message and the behaviour disagreed, and the behaviour was
  // the worse of the two. The card is kept without its number instead: the
  // programme, the label, the balance and the last four, which is enough to
  // tell two Kroger cards apart and enough to be worth having.
  const sealed = walletConfigured();

  const now = new Date().toISOString();
  const points = num(body.points, 0, 10_000_000, NaN);
  const row = {
    id: newId("mem"),
    user_id: userId,
    provider_id: providerId,
    label: str(body.label, 80) || String(provider.name ?? "Rewards card"),
    secret_cipher: sealed ? seal(raw) : null,
    hint: hintOf(raw),
    points: Number.isFinite(points) ? points : null,
    points_note: Number.isFinite(points) ? `You entered this on ${now.slice(0, 10)}` : "",
    expires_at: isoDate(body.expiresAt) ?? null,
    created_at: now,
    updated_at: now,
  };
  await T.memberships.upsert(row);

  return NextResponse.json({
    membership: membershipFrom(row),
    message: sealed
      ? `Saved. We kept the last four (${row.hint}) on screen and encrypted the rest.`
      : `Saved without the full number — this site has no wallet key, so there is nowhere safe to put it. The programme, label, balance and last four (${row.hint}) are kept.`,
    stored: sealed ? "full" : "partial",
    note: sealed ? "" : NO_KEY_NOTE,
  });
}

async function updateCard(userId: string, body: Record<string, unknown>) {
  const row = await ownCard(userId, body);
  const now = new Date().toISOString();
  // Typed loosely on purpose: these are database rows, and narrowing them to
  // the spread's inferred shape only hides which columns exist.
  const next: Record<string, unknown> = { ...row, updated_at: now };

  if (typeof body.label === "string") next.label = str(body.label, 80) || String(next.label ?? "");
  if (body.points !== undefined) {
    const points = num(body.points, 0, 10_000_000, NaN);
    next.points = Number.isFinite(points) ? points : null;
    // The date is not decoration: a points figure with no date is the kind of
    // stale number this whole app refuses to show.
    next.points_note = Number.isFinite(points) ? `You entered this on ${now.slice(0, 10)}` : "";
  }
  if (body.expiresAt !== undefined) next.expires_at = isoDate(body.expiresAt) ?? null;

  if (typeof body.memberNumber === "string" && body.memberNumber.trim()) {
    const raw = cleanMemberNumber(body.memberNumber);
    if (looksLikePaymentCard(raw)) {
      throw new HttpError(400, "That looks like a payment card number. This wallet is for loyalty cards only.");
    }
    // Same rule as adding: with no key the number is dropped rather than the
    // whole edit refused, and the last four still change so the card on screen
    // matches the one in the person's hand.
    next.secret_cipher = walletConfigured() ? seal(raw) : null;
    next.hint = hintOf(raw);
  }

  await T.memberships.upsert(next);
  return NextResponse.json({ membership: membershipFrom(next) });
}

async function removeCard(userId: string, body: Record<string, unknown>) {
  const row = await ownCard(userId, body);
  await T.memberships.remove({ id: String(row.id) });
  return NextResponse.json({ ok: true, removed: String(row.id) });
}

async function revealCard(userId: string, body: Record<string, unknown>) {
  const row = await ownCard(userId, body);

  // Two different "no number", said differently, because the fix differs. A
  // card saved while the site had no wallet key never HAD a stored number;
  // telling that person the key has changed would send them hunting a problem
  // that is not theirs.
  if (!row.secret_cipher) {
    throw new HttpError(
      409,
      `This card was saved without its full number, because the site had no wallet key at the time. The last four (${String(row.hint ?? "")}) are all we hold — edit the card to add the number now that it can be stored.`,
    );
  }

  const value = openSealed(row.secret_cipher);
  if (!value) {
    // Honest about the one case that looks like a bug: the key changed, so the
    // number is unreadable and no amount of retrying fixes it.
    throw new HttpError(
      503,
      "We couldn't unlock that number. The server's wallet key has changed since it was saved, so it can't be read — delete the card and add it again.",
    );
  }
  return NextResponse.json({
    id: String(row.id),
    memberNumber: value,
    note: "Shown to you only. Close it when you're done at the till.",
  });
}
