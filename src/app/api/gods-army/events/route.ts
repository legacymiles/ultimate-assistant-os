import { caller, errorResponse } from "@/lib/gods-army/server/access";
import { logOwnEvent, own, type PlayerEvent } from "@/lib/gods-army/server/store";

export const dynamic = "force-dynamic";

const KINDS = new Set<PlayerEvent>(["match", "room_opened"]);

/**
 * A signed-in player notes that they opened a room or finished a match, for
 * the owner's totals. Guests are not counted (nothing to tie it to) and get a
 * quiet `{ logged: false }`, never an error — the game must not care.
 */
export async function POST(req: Request) {
  try {
    const body = (await req.json().catch(() => null)) as { kind?: string; mode?: string; map?: string } | null;
    const kind = body?.kind as PlayerEvent | undefined;
    if (!kind || !KINDS.has(kind)) return Response.json({ error: "Unknown event." }, { status: 400 });
    const c = await caller();
    const sb = c ? await own() : null;
    if (!c || !sb) return Response.json({ logged: false });
    const data: Record<string, string> = {};
    if (typeof body?.mode === "string") data.mode = body.mode.slice(0, 24);
    if (typeof body?.map === "string") data.map = body.map.slice(0, 24);
    await logOwnEvent(sb, c.id, kind, data);
    return Response.json({ logged: true });
  } catch (e) {
    return errorResponse(e);
  }
}
