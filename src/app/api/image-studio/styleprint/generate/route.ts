import { aiConfigured } from "@/lib/ai/provider";
import { paidImagesAllowed } from "@/lib/ai/images";
import { extractResult, type Part } from "@/lib/image-studio/prompt";
import { chat } from "@/lib/image-studio/server";
import { drawFreeFirst, localBusy, localUp } from "@/lib/images/server/draw";
import { canSee, errorResponse, HttpError, newId, num, readJson } from "@/lib/image-studio/styleprint/server/access";
import { addGeneration, countUse, getDraft, getStyleprint, previewKey, putDraft, putStyleprint } from "@/lib/image-studio/styleprint/server/store";
import { spendGate } from "@/lib/image-studio/styleprint/server/quota";
import { ingestPreview } from "@/lib/image-studio/styleprint/server/images";
import * as v from "@/lib/image-studio/styleprint/server/validate";
import { PROOF_SUBJECTS, render } from "@/lib/image-studio/styleprint/render";
import { modelById, pickModel } from "@/lib/image-studio/styleprint/models";
import { summarise } from "@/lib/image-studio/styleprint/spec";
import type { Generation, StyleSpec, StyleprintPreview } from "@/lib/image-studio/styleprint/types";

export const runtime = "nodejs";
export const maxDuration = 300;

// POST /api/image-studio/styleprint/generate
// Body: { styleprintId | draftId, prompt?, proof?: 0|1|2, settings?, reference?: dataUrl, variant? }
// Returns: { image, generation?, draft?, prompt, lane } | { error }
//
// ONE image per request — a generated PNG is 1–2 MB and several would pass the
// response limit, so a batch of four is four calls from the page. Same rule as
// Inspire's generate route, for the same reason.
//
// `proof` generates one of the three fixed unrelated subjects and attaches it
// to the DRAFT instead of filing a generation: that is the evidence a style
// actually transfers rather than reproducing its reference picture, and the
// three subjects are deliberately nothing like each other.
//
// What gets sent is assembled by render(), the only place a spec meets a model.
// The screen shows the same blocks, so nobody has to guess what was sent.
export async function POST(req: Request) {
  try {
    const body = await readJson(req);
    const proof = body.proof === undefined || body.proof === null ? null : num(body.proof, 0, PROOF_SUBJECTS.length - 1, 0);
    const styleId = v.optionalId(body.styleprintId, "style id");
    const draftId = v.optionalId(body.draftId, "draft id");
    if (!styleId && !draftId) throw new HttpError(400, "Pick a Styleprint first.");

    const settings = v.settings(body.settings);
    const reference = typeof body.reference === "string" && /^data:image\/[a-z0-9.+-]+;base64,/i.test(body.reference) ? body.reference : "";
    const variant = num(body.variant, 0, 16, 0);
    const gate = await spendGate("generate");

    // ----- the style -------------------------------------------------------
    let spec: StyleSpec;
    let styleName = "";
    let styleVersion = 0;
    const draft = draftId ? await getDraft(draftId) : null;
    const style = styleId ? await getStyleprint(styleId) : null;
    if (draft) {
      if (draft.ownerId !== gate.who.id) throw new HttpError(403, "That draft isn't yours.");
      spec = draft.spec;
      styleName = draft.name || "Untitled style";
      styleVersion = draft.version;
    } else if (style) {
      if (!canSee(style, gate.who)) throw new HttpError(404, "That style isn't here, or isn't shared with you.");
      spec = style.spec;
      styleName = style.name;
      styleVersion = style.version;
    } else {
      throw new HttpError(404, "That style isn't here.");
    }

    // ----- the subject -----------------------------------------------------
    const subject = proof !== null ? PROOF_SUBJECTS[proof] : v.prompt(body.prompt);
    if (!subject) throw new HttpError(400, "Say what you want a picture of.");

    // ----- the model -------------------------------------------------------
    //
    // `localReady` is the owner's TAB saying it can reach WanGP on 127.0.0.1.
    // It matters because this route cannot: the site runs on a Cloudflare
    // Worker, so `localUp()` probes the worker's own loopback and has answered
    // "no" for every request since the hub left Vercel — which is why
    // Styleprint could never draw at all (owner, 17 Dec 2026: "i cant even
    // generate a image on style print"). The browser is on the machine the
    // card is in; it probes, draws, and posts the bytes back as `image`.
    // See src/lib/image-studio/styleprint/localDraw.ts.
    const byBrowser = body.localReady === 1 || body.localReady === true;
    const drawnByTab = typeof body.image === "string" && /^data:image\/[a-z0-9.+-]+;base64,/i.test(body.image) ? body.image : "";
    const up = byBrowser || (await localUp().catch(() => false));
    const asked = modelById(settings.modelId);
    const model = pickModel(settings.modelId, { localUp: up, paidKeyed: aiConfigured(), paidAllowed: paidImagesAllowed() });
    if (!model) {
      throw new HttpError(
        503,
        "Nothing can draw right now. Your PC draws these for free: open Pinokio and start WanGP on the computer you're sitting at, then press Generate again. (A phone can't draw — it has no graphics card to draw on.)",
      );
    }
    if (reference && !model.references) {
      throw new HttpError(
        400,
        `${model.name} can't take a reference image. Remove it, or pick a model that can — the workspace marks which ones do.`,
      );
    }
    const substituted = asked && asked.id !== model.id ? `${asked.name} isn't available, so this was drawn with ${model.name}.` : "";

    const rendered = render({ prompt: subject, spec, model, negative: settings.negative, hasReference: Boolean(reference) });

    // ----- the plan, for a tab that is going to draw it itself --------------
    //
    // Only this route knows how to turn a style into a prompt, and only the
    // browser can reach the card. So a local draw is two calls: this one says
    // what to draw, the tab draws it, the next one stores it. Nothing is
    // charged or kept here.
    if (body.plan === 1 || body.plan === true) {
      return Response.json({
        plan: true,
        prompt: rendered,
        lane: model.lane,
        model: { id: model.id, name: model.name, lane: model.lane },
        draw: {
          width: settings.width,
          height: settings.height,
          negative: rendered.negative,
          seed: (Date.now() % 100000) + variant,
        },
      });
    }

    // ----- draw ------------------------------------------------------------
    let image: string | null = null;
    let lane = "";
    if (drawnByTab) {
      // Drawn a moment ago on the owner's own card, by the tab, from the plan
      // above. It is still validated and re-encoded by ingestPreview below
      // like any other picture — nothing is trusted because of where it came
      // from — and nothing is charged, because nothing was bought.
      image = drawnByTab;
      // Which engine drew it is the TAB's to say (gflow or Flux): printing
      // "Flux 2 Klein" on a Nano Banana picture would be a lie in the owner's
      // own history. Plain words only -- it is shown, never interpreted.
      lane = typeof body.drawnBy === "string" && /^[\w .·()+\-]{2,60}$/.test(body.drawnBy.trim()) ? body.drawnBy.trim() : "Flux 2 Klein on your PC";
    } else if (model.lane === "local") {
      const free = await drawFreeFirst({
        prompt: rendered.prompt,
        purpose: "branded",
        width: settings.width,
        height: settings.height,
        seed: (Date.now() % 100000) + variant,
      });
      if (!free) {
        // One picture at a time is the drawer's own rule, and it answers 429
        // for it. Reported as "stopped answering", that reads as broken and
        // sends people to Pinokio to restart a thing that is working.
        throw (await localBusy())
          ? new HttpError(503, "Your PC is already drawing a picture — WanGP draws one at a time. Give it a moment and press Generate again.")
          : new HttpError(503, "The drawer on your PC stopped answering mid-way. Start WanGP in Pinokio and try again.");
      }
      image = free.image;
      lane = free.lane === "local" ? "Flux 2 Klein on your PC" : "free lane";
    } else {
      const content: Part[] = [
        { type: "text", text: rendered.prompt + (variant ? `\n\n(Variation ${variant + 1}: a different take on the same brief, same style.)` : "") },
        ...(reference ? [{ type: "text" as const, text: "Reference image — the subject to restyle:" }, { type: "image_url" as const, image_url: { url: reference } }] : []),
      ];
      const json = await chat(
        model.remote ?? model.id,
        [{ role: "user", content }],
        { modalities: ["image", "text"], image_config: { aspect_ratio: settings.aspect } },
        200_000,
      );
      const out = extractResult(json);
      if (!out.image) {
        throw new HttpError(422, out.text || "The image model returned no image. It may have declined this prompt — try rewording the subject.");
      }
      image = out.image;
      lane = model.name;
      await gate.charge();
    }

    // ----- keep it ---------------------------------------------------------
    const id = newId("img");
    const stored = await ingestPreview(id, image);
    const preview: StyleprintPreview = {
      subject,
      src: previewKey(id),
      tint: stored.tint,
      width: stored.width,
      height: stored.height,
      model: lane,
    };
    const now = new Date().toISOString();

    if (proof !== null && draft) {
      const previews = [...draft.previews.filter((p) => p.subject !== subject), preview];
      const next = { ...draft, previews, updatedAt: now };
      await putDraft(next);
      return Response.json({ image: preview, draft: next, prompt: rendered, lane, ...(substituted ? { note: substituted } : {}) });
    }

    const generation: Generation = {
      id: newId("gn"),
      userId: gate.who.id,
      styleprintId: style?.id ?? draft?.id ?? "",
      styleprintName: styleName,
      styleprintVersion: styleVersion,
      prompt: subject,
      settings: { ...settings, modelId: model.id },
      lane,
      images: [preview],
      createdAt: now,
    };
    await addGeneration(generation);

    if (style) {
      await countUse(style.id).catch(() => {});
      // The first picture a style makes becomes the one its card shows, so a
      // published style is never a card with no picture on it.
      if (!style.examples.length) {
        await putStyleprint({ ...style, examples: [preview], updatedAt: now }).catch(() => {});
      }
    }

    return Response.json({
      image: preview,
      generation,
      prompt: rendered,
      lane,
      ...(substituted ? { note: substituted } : {}),
      style: style ? { id: style.id, name: style.name, summary: summarise(spec) } : null,
    });
  } catch (err) {
    if (err instanceof Error && /timeout|aborted/i.test(err.message)) {
      return Response.json({ error: "The image model took too long. Try again." }, { status: 504 });
    }
    // A provider failure arrives as "402: {json}". Say what happened in a line.
    const m = err instanceof Error ? /^(\d{3}): ([\s\S]*)$/.exec(err.message) : null;
    if (m) {
      console.error("[styleprint] image model failed:", err);
      let detail = m[2];
      try {
        const j = JSON.parse(detail) as { error?: { message?: string } | string };
        detail = typeof j.error === "string" ? j.error : (j.error?.message ?? detail);
      } catch {
        /* not JSON */
      }
      const credit = /credit|balance|402/i.test(detail);
      return Response.json(
        {
          error: credit
            ? "The paid image model is out of credit. Switch to Flux 2 Klein to draw free on your PC (start WanGP in Pinokio), or top up OpenRouter."
            : `The image model couldn't draw this (${detail.replace(/\s+/g, " ").slice(0, 160)}).`,
        },
        { status: 502 },
      );
    }
    return errorResponse(err);
  }
}
