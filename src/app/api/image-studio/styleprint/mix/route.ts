import { canSee, errorResponse, HttpError, newId, readJson, requireUser, str } from "@/lib/image-studio/styleprint/server/access";
import { getDraft, getStyleprints, putDraft } from "@/lib/image-studio/styleprint/server/store";
import { spendGate } from "@/lib/image-studio/styleprint/server/quota";
import { blend } from "@/lib/image-studio/styleprint/server/ai";
import { draftMix, draftMixName, explainMix, normaliseInfluence, planMix } from "@/lib/image-studio/styleprint/mix";
import * as v from "@/lib/image-studio/styleprint/server/validate";
import type { FacetId, MixRequest, StyleDraft } from "@/lib/image-studio/styleprint/types";

export const runtime = "nodejs";
export const maxDuration = 180;

function locked(raw: unknown): { facet: FacetId; styleprintId: string }[] {
  const list = Array.isArray(raw) ? (raw as Record<string, unknown>[]) : [];
  return list
    .map((l) => ({ facet: str(l?.facet, 20) as FacetId, styleprintId: str(l?.styleprintId, 80) }))
    .filter((l) => l.facet && /^[A-Za-z0-9_-]{4,80}$/.test(l.styleprintId));
}

// POST /api/image-studio/styleprint/mix
// Body: { action: "plan" | "blend", parts: [{styleprintId, influence}], locked?, draftId? }
//
// "plan" costs nothing and spends no AI: it works out which parent owns which
// characteristic and writes the provenance, so the influence sliders can show
// the consequence of a move the moment it is made.
//
// "blend" is the mixing agent: it fuses each characteristic into one coherent
// instruction, weighted by influence — it does NOT concatenate the two parents'
// prompts, and where a characteristic cannot be averaged (lighting,
// composition, technique, signature) the strongest parent takes it whole and
// the provenance says what was dropped and why.
//
// The parents are read and never written. A mix is a new style; the styles it
// came from are untouched, which styleprint.test.ts asserts.
export async function POST(req: Request) {
  try {
    const body = await readJson(req);
    const action = str(body.action, 10) || "plan";
    const parts = normaliseInfluence(v.mixParts(body.parts));
    const who = await requireUser("mix styles");

    const styles = (await getStyleprints(parts.map((p) => p.styleprintId))).filter((s) => canSee(s, who));
    if (styles.length < 2) throw new HttpError(404, "At least one of those styles isn't here, or isn't shared with you.");

    const request: MixRequest = { parts, locked: locked(body.locked) };
    const plan = planMix(request, styles);
    if (!plan) throw new HttpError(400, "Those styles have nothing to mix — at least two of them need characteristics filled in.");

    if (action === "plan") {
      return Response.json({ parts: plan.parts.map((p) => ({ styleprintId: p.styleprintId, influence: p.influence, name: p.style.name })), provenance: explainMix(plan), preview: draftMix(plan) });
    }

    const gate = await spendGate("mix");
    const out = await blend(plan);
    if (!out.offline) await gate.charge();
    const now = new Date().toISOString();

    const existing = body.draftId ? await getDraft(v.id(body.draftId, "draft id")) : null;
    if (existing && existing.ownerId !== who.id) throw new HttpError(403, "That draft isn't yours.");

    const draft: StyleDraft = {
      ...(existing ?? {
        id: newId("dr"),
        ownerId: who.id,
        description: "",
        keep: "",
        drop: "",
        referenceIds: [],
        chat: [],
        history: [],
        version: 1,
        createdAt: now,
      }),
      name: v.name(body.name, existing?.name || draftMixName(plan)),
      category: v.category(body.category ?? existing?.category ?? plan.parts[0].style.category),
      spec: out.spec,
      origin: "mixed",
      parents: plan.parts.map((p) => ({ id: p.styleprintId, name: p.style.name, influence: p.influence })),
      mix: request,
      // A new blend means the old proofs are of a different style.
      previews: [],
      updatedAt: now,
    } as StyleDraft;
    await putDraft(draft);

    return Response.json({
      draft,
      provenance: out.provenance,
      ...(out.offline ? { offline: true } : {}),
      ...(out.warning ? { warning: out.warning } : {}),
    });
  } catch (err) {
    return errorResponse(err);
  }
}
