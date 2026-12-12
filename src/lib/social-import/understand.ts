// ---------------------------------------------------------------------------
// Turning a SocialPost into structured JSON by having a model actually watch it.
//
// The caller supplies the system prompt and the task (including its JSON
// shape); this module supplies the evidence — video, cover image, caption,
// page text — and picks the model that can take it.
//
// Verified 2026-09-13 against OpenRouter:
//   - google/gemini-3.8-flash accepts `video_url` content parts, both a plain
//     YouTube URL and a base64 `data:video/mp4` URL. It hears the audio too.
//     A 54 s TikTok cost ~$0.005; a YouTube Short ~$0.003.
//   - The Vercel AI Gateway's video support was NOT verified, so video is only
//     sent when OpenRouter is the provider. Everything else degrades to
//     caption + cover image through the hub's default model.
//
// Order of attempts, each falling through on failure:
//   1. PERCEPTION_MODEL watches the video and writes plain notes, then AI_MODEL
//      turns those notes (+ caption + pictures) into the JSON the caller asked
//      for. Two models, because the one that can watch and the one that can
//      think are not the same model — see below.
//   2. video (+ caption) straight through VIDEO_MODEL, one call
//   3. cover image + caption through AI_MODEL
//   4. caption only through AI_MODEL
//
// Why two passes rather than one (2026-12-11): the one-call video route runs on
// google/gemini-3.8-flash, and OpenRouter will not accept video at all until the
// account holds at least $1 — which is what stopped every Study here. NVIDIA's
// Nemotron 3 Nano Omni is free on OpenRouter, reads text, images, audio AND
// video, and is built for exactly this job: NVIDIA describe it as "a perception
// and context sub-agent". It is small, so it is asked only for what it can see
// and hear, in plain words; the writing is left to the model that is good at it.
// ---------------------------------------------------------------------------

import "server-only";

import { DEFAULT_MODEL, aiEndpoint, aiFetch, type AiEndpoint } from "@/lib/ai/provider";
import type { SocialPost } from "./resolve";
import { fetchBytes } from "./safeFetch";

/**
 * The one-call route: it takes the video AND returns the JSON in a single
 * request, so it is the fallback when the watcher-then-writer pair cannot do it.
 *
 * Free by default since 11 Dec 2026 (the owner's rule: no credits spent unless
 * they know what for). `nvidia/nemotron-3.5-super-vl:free` is the one free model
 * in OpenRouter's catalogue that reads video AND has a JSON mode — the same
 * model the hub's router already puts in front of every call carrying a
 * picture, so this is not a new bet. It was `google/gemini-3.8-flash`, which is
 * better at it and costs about half a cent a clip: set AI_VIDEO_MODEL to go
 * back to it deliberately.
 */
export const VIDEO_MODEL = process.env.AI_VIDEO_MODEL || "nvidia/nemotron-3.5-super-vl:free";

/**
 * The eyes and ears: it watches the video and writes down what happened, and
 * nothing else. Free on OpenRouter, and the only model here that takes audio.
 */
export const PERCEPTION_MODEL = process.env.AI_PERCEPTION_MODEL || "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free";

/** What the perception model is asked for: observations, never conclusions. */
const WATCH_SYSTEM = `You watch a video and write down what is in it. You are the eyes and ears for someone who cannot see it, and they will do the thinking — so observe, never interpret, and never advise.

Write plain prose under these headings, and nothing else:
SHOTS — every shot in order, each with its rough timestamp: what is on screen, where the camera is, whether it moves, and what cuts to what.
PEOPLE — who appears, what they look like, what they wear, what they do with their hands and face.
PLACE — where this is, what is behind and around them, the light, the time of day.
SPOKEN — every word said, word for word, with who says it. Write "none" if nobody speaks.
SOUND — music, effects, room tone, silence; when each starts and stops.
TEXT ON SCREEN — captions, titles, logos, word for word.
LOOK — how the picture itself reads: sharp or grainy, bright or flat, colour, how old the footage looks, what it was probably shot on.

Say "not sure" where you are not sure. Never guess a name, a brand or a place you cannot read on screen.`;

/** Base64 inflates this by a third; OpenRouter accepted 6 MB comfortably. */
const MAX_VIDEO_BYTES = 20 * 1024 * 1024;
/** Past this a YouTube video is a long-form episode — slow and costly to watch. */
const MAX_VIDEO_SECONDS = 20 * 60;

type Part =
  | { type: "text"; text: string }
  | { type: "image_url"; image_url: { url: string } }
  | { type: "video_url"; video_url: { url: string } };

export interface UnderstandRequest {
  post: SocialPost;
  system: string;
  /** What to produce, including the JSON shape. Appended after the post's evidence. */
  task: string;
  /** A `data:video/…` URL the user uploaded directly. */
  uploadDataUrl?: string;
  /** Cover image as a data: URL (see fetchImageDataUrl). */
  imageDataUrl?: string | null;
  /**
   * `data:image/…` URLs the user attached themselves, in the order the task
   * refers to them.
   *
   * These go FIRST and they go in EVERY pass, including the video one — they
   * are the evidence somebody chose to hand over (a photo of the dish, a
   * snapshot of a recipe card), so unlike the scraped cover they are never the
   * thing that gets dropped to make a request fit.
   */
  images?: string[];
}

export interface Understanding {
  data: any;
  watchedVideo: boolean;
  sawImage: boolean;
  model: string;
}

export async function understandPost(req: UnderstandRequest): Promise<Understanding> {
  const ep = aiEndpoint();
  if (!ep) throw new Error("No AI provider is configured.");
  const text: Part = { type: "text", text: `${describePost(req.post)}\n\n${req.task}` };

  // The user's own photos come before the scraped cover, because the task
  // numbers them ("IMAGE 1…") and that numbering has to match what arrives.
  const attached: Part[] = (req.images ?? [])
    .filter((url) => url.startsWith("data:image/"))
    .map((url) => ({ type: "image_url", image_url: { url } }));
  const cover: Part[] = req.imageDataUrl
    ? [{ type: "image_url", image_url: { url: req.imageDataUrl } }]
    : [];
  const pictures = [...attached, ...cover];

  if (ep.provider === "openrouter") {
    const video = await videoPart(req);
    if (video) {
      const writer = process.env.AI_MODEL || DEFAULT_MODEL;

      let notes = "";
      let watched = PERCEPTION_MODEL;
      try {
        const seen = await watch(ep, video);
        notes = seen.notes;
        watched = seen.model;
      } catch (err) {
        console.warn("[social-import] the perception model could not watch it:", err);
      }
      if (notes) {
        try {
          const seen: Part = {
            type: "text",
            text: `WHAT A MODEL THAT WATCHED THE VIDEO SAW AND HEARD — these are observations of the video itself, so trust them over the caption:\n\n${notes}`,
          };
          const data = await ask(ep, writer, req.system, [text, seen, ...pictures]);
          return { data: data.data, watchedVideo: true, sawImage: pictures.length > 0, model: `${watched} → ${data.model}` };
        } catch (err) {
          console.warn("[social-import] writing from the watcher's notes failed:", err);
        }
      }

      try {
        const one = await ask(ep, VIDEO_MODEL, req.system, [text, ...pictures, video]);
        return { data: one.data, watchedVideo: true, sawImage: pictures.length > 0, model: one.model };
      } catch (err) {
        console.warn("[social-import] video pass failed, falling back to text:", err);
        // The free watcher could not answer AND the paid one-call route was
        // refused. That second refusal is usually OpenRouter's rule that video
        // needs at least $1 of credit (402); the gateway fallback then rejects
        // video_url, which is the error seen here.
        req.post.trail.push(
          "Couldn't watch the video — the free watcher didn't answer and the paid one was refused (OpenRouter needs at least $1 of credit for video), so it was read from the caption and cover.",
        );
      }
    }
  }

  const model = process.env.AI_MODEL || DEFAULT_MODEL;
  if (pictures.length) {
    try {
      const saw = await ask(ep, model, req.system, [text, ...pictures]);
      return { data: saw.data, watchedVideo: false, sawImage: true, model: saw.model };
    } catch (err) {
      console.warn("[social-import] image pass failed, falling back to caption only:", err);
      // Words-only is a fair answer for a scraped cover, but not for photos
      // somebody attached: a "recipe" written without looking at the dish they
      // photographed is a different dish, and silently handing that back is
      // worse than saying the pictures couldn't be read.
      if (attached.length) throw err;
    }
  }
  const read = await ask(ep, model, req.system, [text]);
  return { data: read.data, watchedVideo: false, sawImage: false, model: read.model };
}

/** The post's text evidence, labelled so the model knows where each part came from. */
export function describePost(p: SocialPost): string {
  const out: string[] = [];
  // "upload" covers a video, photos, or words with no link at all, so it must
  // not claim a video the request may not contain.
  out.push(`SOURCE: ${p.platform === "upload" ? "what the user handed over directly — no link" : `${p.platform} post ${p.url}`}`);
  if (p.author) out.push(`AUTHOR: ${p.author}`);
  if (p.title && !p.caption.startsWith(p.title)) out.push(`TITLE: ${p.title}`);
  if (p.caption) out.push(`CAPTION / DESCRIPTION:\n${p.caption.slice(0, 6000)}`);
  if (p.pageText) out.push(`PAGE TEXT:\n${p.pageText.slice(0, 10_000)}`);
  for (const l of p.linked) if (l.text) out.push(`LINKED PAGE ${l.url}:\n${l.text}`);
  return out.join("\n\n");
}

async function videoPart(req: UnderstandRequest): Promise<Part | null> {
  if (req.uploadDataUrl?.startsWith("data:video/")) return { type: "video_url", video_url: { url: req.uploadDataUrl } };
  const v = req.post.video;
  if (!v) return null;
  if (req.post.durationSec && req.post.durationSec > MAX_VIDEO_SECONDS) return null;
  if (v.kind === "youtube") return { type: "video_url", video_url: { url: v.url } };

  const got = await fetchBytes(v.url, { maxBytes: MAX_VIDEO_BYTES, timeoutMs: 60_000, accept: "video/*" });
  if (!got) return null;
  const mime = got.type.startsWith("video/") ? got.type : "video/mp4";
  return { type: "video_url", video_url: { url: `data:${mime};base64,${got.bytes.toString("base64")}` } };
}

/**
 * The perception pass: one video in, plain notes out. No JSON is asked for —
 * a small model spends its attention on the shape of the answer instead of on
 * the video, and every reader here is a model that can read prose.
 */
async function watch(ep: AiEndpoint, video: Part): Promise<{ notes: string; model: string }> {
  const res = await aiFetch({
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: PERCEPTION_MODEL,
      temperature: 0.1,
      max_tokens: 4000,
      messages: [
        { role: "system", content: WATCH_SYSTEM },
        { role: "user", content: [{ type: "text", text: "Watch this video and write down what is in it, under the headings." }, video] },
      ],
    }),
    signal: AbortSignal.timeout(170_000),
  });
  if (!res.ok) throw new Error(`${ep.provider} ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const json = await res.json();
  const reply = json?.choices?.[0]?.message?.content;
  const notes = typeof reply === "string" ? reply.trim() : "";
  // A couple of words back is the model failing quietly; treat it as no answer
  // rather than handing the writer a blank page it will fill in from the caption.
  if (notes.length < 120) throw new Error(`the watcher returned ${notes.length} characters`);
  return { notes: notes.slice(0, 24_000), model: answeredBy(json, PERCEPTION_MODEL) };
}

/** The model a reply says it came from, falling back to the one that was asked for. */
export function answeredBy(json: unknown, asked: string): string {
  const said = (json as { model?: unknown } | null)?.model;
  return typeof said === "string" && said.trim() ? said.trim() : asked;
}

/**
 * One JSON answer, and the name of whatever actually produced it.
 *
 * `model` here is only what was ASKED for, and in this hub that is usually a
 * sentinel the router replaces (provider.ts: every general call arrives asking
 * for DEFAULT_MODEL, and the router picks from what the request carries).
 * Reporting the asked-for name is how a Study came to say Claude Opus 5 wrote
 * it while the spend ledger showed a free Nemotron did, for nothing — so the
 * reply's own `model` wins and the ask is only the fallback label.
 */
async function ask(ep: AiEndpoint, model: string, system: string, content: Part[]): Promise<{ data: any; model: string }> {
  const res = await aiFetch({
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model,
      temperature: 0.3,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: system },
        { role: "user", content },
      ],
    }),
    signal: AbortSignal.timeout(170_000),
  });
  if (!res.ok) throw new Error(`${ep.provider} ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const json = await res.json();
  const reply = json?.choices?.[0]?.message?.content;
  return { data: parseJsonLoose(typeof reply === "string" ? reply : ""), model: answeredBy(json, model) };
}

export function parseJsonLoose(s: string): any {
  const t = s.replace(/^\s*```(?:json)?\s*/i, "").replace(/\s*```\s*$/, "").trim();
  try {
    return JSON.parse(t);
  } catch {
    const a = t.indexOf("{");
    const b = t.lastIndexOf("}");
    if (a >= 0 && b > a) return JSON.parse(t.slice(a, b + 1));
    throw new Error("The model did not return JSON.");
  }
}
