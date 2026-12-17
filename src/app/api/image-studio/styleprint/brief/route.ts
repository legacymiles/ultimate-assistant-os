import { errorResponse, HttpError, readJson } from "@/lib/image-studio/styleprint/server/access";
import { getStyleprint } from "@/lib/image-studio/styleprint/server/store";
import { spendGate } from "@/lib/image-studio/styleprint/server/quota";
import { brief } from "@/lib/image-studio/styleprint/server/ai";
import * as v from "@/lib/image-studio/styleprint/server/validate";
import { brainToSend } from "@/lib/image-studio/styleprint/brains";

export const runtime = "nodejs";
export const maxDuration = 60;

// POST /api/image-studio/styleprint/brief
// Body: { styleprintId, message, past?: [{ role, text }], images?: dataUrl[], brain? }
// Returns: { reply, subject, ideas, offline? }
//
// The picture agent. The style is already chosen; this is the conversation
// about WHAT to make in it, and it only ever returns a subject — the style is
// applied by render() at generation time, from the style's own spec.
//
// It reads the style to check the asker may see it at all, and hands the agent
// nothing but the name, the category and the description: a model shown the
// fourteen fields writes them into the subject, and then the picture is asked
// for its own grain twice.
//
// `images` are what the person attached to the chat, read for WHAT is in them.
// `brain` is their pick from the dropdown and goes through brainToSend, which
// maps anything it does not recognise back to the free default — so there is
// no request shape that reaches a paid model without someone having chosen it.
// A data URL is capped at ~6 MB each and three of them: past that the provider
// rejects the call anyway, and a 50 MB body is a way to cost someone money.
export async function POST(req: Request) {
  try {
    const body = await readJson(req);
    const styleId = v.id(body.styleprintId, "style id");
    const message = v.prompt(body.message);
    const gate = await spendGate("direct");

    const style = await getStyleprint(styleId);
    if (!style) throw new HttpError(404, "That style isn't here.");
    // Private styles belong to their owner, and a taken-down one is readable
    // only by whoever made it. Same rule the style route applies.
    const mine = style.ownerId !== null && style.ownerId === gate.who.id;
    if (!mine && (style.visibility !== "public" || style.removed)) throw new HttpError(404, "That style isn't here.");

    const images = (Array.isArray(body.images) ? (body.images as unknown[]) : [])
      .filter((u): u is string => typeof u === "string" && /^data:image\/[a-z0-9.+-]+;base64,/i.test(u) && u.length < 6_000_000)
      .slice(0, 3);
    const brain = brainToSend(typeof body.brain === "string" ? body.brain : "");

    const past = Array.isArray(body.past)
      ? (body.past as unknown[])
          .filter((t): t is { role: string; text: string } => typeof t === "object" && t !== null && "role" in t && "text" in t)
          .map((t) => ({ role: t.role === "agent" ? ("agent" as const) : ("user" as const), text: String(t.text).slice(0, 600) }))
          .slice(-8)
      : [];

    const out = await brief({ name: style.name, description: style.description, category: style.category }, message, past, { images, model: brain });
    if (!out.offline) await gate.charge();
    return Response.json(out);
  } catch (err) {
    return errorResponse(err);
  }
}
