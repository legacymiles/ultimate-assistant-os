// ---------------------------------------------------------------------------
// DTF Studio › Create — the server half: where styles and designs live, and
// the two AI jobs (the shirt artist's turn, and reading a style out of a
// picture).
//
// Storage: one document per person in public.server_docs (src/lib/server/
// docStore.ts — RLS on, no policy, service role only), so this needed no new
// migration and a customer can only ever reach their own through the routes
// below, which check the session first. The artwork itself is NOT in the
// document: every picture is a DTF asset (`/api/dtf/me/assets`, the private
// `dtf-assets` bucket), the same store the garment editor and the print queue
// already read — which is what lets a design move into the existing printing
// workflow without a copy.
//
// AI: the free picture-reader by default (VISION_MODEL — it reads photos and
// answers JSON), or the brain the person picked from the same menu Styleprint
// uses. With no key, or when every model is down, `draftBrief` writes the
// confirm card from the words alone and the reply says so — the person is
// never stuck.
//
// Server-only.
// ---------------------------------------------------------------------------

import "server-only";
import { craftBlock } from "@/lib/dtf/create/craft";

import path from "node:path";
import { aiConfigured } from "@/lib/ai/provider";
import { VISION_MODEL } from "@/lib/ai/models";
import { chat } from "@/lib/image-studio/server";
import { extractResult, type Part } from "@/lib/image-studio/prompt";
import { parseJsonLoose } from "@/lib/image-studio/inspire/server/ai";
import { readDocStrict, writeDoc } from "@/lib/server/docStore";
import { reportServer } from "@/lib/site-errors/store";
import { applyPatch, cardLines, cleanBrief, COMPOSITION, draftBrief, lowContrastInks, shirtName } from "../create/brief";
import { cleanDesign, MAX_DESIGNS } from "../create/library";
import { cleanStyle, emptyTraits, filledTraits, STARTER_STYLES, styleUsable } from "../create/styles";
import { PORTRAIT_STYLES, STYLE_CATEGORIES, TRAIT_IDS, TRAIT_LABELS, type CreateMode, type Design, type DesignBrief, type ShirtStyle } from "../create/types";
import { assetBytes, getAsset } from "./store";
import { HttpError } from "./access";

const DIR = path.join(process.cwd(), ".data", "dtf-create");
const MODEL = () => process.env.DTF_CREATE_MODEL || VISION_MODEL;

/**
 * Free readers for a turn that carries pictures, fastest first. VISION_MODEL
 * alone answered images with 503s or hung for minutes on 26 and 29 Dec 2026
 * while answering text in seconds, so a picture never depends on one rung.
 */
const PICTURE_READERS = () => [process.env.DTF_CREATE_MODEL, "particle-ai/particle-1:free", VISION_MODEL, "google/gemma-4-31b-it:free"];

/**
 * One call, tried down a ladder. The person's own pick goes first; a turn with
 * pictures then walks the free readers, each on its own clock, so a reader that
 * hangs costs `perTryMs`, not the turn. Throws the last failure.
 */
async function chatLadder(
  brain: string | undefined,
  pictures: boolean,
  messages: Parameters<typeof chat>[1],
  extra: Record<string, unknown>,
  perTryMs: number,
  budgetMs = 230_000,
): Promise<unknown> {
  const models = [brain, ...(pictures ? PICTURE_READERS() : [MODEL()])].filter((m, i, a): m is string => !!m && a.indexOf(m) === i);
  const deadline = Date.now() + budgetMs; // inside the route's maxDuration, whatever the ladder holds
  let last: unknown = new Error("no model to ask");
  for (const model of models) {
    const left = deadline - Date.now();
    if (left < 8_000) break;
    try {
      return await chat(model, messages, extra, Math.min(perTryMs, left));
    } catch (err) {
      last = err;
    }
  }
  throw last;
}

// ----- the per-person document --------------------------------------------------

export interface CreateDoc {
  styles: ShirtStyle[];
  designs: Design[];
  /** Starter styles the person favourited or used: starters are read-only, so their marks live here. */
  starterMarks: Record<string, { favorite?: boolean; uses?: number }>;
}

const docName = (userId: string) => `dtf-create.${userId.replace(/[^A-Za-z0-9_-]/g, "")}`;

export async function readCreate(userId: string): Promise<CreateDoc> {
  const raw = await readDocStrict<Partial<CreateDoc>>(docName(userId), DIR);
  return {
    styles: Array.isArray(raw?.styles) ? raw!.styles.map((s) => cleanStyle(s, (s as ShirtStyle).updatedAt)) : [],
    designs: Array.isArray(raw?.designs) ? raw!.designs.map((d) => cleanDesign(d, (d as Design).updatedAt)).filter((d): d is Design => Boolean(d)) : [],
    starterMarks: raw?.starterMarks && typeof raw.starterMarks === "object" ? raw.starterMarks : {},
  };
}

const locks = new Map<string, Promise<unknown>>();
/** Read, change, write — one at a time per person, so two tabs never lose each other's save. */
export async function changeCreate<T>(userId: string, fn: (doc: CreateDoc) => T | Promise<T>): Promise<T> {
  const key = docName(userId);
  const prev = locks.get(key) ?? Promise.resolve();
  const run = prev.then(async () => {
    const doc = await readCreate(userId);
    const out = await fn(doc);
    doc.designs = doc.designs.slice(0, MAX_DESIGNS);
    const ok = await writeDoc(key, DIR, doc);
    if (!ok) throw new HttpError(503, "Your change couldn't be saved just now — nothing was lost on this screen. Try again in a moment.");
    return out;
  });
  // The queue only orders writes; the caller awaits `run` itself and sees its error.
  locks.set(key, run.catch(() => undefined));
  return run as Promise<T>;
}

/** Every style the person can use: their own, then the starters with their marks. */
export function allStyles(doc: CreateDoc): ShirtStyle[] {
  const starters = STARTER_STYLES.map((s) => ({ ...s, favorite: doc.starterMarks[s.id]?.favorite || undefined, uses: doc.starterMarks[s.id]?.uses ?? 0 }));
  return [...doc.styles, ...starters];
}

export function findStyle(doc: CreateDoc, id: string | undefined): ShirtStyle | null {
  if (!id) return null;
  return allStyles(doc).find((s) => s.id === id) ?? null;
}

// ----- reference pictures ---------------------------------------------------------

const VISION_MIMES = new Set(["image/png", "image/jpeg", "image/webp"]);
const MAX_REF_BYTES = 4 * 1024 * 1024;

/** The caller's own uploads, as data URLs a reader can see. Someone else's id reads as nothing. */
export async function loadRefs(ids: unknown, userId: string, max = 4): Promise<{ urls: string[]; notes: string[] }> {
  const urls: string[] = [];
  const notes: string[] = [];
  if (!Array.isArray(ids)) return { urls, notes };
  for (const id of [...new Set(ids.filter((x): x is string => typeof x === "string" && /^[A-Za-z0-9_-]{4,80}$/.test(x)))].slice(0, max)) {
    // A picture that is gone is skipped and said in a note below, never fatal.
    const asset = await getAsset(id).catch(() => null);
    if (!asset || asset.userId !== userId) {
      notes.push("One picture couldn't be found any more, so the artist went on without it — add it again if it matters.");
      continue;
    }
    if (!VISION_MIMES.has(asset.mime)) {
      notes.push(`One picture is a ${asset.mime === "image/svg+xml" ? "SVG" : "file type"} the artist can't look at — a PNG, JPG or WebP works.`);
      continue;
    }
    if (asset.bytes > MAX_REF_BYTES) {
      notes.push("One picture is over 4 MB, so the artist skipped it — a smaller copy shows the same thing.");
      continue;
    }
    // Unreadable bytes: skipped and named in notes below.
    const bytes = await assetBytes(asset).catch(() => null);
    if (bytes) urls.push(`data:${asset.mime};base64,${bytes.toString("base64")}`);
    else notes.push("One picture couldn't be read from storage, so the artist went on without it — try adding it again.");
  }
  return { urls, notes };
}

// ----- the shirt artist ---------------------------------------------------------------

export const ARTIST_SYSTEM = `You are the in-house artist at a DTF print shop. Customers tell you what they want on a shirt and you turn it into a design BRIEF. You never draw: the customer reads your brief and presses "Draw it" when it is right.

You design ARTWORK FOR T-SHIRTS — never a rectangular photo, a poster, a phone wallpaper or a social graphic. REAL FIRST: people, animals and things look PHOTOGRAPHED (real skin, real hair, real light) unless the customer asks for a cartoon or a drawn look — that is what sells. Every design gets a DESIGNED BACKDROP that belongs to the idea (a 90s airbrushed shield with chrome stars, a torn-poster collage with flowers, a painted wreath with a ribbon banner, a graffiti burst, tattoo flash, a neon frame on brick, a concert-poster sunburst) — never a plain basic circle. Name that backdrop in "composition". The whole design is one shape with a wide margin, so it lifts off onto any shirt; the background is only cut away after drawing when it needs to be. Typography is part of the artwork, never a sentence floating in the middle. You understand humour, sarcasm, irony, wordplay and visual gags.

Talk to the customer in plain words: name colours ("black", "hot pink"), never hex codes — hex belongs only inside the JSON brief.

The shop's craft rules — follow them in every brief (composition, typography, direction):
${craftBlock()}

Pick the KIND that fits: ${Object.keys(COMPOSITION).join(", ")}. Each has its own composition — a logo is a compact emblem, a meme is a punchline that reads in two seconds, a portrait is photoreal people inside a designed backdrop, streetwear is an asymmetric editorial layout, a vintage emblem is a souvenir badge.

Each turn:
- Ask AT MOST one short question, and only when the answer changes the drawing (placement, the exact words, whose face). Otherwise make the call yourself and say what you chose.
- After at most two questions you MUST give a full brief.
- In meme mode with no joke yet, pitch 3-5 short, genuinely funny shirt lines in "ideas" — the customer picks one.
- In portrait mode name what you will keep recognisable (glasses, curls, a beard) in portrait.keep.
- When the customer changes something after a drawing, put ONLY what changes in "patch", and what they liked in patch.keep.

Answer with ONE JSON object and nothing else:
{
  "reply": "1-3 friendly sentences, like a shop artist across the counter",
  "question": "one question, or null",
  "ideas": ["joke or concept options, or empty"],
  "brief": { "mode": "design|portrait|meme", "subject": "...", "kind": "...", "composition": "...", "text": ["exact words to print"], "typography": "...", "palette": ["#hex", ...max 6], "shirtColor": "#hex", "placement": "full-front|front-chest|left-chest|full-back|upper-back|sleeve", "direction": "art direction when no saved style", "keep": [], "avoid": [], "transparent": true, "refRole": "copy|inspire (only with reference pictures: copy = draw from the picture's own subject; inspire = a different subject in its layout and look — then describe that layout and look fully in composition and direction, because the drawer will not see the picture)", "portrait": {"subjects": 1, "keep": ["..."], "treatment": "${PORTRAIT_STYLES.map((p) => p.id).join("|")}"}, "variations": 1 } or null,
  "patch": { only the fields that change } or null
}`;

export interface ArtistTurnIn {
  mode: CreateMode;
  message: string;
  history: { role: "user" | "assistant"; content: string }[];
  brief: DesignBrief | null;
  drawn: boolean;
  shirtColor?: string;
  style: ShirtStyle | null;
  refs: string[];
  brain?: string;
}

export interface ArtistTurnOut {
  reply: string;
  question: string | null;
  ideas: string[];
  brief: DesignBrief | null;
  /** The card's lines, so every surface reads the same words. */
  card: { label: string; value: string }[];
  /** Plain-words notes: a fallback, a low-contrast ink, a skipped picture. */
  notes: string[];
  offline?: boolean;
}

function finish(brief: DesignBrief | null, style: ShirtStyle | null, out: Omit<ArtistTurnOut, "card" | "brief">): ArtistTurnOut {
  const notes = [...out.notes];
  if (brief) {
    const faint = lowContrastInks(brief.palette, brief.shirtColor);
    if (faint.length) notes.push(`${faint.join(", ")} will barely show on this shirt colour — say "swap the dark ink" if you want it changed.`);
  }
  return { ...out, brief, card: brief ? cardLines(brief, style) : [], notes };
}

export async function artistTurn(input: ArtistTurnIn): Promise<ArtistTurnOut> {
  const base = input.brief ? { ...input.brief, shirtColor: input.shirtColor ?? input.brief.shirtColor } : null;
  const offline = (why: string): ArtistTurnOut => {
    const brief = base ? applyPatch(base, offlinePatch(input.message)) : draftBrief(input.mode, input.message, input.shirtColor);
    if (input.style) brief.styleId = input.style.id;
    return finish(brief, input.style, {
      reply: base ? "Here's the change — check the card and press Draw it." : "Here's how I'd make that as a shirt graphic. Read the card, then Draw it — or tell me what to change.",
      question: null,
      ideas: [],
      notes: [why],
      offline: true,
    });
  };
  if (!aiConfigured()) return offline("No AI model is set up on this shop, so the card was written from your words alone.");

  const transcript = input.history
    .slice(-10)
    .map((t) => `${t.role === "user" ? "CUSTOMER" : "ARTIST"}: ${t.content.slice(0, 1200)}`)
    .join("\n");
  const context = [
    `MODE: ${input.mode}`,
    input.style ? `SAVED STYLE PICKED: "${input.style.name}" (${input.style.category}) — the drawing will use it; do not invent a different direction.` : "",
    input.shirtColor ? `SHIRT COLOUR (already settled — never ask about it): ${shirtName(input.shirtColor)} (${input.shirtColor})` : "",
    base ? `CURRENT BRIEF: ${JSON.stringify(base)}` : "NO BRIEF YET.",
    input.drawn ? "IT HAS BEEN DRAWN. A message now is a change: answer with patch, not a new brief." : "",
    input.refs.length ? `${input.refs.length} reference picture(s) attached below — read the subject, faces or look from them.` : "",
    transcript ? `CONVERSATION SO FAR:\n${transcript}` : "",
    `CUSTOMER NOW: ${input.message}`,
  ]
    .filter(Boolean)
    .join("\n\n");
  const content: string | Part[] = input.refs.length
    ? [{ type: "text", text: context }, ...input.refs.map((url) => ({ type: "image_url" as const, image_url: { url } }))]
    : context;
  try {
    const json = await chatLadder(
      input.brain,
      input.refs.length > 0,
      [
        { role: "system", content: ARTIST_SYSTEM },
        { role: "user", content },
      ],
      { temperature: 0.7, max_tokens: 2200, reasoning: { enabled: false }, response_format: { type: "json_object" } },
      input.refs.length ? 70_000 : 90_000,
    );
    const text = extractResult(json).text;
    const parsed = parseJsonLoose(text) as Record<string, unknown> | null;
    if (!parsed || typeof parsed !== "object") throw new Error("unreadable answer");
    let brief: DesignBrief | null = null;
    if (parsed.patch && base) brief = applyPatch(base, cleanPatch(parsed.patch, base));
    else if (parsed.brief) brief = cleanBrief({ ...(parsed.brief as object), mode: input.mode === "style" ? "design" : input.mode, ...(input.shirtColor ? { shirtColor: input.shirtColor } : {}) }, input.mode);
    else if (base) brief = base;
    if (brief && input.style) brief.styleId = input.style.id;
    const ideas = Array.isArray(parsed.ideas) ? parsed.ideas.filter((x): x is string => typeof x === "string").map((x) => x.trim().slice(0, 90)).filter(Boolean).slice(0, 5) : [];
    const question = typeof parsed.question === "string" && parsed.question.trim() ? parsed.question.trim().slice(0, 240) : null;
    return finish(brief, input.style, {
      reply: (typeof parsed.reply === "string" && parsed.reply.trim() ? parsed.reply.trim() : "Here's the plan.").slice(0, 600),
      // A question and a brief can come together: the card shows, and the question can still be answered.
      question,
      ideas,
      notes: [],
    });
  } catch (err) {
    // The log being down must not hide the plain-words answer below.
    await reportServer(err, "dtf-create/artist").catch(() => undefined);
    return offline(`The AI artist didn't answer (${shortWhy(err)}), so the card was written from your words — it's still yours to change.`);
  }
}

/** A patch from a model is only ever a patch: it cannot change the mode, and its brief fields are cleaned. */
function cleanPatch(raw: unknown, base: DesignBrief): Partial<DesignBrief> {
  if (!raw || typeof raw !== "object") return {};
  const merged = cleanBrief({ ...base, ...(raw as object), mode: base.mode }, base.mode);
  const out: Partial<DesignBrief> = {};
  for (const k of Object.keys(raw as object) as (keyof DesignBrief)[]) {
    if (k === "mode") continue;
    if (k in merged) (out as Record<string, unknown>)[k] = merged[k];
  }
  return out;
}

/** The few changes words alone can make, for the offline card. */
function offlinePatch(message: string): Partial<DesignBrief> {
  const p: Partial<DesignBrief> = {};
  const quoted = message.match(/["“”]([^"“”]{2,80})["“”]/);
  if (quoted) p.text = [quoted[1].trim()];
  if (/\b(left chest|pocket)\b/i.test(message)) p.placement = "left-chest";
  else if (/\bback\b/i.test(message)) p.placement = "full-back";
  else if (/\bchest\b/i.test(message)) p.placement = "front-chest";
  if (/\b(no|without) (text|words)\b/i.test(message)) p.text = [];
  if (/\bkeep\b/i.test(message)) p.keep = [message.replace(/.*\bkeep\b/i, "").trim().slice(0, 80)];
  if (!Object.keys(p).length) p.direction = message.slice(0, 300);
  return p;
}

function shortWhy(err: unknown): string {
  const m = err instanceof Error ? err.message : String(err);
  if (/timeout|aborted/i.test(m)) return "it took too long";
  if (/402|credit/i.test(m)) return "the shop's AI credit ran out";
  if (/429/.test(m)) return "it's busy right now";
  if (/5\d\d/.test(m)) return "the model service is down for a moment";
  return "its answer couldn't be read";
}

// ----- reading a style out of a picture -----------------------------------------------

export const STYLE_SYSTEM = `You are an art director who reverse-engineers T-SHIRT DESIGN STYLES. Someone shows you a shirt graphic or artwork they love. Name HOW it was made so another artist can make a completely NEW design in the same visual language.

NEVER describe WHAT is in the picture — no subject, no character, no words that appear in it, no brand. Wrong: "a tiger roaring with roses". Right: "bold black outline at a uniform 2 mm, flat spot inks with whip shading into the line".

Answer with ONE JSON object:
{
  "name": "2-3 word style name",
  "category": one of ${STYLE_CATEGORIES.map((c) => `"${c}"`).join(", ")},
  "description": "60-110 words, the look's identity as an art director would describe it",
  "traits": { ${TRAIT_IDS.map((id) => `"${id}": "${TRAIT_LABELS[id]} — one or two sentences of instruction"`).join(", ")} },
  "colors": ["#hex", ...up to 8 signature inks],
  "printNotes": "how this look survives a DTF press: minimum line weight, ink count, edges, any fade that must end in a solid edge",
  "prompt": "THE reusable style prompt: 80-150 words, complete sentences, that an image model can point at ANY new subject to make a shirt graphic in this style",
  "reply": "1-2 sentences to the person: what defines this look, and one thing they might want to adjust"
}`;

export interface StyleTurnOut {
  style: ShirtStyle;
  reply: string;
  changed: string[];
  notes: string[];
  offline?: boolean;
}

/** Read a style out of pictures, or change one in words. `current` = a refine. */
export async function styleTurn(input: { refs: string[]; message: string; current: ShirtStyle | null; brain?: string; referenceAssetId?: string }): Promise<StyleTurnOut> {
  const now = new Date().toISOString();
  const keepId = (s: ShirtStyle): ShirtStyle => ({
    ...s,
    id: input.current?.id ?? s.id,
    createdAt: input.current?.createdAt ?? now,
    referenceAssetId: input.referenceAssetId ?? input.current?.referenceAssetId,
    previewAssetId: input.current?.previewAssetId,
    origin: input.current?.origin ?? (input.refs.length ? "read" : "talked"),
    uses: input.current?.uses ?? 0,
  });
  if (!aiConfigured()) {
    const style = input.current ?? cleanStyle({ name: "New style", traits: emptyTraits(), origin: "talked" });
    return { style, reply: "Reading a style needs an AI model, and none is set up on this shop. You can still write the style by hand on the right.", changed: [], notes: ["No AI model is configured."], offline: true };
  }
  const ask = input.current
    ? `CURRENT STYLE: ${JSON.stringify({ name: input.current.name, category: input.current.category, description: input.current.description, traits: input.current.traits, colors: input.current.colors, printNotes: input.current.printNotes, prompt: input.current.prompt })}\n\nTHE PERSON SAYS: ${input.message}\n\nChange ONLY what they asked for and keep every other field exactly as it is. Return the whole style in the same JSON shape.`
    : `${input.refs.length > 1 ? `There are ${input.refs.length} references — describe the ONE style they share.` : "Here is the reference."}${input.message ? `\n\nThe person says: ${input.message}` : ""}`;
  const content: string | Part[] = input.refs.length ? [{ type: "text", text: ask }, ...input.refs.map((url) => ({ type: "image_url" as const, image_url: { url } }))] : ask;
  try {
    const json = await chatLadder(
      input.brain,
      input.refs.length > 0,
      [
        { role: "system", content: STYLE_SYSTEM },
        { role: "user", content },
      ],
      { temperature: 0.5, max_tokens: 3200, reasoning: { enabled: false }, response_format: { type: "json_object" } },
      input.refs.length ? 80_000 : 110_000,
    );
    const parsed = parseJsonLoose(extractResult(json).text) as Record<string, unknown> | null;
    if (!parsed) throw new Error("unreadable answer");
    const style = keepId(cleanStyle({ ...parsed, id: input.current?.id }, now));
    if (!styleUsable(style)) throw new Error("the style came back too thin");
    const changed = input.current ? TRAIT_IDS.filter((id) => style.traits[id] !== input.current!.traits[id]).map((id) => TRAIT_LABELS[id]) : filledTraits(style).map((id) => TRAIT_LABELS[id]);
    if (input.current && style.name !== input.current.name) changed.unshift("Name");
    return { style, reply: typeof parsed.reply === "string" ? parsed.reply.slice(0, 500) : "Here's the style.", changed, notes: [] };
  } catch (err) {
    // The log being down must not hide the plain-words answer below.
    await reportServer(err, "dtf-create/style").catch(() => undefined);
    const style = input.current ?? cleanStyle({ name: "New style", traits: emptyTraits(), origin: input.refs.length ? "read" : "talked", referenceAssetId: input.referenceAssetId });
    return {
      style,
      reply: `I couldn't read the style just now (${shortWhy(err)}). Your picture is kept — press Try again, or describe the look in words and I'll write it.`,
      changed: [],
      notes: [shortWhy(err)],
      offline: true,
    };
  }
}

// ----- the spelling check ----------------------------------------------------------------

/**
 * Read the words that are really on a drawn artwork. The browser sends the art
 * already laid on mid-grey (a transparent PNG reads as black to most models,
 * and dark outlines vanish into it). Null when no AI is set up or the reader
 * fails — the page then says the check didn't run, never that it passed.
 */
export async function readArtworkWords(image: string): Promise<string[] | null> {
  if (!aiConfigured()) return null;
  let last: unknown = null;
  try {
    const json = await chatLadder(
      process.env.DTF_CHECK_MODEL,
      true,
      [
        {
          role: "system",
          content:
            'You proof-read T-shirt artwork. List every word and number printed on it EXACTLY as drawn, letter by letter — keep misspellings, never correct them. One entry per line of lettering. Answer JSON: {"words": ["..."]}. No lettering → {"words": []}.',
        },
        { role: "user", content: [{ type: "text", text: "Read the lettering on this artwork exactly as drawn." }, { type: "image_url", image_url: { url: image } }] },
      ],
      { temperature: 0, max_tokens: 400, reasoning: { enabled: false }, response_format: { type: "json_object" } },
      22_000,
      80_000,
    );
    const parsed = parseJsonLoose(extractResult(json).text) as { words?: unknown } | null;
    if (parsed && Array.isArray(parsed.words)) return parsed.words.filter((w): w is string => typeof w === "string").map((w) => w.slice(0, 120)).slice(0, 24);
    last = new Error("unreadable answer");
  } catch (err) {
    last = err;
  }
  await reportServer(last ?? new Error("no reader answered"), "dtf-create/read-words");
  return null;
}
