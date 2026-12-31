// POST /api/dtf/me/create/chat — one turn with the shirt artist.
//
// Body: { mode, message, history?, brief?, drawn?, shirtColor?, styleId?, referenceAssetIds?, brain?, interview? }
// Reply: { reply, question, ideas, brief, card, notes, questions?, offline? }
//
// `interview: true` on a first idea also returns the two quick multiple-choice
// questions (src/lib/dtf/create/interview.ts); the browser walks through them.
//
// Nothing is drawn here. The artist answers with a brief (the confirm card);
// the browser draws only after the person says yes to it.
import { shirtFromWords } from "@/lib/dtf/create/brief";
import { errorResponse, HttpError, requireUser } from "@/lib/dtf/server/access";
import { allStyles, artistTurn, findStyle, loadRefs, readCreate } from "@/lib/dtf/server/create";
import { bumpAiUsage } from "@/lib/dtf/server/store";
import { cleanBrief } from "@/lib/dtf/create/brief";
import { brainToSend } from "@/lib/image-studio/styleprint/brains";
import type { CreateMode } from "@/lib/dtf/create/types";

export const dynamic = "force-dynamic";
export const maxDuration = 240;

const DAILY_TURNS = 80;

export async function POST(req: Request) {
  try {
    const user = await requireUser();
    // A body that is not JSON is answered with a plain 400 below, not swallowed.
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body) throw new HttpError(400, "That request arrived garbled — try again.");
    const mode = (["design", "portrait", "meme"].includes(String(body.mode)) ? body.mode : "design") as CreateMode;
    const message = typeof body.message === "string" ? body.message.trim().slice(0, 2000) : "";
    const refIds = Array.isArray(body.referenceAssetIds) ? body.referenceAssetIds : [];
    if (!message && !refIds.length) throw new HttpError(400, "Tell the artist what you want on the shirt.");
    if (!user.owner) {
      const used = await bumpAiUsage(user.id, new Date().toISOString().slice(0, 10));
      if (used > DAILY_TURNS) throw new HttpError(429, `That's today's ${DAILY_TURNS} artist turns — they reset at midnight UTC. Your designs and styles are all saved.`);
    }
    const doc = await readCreate(user.id);
    const style = findStyle(doc, typeof body.styleId === "string" ? body.styleId : undefined);
    const refs = await loadRefs(refIds, user.id);
    const history = (Array.isArray(body.history) ? body.history : [])
      .filter((t): t is { role: "user" | "assistant"; content: string } => !!t && typeof t === "object" && ["user", "assistant"].includes((t as { role: string }).role) && typeof (t as { content: unknown }).content === "string")
      .slice(-10);
    const out = await artistTurn({
      mode,
      message: message || "Here is my picture.",
      history,
      brief: body.brief ? cleanBrief(body.brief, mode) : null,
      drawn: body.drawn === true,
      // A colour named in the words ("for a white tee") beats the swatch left at its default.
      shirtColor: shirtFromWords(message) ?? (typeof body.shirtColor === "string" && /^#[0-9a-f]{6}$/i.test(body.shirtColor) ? body.shirtColor.toLowerCase() : undefined),
      style,
      interview: body.interview === true,
      styles: allStyles(doc),
      refs: refs.urls,
      brain: typeof body.brain === "string" && body.brain ? brainToSend(body.brain) : undefined,
    });
    return Response.json({ ...out, notes: [...out.notes, ...refs.notes] });
  } catch (err) {
    return errorResponse(err);
  }
}
