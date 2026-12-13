import { accountsConfigured, errorResponse, HttpError, ownerEmails, requireOwner } from "@/lib/gods-army/server/access";
import { admin, countEvents, getPlayer, listPlayers, logAdminEvent, setRole, writePlayer, SetupError } from "@/lib/gods-army/server/store";
import { mailConfigured } from "@/lib/gods-army/server/mail";
import { dashboardTotals, ownerBySetting, resetRecord } from "@/lib/gods-army/account";
import { BILLING_ENABLED } from "@/lib/gods-army/plan";

export const dynamic = "force-dynamic";

/**
 * The owner's dashboard. Owner-only HERE, in the route — not just in the UI and
 * not just in middleware: the game's API is public in middleware because its
 * players are not the hub's owner, so this check is the one that counts.
 *
 * GET            — every player, the totals, and what is switched on
 * GET ?id=<uid>  — one player's whole record
 * POST { action: "reset", userId }            — wipe a record back to fresh
 * POST { action: "role", userId, role }       — make a player an owner, or back
 */
export async function GET(req: Request) {
  if (!accountsConfigured()) {
    return Response.json({ configured: false, error: "Accounts need Supabase. With no keys every record stays on its own device." }, { status: 503 });
  }
  try {
    await requireOwner();
    const id = new URL(req.url).searchParams.get("id");
    if (id) {
      const p = await getPlayer(id);
      if (!p) throw new HttpError(404, "No player with that id.");
      return Response.json(p);
    }
    const players = await listPlayers();
    const totals = dashboardTotals(players, {
      roomsOpened: await countEvents("room_opened"),
      invitesSent: await countEvents("invite_sent"),
    });
    return Response.json({
      configured: true,
      players,
      totals,
      switches: { mail: mailConfigured(), billing: BILLING_ENABLED, serverKey: Boolean(admin()) },
    });
  } catch (e) {
    if (e instanceof SetupError) return Response.json({ error: e.message }, { status: 503 });
    return errorResponse(e);
  }
}

export async function POST(req: Request) {
  if (!accountsConfigured()) return Response.json({ error: "Accounts need Supabase." }, { status: 503 });
  try {
    const me = await requireOwner();
    const body = (await req.json().catch(() => null)) as { action?: string; userId?: string; role?: string } | null;
    const userId = typeof body?.userId === "string" ? body.userId : "";
    if (!userId) throw new HttpError(400, "Which player? Send userId.");
    const p = await getPlayer(userId);
    if (!p) throw new HttpError(404, "No player with that id.");

    if (body?.action === "reset") {
      const fresh = resetRecord(p.profile);
      await writePlayer(userId, fresh);
      await logAdminEvent(userId, "reset", { by: me.id, matches: p.row.matches, faith: p.row.faith });
      return Response.json({ ok: true, profile: fresh });
    }

    if (body?.action === "role") {
      const role = body.role === "owner" ? "owner" : body.role === "player" ? "player" : null;
      if (!role) throw new HttpError(400, "Role is owner or player.");
      if (role === "player" && userId === me.id) throw new HttpError(400, "You can't remove your own owner role — another owner has to.");
      if (role === "player" && ownerBySetting(p.row.email, ownerEmails())) {
        throw new HttpError(400, "This owner is set on the server (owner emails), so the dashboard can't change it.");
      }
      await setRole(userId, role);
      return Response.json({ ok: true, role });
    }

    throw new HttpError(400, "Unknown action.");
  } catch (e) {
    if (e instanceof SetupError) return Response.json({ error: e.message }, { status: 503 });
    return errorResponse(e);
  }
}
