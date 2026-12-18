// ---------------------------------------------------------------------------
// Styleprint › which brain writes the picture.
//
// THIS FILE NO LONGER KEEPS ITS OWN LIST OF MODELS.
//
// It used to, and that was the bug the owner reported on 17 Dec 2026: *"it
// should be 1 universal llm dropdown menu on every chat … this one is missing
// llms that i have added."* They were adding models to
// src/lib/new-jarvis/chatModels.ts — the list the Jarvis chat, the 24/7 Queue
// and the harness all read — and Styleprint went on showing its own four,
// because it had copied them. Any page that keeps a second copy of the model
// list is a page that will be out of date by the end of the week.
//
// So the list below is DERIVED from chatModels.ts, and adding a model there is
// all it takes to see it here. Styleprint adds exactly two things of its own,
// at the top, and both are about money rather than about models:
//
//   * "Auto — free first" (id ""), which lets the hub's router choose and the
//     router starts at the free rungs.
//   * The hub's free vision reader, named, because this page reads attached
//     photographs and that is the free way to do it.
//
// The owner's money rule, 16 Dec 2026 — *"u are not supposed to spend any
// openrouter credits without asking … only use flux or free image models
// unless i tell u otherwise"* — is unchanged and still enforced here:
//
//   * `DEFAULT_BRAIN` is free, always, and first.
//   * `free` is a field, not something to infer from a label, because the UI
//     greys and warns off it.
//   * `brainToSend` can only ever land on something the person picked: a model
//     in the list, or an id they typed into the picker themselves. Anything
//     else — a stale localStorage value, a hand-written request body — falls
//     back to free.
//
// Only CLOUD brains are offered. chatModels also carries Claude on the owner's
// own plan and GGUFs on their GPU, and neither can be reached from the server
// route that runs this (`cloudOnly`), so offering them here would be a menu
// entry that cannot answer.
// ---------------------------------------------------------------------------

import { CHAT_MODELS, isModelId, type ChatModel } from "@/lib/new-jarvis/chatModels";

/** Must equal src/lib/ai/models.ts VISION_MODEL. brains.test.ts enforces it. */
const FREE_READER = "nvidia/nemotron-3.5-super-vl:free";

export interface Brain {
  /** "" means let the hub's router choose, free rungs first. */
  id: string;
  label: string;
  /** What it costs, in plain words. Shown next to the label, never hidden. */
  cost: string;
  /** False = it can spend the owner's money. */
  free: boolean;
  /** True when it can look at a picture you attach. */
  sees: boolean;
  /** One line on when to reach for it. */
  why: string;
}

/**
 * Is this model free to call?
 *
 * OpenRouter's own convention is the `:free` suffix, and it is the only signal
 * that does not need a price table kept in step by hand. Unsure means "it
 * costs" — the safe direction when the question is whether to spend money.
 */
export function isFreeModel(id: string): boolean {
  return id.endsWith(":free");
}

/** Styleprint's own two entries: the free router, and the free reader by name. */
const HOUSE: Brain[] = [
  {
    id: "",
    label: "Auto — free first",
    cost: "Free",
    free: true,
    sees: true,
    why: "Lets the hub pick, and the hub starts at the free rungs. The safe default.",
  },
  {
    id: FREE_READER,
    label: "Nemotron 3.5 Super VL",
    cost: "Free",
    free: true,
    sees: true,
    why: "Reads the pictures you attach and answers in JSON. What Styleprint runs on.",
  },
];

/** One entry of the universal list, said the way this page says things. */
function fromChatModel(m: ChatModel): Brain {
  const free = isFreeModel(m.id);
  return {
    id: m.id,
    label: m.label,
    cost: free ? "Free" : "Costs money",
    free,
    sees: m.reads.includes("image"),
    why: m.why,
  };
}

/**
 * The whole menu: this page's two free entries, then every cloud brain the hub
 * knows about.
 *
 * "Cloud" is the filter that matters. `subscription` is Claude Code on the
 * owner's PC and `local` is a GGUF on their graphics card; the route that uses
 * this pick runs on the server and can reach neither.
 */
export const BRAINS: Brain[] = [
  ...HOUSE,
  ...CHAT_MODELS.filter((m) => (m.route === "claude-api" || m.route === "other") && m.id && m.id !== FREE_READER).map(fromChatModel),
];

export const DEFAULT_BRAIN = BRAINS[0].id;

const BY_ID = new Map(BRAINS.map((b) => [b.id, b]));

export function brainById(id: string | undefined): Brain | null {
  return BY_ID.get(id ?? "") ?? null;
}

/**
 * The id to actually send, given what the person picked.
 *
 * Two things can be sent: a brain from the list, or any valid OpenRouter model
 * id — because the picker lets the owner paste one, and refusing it would put
 * us straight back to "the model I added isn't here". Everything else — a
 * stale id in localStorage, a hand-edited request, a path — falls back to the
 * free default rather than through to whatever the server's own default is.
 */
export function brainToSend(id: string | undefined): string {
  const known = brainById(id);
  if (known) return known.id;
  return typeof id === "string" && isModelId(id) ? id : DEFAULT_BRAIN;
}

/**
 * True when this pick can spend money, so the screen can say so before it does.
 *
 * An id that is not in the list is judged on its own name: a pasted `:free`
 * model is free, and anything else is assumed to cost.
 */
export function brainCosts(id: string | undefined): boolean {
  const known = brainById(id);
  if (known) return known.free === false;
  return typeof id === "string" && id !== "" ? !isFreeModel(id) : false;
}
