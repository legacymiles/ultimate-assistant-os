// ---------------------------------------------------------------------------
// What each modality is CALLED, and which model has each standing job.
//
// Two things live here, and they live together because the Router page shows
// them as one answer to one question: "what is set, and what can it take?"
//
//   MODALITY      the word, the short word and the icon for text, images,
//                 audio, video and files. One table, so "Images" is the same
//                 word on the Router, in a model row and in a brief.
//
//   assignedModels()  every model this hub has PINNED to a job — the picture
//                 reader, the listener, what answers when nobody picked, what
//                 decides, what draws. The owner's words: "show what set models
//                 i am using at the top". These are the picks the apps inherit
//                 without anyone choosing them per call, which is exactly why
//                 they are the ones nobody could see.
//
// PURE, and no `server-only`: models.ts (which is server-only, because it
// fetches OpenRouter's catalogue) re-exports the constants from HERE rather
// than the other way round, so the Router page in the browser and the provider
// on the server read one copy. A second copy is how VISION_MODEL and the free
// tier of the ladder drifted apart once already.
// ---------------------------------------------------------------------------

import { ROUTER_MODELS, type Modality } from "./router";

export type { Modality };

/** Every modality, in reading order, with the words and the icon to show it by. */
export const MODALITY_ORDER: Modality[] = ["text", "image", "audio", "video", "file"];

export const MODALITY: Record<Modality, { word: string; short: string; icon: string }> = {
  text: { word: "Text", short: "text", icon: "Note" },
  image: { word: "Images", short: "image", icon: "Image" },
  audio: { word: "Audio", short: "audio", icon: "Waveform" },
  video: { word: "Video", short: "video", icon: "Film" },
  file: { word: "Files", short: "file", icon: "File" },
};

/** The modalities in `list`, in MODALITY_ORDER, with duplicates and junk dropped. */
export function orderModalities(list: readonly string[]): Modality[] {
  return MODALITY_ORDER.filter((m) => list.includes(m));
}

// --- the pinned readers ------------------------------------------------------
//
// The owner's rule (2 Dec 2026): reading an image or listening to audio is the
// one job in this hub that must never cost anything, because it is the job the
// apps do most. Both of these are free on OpenRouter and both are genuinely
// multimodal, so they lead the chain for any request that carries media and the
// model that WOULD have taken it follows behind as the retry.

/** Reads text, images and video. Has a JSON mode, so JSON-shaped calls stay free. */
export const VISION_MODEL = "nvidia/nemotron-3.5-super-vl:free";

/** Reads text, audio, images AND video — the only free model here that listens. */
export const AUDIO_MODEL = "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free";

/**
 * What answers when nobody chose: free, both of them.
 *
 * The owner's rule (11 Dec 2026): *"we have free models so no reason to be
 * using my credits unless i know what its for."*
 */
export const DEFAULT_FALLBACKS = [VISION_MODEL, AUDIO_MODEL];

/** The paid pair DEFAULT_FALLBACKS used to be, so a stored copy of it can be recognised. */
export const LEGACY_PAID_FALLBACKS = ["google/gemini-3.8-flash", "openai/gpt-5.6-sol"];

/**
 * What each pinned reader can take, so a chain can be built without a
 * catalogue fetch.
 *
 * There are FOUR of them rather than two, and that is the whole lesson of 26
 * Dec 2026: Styleprint's Create screen stopped reading uploaded pictures, and
 * the reason was not Styleprint. VISION_MODEL answered every image with 503
 * "content safety screening is temporarily unavailable" — measured four times
 * in a row, while answering TEXT in 1.4 s — and it was the only fast reader a
 * picture could reach, because the model standing behind it reads audio too
 * and OpenRouter aborts it at about 180 seconds. One rung is not a ladder: a
 * free pool that goes down takes the feature with it.
 *
 * Narrowest first, so a plain photo goes to a reader built for pictures and
 * only a prompt that actually carries sound reaches the one that listens, and
 * fastest first within that, so a refusal costs seconds rather than a timeout.
 */
export const PINNED: { model: string; reads: Modality[]; json: boolean }[] = [
  { model: VISION_MODEL, reads: ["text", "image", "video"], json: true },
  // Facts read off OpenRouter's own model list on 26 Dec 2026. Both are free,
  // both take response_format, and Particle answered a real photograph in 5.8 s
  // while the reader above was refusing everything.
  { model: "particle-ai/particle-1:free", reads: ["text", "image"], json: true },
  { model: "google/gemma-4-31b-it:free", reads: ["text", "image", "video"], json: true },
  { model: AUDIO_MODEL, reads: ["text", "image", "audio", "video"], json: false },
];

// --- what a model takes and makes --------------------------------------------

/**
 * Models that MAKE something other than words, and what they make.
 *
 * Not LLMs on OpenRouter — these are the hub's own engines, named here because
 * the owner's question was about input AND output and a page that only ever
 * answers "text" to "what does it make" is answering half of it. Source of
 * truth for the routes themselves is docs/images.md; this is the label.
 */
export const MAKERS: { id: string; label: string; takes: Modality[]; makes: Modality[]; where: string; cost: "free" | "paid" }[] = [
  {
    id: "gflow:nano-banana-3",
    label: "Nano Banana 3 · Google Flow",
    takes: ["text", "image"],
    makes: ["image"],
    where: "tools/jarvis-flow",
    cost: "free",
  },
  {
    id: "gflow:nano-banana-2.1",
    label: "Nano Banana 2.1 · Google Flow",
    takes: ["text", "image"],
    makes: ["image"],
    where: "tools/jarvis-flow",
    cost: "free",
  },
  {
    id: "wangp:flux2_klein_4b",
    label: "Flux 2 Klein · your GPU",
    takes: ["text", "image"],
    makes: ["image"],
    where: "WanGP in Pinokio",
    cost: "free",
  },
  {
    id: "wangp:minimax_h3",
    label: "MiniMax H3 · your GPU",
    takes: ["text", "image"],
    makes: ["video"],
    where: "WanGP in Pinokio",
    cost: "free",
  },
];

/** Everything with a known modality pair: the ladder, the pins and the makers. */
function known(id: string): { takes: Modality[]; makes: Modality[] } | null {
  const maker = MAKERS.find((m) => m.id === id);
  if (maker) return { takes: maker.takes, makes: maker.makes };
  const rung = ROUTER_MODELS.find((m) => m.id === id);
  if (rung) return { takes: orderModalities(rung.reads), makes: ["text"] };
  const pin = PINNED.find((p) => p.model === id);
  if (pin) return { takes: orderModalities(pin.reads), makes: ["text"] };
  return null;
}

/**
 * What a model id takes in and gives back.
 *
 * Known ids answer from the tables above. An id nobody catalogued is read off
 * its NAME, and unsure means text only — a picture sent to a model that cannot
 * see it is noise, so the benefit of the doubt goes the safe way here even
 * though provider.ts gives it the other way when it is only deciding whether to
 * SKIP a model.
 */
export function modalitiesOf(id: string): { takes: Modality[]; makes: Modality[] } {
  const hit = known(id);
  if (hit) return hit;
  const takes: Modality[] = ["text"];
  if (/(-vl\b|-vl[:-]|vision|omni|gemini|gemma|gpt-4o|gpt-[56]|anthropic\/claude|claude-|pixtral|llama-4|grok-4|nemotron-3\.5-super|particle|span-02)/i.test(id)) {
    takes.push("image");
  }
  if (/(omni|gemini|gemma|mimo|jev-router)/i.test(id)) takes.push("audio", "video");
  if (/(jev-router|gpt-[56])/i.test(id)) takes.push("file");
  return { takes: orderModalities(takes), makes: ["text"] };
}

// --- the set models ----------------------------------------------------------

export interface AssignedModel {
  /** The job, in the owner's words. */
  job: string;
  /** One line on why this model holds it. */
  why: string;
  /** The model id, or "" when the job is unassigned. */
  model: string;
  /** What to show. For "" this says so in words. */
  label: string;
  cost: "free" | "paid" | "plan" | "routed" | "none";
  takes: Modality[];
  makes: Modality[];
  /** Where the assignment is written, so the next person can find it. */
  where: string;
}

/**
 * A readable name for an id, without inventing one.
 *
 * `names` is for ids catalogued somewhere this file does not import — the
 * decision models. Without it "typesafe/jev-1.14" rendered as "jev-1.14", which
 * is the raw id with its vendor cut off rather than the name the owner knows.
 */
export function shortName(id: string, names: Record<string, string> = {}): string {
  if (!id) return "nothing set";
  if (names[id]) return names[id];
  const maker = MAKERS.find((m) => m.id === id);
  if (maker) return maker.label;
  const rung = ROUTER_MODELS.find((m) => m.id === id);
  if (rung) return rung.label;
  const tail = id.split("/").pop() ?? id;
  return tail.replace(/:free$/, " (free)");
}

const costOf = (id: string): AssignedModel["cost"] => {
  if (!id) return "none";
  if (id.startsWith("claude-subscription")) return "plan";
  if (id.startsWith("local:")) return "free";
  if (MAKERS.some((m) => m.id === id)) return MAKERS.find((m) => m.id === id)!.cost;
  if (/:free$/.test(id)) return "free";
  const rung = ROUTER_MODELS.find((m) => m.id === id);
  if (rung) {
    if (rung.price === null) return "routed";
    if (rung.price[0] === 0 && rung.price[1] === 0) return "free";
  }
  return "paid";
};

function row(job: string, why: string, model: string, where: string, names: Record<string, string> = {}): AssignedModel {
  const { takes, makes } = modalitiesOf(model);
  return { job, why, model, label: shortName(model, names), cost: costOf(model), takes, makes, where };
}

/**
 * Every standing assignment, in the order they bite.
 *
 * `picked` is the owner's own front-page pick, which overrules the ladder;
 * `freeDecider` and `paidDecider` are passed in rather than imported so this
 * file stays free of the decisions catalogue (and its server call).
 */
export function assignedModels(opts: {
  picked?: string;
  routing?: boolean;
  fallbacks?: string[];
  freeDecider: string;
  paidDecider: string;
  /** Labels for ids this file does not catalogue (the decision models). */
  names?: Record<string, string>;
}): AssignedModel[] {
  const picked = opts.picked ?? "";
  const names = opts.names ?? {};
  const fallbacks = opts.fallbacks?.length ? opts.fallbacks : DEFAULT_FALLBACKS;
  const out: AssignedModel[] = [
    row(
      "Anything with a picture in it",
      "Pinned in front of every call that carries an image, whatever the app picked. Free, and it has a JSON mode.",
      VISION_MODEL,
      "src/lib/ai/assigned.ts · VISION_MODEL",
    ),
    row(
      "Anything with sound in it",
      "The only free model here that listens. Takes audio, pictures and video in one prompt.",
      AUDIO_MODEL,
      "src/lib/ai/assigned.ts · AUDIO_MODEL",
    ),
    row(
      "When nobody picked",
      "The head of the chain for a plain call, so an app that names no model spends nothing.",
      fallbacks[0] ?? "",
      "src/lib/ai/provider.ts · UNPICKED_MODEL",
    ),
    row(
      "When that one fails",
      "The retry behind every pick. Free, so a failure never turns into a bill.",
      fallbacks[1] ?? "",
      "src/lib/ai/settings.ts · fallbackModels",
    ),
    row(
      "Free decisions",
      "Yes/no, pick-one and score, answered as JSON instead of prose. Reads pictures, so a decision about a photo is free too.",
      opts.freeDecider,
      "src/lib/ai/decisions.ts · FREE_DECIDER",
      names,
    ),
    row(
      "Paid decisions",
      "The net behind the free decider: milliseconds instead of a second, for a path the chat is waiting on.",
      opts.paidDecider,
      "src/lib/ai/decisions.ts · JEV",
      names,
    ),
    row(
      "Drawing a picture",
      "The day's first set leads on Nano Banana 3; every set after it leads on 2.1, then Flux 2 on your own card.",
      "gflow:nano-banana-3",
      "docs/images.md · tools/jarvis-flow",
    ),
    row(
      "Making a clip",
      "Local, on your own graphics card, so a video costs nothing but minutes.",
      "wangp:minimax_h3",
      "docs/images.md · WanGP",
    ),
  ];
  out.push(
    picked
      ? row(
          "Your own pick",
          "Picked by hand on the hub's front page, so it overrules the ladder for every general call.",
          picked,
          "Hub front page · /api/ai/settings",
          names,
        )
      : {
          job: "Your own pick",
          why: opts.routing
            ? "Nothing picked, so the ladder below decides per call."
            : "Nothing picked and routing is off, so general calls go to one cheap default.",
          model: "",
          label: "nothing picked — the ladder decides",
          cost: "none",
          takes: [],
          makes: [],
          where: "Hub front page · /api/ai/settings",
        },
  );
  return out;
}
