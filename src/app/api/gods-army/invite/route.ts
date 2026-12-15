import { errorResponse, HttpError, requirePlayer } from "@/lib/gods-army/server/access";
import { inviteeClosed, invitesToday, logOwnEvent, own, readOwn } from "@/lib/gods-army/server/store";
import { mailConfigured, sendCrewInvite } from "@/lib/gods-army/server/mail";
import { INVITES_PER_DAY, validInviteEmail, validRoomCode } from "@/lib/gods-army/account";
import { entitled } from "@/lib/gods-army/plan";

export const dynamic = "force-dynamic";

/** Without the server key the daily count lives in this instance's memory. */
const recent = new Map<string, number[]>();

/**
 * "Your crew invited you" — a signed-in player emails a friend a link (and
 * their room code, if they have a room open). Signed-in only, ten a day, never
 * to someone who turned invites off, and never to yourself.
 */
export async function POST(req: Request) {
  try {
    const c = await requirePlayer();
    const sb = await own();
    if (!sb) throw new HttpError(401, "Sign in to invite your crew.");
    const body = (await req.json().catch(() => null)) as { email?: unknown; room?: unknown } | null;
    const to = validInviteEmail(body?.email);
    if (!to) throw new HttpError(400, "That doesn't look like an email address.");
    if (to === c.email.trim().toLowerCase()) throw new HttpError(400, "That's your own address.");
    const room = body?.room ? validRoomCode(body.room) : null;

    const row = await readOwn(sb, c.id);
    if (!entitled(row?.plan, "crew_invites")) throw new HttpError(403, "Crew invites are not on your plan.");

    const day = 24 * 3600 * 1000;
    let used = await invitesToday(c.id);
    if (used === null) {
      const times = (recent.get(c.id) ?? []).filter((t) => Date.now() - t < day);
      recent.set(c.id, times);
      used = times.length;
    }
    if (used >= INVITES_PER_DAY) throw new HttpError(429, `That's ${INVITES_PER_DAY} invites today — the limit. Try again tomorrow.`);
    if (await inviteeClosed(to)) throw new HttpError(409, "That player has turned invites off.");

    const profile = row?.profile;
    const { sent } = await sendCrewInvite(to, { handle: profile?.handle ?? "A friend", crew: profile?.crew?.name ?? null }, room);
    if (sent) {
      recent.set(c.id, [...(recent.get(c.id) ?? []), Date.now()]);
      await logOwnEvent(sb, c.id, "invite_sent", room ? { room } : {}).catch(() => undefined);
    }
    return Response.json({
      sent,
      message: sent
        ? `Invite sent to ${to}.`
        : mailConfigured()
          ? "The mail service refused it. Try again in a minute."
          : "Email is switched off on this server (no mail key), so nothing was sent. Share the room link instead.",
    });
  } catch (e) {
    return errorResponse(e);
  }
}
