import { NextResponse } from "next/server";
import { financeContext } from "@/lib/finance/server/context";
import {
  listConnections,
  openConnection,
  saveConnection,
  supabaseDisconnectStore,
} from "@/lib/finance/server/store";
import { configured } from "@/lib/finance/providers/plaid/client";
import { createLinkToken, exchangePublicToken } from "@/lib/finance/providers/plaid";
import { claimSetupToken, configured as simplefinConfigured } from "@/lib/finance/providers/simplefin/client";
import { disconnectBank, disconnectMessage } from "@/lib/finance/providers/disconnect";
import { providerFor, providerStatuses } from "@/lib/finance/providers/registry";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * What is connected, and whether connecting more is possible at all.
 *
 * Never returns a token, or anything derived from one. With Plaid unconfigured
 * this answers with the reason rather than failing, so the Connect panel can
 * say which variable is missing while the rest of the folder keeps working from
 * the declared-bills ledger.
 */
export async function GET() {
  const ctx = await financeContext();
  const plaid = configured();
  if (!ctx.available) {
    return NextResponse.json({
      available: false,
      reason: ctx.reason,
      plaid: { ...plaid },
      providers: providerStatuses(),
      connections: [],
    });
  }
  try {
    return NextResponse.json({
      available: true,
      reason: "",
      plaid: { ...plaid },
      providers: providerStatuses(),
      connections: await listConnections(ctx),
    });
  } catch (e) {
    return NextResponse.json({
      available: false,
      reason: e instanceof Error ? e.message : "Could not read connections.",
      plaid: { ...plaid },
      providers: providerStatuses(),
      connections: [],
    });
  }
}

/**
 * Two steps of Plaid Link, by `action`:
 *   "token"    — mint the link token that opens Plaid's own bank picker
 *   "exchange" — swap the public token Link hands back for the stored access
 *                token, encrypted on the way in
 */
export async function POST(req: Request) {
  const ctx = await financeContext();
  if (!ctx.available) {
    return NextResponse.json({ ok: false, reason: ctx.reason }, { status: 401 });
  }
  let body: {
    action?: string;
    publicToken?: string;
    institutionName?: string;
    setupToken?: string;
  };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, reason: "Body must be JSON." }, { status: 400 });
  }

  // Each action is gated by ITS OWN provider. Gating everything on Plaid is
  // what would stop SimpleFIN being connectable at all on this machine, where
  // Plaid has no Production keys and may never get them.
  const needsPlaid = body.action === "token" || body.action === "exchange";
  if (needsPlaid) {
    const plaid = configured();
    if (!plaid.ok) return NextResponse.json({ ok: false, reason: plaid.reason }, { status: 400 });
  }

  try {
    if (body.action === "token") {
      const webhook = process.env.PLAID_WEBHOOK_URL || undefined;
      return NextResponse.json({ ok: true, linkToken: await createLinkToken(ctx.userId, webhook) });
    }

    if (body.action === "exchange") {
      if (!body.publicToken) {
        return NextResponse.json({ ok: false, reason: "No public token." }, { status: 400 });
      }
      const { accessToken, itemId } = await exchangePublicToken(body.publicToken);
      const connectionId = await saveConnection(ctx, {
        provider: "plaid",
        accessToken,
        itemId,
        institutionName: body.institutionName ?? "",
      });
      // The token is now encrypted at rest and never leaves the server again.
      return NextResponse.json({ ok: true, connectionId });
    }

    /**
     * SimpleFIN: paste the one-time setup token, get a stored connection.
     *
     * The claim is single-use, so the moment it succeeds the result MUST be
     * saved — a failure after this point costs the owner a trip back to the
     * Bridge for a fresh token. Hence nothing else happens between the two.
     *
     * The access URL carries live bank credentials, so it is never echoed back:
     * the response says which connection was made and nothing more.
     */
    if (body.action === "simplefin") {
      const sf = simplefinConfigured();
      if (!sf.ok) return NextResponse.json({ ok: false, reason: sf.reason }, { status: 400 });
      if (!body.setupToken?.trim()) {
        return NextResponse.json({ ok: false, reason: "Paste your setup token." }, { status: 400 });
      }
      const accessUrl = await claimSetupToken(body.setupToken);
      const connectionId = await saveConnection(ctx, {
        provider: "simplefin",
        accessToken: accessUrl,
        itemId: "",
        institutionName: body.institutionName?.trim() || "SimpleFIN",
      });
      return NextResponse.json({ ok: true, connectionId });
    }

    return NextResponse.json({ ok: false, reason: "Unknown action." }, { status: 400 });
  } catch (e) {
    return NextResponse.json(
      { ok: false, reason: e instanceof Error ? e.message : "The bank provider refused the request." },
      { status: 502 },
    );
  }
}

/**
 * Disconnect a bank: `?id=<connection id>`.
 *
 * Ends the link at the provider, then deletes the token, the accounts and the
 * transactions. The order, and why a provider that cannot be reached stops it,
 * is in providers/disconnect.ts.
 */
export async function DELETE(req: Request) {
  const ctx = await financeContext();
  if (!ctx.available) {
    return NextResponse.json({ ok: false, reason: ctx.reason }, { status: 401 });
  }
  const id = new URL(req.url).searchParams.get("id") ?? "";
  try {
    // Read through RLS, so an id that is not this person's is simply not found.
    const connection = (await listConnections(ctx)).find((c) => c.id === id);
    if (!connection) {
      return NextResponse.json({ ok: false, reason: "That bank is not connected." }, { status: 404 });
    }
    const provider = providerFor(connection.provider);
    // Without the provider's keys, or with a token that no longer decrypts,
    // there is nobody to ask; what is stored here is deleted all the same.
    const conn = provider?.configured().ok ? await openConnection(ctx, id).catch(() => null) : null;
    const side = await disconnectBank(provider, conn, id, supabaseDisconnectStore(ctx));
    return NextResponse.json({
      ok: true,
      message: disconnectMessage(connection.provider, connection.institutionName, side),
    });
  } catch (e) {
    const why = e instanceof Error ? e.message : "The bank provider refused the request.";
    return NextResponse.json(
      { ok: false, reason: `Not disconnected yet. Press Disconnect again in a minute to finish it. (${why})` },
      { status: 502 },
    );
  }
}
