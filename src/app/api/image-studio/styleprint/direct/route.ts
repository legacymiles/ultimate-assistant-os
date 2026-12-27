import { errorResponse, HttpError, readJson, str } from "@/lib/image-studio/styleprint/server/access";
import { getDraft, getStyleprint, putDraft, putStyleprint } from "@/lib/image-studio/styleprint/server/store";
import { spendGate } from "@/lib/image-studio/styleprint/server/quota";
import { direct } from "@/lib/image-studio/styleprint/server/ai";
import { refDataUrl } from "@/lib/image-studio/styleprint/server/images";
import { diffSpec } from "@/lib/image-studio/styleprint/spec";
import * as v from "@/lib/image-studio/styleprint/server/validate";

export const runtime = "nodejs";
// 300, matching /analyse: a Director turn now carries the reference picture,
// so it can land on the same slow free reader the read does.
export const maxDuration = 300;

// POST /api/image-studio/styleprint/direct
// Body: { draftId | styleprintId, instruction }
// Returns: { reply, spec, version, changed, diff, draft?, style? }
//
// The Style Director. One instruction in the person's own words becomes an
// edit to a few named fields, and the answer carries the field-by-field diff
// so the screen can show exactly what moved and what it used to say.
//
// Nothing is overwritten: applyEdit() mints a new version and keeps the old
// one, on a draft and on a saved style alike.
export async function POST(req: Request) {
  try {
    const body = await readJson(req);
    const instruction = v.instruction(body.instruction);
    const gate = await spendGate("direct");

    const draftId = v.optionalId(body.draftId, "draft id");
    const styleId = v.optionalId(body.styleprintId, "style id");
    if (!draftId && !styleId) throw new HttpError(400, "Say which style you're refining.");

    if (draftId) {
      const draft = await getDraft(draftId);
      if (!draft || draft.ownerId !== gate.who.id) throw new HttpError(404, "That draft isn't here.");
      // The Director looks at the reference it read, so the owner can argue
      // with it about the actual picture: "the light is harder than that",
      // "you missed the grain", "fill in the fields you left blank". The bytes
      // live in the private bucket and are read per turn rather than carried
      // in the draft, because a draft is loaded by the browser and a reference
      // picture is private forever.
      const refs = (await Promise.all(draft.referenceIds.slice(-2).map((id) => refDataUrl(id).catch(() => null)))).filter(
        (url): url is string => typeof url === "string",
      );
      const out = await direct(draft, instruction, draft.chat, undefined, refs, str(body.brain, 120));
      if (!out.offline) await gate.charge();
      const before = draft.spec;
      const next = {
        ...draft,
        spec: out.spec,
        version: out.version,
        history: out.history,
        chat: [
          ...draft.chat,
          { role: "user" as const, text: instruction, at: new Date().toISOString() },
          { role: "director" as const, text: out.reply, changed: out.changed, at: new Date().toISOString() },
        ].slice(-40),
        // The look changed, so the proofs of the old look are stale. Saying so
        // beats showing three pictures of a style that no longer exists.
        previews: out.changed.length ? [] : draft.previews,
        updatedAt: new Date().toISOString(),
      };
      await putDraft(next);
      return Response.json({
        reply: out.reply,
        spec: out.spec,
        version: out.version,
        changed: out.changed,
        diff: diffSpec(before, out.spec),
        draft: next,
        ...(out.offline ? { offline: true } : {}),
        ...(out.warning ? { warning: out.warning } : {}),
      });
    }

    const style = await getStyleprint(styleId!);
    if (!style || style.ownerId !== gate.who.id) throw new HttpError(403, "You can only refine a style you made. Remix it to make it yours.");
    const out = await direct(style, instruction, [], undefined, [], str(body.brain, 120));
    if (!out.offline) await gate.charge();
    const before = style.spec;
    const next = { ...style, spec: out.spec, version: out.version, history: out.history, updatedAt: new Date().toISOString() };
    await putStyleprint(next);
    return Response.json({
      reply: out.reply,
      spec: out.spec,
      version: out.version,
      changed: out.changed,
      diff: diffSpec(before, out.spec),
      style: next,
      ...(out.offline ? { offline: true } : {}),
      ...(out.warning ? { warning: out.warning } : {}),
    });
  } catch (err) {
    return errorResponse(err);
  }
}
