import { accountsConfigured, caller, errorResponse, HttpError, ownerEmails, requirePlayer } from "@/lib/gods-army/server/access";
import { createOwn, readLegacy, readOwn, saveOwn, markWelcomed, own, SetupError } from "@/lib/gods-army/server/store";
import { sendWelcome } from "@/lib/gods-army/server/mail";
import { ownerBySetting, pickSeed, planOf, sanitizeProfile } from "@/lib/gods-army/account";
import { entitled, entitlementsFor } from "@/lib/gods-army/plan";
import { PROFILE_KEY } from "@/lib/gods-army/profile";

export const dynamic = "force-dynamic";

/**
 * The signed-in player's account and record.
 *
 * GET  — who is playing: a guest (record stays on the device), or a player with
 *        their role, plan and the record stored on their account.
 * PUT  — save the record. The first save creates the account, starting from the
 *        copy with the most progress (this device's guest record or the
 *        account's old app_state copy), and sends the welcome mail once.
 *
 * Every read and write here uses the player's own session, so row-level
 * security limits it to their own row.
 */
export async function GET() {
  if (!accountsConfigured()) return Response.json({ configured: false, signedIn: false });
  try {
    const c = await caller();
    if (!c) return Response.json({ configured: true, signedIn: false });
    const sb = await own();
    if (!sb) return Response.json({ configured: true, signedIn: false });
    const row = await readOwn(sb, c.id);
    const plan = planOf(row?.plan);
    return Response.json({
      configured: true,
      signedIn: true,
      exists: Boolean(row),
      email: c.email,
      role: c.role,
      ownerBySetting: ownerBySetting(c.email, ownerEmails()),
      plan,
      entitlements: entitlementsFor(plan),
      profile: row?.profile ?? null,
      updatedAt: row?.updatedAt ?? null,
    });
  } catch (e) {
    if (e instanceof SetupError) return Response.json({ configured: true, signedIn: true, setup: e.message }, { status: 503 });
    return errorResponse(e);
  }
}

export async function PUT(req: Request) {
  try {
    const c = await requirePlayer();
    const sb = await own();
    if (!sb) throw new HttpError(401, "Sign in to save to your account.");
    const body = (await req.json().catch(() => null)) as { profile?: unknown } | null;
    if (!body || typeof body.profile !== "object" || body.profile === null) {
      throw new HttpError(400, "Send the record as { profile }.");
    }

    const row = await readOwn(sb, c.id);
    if (!entitled(row?.plan, "cloud_save")) throw new HttpError(403, "Saving to your account is not on your plan.");

    if (!row) {
      const legacy = await readLegacy(sb, c.id, PROFILE_KEY);
      const seed = pickSeed([body.profile, legacy]);
      const created = await createOwn(sb, c.id, c.email, seed);
      if (created && c.email) {
        const { sent } = await sendWelcome(c.email, seed.handle);
        await markWelcomed(c.id).catch(() => undefined);
        return Response.json({ profile: seed, created: true, welcomed: sent });
      }
      if (created) return Response.json({ profile: seed, created: true, welcomed: false });
      // Another tab made it first; fall through and save over it like any save.
    }

    const profile = sanitizeProfile(body.profile);
    const updatedAt = await saveOwn(sb, c.id, c.email, profile);
    return Response.json({ profile, created: false, updatedAt });
  } catch (e) {
    if (e instanceof SetupError) return Response.json({ error: e.message }, { status: 503 });
    return errorResponse(e);
  }
}
