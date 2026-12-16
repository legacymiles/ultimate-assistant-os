import { errorResponse, HttpError, newId, readJson, requireUser, str } from "@/lib/image-studio/styleprint/server/access";
import { deleteDraft, deleteRef, getDraft, listDrafts, putDraft } from "@/lib/image-studio/styleprint/server/store";
import * as v from "@/lib/image-studio/styleprint/server/validate";
import { cleanSpec, emptySpec } from "@/lib/image-studio/styleprint/spec";
import type { StyleDraft } from "@/lib/image-studio/styleprint/types";

export const runtime = "nodejs";

// A draft is a style being made. It is NOT a Styleprint: it lives in its own
// table, is never listed in a library or on Explore, and can only ever be read
// by the account that started it. Approving one (POST
// /styleprints {action:"approve"}) is what turns it into a style.

// GET /api/image-studio/styleprint/drafts        every draft of mine
// GET /api/image-studio/styleprint/drafts?id=…   one of mine
export async function GET(req: Request) {
  try {
    const who = await requireUser("open your drafts");
    const id = new URL(req.url).searchParams.get("id");
    if (id) {
      const draft = await getDraft(v.id(id, "draft id"));
      if (!draft || draft.ownerId !== who.id) throw new HttpError(404, "That draft isn't here.");
      return Response.json({ draft });
    }
    return Response.json({ drafts: await listDrafts(who.id) });
  } catch (err) {
    return errorResponse(err);
  }
}

// POST /api/image-studio/styleprint/drafts
// Start one. With no spec it is blank, for writing a style by hand.
export async function POST(req: Request) {
  try {
    const who = await requireUser("start a style");
    const body = await readJson(req);
    const now = new Date().toISOString();
    const { spec } = body.spec ? cleanSpec(body.spec) : { spec: emptySpec() };
    const draft: StyleDraft = {
      id: newId("dr"),
      ownerId: who.id,
      name: v.name(body.name),
      description: v.description(body.description),
      category: v.category(body.category),
      spec,
      version: 1,
      history: [],
      keep: str(body.keep, 300),
      drop: str(body.drop, 300),
      referenceIds: [],
      previews: [],
      chat: [],
      origin: body.origin === "mixed" ? "mixed" : "analyzed",
      parents: [],
      createdAt: now,
      updatedAt: now,
    };
    await putDraft(draft);
    return Response.json({ draft });
  } catch (err) {
    return errorResponse(err);
  }
}

// PATCH /api/image-studio/styleprint/drafts
// Edit a draft by hand: its name, what it is for, what to keep or drop, or one
// field of its spec. The Director's own edits go through /direct, which keeps
// the version history; a hand edit on an unapproved draft does not need one.
export async function PATCH(req: Request) {
  try {
    const who = await requireUser("change a draft");
    const body = await readJson(req);
    const draft = await getDraft(v.id(body.id, "draft id"));
    if (!draft || draft.ownerId !== who.id) throw new HttpError(404, "That draft isn't here.");
    const next: StyleDraft = { ...draft, updatedAt: new Date().toISOString() };
    if (body.name !== undefined) next.name = v.name(body.name);
    if (body.description !== undefined) next.description = v.description(body.description);
    if (body.category !== undefined) next.category = v.category(body.category);
    if (body.keep !== undefined) next.keep = str(body.keep, 300);
    if (body.drop !== undefined) next.drop = str(body.drop, 300);
    if (body.spec !== undefined) next.spec = cleanSpec(body.spec).spec;
    await putDraft(next);
    return Response.json({ draft: next });
  } catch (err) {
    return errorResponse(err);
  }
}

// DELETE /api/image-studio/styleprint/drafts?id=…
// Throws the draft away, and the reference pictures with it — they were
// uploaded for this one style and nothing else keeps them.
export async function DELETE(req: Request) {
  try {
    const who = await requireUser("delete a draft");
    const id = v.id(new URL(req.url).searchParams.get("id"), "draft id");
    const draft = await getDraft(id);
    if (!draft) return Response.json({ ok: true });
    if (draft.ownerId !== who.id) throw new HttpError(403, "That draft isn't yours.");
    await Promise.all(draft.referenceIds.map((r) => deleteRef(r)));
    await deleteDraft(id);
    return Response.json({ ok: true });
  } catch (err) {
    return errorResponse(err);
  }
}
