// ---------------------------------------------------------------------------
// Inspire's AI: Prompt DNA, the Chat screen's opening read and its turns,
// Enhance and Translate.
//
// Each function has an offline twin so the app keeps working with no key, and
// says so (`offline: true`) instead of pretending. Model answers are parsed as
// JSON, validated, and fall back to the offline result when they come back
// malformed — a bad model reply never reaches the screen as an error.
// ---------------------------------------------------------------------------

import "server-only";

import sharp from "sharp";
import { aiConfigured } from "@/lib/ai/provider";
import { REWRITE_MODEL } from "@/lib/image-studio/agents";
import { extractResult, type Part } from "@/lib/image-studio/prompt";
import { chat } from "@/lib/image-studio/server";
import { CHIP_CATEGORIES } from "../taxonomy";
import { extractChips, sanitizeChips } from "../extract";
import { recommend, translateIdea } from "../discover";
import type { Chip } from "../types";

const MODEL = () => process.env.IMAGE_STUDIO_INSPIRE_MODEL || process.env.IMAGE_STUDIO_REWRITE_MODEL || REWRITE_MODEL;

const CATEGORY_LIST = CHIP_CATEGORIES.map((c) => `${c.id} (${c.label})`).join(", ");

const CHIP_RULES = `Chips are the meaningful visual ingredients of an image prompt — the words that actually change the picture: the subject or character, wardrobe, accessories, pose, scene, environment/background, camera and lens, lighting, art style and rendering technique, typography, composition, colour palette, textures and detail level, visual effects, and mood.
Never make a chip out of filler ("a", "beautiful", "masterpiece", "8k", "trending on artstation").
Keep each chip short (1–5 words), in the prompt's own wording where possible.
Split a leading style adjective from its noun when both carry meaning: "futuristic cyberpunk warrior" → "futuristic" (style) + "cyberpunk warrior" (character).
category must be one of: ${CATEGORY_LIST}.
why is ONE short sentence (under 16 words) saying what the ingredient contributes to the image.`;

/**
 * First JSON object or array in a model reply, or null.
 *
 * It reads to the bracket that CLOSES the first one, counting depth and
 * skipping anything inside a string, rather than to the last bracket in the
 * reply. That is not fussiness: Nemotron 3.5 Super VL — the hub's pinned vision
 * model — ends a perfectly good object with one stray `}`, and reading to the
 * last brace swallowed it, failed to parse, fell through to the `[…]` branch,
 * found the chips array, and handed back a list with no `prompt` on it. The
 * screen then said the model couldn't read the image, about an answer that had
 * described it in full.
 *
 * Reading to the last bracket is still tried afterwards, because a reply whose
 * object contains a fenced example needs it.
 */
export function parseJsonLoose(text: string): unknown {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const body = fenced ? fenced[1] : text;
  // Whichever bracket opens FIRST is the answer's own shape. Fixed order read
  // `[{"a":1},{"b":2}]` as just its first element, because an object bracket
  // appears inside every array of objects.
  const shapes: [string, string][] = [
    ["{", "}"],
    ["[", "]"],
  ];
  shapes.sort((x, y) => (body.indexOf(x[0]) + 1 || Infinity) - (body.indexOf(y[0]) + 1 || Infinity));
  for (const [open, close] of shapes) {
    const a = body.indexOf(open);
    if (a < 0) continue;
    const end = closingAt(body, a, open, close);
    for (const b of [end, body.lastIndexOf(close)]) {
      if (b <= a) continue;
      try {
        return JSON.parse(body.slice(a, b + 1));
      } catch {
        /* try the next candidate, then the other shape */
      }
    }
  }
  return null;
}

/**
 * One string field pulled straight out of a reply whose JSON will not parse.
 *
 * Models get close. Nemotron 3.5 Super VL has been seen closing an answer with
 * a stray `}` and with a stray `"` before the final brace — both of which make
 * `JSON.parse` refuse an answer that is otherwise complete and correct. Before
 * this, a chat turn in that state printed the whole raw JSON into the
 * conversation as if the model had said it.
 *
 * It reads the value as a JSON string from the first `"key":` onwards, honouring
 * escapes, so quotes and newlines inside the answer survive. Returns "" when
 * the field is not there or never closes.
 */
export function salvageString(text: string, key: string): string {
  // Walked by hand rather than matched with a pattern. Do not "tidy" this into
  // a RegExp built from a template literal: `\s` is not an escape there, so
  // `new RegExp(`"${key}"\s*:\s*"`)` quietly matches the letter "s" instead of
  // whitespace and this function returns "" for every answer.
  const at = text.indexOf(`"${key}"`);
  if (at < 0) return "";
  const colon = text.indexOf(":", at + key.length + 2);
  if (colon < 0) return "";
  const from = text.indexOf('"', colon + 1);
  if (from < 0 || text.slice(colon + 1, from).trim()) return "";
  let out = "";
  for (let i = from + 1; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === "\\") {
      // Let JSON decode the escape itself rather than reimplementing \uXXXX.
      const chunk = text.slice(i, i + (text[i + 1] === "u" ? 6 : 2));
      try {
        out += JSON.parse(`"${chunk}"`);
      } catch {
        return "";
      }
      i += chunk.length - 1;
      continue;
    }
    if (ch === '"') return out;
    out += ch;
  }
  return "";
}

/** Index of the bracket that closes the one at `from`, or -1 when it never closes. */
function closingAt(text: string, from: number, open: string, close: string): number {
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = from; i < text.length; i += 1) {
    const ch = text[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === open) depth += 1;
    else if (ch === close) {
      depth -= 1;
      if (depth === 0) return i;
    }
  }
  return -1;
}

async function ask(system: string, user: string | Part[], maxTokens = 1400, temperature = 0.3): Promise<string> {
  const json = await chat(
    MODEL(),
    [
      { role: "system", content: system },
      { role: "user", content: user },
    ],
    { temperature, max_tokens: maxTokens },
    90_000,
  );
  return extractResult(json).text;
}

export interface ChipResult {
  chips: Chip[];
  offline?: boolean;
  warning?: string;
}

// ----- Prompt DNA ------------------------------------------------------------

export async function aiExtract(prompt: string): Promise<ChipResult> {
  const offline = extractChips(prompt);
  if (!aiConfigured()) return { chips: offline, offline: true };
  try {
    const text = await ask(
      `You break AI image prompts into their visual ingredients.\n${CHIP_RULES}\nAnswer with JSON only: {"chips":[{"text":"…","category":"…","why":"…"}]} in the order they appear in the prompt. 6–16 chips.`,
      prompt,
    );
    const parsed = parseJsonLoose(text) as { chips?: unknown } | null;
    const chips = sanitizeChips(parsed?.chips, 18);
    if (chips.length < 2) throw new Error("too few chips");
    return { chips };
  } catch (err) {
    console.error("[inspire] extract failed:", err);
    return { chips: offline, warning: "The AI didn't answer, so the built-in extractor picked these." };
  }
}

// ----- The opening read (the Chat screen's first turn) ------------------------

export interface ReverseAnalysis {
  subject?: string;
  details?: string;
  clothing?: string;
  pose?: string;
  background?: string;
  camera?: string;
  lighting?: string;
  palette?: string;
  style?: string;
  textures?: string;
  composition?: string;
  mood?: string;
}

export interface ReverseResult {
  prompt: string;
  chips: Chip[];
  analysis: ReverseAnalysis;
  offline?: boolean;
  warning?: string;
}

const REVERSE_SYSTEM = `You write image-generation prompts that recreate a reference image as closely as possible.
Look carefully and describe ONLY what is actually visible. Never invent a brand, a name, text you cannot read, or details hidden from view. If something is unclear, leave it out rather than guess.
Analyse: main subject and identifying details; clothing, accessories and materials; pose and position; background and environment; camera angle, lens feel and framing; lighting direction, quality and intensity; colour palette; art style and rendering technique; textures and small details; composition and spatial relationships; mood and atmosphere.
Then write ONE generation prompt of 60–140 words, ordered: subject → details → setting → style → lighting → camera → colour → mood. Plain comma-separated prose, no labels, no quotation marks, no parameters like --ar.
${CHIP_RULES}
Answer with JSON only:
{"analysis":{"subject":"","details":"","clothing":"","pose":"","background":"","camera":"","lighting":"","palette":"","style":"","textures":"","composition":"","mood":""},"prompt":"…","chips":[{"text":"…","category":"…","why":"…"}]}
Each analysis field is one short sentence, or "" when it does not apply. 8–16 chips, taken from your prompt.`;

/** What can be measured without a vision model: shape, light and colour. */
async function measure(dataUrl: string): Promise<{ orientation: string; palette: string[]; bright: string }> {
  const buf = Buffer.from(dataUrl.split(",")[1] ?? "", "base64");
  const img = sharp(buf);
  const meta = await img.metadata();
  const w = meta.width ?? 1;
  const h = meta.height ?? 1;
  const orientation = w / h > 1.15 ? "landscape" : h / w > 1.15 ? "portrait" : "square";
  const { data } = await sharp(buf).resize(3, 3, { fit: "fill" }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const palette = new Set<string>();
  let lum = 0;
  for (let i = 0; i < data.length; i += 3) {
    palette.add(colourName(data[i], data[i + 1], data[i + 2]));
    lum += 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
  }
  lum /= data.length / 3;
  return { orientation, palette: [...palette].slice(0, 4), bright: lum < 70 ? "dark, low-key" : lum > 185 ? "bright, high-key" : "balanced mid-tone" };
}

export function colourName(r: number, g: number, b: number): string {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max - min < 22) return l < 50 ? "black" : l > 205 ? "white" : "grey";
  let h = 0;
  if (max === r) h = ((g - b) / (max - min)) % 6;
  else if (max === g) h = (b - r) / (max - min) + 2;
  else h = (r - g) / (max - min) + 4;
  h = (h * 60 + 360) % 360;
  const name =
    h < 15 ? "red" : h < 40 ? "orange" : h < 65 ? "yellow" : h < 160 ? "green" : h < 195 ? "teal" : h < 250 ? "blue" : h < 290 ? "purple" : h < 335 ? "magenta" : "red";
  return l < 70 ? `deep ${name}` : l > 190 ? `pale ${name}` : name;
}

/**
 * What can be said about a picture with no model at all: its shape, its
 * exposure and its colours, measured with sharp.
 *
 * Shared by the no-key path and the last resort below, because a model that
 * refuses must leave the screen with something true on it rather than a dead
 * end — every other function in this file already works that way, and this is
 * the one that used to throw.
 */
async function measuredDraft(dataUrl: string, warning: string, offline = false): Promise<ReverseResult> {
  const m = await measure(dataUrl);
  return {
    prompt: `${m.orientation} image, ${m.bright} exposure, colour palette of ${m.palette.join(", ")}`,
    chips: [
      { text: `${m.orientation} framing`, category: "composition", why: "Measured from the image's shape." },
      { text: m.bright, category: "lighting", why: "Measured from the image's average brightness." },
      { text: m.palette.join(" and "), category: "color", why: "The dominant colours measured from the image." },
    ],
    analysis: { palette: m.palette.join(", "), composition: `${m.orientation} frame`, lighting: m.bright },
    ...(offline ? { offline: true } : {}),
    warning,
  };
}

export async function aiReverse(images: string[], instructions = "", previous = ""): Promise<ReverseResult> {
  if (!aiConfigured()) {
    return measuredDraft(
      images[0],
      "Seeing what is in a picture needs an AI vision model, and no AI key is set. This draft only describes what can be measured — shape, brightness and colour. Add OPENROUTER_API_KEY for a full recreation prompt.",
      true,
    );
  }
  const user: Part[] = [
    {
      type: "text",
      text: [
        images.length > 1 ? `There are ${images.length} reference images. The first is the main one; use the others only for shared style and subject details.` : "Here is the reference image.",
        previous ? `The previous prompt was:\n${previous}` : "",
        instructions ? `Refine it with these instructions from the user (they win over your own choices): ${instructions}` : "",
      ]
        .filter(Boolean)
        .join("\n\n"),
    },
    ...images.map((url) => ({ type: "image_url" as const, image_url: { url } })),
  ];
  try {
    const text = await ask(REVERSE_SYSTEM, user, 2400, 0.4);
    const parsed = parseJsonLoose(text) as { prompt?: unknown; chips?: unknown; analysis?: Record<string, unknown> } | null;
    const raw = typeof parsed?.prompt === "string" ? parsed.prompt : salvageString(text, "prompt");
    const prompt = raw.replace(/\s+/g, " ").trim();
    if (prompt.length < 30) throw new Error("no prompt");
    const chips = sanitizeChips(parsed?.chips, 18);
    const analysis: ReverseAnalysis = {};
    for (const [k, v] of Object.entries(parsed?.analysis ?? {})) {
      if (typeof v === "string" && v.trim()) (analysis as Record<string, string>)[k] = v.trim().slice(0, 300);
    }
    return { prompt, chips: chips.length >= 3 ? chips : extractChips(prompt), analysis };
  } catch (err) {
    // A model that refused, or answered with something that was not the JSON it
    // was asked for. This used to throw, and the sentence it threw was a dead
    // end on screen for a problem the person could do nothing about. Now the
    // measured draft lands instead, and says plainly what it is.
    console.error("[inspire] reverse failed:", err);
    return measuredDraft(
      images[0],
      "The vision model didn't come back with a usable reading of this image, so this draft only describes what can be measured — shape, brightness and colour. Ask me about the picture below and I'll try again.",
    );
  }
}

// ----- Enhance ----------------------------------------------------------------

export interface EnhanceResult {
  prompt: string;
  chips: Chip[];
  added: string[];
  offline?: boolean;
}

export async function aiEnhance(prompt: string, deliverable?: string): Promise<EnhanceResult> {
  const fallback = (): EnhanceResult => {
    const chips = extractChips(prompt);
    const recs = recommend(chips, [], deliverable, 4);
    const added = recs.map((r) => r.text);
    return { prompt: [prompt.replace(/[.,\s]+$/, ""), ...added].join(", "), chips: [...chips, ...recs], added };
  };
  if (!aiConfigured()) return { ...fallback(), offline: true };
  try {
    const text = await ask(
      `You improve AI image prompts while PRESERVING the creator's direction: keep the same subject, idea, style and every specific choice they made. Add only what is missing — lighting, camera, composition, texture, colour, mood — and sharpen vague words into precise visual language. Never change what the picture is of. 50–120 words, comma-separated prose.
Answer with JSON only: {"prompt":"…","added":["each short phrase you added"]}`,
      prompt,
      900,
      0.6,
    );
    const parsed = parseJsonLoose(text) as { prompt?: unknown; added?: unknown } | null;
    const out = typeof parsed?.prompt === "string" ? parsed.prompt.trim() : "";
    if (out.length < prompt.length * 0.6) throw new Error("too short");
    const added = Array.isArray(parsed?.added) ? (parsed!.added as unknown[]).filter((a): a is string => typeof a === "string").slice(0, 12) : [];
    return { prompt: out, chips: extractChips(out), added };
  } catch (err) {
    console.error("[inspire] enhance failed:", err);
    return fallback();
  }
}

// ----- Translate ---------------------------------------------------------------

export async function aiTranslate(idea: string): Promise<ChipResult> {
  const offline = translateIdea(idea);
  if (!aiConfigured()) return { chips: offline, offline: true };
  try {
    const text = await ask(
      `Turn a creative idea written in everyday words into image-prompt building blocks. Infer the visual choices a skilled prompt engineer would make for it — subject, style, lighting, camera, composition, palette, texture, mood — and express each as a short chip.\n${CHIP_RULES}\nAnswer with JSON only: {"chips":[{"text":"…","category":"…","why":"…"}]} — 8–14 chips, subject first.`,
      idea,
      1000,
      0.6,
    );
    const parsed = parseJsonLoose(text) as { chips?: unknown } | null;
    const chips = sanitizeChips(parsed?.chips, 16);
    if (chips.length < 3) throw new Error("too few chips");
    return { chips };
  } catch (err) {
    console.error("[inspire] translate failed:", err);
    return { chips: offline, warning: "The AI didn't answer, so the built-in translator made these." };
  }
}

// ----- Chat -------------------------------------------------------------------
//
// The whole conversation behind the Chat screen, first turn included. Nothing
// is read until the person sends their own words (owner's rule, 4 Dec 2026), so
// there is no opening call any more: `aiReverse` is kept for the `reverse`
// action other callers still use, and every turn here carries the images, so
// the model answers about the picture rather than about its own description.
//
// It answers three things at once: what to say, whether the prompt changed, and
// — on the turn that writes the first prompt — what it can see. Keeping those in
// one call is what makes "135mm then, and make it colder" land as a sentence AND
// a new prompt, instead of making the person press Refine.

export interface ChatTurn {
  role: "user" | "assistant";
  text: string;
}

export interface ChatResult {
  reply: string;
  /** Set only when this turn wrote or changed the prompt. */
  prompt?: string;
  chips?: Chip[];
  /** The reading of the picture, written once with the FIRST prompt. */
  analysis?: ReverseAnalysis;
  offline?: boolean;
  warning?: string;
}

export const MAX_CHAT_TURNS = 24;

const CHAT_SYSTEM = `You are a prompt engineer looking at the reference image(s) with the person, helping them get the image-generation prompt they want.
Answer what they actually asked, from what you can SEE. Never invent a brand, a name, text you cannot read, or anything hidden from view — say you cannot tell instead of guessing.
Keep the answer short and plain: one to three small paragraphs, or a few bullet points. No headings, no preamble, no "Certainly!".
Talk about the picture in the words a photographer or illustrator would use — subject, wardrobe, pose, setting, camera and lens, lighting, palette, style, texture, composition, mood.

You are also keeping ONE generation prompt up to date. Rewrite it whenever they ask you to change it, ask for a prompt, or ask for a version for something else (a poster, a logo, a different subject). Carry everything they have already settled on into the new version; change only what they asked to change. 60–140 words, plain comma-separated prose, ordered subject → details → setting → style → lighting → camera → colour → mood. No labels, no quotation marks, no parameters like --ar.
The prompt ALWAYS goes in the "prompt" field, never in "reply". When they asked you for a prompt, "reply" is one or two sentences saying what you wrote or what you changed — it must not contain the prompt itself, because the screen shows the prompt as its own card and a copy in the sentence above it reads as the model repeating itself.
When the prompt did not change, leave "prompt" as "" — do not repeat it.
${CHIP_RULES}
Answer with JSON only: {"reply":"…","prompt":"","chips":[],"analysis":{}}
Fill "chips" only when "prompt" is filled: 8–16 chips taken from that prompt.
Fill "analysis" ONLY on the turn where you write the FIRST prompt of the conversation — what you can see, one short sentence per field, "" where it does not apply:
{"subject":"","details":"","clothing":"","pose":"","background":"","camera":"","lighting":"","palette":"","style":"","textures":"","composition":"","mood":""}
Leave it out on every later turn: what the picture SHOWS does not change when the prompt is reworded.`;

export async function aiChat(images: string[], turns: ChatTurn[], currentPrompt = ""): Promise<ChatResult> {
  const recent = turns.slice(-MAX_CHAT_TURNS);
  const asked = [...recent].reverse().find((t) => t.role === "user")?.text ?? "";
  if (!aiConfigured()) {
    const m = await measure(images[0]);
    return {
      reply: `Answering questions about a picture needs an AI vision model, and no AI key is set. What can be measured without one: this image is ${m.orientation}, its exposure reads ${m.bright}, and its dominant colours are ${m.palette.join(", ")}. Add OPENROUTER_API_KEY and ask me again.`,
      offline: true,
    };
  }
  const user: Part[] = [
    {
      type: "text",
      text: [
        images.length > 1
          ? `There are ${images.length} reference images. The first is the main one; the others are for shared style and subject details.`
          : "Here is the reference image.",
        currentPrompt ? `The prompt as it stands:\n${currentPrompt}` : "",
        recent.length > 1 ? `The conversation so far:\n${recent.slice(0, -1).map((t) => `${t.role === "user" ? "Them" : "You"}: ${t.text}`).join("\n")}` : "",
        `They now say: ${asked}`,
      ]
        .filter(Boolean)
        .join("\n\n"),
    },
    ...images.map((url) => ({ type: "image_url" as const, image_url: { url } })),
  ];
  try {
    const text = await ask(CHAT_SYSTEM, user, 2600, 0.5);
    const parsed = parseJsonLoose(text) as { reply?: unknown; prompt?: unknown; chips?: unknown } | null;
    // Three readings, in order of how much the model got right: clean JSON, then
    // the fields pulled out of JSON that nearly parsed, then plain prose — a
    // model that answered in sentences still answered. What must never happen is
    // the middle case landing in the conversation as raw JSON, which is exactly
    // what the person saw before `salvageString` existed.
    const said = typeof parsed?.reply === "string" && parsed.reply.trim() ? parsed.reply : salvageString(text, "reply");
    const reply = (said || (/^\s*[[{]/.test(text) ? "" : text)).replace(/\s+$/, "").trim();
    if (!reply) throw new Error("empty reply");
    const written = typeof parsed?.prompt === "string" ? parsed.prompt : salvageString(text, "prompt");
    const prompt = written.replace(/\s+/g, " ").trim();
    if (prompt.length < 30) return { reply };
    const chips = sanitizeChips(parsed?.chips, 18);
    const analysis: ReverseAnalysis = {};
    for (const [k, v] of Object.entries((parsed as { analysis?: Record<string, unknown> } | null)?.analysis ?? {})) {
      if (typeof v === "string" && v.trim()) (analysis as Record<string, string>)[k] = v.trim().slice(0, 300);
    }
    return { reply, prompt, chips: chips.length >= 3 ? chips : extractChips(prompt), ...(Object.keys(analysis).length ? { analysis } : {}) };
  } catch (err) {
    console.error("[inspire] chat failed:", err);
    return {
      reply: "I couldn't read an answer back from the vision model that time. Ask me again — and if it keeps happening, the model may be busy rather than stuck.",
      warning: "The vision model didn't answer.",
    };
  }
}
