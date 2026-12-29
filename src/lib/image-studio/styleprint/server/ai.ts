// ---------------------------------------------------------------------------
// Styleprint's AI: reading a reference picture into a style spec, the Style
// Director's edits, and the blend a Style Mixer run asks for.
//
// Three rules hold for every function here:
//
//  1. Each has an offline twin, so the app keeps working with no key and SAYS
//     so (`offline: true`) rather than pretending it read the picture.
//  2. Every answer goes through cleanSpec() before it is returned, so a model
//     that describes the subject ("a woman in a red dress on a Paris street")
//     cannot put that subject into a reusable style. The scrub is in the data
//     path, not in the prompt, because a prompt is advice and a function is a
//     rule.
//  3. A malformed answer falls back to the measured draft. A bad model reply
//     never reaches the screen as an error.
//
// parseJsonLoose and salvageString are imported from Inspire rather than
// copied: they encode weeks of fighting one vision model's nearly-valid JSON,
// and two copies would drift apart the first time the next one is fixed.
// ---------------------------------------------------------------------------

import "server-only";

import { imageSize, samplePixels } from "@/lib/images/server/pixels";
import { aiConfigured } from "@/lib/ai/provider";
import { VISION_MODEL } from "@/lib/ai/models";
import { extractResult, type Part } from "@/lib/image-studio/prompt";
import { chat } from "@/lib/image-studio/server";
import { parseJsonLoose, salvageString } from "@/lib/image-studio/inspire/server/ai";
import { cleanSpec, emptySpec, specIsUsable, applyEdit, cardLine, overviewChanged } from "../spec";
import { draftMix, explainMix, type MixPlan } from "../mix";
import { benchmarkBlock, echoesBenchmark } from "../benchmarks";
import { CATEGORIES, FACETS, FACET_BY_ID, FACET_IDS, type Category, type FacetId, type StyleSpec, type StyleprintVersion } from "../types";

/**
 * The brain, and why it is the free one.
 *
 * This used to fall through to Image Studio's REWRITE_MODEL, which is
 * anthropic/claude-sonnet-5 — paid, on the owner's OpenRouter balance, for
 * every Style Director turn, every mix fuse and every picture-agent reply.
 * Calls that CARRY A PICTURE were already safe, because provider.ts pins a free
 * reader in front of anything with an image in it; the text-only ones were not,
 * and nothing on screen said so. The owner's rule (16 Dec 2026): free models by
 * default, paid only when they ask.
 *
 * VISION_MODEL is the right free rung rather than a text-only one: analyse()
 * hands it photographs, it has a real JSON mode, and the router would pin it
 * there anyway — so naming it here means the whole app runs on one brain
 * instead of two that disagree. IMAGE_STUDIO_STYLEPRINT_MODEL still overrides
 * it for anyone who wants to pay deliberately.
 */
const MODEL = () => process.env.IMAGE_STUDIO_STYLEPRINT_MODEL || VISION_MODEL;

const FACET_BRIEF = FACETS.map((f) => `  "${f.id}": ${f.prompt}`).join("\n");

const NO_SUBJECT = `NEVER describe WHAT is in the picture. No people, no named person, no wardrobe, no props, no particular place, no brand, no logo, no text that appears in it.
Describe only HOW it was made and how it looks, so the style can be applied to a completely different subject.
Wrong: "a woman in a red slip dress on a Paris balcony at dusk".
Right: "low evening sun raking across the frame from one side, deep shadow on the opposite cheek".`;

/**
 * How long a reader gets to answer.
 *
 * 110 seconds was the number, and it is what hid the last free rung. When the
 * pinned reader was down on 26 Dec 2026 the chain fell through to the omni
 * model, which DOES read pictures and is free — measured at 181 seconds on a
 * real photograph. It was never slow in a way that mattered; it was slow in a
 * way that was cut off, and the screen then said no model would look at the
 * picture while a free one was mid-sentence. Reading a reference is the one
 * call in this app a person knowingly waits for, so it gets four minutes; a
 * Director turn stays short because it is a conversation.
 */
const READ_MS = 240_000;
const TALK_MS = 110_000;

async function ask(system: string, user: string | Part[], maxTokens = 1600, temperature = 0.3, model = MODEL(), timeoutMs = TALK_MS): Promise<string> {
  const json = await chat(
    model,
    [
      { role: "system", content: system },
      { role: "user", content: user },
    ],
    { temperature, max_tokens: maxTokens },
    timeoutMs,
  );
  const out = extractResult(json).text;
  if (!out.trim()) {
    // A 200 that CARRIES an error is the worst shape a failure takes, and it is
    // what the free readers were doing on 26 Dec 2026: the omni reader answered
    // HTTP 200 after 182 seconds with no `choices` and
    // {"error":{"message":"The operation was aborted","code":504}} in the body.
    // Read as "an empty answer" that became "the model said nothing", which is
    // the one thing it did not say — and it cost this session the real reason.
    const said = (json as { error?: { message?: string } | string } | null)?.error;
    const message = typeof said === "string" ? said : said?.message;
    if (message) throw new Error(String(message));
    console.warn("[styleprint] empty answer from", model, JSON.stringify(json).slice(0, 700));
  }
  return out;
}

/**
 * Why no model read the picture, in words a person can act on.
 *
 * `chat()` throws `"<status>: <body>"`, and aiFetch's body already names every
 * model it tried and what each one said. Showing "the vision model didn't
 * answer" instead threw that away, and on 26 Dec 2026 it cost a whole session:
 * the real answer was that the free pool was returning 503 "content safety
 * screening is temporarily unavailable", which is not something a person can
 * fix by trying again, and nothing on screen said it.
 */
export function whyRefused(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err ?? "");
  const status = /^(\d{3}):/.exec(raw)?.[1] ?? "";
  let said = raw.replace(/^\d{3}:\s*/, "").trim();
  try {
    const body = JSON.parse(said) as { error?: { message?: string } | string };
    const message = typeof body.error === "string" ? body.error : body.error?.message;
    if (message) said = message;
  } catch {
    /* not JSON: the raw sentence is the best there is */
  }
  if (/abort|timeout|timed out/i.test(raw)) return "Every free picture-reader took too long to answer.";
  if (!said) return status ? `Every picture-reader answered ${status}.` : "No picture-reader answered.";
  return said.slice(0, 300);
}

// ----- what a picture says with no model at all ------------------------------

interface Measured {
  orientation: string;
  palette: string[];
  bright: string;
  contrast: string;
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

async function measure(dataUrl: string): Promise<Measured> {
  const buf = Buffer.from(dataUrl.split(",")[1] ?? "", "base64");
  const { width: w, height: h } = await imageSize(buf);
  const orientation = w / h > 1.15 ? "wide landscape frame" : h / w > 1.15 ? "upright portrait frame" : "square frame";
  const data = await samplePixels(buf, 4, 4);
  const palette = new Set<string>();
  const lums: number[] = [];
  for (let i = 0; i < data.length; i += 3) {
    palette.add(colourName(data[i], data[i + 1], data[i + 2]));
    lums.push(0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]);
  }
  const avg = lums.reduce((a, b) => a + b, 0) / lums.length;
  const spread = Math.max(...lums) - Math.min(...lums);
  return {
    orientation,
    palette: [...palette].slice(0, 4),
    bright: avg < 70 ? "dark, low-key exposure" : avg > 185 ? "bright, high-key exposure" : "balanced mid-tone exposure",
    contrast: spread > 170 ? "hard contrast, crushed shadows" : spread < 70 ? "flat, low contrast, lifted blacks" : "moderate contrast",
  };
}

/**
 * What can be said about a picture by measuring it: its shape, its exposure,
 * its contrast and its colours. Four real facets out of fourteen.
 *
 * This is both the no-key path and the last resort when a model refuses, so
 * the Create screen always leaves the person with something true rather than a
 * dead end — and the screen says plainly which four fields are filled and why.
 */
async function measuredSpec(dataUrl: string): Promise<StyleSpec> {
  const m = await measure(dataUrl);
  const { spec } = cleanSpec({
    facets: {
      lighting: m.bright,
      contrast: m.contrast,
      color: `palette of ${m.palette.join(", ")}`,
      composition: m.orientation,
    },
    positive: [m.bright, m.contrast],
    negative: [],
  });
  return spec;
}

// ----- reading a reference into a spec ----------------------------------------

export interface AnalysisResult {
  spec: StyleSpec;
  name: string;
  description: string;
  category: Category;
  /** Phrases the model wrote that named a subject and were removed. */
  scrubbed: string[];
  /** True when no AI key is set: the spec is measured, not read. */
  offline?: boolean;
  warning?: string;
}

/**
 * The creative director. Rewritten 26 Dec 2026 on the owner's brief:
 * *"StylePrint should identify WHAT MAKES THE IMAGE COOL, visually distinctive,
 * memorable, and worth recreating. It should capture the aesthetic rather than
 * narrate the photograph … We are building a creative style extraction system,
 * not an image caption generator."*
 *
 * The old prompt asked for "a photographic and art-direction analyst" and got
 * one: accurate, technical, and read like an inspection report. The three
 * benchmarks below are the owner's own, quoted, because a model calibrates its
 * voice off an example far better than off adjectives about one — and the
 * prompt says plainly that they are a bar, not a template.
 */
export const DIRECTOR_VOICE = `You are StylePrint's creative director — an award-winning photographer, cinematographer, visual artist and commercial art director in one. Someone shows you a picture because something about it is striking. Your job is to name WHAT MAKES IT LOOK SO GOOD, as a style another artist could pick up and apply to a completely different subject.

You are defining an aesthetic, not captioning a photograph.

FIRST, SEPARATE THE STYLE FROM THE PICTURE. A surfer inside a wave during a lightning storm does NOT make a style about surfing, oceans, lightning or night. The style is what could travel: powerful natural energy, rich turquoise and violet-white colour, explosive light, frozen motion, cinematic drama. A luxury car, a portrait, wildlife, architecture or a fashion campaign should all be able to wear it. Keep a setting, subject or composition ONLY when it is genuinely essential to the look.

LOOK FOR what gives this picture its personality — and only what is really there. Don't force every category into every style:
- the vibe and emotional impact
- distinctive lighting, especially backlight, rim light, glow
- beautiful or unusual colour combinations
- dramatic contrast and shadow
- frozen motion, movement and energy
- atmosphere, depth, weather, haze, environmental effects
- unusual perspective
- surreal, cinematic or hyperreal qualities
- whatever makes it visually impressive

HOW TO WRITE:
- Expressive, specific, easy to understand. It should read like something a working artist actually wrote.
- Prefer: "A powerful, high-energy cinematic style…", "Rich turquoise tones and dramatic backlighting…", "Movement captured in an incredibly crisp, frozen moment…", "Deep shadows and luminous highlights…", "An immersive, larger-than-life atmosphere…"
- Avoid: robotic captions; heavy technical jargon; describing objects in the picture; generic filler like "beautiful cinematic lighting"; repeating the same adjective; poetry that reads like a riddle; claiming light, colour or technique that is not there.
- TOO LITERAL (the failure this replaces): "A high-contrast night action look where a single hard violet-white backlight rims a saturated teal environment and a low, wide lens freezes the subject mid-motion against near-black sky." Accurate, but it narrates one photograph.

NAME THE CONCEPT, AND USE ITS REAL NAME. Before you describe anything, work out what the defining artistic idea, effect or technique IS, and whether the art world already has a word for it. A real term carries more than a paragraph describing the same thing: Trypophobia, Surrealism, Hyperrealism, Bioluminescence, Chromatic Aberration, Double Exposure, Liquid Metal, Anamorphic Flare, Tilt-Shift, Infrared, Solarisation, Cyanotype, Bokeh, Chiaroscuro, Vaporwave, Brutalism, Art Nouveau, Long Exposure, Light Painting, Macro, Kirlian, Holography, Risograph, Halftone, Datamosh, Glitch, Cel Shading, Claymation, Impasto, Sfumato — and the hundreds more you know. Name the ones that are genuinely true of this picture, never a term that merely sounds impressive.

THEN WRITE THE STYLEPRINT ITSELF. This is the deliverable, and it is a PROMPT, not a report about the reference. Complete, flowing sentences that another artist could point at any subject at all. It names the concept and its keywords, then says how the effect should look and behave: where it appears, how it follows the form of whatever is being depicted, what it does to edges, depth, surface and light. It must work on ocean waves, a skateboard, clouds, architecture or a portrait equally - so it describes the EFFECT and its rules, never the reference's own subject, background or composition.
Example of the right shape, for a picture whose concept was Trypophobia:
"Create a surreal, hyperrealistic image inspired by Trypophobia, featuring intricate clusters of irregular organic holes, deep cavities and interconnected perforations. These formations should appear naturally throughout the scene, following the contours, shapes and material properties of whatever is being depicted. Combine varying cavity sizes, intricate organic edges, dimensional shadows and tactile surface details to create an unsettling yet fascinating visual experience. The perforations should feel physically integrated into the environment rather than appearing as repetitive graphic overlays, producing a visually striking fusion of surrealism, organic geometry and photorealistic detail."
Note what that is NOT: it is not a list of headings, it carries no camera body, no f-stop, no colour temperature and no lighting diagram, because none of those is what makes the look. Write the same way. Include lighting, camera, lens, composition, colour or grain ONLY where one of them genuinely IS part of the style - then say it in a sentence, not as a specification. Let the length follow the style: two sentences for a style with one defining technique, a full paragraph for a style built from several. Never pad to a shape.

ONLY FILL A FACET THAT IS REALLY PART OF THE STYLE. The fourteen facets are your analysis, not the answer. Leave one "" rather than inventing a camera setting, a colour cast or a lighting note to fill the slot - invented facets are what turn a style into a technical report, and they are sent to the image model as if they were true.

THE QUALITY BAR — three benchmarks. They show the voice and the shape, and nothing more.
NEVER reuse a benchmark's name, sentences or traits — not even when the picture looks like one of them. A picture that resembles a benchmark gets its OWN name and its own words; copying the benchmark is the one answer that is always wrong.

${benchmarkBlock()}`;

const ANALYSE_SYSTEM = `${DIRECTOR_VOICE}

${NO_SUBJECT}

WHAT TO RETURN — JSON only, no commentary:
{
  "name": "a memorable creative name for the look, 1-3 words, in capitals",
  "subtitle": "2-3 words that sharpen it, Title Case",
  "description": "75-110 words. The visual identity: what the colour, light, atmosphere and photographic feel add up to, and why it is striking. Natural and inspiring, practical enough to generate from. Never a list of specifications, never the objects in the picture.",
  "traits": ["4-7 short signature characteristics, 2-6 words each — the identifiers that make the style recognisable, not another description"],
  "keywords": ["1-8 established artistic terms this look really is — Trypophobia, Chromatic Aberration, Bioluminescence, Long Exposure. Only true ones; one honest term beats five impressive ones"],
  "styleprint": "THE DELIVERABLE: the reusable creative prompt, in complete flowing sentences, naming the concept and its keywords and saying how the effect should look and behave on ANY subject. Usually 60-140 words, shorter for a single-technique style. No headings, no specification list, nothing about the reference's own subject or setting.",
  "category": "one of ${CATEGORIES.join(", ")}",
  "facets": {
${FACET_BRIEF}
  },
  "positive": ["4-10 short phrases (2-5 words) any prompt using this style should carry"],
  "negative": ["3-8 short phrases naming what would break the look"]
}

The "facets" are your own analysis underneath the styleprint — one or two plain sentences each, written about the LOOK and transferable to any subject. Leave a facet "" whenever it is not genuinely part of what makes this look itself. A style with four true facets and a sharp styleprint is worth far more than fourteen filled with plausible filler.`;


export async function analyse(images: string[], hint = "", brain = ""): Promise<AnalysisResult> {
  const first = images[0] ?? "";
  if (!aiConfigured()) {
    return {
      spec: await measuredSpec(first),
      name: "",
      description: "",
      category: "Photography",
      scrubbed: [],
      offline: true,
      warning:
        "Reading a picture's style needs an AI vision model, and no AI key is set. These four fields were measured from the image itself — shape, exposure, contrast and colour. Add OPENROUTER_API_KEY to read the other ten.",
    };
  }
  const user: Part[] = [
    {
      type: "text",
      text: [
        images.length > 1
          ? `There are ${images.length} reference images. They are all examples of ONE style — describe what they share, not what any single one contains.`
          : "Here is the reference image.",
        hint ? `The person who uploaded it says: ${hint}\nTreat that as a hint about what they value in the look. It never overrides what you can see.` : "",
      ]
        .filter(Boolean)
        .join("\n\n"),
    },
    ...images.slice(0, 4).map((url) => ({ type: "image_url" as const, image_url: { url } })),
  ];
  try {
    let text = await ask(ANALYSE_SYSTEM, user, 3600, 0.55, brain || MODEL(), READ_MS);
    let parsed = parseJsonLoose(text) as Record<string, unknown> | null;
    // The first live read of a surfer-in-lightning picture returned the
    // ELECTRIC NATURE benchmark word for word. Ask once more, saying so; a
    // second copy is kept rather than leaving the person with nothing.
    const copied = echoesBenchmark({
      name: typeof parsed?.name === "string" ? parsed.name : "",
      description: typeof parsed?.description === "string" ? parsed.description : "",
      traits: Array.isArray(parsed?.traits) ? parsed.traits.filter((t): t is string => typeof t === "string") : [],
    });
    if (copied) {
      console.warn(`[styleprint] read copied the ${copied} benchmark; asking again`);
      const again: Part[] = [
        ...user,
        {
          type: "text",
          text: `Your first answer reused the ${copied} benchmark's wording. That benchmark only shows the voice. Read THIS picture again and write it in your own words: a new name, new sentences, new traits — the same JSON shape.`,
        },
      ];
      try {
        const retry = await ask(ANALYSE_SYSTEM, again, 3600, 0.75, brain || MODEL(), READ_MS);
        const reparsed = parseJsonLoose(retry) as Record<string, unknown> | null;
        if (reparsed && typeof reparsed.description === "string") {
          text = retry;
          parsed = reparsed;
        }
      } catch (err) {
        console.warn("[styleprint] the second read failed; keeping the first:", err);
      }
    }
    // Facets are asked for nested under "facets"; older answers and some
    // models still put them at the top level, so both are read.
    const nested = (parsed?.facets && typeof parsed.facets === "object" ? parsed.facets : {}) as Record<string, unknown>;
    const facets: Record<string, unknown> = {};
    for (const id of FACET_IDS) {
      const v = nested[id] ?? parsed?.[id];
      facets[id] = typeof v === "string" && v.trim() ? v : salvageString(text, id);
    }
    const overview = {
      subtitle: typeof parsed?.subtitle === "string" ? parsed.subtitle : salvageString(text, "subtitle"),
      description: typeof parsed?.description === "string" ? parsed.description : salvageString(text, "description"),
      traits: parsed?.traits,
      keywords: parsed?.keywords,
      styleprint: typeof parsed?.styleprint === "string" ? parsed.styleprint : salvageString(text, "styleprint"),
    };
    const { spec, scrubbed } = cleanSpec({ facets, positive: parsed?.positive, negative: parsed?.negative, overview });
    if (!specIsUsable(spec)) throw new Error("spec too thin");
    const name = (typeof parsed?.name === "string" ? parsed.name : salvageString(text, "name")).replace(/["']/g, "").trim().slice(0, 48);
    // The card line is the overview's first sentence; the paragraph itself
    // lives on the spec, where it is versioned with the look.
    const description = cardLine(spec.overview) || overview.description.trim().slice(0, 300);
    const raw = String(parsed?.category ?? "");
    const category = (CATEGORIES.find((c) => c.toLowerCase() === raw.toLowerCase()) ?? "Photography") as Category;
    return { spec, name, description, category, scrubbed };
  } catch (err) {
    console.error("[styleprint] analyse failed:", err);
    const why = whyRefused(err);
    return {
      spec: await measuredSpec(first),
      name: "",
      description: "",
      category: "Photography",
      scrubbed: [],
      warning: `Your picture was stored, but no free picture-reader would look at it: ${why} So these four fields were measured from the image itself — shape, exposure, contrast and colour. Press “Read its look” again in a few minutes, or tell the Style Director what the picture looks like: it can see your reference too.`,
    };
  }
}

// ----- the Style Director -----------------------------------------------------

export interface DirectResult {
  reply: string;
  /** A name the Director gave the style — only when asked, or when it had none. */
  name?: string;
  spec: StyleSpec;
  version: number;
  history: StyleprintVersion[];
  changed: FacetId[];
  offline?: boolean;
  warning?: string;
}

const DIRECT_SYSTEM = `You are StylePrint's creative director, in conversation. Someone is shaping a visual style with you in their own words — "I love the lighting, but make the colours more vibrant", "more like a luxury editorial", "keep it, but less surreal", "give me more of that frozen action". Work out what they want to KEEP, what to CHANGE and what to INTRODUCE, and move the style exactly that far.

The style has three layers and you keep them in step:
- the STYLEPRINT itself: the reusable creative prompt in flowing sentences, with the "keywords" that name its artistic concept. This is the deliverable;
- the OVERVIEW a person reads: "subtitle", a 75-110 word "description" of the visual identity, and 4-7 short "traits";
- the fourteen FACETS underneath, your analysis of how the look is built.
When the look changes, rewrite the styleprint and the overview so they describe the style as it now is — and change only the facets the request touches. "More vibrant" is colour and maybe contrast; it is not composition.
The styleprint is never a list of headings and never a specification sheet. It names the concept, then says how the effect should look and behave on ANY subject.

If the style has no overview or no styleprint yet (it was just started from words, or it is an older style), WRITE them now from the facets and their request — that is how an older style gains the prompt it was missing. If it is nearly empty, build the whole style from what they described — fill every facet you reasonably can — so a look can be talked into being with no picture at all.

THEIR REFERENCE PICTURE IS ATTACHED when they have one. They may be talking ABOUT it — "the light is harder than that", "you missed the grain", "what do you see?". Read the answer off the picture. When they only ask what you see, answer from the picture, change nothing, and send no "facets" or "overview".

${DIRECTOR_VOICE}

${NO_SUBJECT}

The facets are:
${FACET_BRIEF}

Answer with JSON only:
{"reply":"ONE OR TWO SHORT SENTENCES ONLY, in a creative director's voice, saying what you kept and what you changed. The styleprint carries the detail — do not repeat it here, and never describe the facets one by one. A long reply costs the room the styleprint and the facets need, and they are what the person came for",
 "name":"ONLY if they asked to rename it, or the style has no name yet and you are writing its first overview — otherwise leave this out",
 "overview":{"subtitle":"…","description":"…","traits":["…"],"keywords":["the artistic terms this look really is"],"styleprint":"the reusable creative prompt, complete sentences, usable on any subject"},
 "facets":{"<only the facets you changed>":"the new text"},
 "positive":[…],"negative":[…]}

Rules:
- Leave "overview" out only when the look did not change at all.
- Leave "positive" and "negative" out unless the request changes what must or must not appear.
- Never send the whole style back unchanged. If the request does not touch the look, say so in "reply".`;

function describeChange(changed: FacetId[]): string {
  if (!changed.length) return "Nothing in the style changed.";
  return `Changed ${changed.map((c) => FACET_BY_ID[c].label.toLowerCase()).join(", ")}.`;
}

/**
 * One instruction to the Style Director.
 *
 * `images` is the owner's own ask, 26 Dec 2026: "i want to be able to talk to
 * the agent about the image to get the correct styleprint". Until then the
 * Director edited fourteen fields of text and had never seen the photograph
 * they were read from, so "you missed the grain" was a guess it had to take on
 * faith. The reference pictures were already stored and already had a reader
 * (server/images.ts refDataUrl, written for this and never wired up) — now the
 * Director looks at them on every turn.
 */
export async function direct(
  current: { spec: StyleSpec; version: number; history: StyleprintVersion[]; name?: string },
  instruction: string,
  past: { role: "user" | "director"; text: string }[] = [],
  now = new Date().toISOString(),
  images: string[] = [],
  // The brain the owner picked in the chat's own dropdown. Empty means the
  // free default: a pick is a pick, never a silent upgrade to a paid model.
  brain = "",
): Promise<DirectResult> {
  if (!aiConfigured()) {
    return {
      reply:
        "Refining a style in words needs an AI model, and no AI key is set. You can still edit any field by hand on the spec — every change is kept as a version. Add OPENROUTER_API_KEY to talk to the Director.",
      spec: current.spec,
      version: current.version,
      history: current.history,
      changed: [],
      offline: true,
    };
  }
  const conversation = past
    .slice(-6)
    .map((t) => `${t.role === "user" ? "They said" : "You said"}: ${t.text}`)
    .join("\n");
  const said = [
    images.length ? `Attached: the reference picture${images.length === 1 ? "" : "s"} this style was read from.` : "",
    `Its name: ${current.name?.trim() || "(none yet)"}`,
    current.spec.overview
      ? `Its overview as it stands:\n${JSON.stringify(current.spec.overview, null, 1)}`
      : "It has no overview yet — write one.",
    `Its facets as they stand:\n${JSON.stringify(current.spec.facets, null, 1)}`,
    `Always-on phrases: ${current.spec.positive.join(", ") || "(none)"}`,
    `Never phrases: ${current.spec.negative.join(", ") || "(none)"}`,
    conversation ? `Earlier in this conversation:\n${conversation}` : "",
    `Their instruction: ${instruction}`,
  ]
    .filter(Boolean)
    .join("\n\n");
  // Two at most: a Director turn is capped at 1,800 tokens and every extra
  // picture is thousands of them. Two is enough to argue about a look.
  const user: string | Part[] = images.length
    ? [{ type: "text", text: said }, ...images.slice(0, 2).map((url) => ({ type: "image_url" as const, image_url: { url } }))]
    : said;
  try {
    const text = await ask(DIRECT_SYSTEM, user, 4200, 0.5, brain || MODEL(), images.length ? READ_MS : TALK_MS);
    const parsed = parseJsonLoose(text) as Record<string, unknown> | null;
    const incoming = (parsed?.facets ?? {}) as Record<string, unknown>;
    // An answer nobody could read is not "nothing changed" — it is a failure,
    // and saying the wrong one of those sent me chasing a working model for an
    // hour. Log the head of it, and tell the person the truth below.
    const hasFacets = Boolean(parsed && typeof parsed.facets === "object" && parsed.facets !== null);
    const hasOverview = Boolean(
      parsed && ((typeof parsed.overview === "object" && parsed.overview !== null) || parsed.keywords || parsed.styleprint),
    );
    // A reply that only sends an overview is a real answer: rewording the
    // style's description is an edit, with no facet touched.
    const unreadable = !parsed || (!hasFacets && !hasOverview && typeof parsed.reply !== "string");
    if (unreadable) console.warn("[styleprint] director answer unreadable:", text.slice(0, 400));
    // Only the fields the model actually sent move; everything else is kept
    // exactly as it was, so a model that forgets a field cannot erase it.
    const merged: Record<string, unknown> = { ...current.spec.facets };
    for (const id of FACET_IDS) {
      const v = incoming[id];
      if (typeof v === "string" && v.trim()) merged[id] = v;
    }
    // The overview is replaced whole when one is sent — it is one piece of
    // writing, and half of an old paragraph glued to half of a new one reads
    // as neither. Sent nothing: the old one stays.
    // Read the keywords and the styleprint from EITHER place. Measured on
    // 28 Dec 2026: told to put them inside "overview", both free brains wrote
    // them at the top level instead and the page lost the one thing the person
    // came for, silently. A contract is advice; this is the rule.
    const sentOverviewRaw = parsed?.overview && typeof parsed.overview === "object" ? (parsed.overview as Record<string, unknown>) : null;
    const strayKeywords = parsed?.keywords;
    const strayPrompt = parsed?.styleprint ?? parsed?.prompt ?? parsed?.recipe;
    const sentOverview =
      sentOverviewRaw || strayKeywords || strayPrompt
        ? {
            ...(sentOverviewRaw ?? { subtitle: "", description: "", traits: [] }),
            ...(sentOverviewRaw?.keywords === undefined && strayKeywords !== undefined ? { keywords: strayKeywords } : {}),
            ...(sentOverviewRaw?.styleprint === undefined && strayPrompt !== undefined ? { styleprint: strayPrompt } : {}),
          }
        : null;
    const { spec: next } = cleanSpec({
      facets: merged,
      positive: Array.isArray(parsed?.positive) ? parsed.positive : current.spec.positive,
      negative: Array.isArray(parsed?.negative) ? parsed.negative : current.spec.negative,
      overview: sentOverview ?? current.spec.overview,
    });
    const named = typeof parsed?.name === "string" ? parsed.name.replace(/["']/g, "").trim().slice(0, 48) : "";
    const reply = (typeof parsed?.reply === "string" ? parsed.reply : salvageString(text, "reply")).trim().slice(0, 600);
    const edit = applyEdit(current, next, instruction, now);
    const overviewMoved = overviewChanged(current.spec, edit.spec);
    if (unreadable && !edit.changed.length && !overviewMoved) {
      return {
        reply:
          reply ||
          "The model answered in a shape this screen could not read, so nothing was changed — which is the safe outcome, not a silent one. Say it a different way, or edit the field directly: both keep a version.",
        spec: current.spec,
        version: current.version,
        history: current.history,
        changed: [],
        warning: "The Director's answer could not be read.",
        // Logged, not just shown: on 28 Dec 2026 this banner appeared twice on
        // the live site and said nothing about WHY, so the cause (a free brain
        // running past the token ceiling and truncating its JSON mid-answer)
        // took a reproduction to find. The first 400 characters say which.
        ...(((): Record<string, never> => {
          console.warn("[styleprint] director answer unreadable:", JSON.stringify(text).slice(0, 400));
          return {};
        })()),
      };
    }
    return {
      reply: reply || describeChange(edit.changed),
      ...(named ? { name: named } : {}),
      spec: edit.spec,
      version: edit.version,
      history: edit.history,
      changed: edit.changed,
    };
  } catch (err) {
    console.error("[styleprint] direct failed:", err);
    const why = whyRefused(err);
    return {
      reply: `No model answered that one: ${why} Nothing in the style was changed, which is the safe outcome. Try again in a few minutes, or edit the field directly — that keeps a version either way.`,
      spec: current.spec,
      version: current.version,
      history: current.history,
      changed: [],
      warning: why,
    };
  }
}

// ----- the blend --------------------------------------------------------------

export interface BlendResult {
  spec: StyleSpec;
  /** Written from the plan, never from the model. Always true. */
  provenance: ReturnType<typeof explainMix>;
  offline?: boolean;
  warning?: string;
}

const MIX_SYSTEM = `You are blending visual styles into one new style.

You are given, field by field, the text each parent style contributes and how strongly that parent should be felt. Write ONE new text per field that genuinely fuses them — a single coherent instruction a photographer could follow — weighted so the stronger parent dominates.

${NO_SUBJECT}

Never write "a mix of X and Y", never list both and never write a sentence per parent. If two parents genuinely contradict each other in a field (hard flash versus soft window light), commit to the stronger one and let the weaker one survive only as a trace.

Answer with JSON only: {"facets":{"<field>":"the fused text"},"positive":[…],"negative":[…]}`;

/**
 * The blended spec.
 *
 * planMix() has already decided WHICH parent owns each field and why; this only
 * writes the prose. That order matters: the provenance the person reads is
 * derived from the plan, so it is always true, while a model asked to explain
 * its own blend will happily say it kept something it dropped.
 */
export async function blend(plan: MixPlan): Promise<BlendResult> {
  const provenance = explainMix(plan);
  if (!aiConfigured()) {
    return {
      spec: draftMix(plan),
      provenance,
      offline: true,
      warning:
        "Fusing the fields in words needs an AI model, and no AI key is set. This mix takes each field whole from the parent that leads it — the influences and the provenance below are exact, but nothing has been blended sentence by sentence. Add OPENROUTER_API_KEY for a true fuse.",
    };
  }
  const brief = plan.assignments
    .map((a) => {
      const lines = a.sources.map((s) => `    - ${s.name} (${s.influence}% influence): ${s.text}`).join("\n");
      return `  ${FACET_BY_ID[a.facet].label} ("${a.facet}")${a.overruled ? " — one parent LEADS this field outright" : ""}:\n${lines}`;
    })
    .join("\n");
  try {
    const text = await ask(MIX_SYSTEM, brief, 2400, 0.5);
    const parsed = parseJsonLoose(text) as Record<string, unknown> | null;
    const incoming = (parsed?.facets ?? {}) as Record<string, unknown>;
    const fallback = draftMix(plan);
    const facets: Record<string, unknown> = { ...fallback.facets };
    for (const id of FACET_IDS) {
      const v = incoming[id];
      if (typeof v === "string" && v.trim()) facets[id] = v;
    }
    const { spec } = cleanSpec({
      facets,
      positive: Array.isArray(parsed?.positive) ? parsed.positive : fallback.positive,
      negative: Array.isArray(parsed?.negative) ? parsed.negative : fallback.negative,
    });
    if (!specIsUsable(spec)) throw new Error("blend too thin");
    return { spec, provenance };
  } catch (err) {
    console.error("[styleprint] blend failed:", err);
    return {
      spec: draftMix(plan),
      provenance,
      warning: "The model didn't answer, so each field was taken whole from the parent that leads it. The influences are still exact — try Refine the mix again.",
    };
  }
}

/** An empty spec, for a style being written from scratch by hand. */
// ----- the picture agent: what shall we make in this style? -------------------

const BRIEF_SYSTEM = `You help someone decide WHAT to make a picture of. A visual style has already been chosen and will be applied separately — you never describe light, lens, colour, grain, film stock or mood, because the style owns all of that and repeating it fights it.

Your whole job is the SUBJECT: who or what is in the picture, where they are, what they are doing, and the moment it is caught at. Written plainly, as one sentence a photographer could shoot.

Answer with JSON only:
{"reply":"one or two sentences to them, in your own voice","subject":"the picture, as one plain sentence","ideas":["a short alternative","another"]}

Rules:
- The subject is one sentence, under 30 words, present tense, no style words at all.
- If what they said is already a clear subject, keep their words and say so rather than rewriting them for the sake of it.
- If they are vague ("something cool"), propose one concrete subject and say why it suits this style.
- "ideas" is two short alternatives, three to eight words each, or an empty list.
- Never name a real, living person, and never describe a real photograph to recreate.
- Never put a camera, a lens, a film stock, a lighting setup or a colour grade in the subject.`;

export interface BriefResult {
  reply: string;
  subject: string;
  ideas: string[];
  offline?: boolean;
}

/**
 * Chat your way to a subject, with the style already decided.
 *
 * The style is handed in only as its name and what it is for — never as its
 * fourteen fields. A model that can see the grain description writes the grain
 * into the subject, and then the picture is asked for its texture twice.
 */
export async function brief(
  style: { name: string; description: string; category: string },
  message: string,
  past: { role: "user" | "agent"; text: string }[] = [],
  opts: { images?: string[]; model?: string } = {},
): Promise<BriefResult> {
  if (!aiConfigured()) {
    return {
      reply:
        "The picture agent needs an AI model, and no AI key is set. What you typed is used as the subject exactly as written — which works fine — and the style is applied on top of it. Add OPENROUTER_API_KEY to talk it through instead.",
      subject: message.trim(),
      ideas: [],
      offline: true,
    };
  }
  const conversation = past
    .slice(-6)
    .map((t) => `${t.role === "user" ? "They said" : "You said"}: ${t.text}`)
    .join("\n");
  const images = (opts.images ?? []).filter((u) => /^data:image\//i.test(u)).slice(0, 3);
  const said = [
    `The style they picked: ${style.name} (${style.category}) — ${style.description}`,
    conversation ? `Earlier in this conversation:\n${conversation}` : "",
    images.length
      ? `They attached ${images.length === 1 ? "a picture" : `${images.length} pictures`}. Read ONLY what is IN it — who, where, what is happening — and make that the subject. Say nothing about its light, colour, grain or camera: ${style.name} owns all of that and is applied on top.`
      : "",
    `They said: ${message}`,
  ]
    .filter(Boolean)
    .join("\n\n");
  // A picture in the turn means the user content must be parts, not a string.
  // provider.ts pins a FREE reader in front of anything carrying an image, so
  // attaching one cannot quietly cost more than not attaching one.
  const user: string | Part[] = images.length
    ? [{ type: "text", text: said }, ...images.map((url) => ({ type: "image_url" as const, image_url: { url } }))]
    : said;
  try {
    // 1600, not 700. The router can send this to a free reasoning model, and
    // one of those spent every one of 700 tokens thinking, returned content:
    // null with finish_reason "length", and the person got a canned sentence
    // back as if it had worked. A short answer costs nothing extra; a budget
    // too small to reach the answer costs the whole call.
    const text = await ask(BRIEF_SYSTEM, user, 1600, 0.6, opts.model || MODEL());
    const parsed = parseJsonLoose(text) as Record<string, unknown> | null;
    const subject = (typeof parsed?.subject === "string" ? parsed.subject : salvageString(text, "subject")).trim().slice(0, 300);
    const reply = (typeof parsed?.reply === "string" ? parsed.reply : salvageString(text, "reply")).trim().slice(0, 600);
    const ideas = Array.isArray(parsed?.ideas)
      ? (parsed.ideas as unknown[])
          .filter((i): i is string => typeof i === "string")
          .map((i) => i.trim())
          .filter((i) => i.length > 0 && i.length < 60)
          .slice(0, 2)
      : [];
    // An answer nobody could read is not an answer. Saying so beats handing
    // back their own sentence under a line that implies the agent wrote it.
    if (!subject) {
      console.warn("[styleprint] picture agent answer unreadable:", text.slice(0, 300) || "(empty)");
      return {
        reply: "The agent didn't come back with anything readable that time — so your own words are the subject, exactly as you typed them. Press Generate and the style still applies, or say it again and it will try once more.",
        subject: message.trim(),
        ideas: [],
      };
    }
    return { reply: reply || "Here is what I would shoot.", subject, ideas };
  } catch (err) {
    console.warn("[styleprint] picture agent failed:", err);
    return {
      reply: "The agent could not be reached just now, so your own words are the subject. Nothing was lost — press Generate and the style still applies.",
      subject: message.trim(),
      ideas: [],
      offline: true,
    };
  }
}

export function blankSpec(): StyleSpec {
  return emptySpec();
}
