// ---------------------------------------------------------------------------
// The door to a model on the owner's OWN GPU.
//
// Bionic (LM Studio, renamed Dec 2026) serves an OpenAI-compatible API on
// 127.0.0.1:1235. Like the PC agent's bridge, that address is reachable from a
// tab running on that machine and from NOWHERE else — never from the Worker
// that serves bighomieai.com, which has no GPU and cannot see the owner's
// loopback. So this module is browser-side by design, and everything in it is
// written on the assumption that Bionic is CLOSED, because usually it is.
//
// Two facts here were learned the expensive way on 16 Dec 2026, and both look
// like a broken model when you get them wrong:
//
//  1. THE PORT IS 1235. Every LM Studio doc and tutorial says 1234. Bionic
//     moved it. Nothing listens on 1234, so a request there fails as "PC off"
//     while Bionic is sitting right there answering.
//
//  2. A SMALL max_tokens LOOKS LIKE AN EMPTY MODEL. These are reasoning
//     models: they think first and answer second, and the thinking is spent
//     out of the same budget. Starve the budget and the API returns
//     `content: ""` with `finish_reason: "length"` — the answer never began.
//     Three separate GGUF builds of Qwen3.5 were diagnosed as corrupt and
//     deleted over this before anyone raised the ceiling. MIN_TOKENS is the
//     floor that stops it happening again; do not lower it to save time.
// ---------------------------------------------------------------------------

import { LOCAL_BASE_URL, LOCAL_ORIGIN } from "./chatModels";

/**
 * The smallest answer budget that is not a trap.
 *
 * Measured, not guessed: on this hardware one blunt opinion cost 832 tokens of
 * thinking plus answer, and a single line of dialogue cost 437. A ceiling of
 * 250 returned nothing at all, twice.
 */
export const MIN_TOKENS = 2000;

/**
 * How long to wait for a local answer.
 *
 * Generous because the big local model is genuinely slow: Muse Glimmer 30B
 * spills out of 6 GB of VRAM into system RAM and runs at about 1.2 tokens a
 * second, so a 400-token answer legitimately takes five minutes. A timeout
 * tuned for a cloud model would cancel a working render.
 */
const TIMEOUT_MS = 6 * 60_000;

/** A model Bionic currently has, as its own API reports it. */
export interface LocalModel {
  id: string;
  /** True when it is loaded into memory right now, not merely installed. */
  loaded: boolean;
  /** A vision model ("vlm") can be shown a picture; an "llm" cannot. */
  sees: boolean;
  /** Its own ceiling, so a caller never asks for more context than it has. */
  maxContext: number;
}

export interface LocalStatus {
  reachable: boolean;
  models: LocalModel[];
  /** Plain-English reason, when it is not reachable. Never a status code. */
  why?: string;
}

const PC_OFF =
  "Bionic isn't answering on this PC. Open it (or its server) and the models on your graphics card come back.";

/**
 * Is Bionic there, and what does it have?
 *
 * Never throws: an unreachable PC is the normal case, not an error, and every
 * caller treats it as "offer something else" rather than "stop".
 */
export async function localStatus(signal?: AbortSignal): Promise<LocalStatus> {
  const stop = AbortSignal.timeout(4000);
  try {
    // Bionic's NATIVE endpoint, not the OpenAI-compatible `/v1/models`.
    // Verified against the running server on 16 Dec 2026: `/v1/models` returns
    // only `{id, object, owned_by}` — no load state at all — so reading state
    // from it reports every model as cold even while one is answering. Only
    // `/api/v0/models` carries `state`, `type` and `max_context_length`.
    const res = await fetch(`${LOCAL_ORIGIN}/api/v0/models`, {
      signal: signal ? AbortSignal.any([signal, stop]) : stop,
    });
    if (!res.ok) return { reachable: false, models: [], why: PC_OFF };
    const body = (await res.json()) as {
      data?: { id?: unknown; state?: unknown; type?: unknown; max_context_length?: unknown }[];
    };
    const models = (body.data ?? [])
      // An embedding model is in this list too and cannot hold a conversation;
      // offering it as a brain is how a picker ends up with a dead option.
      .filter((m) => m.type !== "embeddings")
      .map((m) => ({
        id: typeof m.id === "string" ? m.id : "",
        // "loaded" / "not-loaded"; anything else counts as not loaded, because
        // guessing "yes" makes a picker lie about readiness.
        loaded: m.state === "loaded",
        sees: m.type === "vlm",
        maxContext: typeof m.max_context_length === "number" ? m.max_context_length : 0,
      }))
      .filter((m) => m.id);
    return { reachable: true, models };
  } catch {
    // A fetch to loopback from a public page can also be refused by the
    // browser itself rather than by Bionic. Either way the owner's next step is
    // the same, so there is one message instead of two.
    return { reachable: false, models: [], why: PC_OFF };
  }
}

export interface LocalAskOptions {
  /**
   * Bionic's own identifier, e.g. "huihui-qwen3.5-4b-abliterated".
   *
   * NAME ONE. Verified on 16 Dec 2026: naming a model makes Bionic load it on
   * demand (it comes up with an hour's idle TTL), while leaving the field out
   * — or sending "" — does not, and both fail identically with "No models
   * loaded" whenever nothing happens to be warm already. So "" is not "use
   * whatever is loaded"; it is "work only if I got lucky".
   */
  model?: string;
  messages: { role: "system" | "user" | "assistant"; content: string }[];
  /** Raised to MIN_TOKENS when lower — see the header. */
  maxTokens?: number;
  temperature?: number;
  signal?: AbortSignal;
}

export interface LocalAnswer {
  text: string;
  /** What the model thought before answering, when it exposes it. */
  reasoning?: string;
  /** "stop" is a finished answer; "length" means the budget ran out. */
  finish: string;
  tokens: number;
}

/**
 * Ask a model on the owner's GPU, once.
 *
 * Throws with a sentence a person can act on. The ladder above this (the
 * "local" rung in jarvis-brain) catches that and steps to the cloud, so a
 * closed Bionic never ends a turn.
 */
export async function askLocal({
  model = "",
  messages,
  maxTokens,
  temperature,
  signal,
}: LocalAskOptions): Promise<LocalAnswer> {
  const stop = AbortSignal.timeout(TIMEOUT_MS);
  const res = await fetch(`${LOCAL_BASE_URL}/chat/completions`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    signal: signal ? AbortSignal.any([signal, stop]) : stop,
    body: JSON.stringify({
      // Omitted when empty only to keep the payload clean. It does NOT make
      // Bionic fall back to a loaded model — see LocalAskOptions.model.
      ...(model ? { model } : {}),
      messages,
      max_tokens: Math.max(maxTokens ?? MIN_TOKENS, MIN_TOKENS),
      ...(temperature === undefined ? {} : { temperature }),
    }),
  }).catch(() => {
    throw new Error(PC_OFF);
  });

  if (!res.ok) {
    // Bionic says WHY in a shape worth reading: the common one is not a crash
    // but an empty bay, and the fix for that is one click rather than a bug
    // report. Falling straight to "something went wrong" hides that.
    const detail = await res
      .json()
      .then((b: { error?: { message?: unknown } }) => (typeof b.error?.message === "string" ? b.error.message : ""))
      .catch(() => "");
    if (/no models loaded/i.test(detail)) {
      throw new Error(
        model
          ? `Bionic has no model loaded and couldn't start ${model}. Open Bionic and load it there.`
          : "Bionic has no model loaded. Pick one of your models, or load one in Bionic.",
      );
    }
    throw new Error(
      res.status === 404
        ? "Bionic doesn't have that model. Pick another, or install it in Bionic."
        : "Bionic couldn't answer that. Check it is still running on this PC.",
    );
  }

  const body = (await res.json()) as {
    choices?: { message?: { content?: unknown; reasoning_content?: unknown }; finish_reason?: unknown }[];
    usage?: { completion_tokens?: unknown };
  };
  const choice = body.choices?.[0];
  const text = typeof choice?.message?.content === "string" ? choice.message.content.trim() : "";
  const reasoning =
    typeof choice?.message?.reasoning_content === "string" ? choice.message.reasoning_content.trim() : "";
  const finish = typeof choice?.finish_reason === "string" ? choice.finish_reason : "";
  const tokens = typeof body.usage?.completion_tokens === "number" ? body.usage.completion_tokens : 0;

  // The trap from the header, caught where it happens. An empty answer with a
  // full budget is the model still thinking when the budget ended — not a
  // broken file, and emphatically not a reason to redownload anything.
  if (!text) {
    if (reasoning) {
      throw new Error(
        "That model ran out of room while it was still thinking, so it never got to the answer. Ask for a shorter answer, or raise the limit.",
      );
    }
    throw new Error("That model returned nothing at all. It may still be loading in Bionic — try once more.");
  }

  return { text, reasoning: reasoning || undefined, finish, tokens };
}
