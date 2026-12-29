// ---------------------------------------------------------------------------
// Which model the Chat's super agent thinks with.
//
// "Auto" is the hub default (Claude through OpenRouter, with the provider's
// own fallback chain). Every other pick is a model id sent with the request;
// the route only accepts the id's SHAPE, so a model added tomorrow works by
// typing its id, with no code change. OrcaRouter's `orca/…` ids are the
// exception to "OpenRouter id": provider.ts pins them to OrcaRouter.
//
// The picks below are the ones worth one tap. Each line says why you would
// choose it, in terms of what it can take: the agent drives tools, so a model
// that cannot call tools is not offered here, and a photo, clip or recording
// sent to a model that cannot perceive it is re-routed by the provider to one
// that can.
//
// EVERY Claude is offered TWICE — once on the owner's own plan (Claude Code on
// the PC, no per-token cost) and once on the Claude API through OpenRouter
// (works with the PC asleep, keeps going when the plan is rate-limited). One
// vendor, two ways to pay for it, so "my plan or the API" is a tap in the same
// menu rather than a setting somewhere else. The two routes are listed in the
// same order on purpose: the row above and the row below are the same model.
// ---------------------------------------------------------------------------

import type { Modality } from "@/lib/ai/assigned";

/**
 * Which way a pick is paid for and which machine runs it.
 *
 *   "subscription" — the owner's Claude plan, through the PC agent. Hidden on a
 *                    surface that runs on the server (ModelPicker's cloudOnly).
 *   "claude-api"   — the same Claude, on the Claude API via OpenRouter.
 *   "local"        — a GGUF model on the owner's own GPU, served by Bionic (the
 *                    renamed LM Studio) on 127.0.0.1:1235. Costs nothing and
 *                    needs no key, but only a tab on that PC can reach it, so
 *                    it is hidden wherever the plan route is (cloudOnly).
 *   "other"        — everything that is not Claude.
 */
export type ChatRoute = "subscription" | "claude-api" | "local" | "other";

export type { Modality };

export interface ChatModel {
  /** OpenRouter id. "" = Auto. */
  id: string;
  label: string;
  /** Six words on when to pick it. */
  why: string;
  /**
   * What it can be SENT, read off OpenRouter's own `input_modalities`
   * (re-checked 2026-12-26), never guessed. A picture sent to a model that
   * cannot see it is noise, so "unsure" is written as text-only.
   */
  reads: Modality[];
  /**
   * What it gives BACK. Every model in this menu answers in words — the hub's
   * catalogue deliberately drops image and audio generators, because this menu
   * picks the brain that DRIVES the tools, and the tools are what draw. It is
   * named rather than assumed because the Router shows input AND output, and a
   * column that is silently always the same is a column nobody can trust.
   */
  makes: Modality[];
  route: ChatRoute;
}

/**
 * Claude on the person's OWN Claude plan, through the official Claude Code on
 * their PC (the local agent's /brain/claude). Not an OpenRouter id, so it never
 * reaches the cloud route; NewJarvis sends it to the PC instead.
 */
export const CLAUDE_SUBSCRIPTION = "claude-subscription";

/**
 * A model running locally in Bionic (LM Studio, renamed Dec 2026) on the
 * owner's own GPU. Not an OpenRouter id, so it never reaches the cloud route.
 *
 * The port is 1235, NOT the 1234 every LM Studio doc prints: Bionic moved it.
 */
export const LOCAL_PREFIX = "local";

/** Bionic's server, on the owner's PC only. */
export const LOCAL_ORIGIN = "http://127.0.0.1:1235";

/** Its OpenAI-compatible half: this is what answers chat completions. */
export const LOCAL_BASE_URL = `${LOCAL_ORIGIN}/v1`;

export const AUTO_MODEL: ChatModel = {
  id: "",
  label: "Jarvis router",
  why: "Picks the model for each message by what it carries. Free first, works with the PC off.",
  reads: ["text", "image", "file"],
  makes: ["text"],
  route: "claude-api",
};

export const SUBSCRIPTION_MODEL: ChatModel = {
  id: CLAUDE_SUBSCRIPTION,
  label: "Claude · my subscription",
  why: "Your own Claude plan, through the local agent. No extra cost.",
  reads: ["text", "image", "file"],
  makes: ["text"],
  route: "subscription",
};

/** One Claude on the owner's plan. `model` is the name Claude Code answers to. */
const plan = (model: string, name: string, why: string): ChatModel => ({
  id: `${CLAUDE_SUBSCRIPTION}:${model}`,
  label: `${name} · my subscription`,
  why,
  reads: ["text", "image", "file"],
  makes: ["text"],
  route: "subscription",
});

/** The same Claude on the Claude API, through OpenRouter's key. */
const api = (id: string, name: string, why: string): ChatModel => ({
  id: `anthropic/${id}`,
  label: `${name} · API`,
  why,
  reads: ["text", "image", "file"],
  makes: ["text"],
  route: "claude-api",
});

/** Z.ai's GLM 5.3 on OpenRouter's free tier — the owner's pick for long build chats at no cost. */
export const GLM_FREE = "z-ai/glm-5.3:free";

/** The owner's own plan: no per-token cost, needs the PC agent running. */
export const SUBSCRIPTION_MODELS: ChatModel[] = [
  SUBSCRIPTION_MODEL,
  plan("claude-opus-5-5", "Opus 5.5", "Strongest Claude, on your subscription."),
  plan("claude-opus-5", "Opus 5", "The previous Opus, on your subscription."),
  plan("claude-sonnet-5-5", "Sonnet 5.5", "Faster than Opus, lighter on your plan's limits."),
  plan("claude-sonnet-5", "Sonnet 5", "The previous Sonnet, on your subscription."),
  plan("claude-haiku-5-5", "Haiku 5.5", "The quickest Claude — barely touches your limits."),
  plan("claude-fable-5-2", "Fable 5.2", "Claude's writing model, on your subscription."),
];

/** The same lineup on the Claude API, so a rate-limited plan is one tap away. */
export const CLAUDE_API_MODELS: ChatModel[] = [
  AUTO_MODEL,
  api("claude-opus-5.5", "Opus 5.5", "Strongest Claude via OpenRouter, per token."),
  api("claude-opus-5", "Opus 5", "Opus 5 via OpenRouter, per token."),
  api("claude-sonnet-5.5", "Sonnet 5.5", "Much cheaper than Opus, still strong."),
  api("claude-sonnet-5", "Sonnet 5", "The previous Sonnet, per token."),
  api("claude-haiku-5.5", "Haiku 5.5", "Pennies per answer, and fast."),
  api("claude-fable-5.2", "Fable 5.2", "Claude's writing model, per token."),
];

/**
 * One model on the owner's own GPU.
 *
 * `why` says the speed out loud because that is the whole trade: these cost
 * nothing and leave no trace off the machine, and they are slower and smaller
 * than anything in the groups above. Measured on the owner's RTX 3050 6GB on
 * 16 Dec 2026, not estimated.
 *
 * Both are abliterated, so neither refuses — that is why they are installed.
 */
const local = (model: string, label: string, why: string, reads: ChatModel["reads"]): ChatModel => ({
  id: `${LOCAL_PREFIX}:${model}`,
  label,
  why,
  reads,
  makes: ["text"],
  route: "local",
});

/**
 * On the owner's PC, free, uncensored, private.
 *
 * A caution worth keeping in view: the Chat's agent drives tools, and a 4B
 * model is poor at that compared with every Claude above. These are for
 * answering, not for running a long tool-driving job.
 */
export const LOCAL_MODELS: ChatModel[] = [
  local(
    "huihui-qwen3.5-4b-abliterated",
    "Qwen3.5 4B Abliterated · my GPU",
    "Free and uncensored on your PC. ~37 words a second.",
    ["text"],
  ),
  local(
    "muse-glimmer-30b-abliterated",
    "Muse Glimmer 30B Abliterated · my GPU",
    "Smartest local one, and slow — about a word a second.",
    ["text", "image"],
  ),
];

/**
 * The local group as it should actually be SHOWN: the models named above,
 * plus anything else Bionic is holding right now.
 *
 * LOCAL_MODELS is a curated list with hand-written reasons to pick each one.
 * It is not the truth about what is installed — the owner adds and removes
 * GGUFs in Bionic whenever they like, and a menu that only ever shows two
 * names is wrong the moment they install a third. So the list is the preamble
 * and Bionic's own answer is the authority: a model it reports that nobody
 * curated is still offered, with a plain label built from its id.
 *
 * Pure so it can be tested without a PC: `installed` is whatever
 * localStatus() found, and an empty array simply gives back the curated list.
 */
export function localModelsToShow(installed: { id: string; sees?: boolean }[]): ChatModel[] {
  const known = new Set(LOCAL_MODELS.map((m) => localModel(m.id)));
  const extra = installed
    .filter((m) => m.id && !known.has(m.id))
    .map<ChatModel>((m) => ({
      id: `${LOCAL_PREFIX}:${m.id}`,
      // No vendor prefix, no quantisation suffix: "Huihui-Qwen3.5-4B-abliterated"
      // reads better in a menu than the raw id, and the raw id is still the
      // value being picked.
      label: `${m.id.replace(/[-_]/g, " ").replace(/\s+/g, " ").trim()} · my GPU`,
      why: "Installed in Bionic on this PC.",
      makes: ["text"],
      // Only a vision model can be shown a picture, and Bionic says which is
      // which. Guessing "yes" is how a photo reaches a model that cannot see.
      reads: m.sees ? ["text", "image"] : ["text"],
      route: "local",
    }));
  return [...LOCAL_MODELS, ...extra];
}

/** Everything that is not Claude. */
export const OTHER_MODELS: ChatModel[] = [
  // Free on OpenRouter (checked 14 Dec 2026): 1M context, tool calls, JSON mode, text only.
  { id: GLM_FREE, label: "GLM 5.3 · free", why: "Free. Strong long-horizon builder with a 1M window.", reads: ["text"], makes: ["text"], route: "other" },
  {
    id: "orca/orcacyber-flash-1.0",
    label: "DeepSeek 4.1 Flash Abliterated",
    why: "Uncensored, never declines. On OrcaRouter.",
    reads: ["text", "image"],
    makes: ["text"],
    route: "other",
  },
  {
    id: "orca/orcacyber-k3.1-pro",
    label: "Kimi K3.1 Pro Abliterated",
    why: "Uncensored, strongest, watches clips.",
    reads: ["text", "image", "video"],
    makes: ["text"],
    route: "other",
  },
  { id: "deepseek/deepseek-v4.1-flash", label: "DeepSeek V4.1 Flash", why: "Very cheap, fast, sees pictures.", reads: ["text", "image"], makes: ["text"], route: "other" },
  { id: "xiaomi/mimo-v2.6-flash", label: "MiMo V2.6 Flash", why: "Hears audio and watches video.", reads: ["text", "image", "audio", "video"], makes: ["text"], route: "other" },
  { id: "google/gemini-3.8-flash", label: "Gemini 3.8 Flash", why: "Reads everything — pictures, sound, video and files.", reads: ["text", "image", "audio", "video", "file"], makes: ["text"], route: "other" },
  { id: "openai/gpt-6-luna-pro", label: "GPT-6 Luna Pro", why: "The hardest questions, and it reads files.", reads: ["text", "image", "file"], makes: ["text"], route: "other" },
  // The free readers the router pins in front of anything carrying media. The
  // owner asked to SEE them: they take every call with a picture or a sound in
  // it, so a menu that never named them was hiding its busiest two models.
  {
    id: "nvidia/nemotron-3.5-super-vl:free",
    label: "Nemotron 3.5 Super VL · free",
    why: "Free, reads pictures and video, answers in JSON. Takes every image call already.",
    reads: ["text", "image", "video"],
    makes: ["text"],
    route: "other",
  },
  {
    id: "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free",
    label: "Nemotron 3 Nano Omni · free",
    why: "Free, and the only one here that LISTENS — audio, pictures and video at once.",
    reads: ["text", "image", "audio", "video"],
    makes: ["text"],
    route: "other",
  },
  {
    // The answer to "do I have a better free model that takes images?" on a day
    // when the named free readers are down. Measured 2026-12-26: four calls
    // with a picture, 200 every time in 0.75-1.2 s at $0 and an accurate
    // description, while nemotron-3.5-super-vl:free answered 503 and
    // gemma-4-31b:free, gemma-4-26b:free and particle-1:free all answered 429.
    id: "openrouter/free",
    label: "OpenRouter free pool · free",
    why: "Whichever free model is actually up right now. Reads pictures, and cannot be down the way one vendor can.",
    reads: ["text", "image"],
    makes: ["text"],
    route: "other",
  },
  {
    // The free rung with DEPTH rather than eyes (router.ts "free-harder"): a
    // reasoning model with a million tokens of room, which is why the router now
    // hands it the harder text work the paid rung used to take. Named here so
    // the owner can put a long conversation on it by hand — no picture, since
    // it is text only.
    id: "prime-intellect/intellect-4:free",
    label: "INTELLECT-4 · free",
    why: "Free, and it reasons. A million tokens of room for long text — but it cannot see pictures.",
    reads: ["text"],
    makes: ["text"],
    route: "other",
  },
];

export const CHAT_MODELS: ChatModel[] = [...SUBSCRIPTION_MODELS, ...CLAUDE_API_MODELS, ...LOCAL_MODELS, ...OTHER_MODELS];

/**
 * Whether a model can look at pictures: the menu's own word for the models it
 * lists, the model's name for any other OpenRouter id (…-vl, vision, Gemini,
 * GPT-4o/5, Claude). Unsure means no — a picture a model can't see is noise.
 */
export function seesPictures(id: string): boolean {
  const known = CHAT_MODELS.find((m) => m.id === id);
  if (known) return known.reads.includes("image");
  return /(-vl\b|-vl[:-]|vision|gemini|gpt-4o|gpt-5|anthropic\/claude|pixtral|llama-4|grok-4)/i.test(id);
}

export const ROUTE_TITLE: Record<ChatRoute, string> = {
  subscription: "Your Claude plan · on your PC",
  "claude-api": "Claude API · OpenRouter",
  local: "On your own GPU · free",
  other: "Other models · OpenRouter",
};

export const ROUTE_NOTE: Partial<Record<ChatRoute, string>> = {
  subscription: "Runs in Claude Code on your PC, so there is nothing to pay. Needs the PC helper running.",
  "claude-api": "The same models on the hub's key, paid per token. Works with the PC off.",
  local: "Runs on your PC's graphics card in Bionic. Nothing to pay, nothing leaves the machine, and no refusals. Needs Bionic open on that PC.",
};

/**
 * The menu's groups, in reading order.
 *
 * `cloudOnly` is for a surface the SERVER runs (the 24/7 Queue plans without
 * the PC): it drops the plan group rather than offering a brain that cannot
 * answer there.
 */
export function groupedChatModels(cloudOnly = false): { route: ChatRoute; title: string; note?: string; items: ChatModel[] }[] {
  // `local` goes with `subscription`: both live on the owner's PC, so a surface
  // the SERVER runs can reach neither and must not offer either.
  const routes: ChatRoute[] = cloudOnly
    ? ["claude-api", "other"]
    : ["subscription", "claude-api", "local", "other"];
  return routes.map((route) => ({
    route,
    title: ROUTE_TITLE[route],
    note: ROUTE_NOTE[route],
    items: CHAT_MODELS.filter((m) => m.route === route),
  }));
}

/** "vendor/model" or "vendor/model:variant" — the shape every OpenRouter id has. */
export function isModelId(v: unknown): v is string {
  return typeof v === "string" && v.length <= 120 && /^[a-z0-9][\w.-]*\/[\w.:-]+$/i.test(v);
}

export const isSubscription = (id: string) => id === CLAUDE_SUBSCRIPTION || id.startsWith(`${CLAUDE_SUBSCRIPTION}:`);

/** The model the plan is asked for ("claude-opus-5-5"), or "" for Claude Code's default. */
export function subscriptionModel(id: string): string {
  return id.startsWith(`${CLAUDE_SUBSCRIPTION}:`) ? id.slice(CLAUDE_SUBSCRIPTION.length + 1) : "";
}

/** Is this pick a model on the owner's own GPU? */
export const isLocal = (id: string) => id === LOCAL_PREFIX || id.startsWith(`${LOCAL_PREFIX}:`);

/**
 * The identifier Bionic answers to ("huihui-qwen3.5-4b-abliterated"), or "" to
 * let it load whichever model it likes. Never the `local:` id itself: that is
 * this hub's name for the pick, not a name any server knows.
 */
export function localModel(id: string): string {
  return id.startsWith(`${LOCAL_PREFIX}:`) ? id.slice(LOCAL_PREFIX.length + 1) : "";
}

export function modelLabel(id: string): string {
  return CHAT_MODELS.find((m) => m.id === id)?.label ?? (id ? id.split("/").pop()! : AUTO_MODEL.label);
}

export const CHAT_MODEL_KEY = "nj.chat-model:v1";
