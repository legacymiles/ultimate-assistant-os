import { errorResponse, HttpError, newId, readJson, str } from "@/lib/image-studio/styleprint/server/access";
import { getDraft, putDraft, putRef } from "@/lib/image-studio/styleprint/server/store";
import { spendGate } from "@/lib/image-studio/styleprint/server/quota";
import { ingestRef } from "@/lib/image-studio/styleprint/server/images";
import { analyse } from "@/lib/image-studio/styleprint/server/ai";
import * as v from "@/lib/image-studio/styleprint/server/validate";
import type { StyleDraft } from "@/lib/image-studio/styleprint/types";

export const runtime = "nodejs";
export const maxDuration = 300;

// POST /api/image-studio/styleprint/analyse
// Body: { images: [dataUrl], hint?, draftId? }
// Returns: { draft, scrubbed, offline?, warning? }
//
// The Visual DNA extraction: read a reference picture into the fourteen
// characteristics of a reusable style. The picture is stored privately and
// never published with the style — publishing a style publishes its SPEC.
//
// Whatever the model says is run through cleanSpec() before it is stored, so
// anything that named the picture's SUBJECT (a person, their clothes, a named
// place, a prop) is removed and reported back as `scrubbed`. That is in the
// data path rather than only in the prompt, because a prompt is advice and a
// function is a rule.
export async function POST(req: Request) {
  try {
    const body = await readJson(req);
    const images = v.images(body.images);
    const gate = await spendGate("analyse");
    const now = new Date().toISOString();

    // Store the references first: the draft must point at real bytes before
    // the slow vision call, or a timeout loses the upload as well as the read.
    const referenceIds: string[] = [];
    for (const dataUrl of images) {
      const id = newId("ref");
      await ingestRef(id, dataUrl);
      await putRef(id, gate.who.id, null);
      referenceIds.push(id);
    }

    const read = await analyse(images, str(body.hint, 300), str(body.brain, 120));
    if (!read.offline) await gate.charge();

    const existing = body.draftId ? await getDraft(v.id(body.draftId, "draft id")) : null;
    if (existing && existing.ownerId !== gate.who.id) throw new HttpError(403, "That draft isn't yours.");

    const draft: StyleDraft = existing
      ? {
          ...existing,
          spec: read.spec,
          name: existing.name || read.name,
          description: existing.description || read.description,
          category: existing.category || read.category,
          referenceIds: [...existing.referenceIds, ...referenceIds].slice(0, 8),
          // A re-read replaces the look, so the proofs of the old one are stale.
          previews: [],
          updatedAt: now,
        }
      : {
          id: newId("dr"),
          ownerId: gate.who.id,
          name: read.name,
          description: read.description,
          category: read.category,
          spec: read.spec,
          version: 1,
          history: [],
          keep: str(body.keep, 300),
          drop: str(body.drop, 300),
          referenceIds,
          previews: [],
          chat: [],
          origin: "analyzed",
          parents: [],
          createdAt: now,
          updatedAt: now,
        };
    await putDraft(draft);

    return Response.json({
      draft,
      scrubbed: read.scrubbed,
      ...(read.offline ? { offline: true } : {}),
      ...(read.warning ? { warning: read.warning } : {}),
    });
  } catch (err) {
    return errorResponse(err);
  }
}
