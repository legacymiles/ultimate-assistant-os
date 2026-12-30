// POST /api/dtf/me/create/style — read a style out of pictures, or change one in words.
//
// Body: { message?, referenceAssetIds?, current?: ShirtStyle, brain? }
// Reply: { style, reply, changed, notes, offline? }
//
// The style that comes back is a DRAFT on the person's screen. Nothing is
// saved until they say "save it" (POST /styles { action: "save" }).
import { errorResponse, HttpError, requireUser } from "@/lib/dtf/server/access";
import { loadRefs, styleTurn } from "@/lib/dtf/server/create";
import { bumpAiUsage } from "@/lib/dtf/server/store";
import { cleanStyle } from "@/lib/dtf/create/styles";
import { brainToSend } from "@/lib/image-studio/styleprint/brains";

export const dynamic = "force-dynamic";
export const maxDuration = 280;

export async function POST(req: Request) {
  try {
    const user = await requireUser();
    // A body that is not JSON is answered with a plain 400 below, not swallowed.
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body) throw new HttpError(400, "That request arrived garbled — try again.");
    const message = typeof body.message === "string" ? body.message.trim().slice(0, 1500) : "";
    const refIds = Array.isArray(body.referenceAssetIds) ? body.referenceAssetIds.filter((x): x is string => typeof x === "string") : [];
    const current = body.current ? cleanStyle(body.current, (body.current as { updatedAt?: string }).updatedAt) : null;
    if (!refIds.length && !current && !message) throw new HttpError(400, "Drop a design whose look you love, or describe the look.");
    if (!user.owner) {
      const used = await bumpAiUsage(user.id, new Date().toISOString().slice(0, 10));
      if (used > 80) throw new HttpError(429, "That's today's AI turns — they reset at midnight UTC. Your styles are saved.");
    }
    const refs = await loadRefs(refIds, user.id);
    if (refIds.length && !refs.urls.length && !current) throw new HttpError(400, refs.notes[0] ?? "That picture couldn't be opened — try a PNG or JPG.");
    const out = await styleTurn({
      refs: refs.urls,
      message,
      current,
      brain: typeof body.brain === "string" && body.brain ? brainToSend(body.brain) : undefined,
      referenceAssetId: refIds[0],
    });
    return Response.json({ ...out, notes: [...out.notes, ...refs.notes] });
  } catch (err) {
    return errorResponse(err);
  }
}
