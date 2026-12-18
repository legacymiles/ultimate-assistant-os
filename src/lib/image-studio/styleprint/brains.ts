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

import { CHAT_MODELS, isLocal, isModelId, localModel, type ChatModel } from "@/lib/new-jarvis/chatModels";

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
  /**
   * True for a GGUF in Bionic on the owner's own PC.
   *
   * It changes WHO places the call, not whether it is offered. The brief route
   * runs on Cloudflare and cannot see 127.0.0.1:1235, so the browser asks
   * Bionic itself through the PC bridge (askLocal) and sends the route nothing.
   * Leaving these out of the menu was the bug the owner reported twice: the
   * models were installed, the hub knew them, and this page filtered them off.
   */
  local?: boolean;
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
  // A GGUF on the owner's own graphics card costs nothing, and no `:free`
  // suffix says so -- that convention is OpenRouter's. Reading cost from the
  // id alone would have printed "Costs money" under a model drawing power
  // from a card they already own.
  const onOwnGpu = m.route === "local";
  const free = onOwnGpu || isFreeModel(m.id);
  return {
    id: m.id,
    label: m.label,
    cost: onOwnGpu ? "Free · your GPU" : free ? "Free" : "Costs money",
    free,
    sees: m.reads.includes("image"),
    why: m.why,
    local: onOwnGpu,
  };
}

/**
 * The whole menu: this page's two free entries, then every brain the hub knows
 * that this page can actually reach — cloud AND the owner's own Bionic models.
 *
 * Bionic used to be filtered out here, on the reasoning that "the route runs on
 * the server and cannot reach a GGUF on the owner's graphics card". The route
 * cannot; the BROWSER can, through the PC bridge, which is the same thing that
 * makes the free local DRAW work. So a local pick is answered in the tab and
 * never sent to the route (see `local` on Brain). The owner asked twice for
 * their two Bionic models to be in this menu; filtering them off was the bug,
 * not a limitation.
 *
 * `subscription` stays out, and that one IS a limitation: it is Claude Code on
 * the PC, which answers a harness thread, not a one-shot brief.
 */
export const BRAINS: Brain[] = [
  ...HOUSE,
  ...CHAT_MODELS.filter((m) => (m.route === "claude-api" || m.route === "other" || m.route === "local") && m.id && m.id !== FREE_READER).map(fromChatModel),
];

/**
 * Bionic's own identifier for a picked brain, or null when the pick is not one
 * of the owner's local models.
 *
 * `localModel` is the hub's existing translator — a `local:` id is this hub's
 * name for the pick, never a name Bionic knows — so this only decides WHETHER
 * to ask locally and lets that function say what to ask for.
 */
export function localModelName(id: string | undefined): string | null {
  const picked = id ?? "";
  if (!isLocal(picked)) return null;
  return localModel(picked);
}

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
  // A local pick is answered in the browser, so it is never a model id the
  // route could use. If one reaches here anyway, the free default is the safe
  // answer: never a `local:` string the server would try to bill somewhere.
  if (isLocal(id ?? "")) return DEFAULT_BRAIN;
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
