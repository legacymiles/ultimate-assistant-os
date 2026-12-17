// ---------------------------------------------------------------------------
// The door to a model on the owner's OWN GPU.
//
// It goes through the PC bridge, NOT straight to Bionic, and that is the whole
// point of this file. The first version fetched 127.0.0.1:1235 from the page
// and could never have worked: Bionic sends no `Access-Control-Allow-Origin`
// header, so the browser refuses the request before Bionic ever sees it —
// measured on 16 Dec 2026, with `curl` getting HTTP 200 from the same URL at
// the same moment.
//
// The bridge is the one door to this PC (the owner's rule: one harness, one
// door), it is already paired, and it already answers the preflight that lets
// a public page talk to loopback at all. Bionic's own `--cors` flag would open
// the owner's local models to every website they visit; this costs nothing.
//
// The logic that knows Bionic — the port, the token floor, the empty-answer
// trap — lives in `tools/jarvis-bridge/local.mjs`, on the machine that can
// actually reach it. This module is the thin client.
// ---------------------------------------------------------------------------

import { BridgeError, call } from "./bridge";

/**
 * The smallest answer budget that is not a trap.
 *
 * The bridge enforces this; it is re-stated here only so the catalog route can
 * publish the contract. Both read the same number for the same reason: these
 * models reason first and answer second out of one budget, and starving it
 * returns an empty string that looks exactly like a broken model. Three GGUF
 * builds were deleted over that before anyone raised the ceiling.
 */
export const MIN_TOKENS = 2000;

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

const NO_BRIDGE = "Jarvis isn't connected to this PC yet. Press Connect, then your own models show up here.";

/**
 * Is Bionic there, and what does it have?
 *
 * Never throws. Three different things all mean "offer something else" to
 * every caller — no bridge, no Bionic, no models — so they are not made into
 * errors a caller has to catch. Only the sentence changes, because the owner's
 * next step is different for each: connect the PC, or open Bionic.
 */
export async function localStatus(signal?: AbortSignal): Promise<LocalStatus> {
  try {
    return await call<LocalStatus>("brain/local/list", {}, { signal });
  } catch (e) {
    // 401 is "this tab has no token", which is the normal state on a phone and
    // on any machine that is not the owner's. Saying "Bionic is closed" there
    // would send them to open an app that was never the problem.
    const why = e instanceof BridgeError && e.status === 401 ? NO_BRIDGE : PC_OFF;
    return { reachable: false, models: [], why };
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
  /** Raised to MIN_TOKENS by the bridge when lower — see MIN_TOKENS. */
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
 * Throws with a sentence a person can act on — the bridge writes those, since
 * it is the side that can tell an empty bay from a closed app. The "local"
 * rung in jarvis-brain catches it and steps to the cloud, so a closed Bionic
 * never ends a turn.
 */
export async function askLocal({
  model = "",
  messages,
  maxTokens,
  temperature,
  signal,
}: LocalAskOptions): Promise<LocalAnswer> {
  try {
    return await call<LocalAnswer>(
      "brain/local",
      {
        ...(model ? { model } : {}),
        messages,
        ...(maxTokens === undefined ? {} : { maxTokens }),
        ...(temperature === undefined ? {} : { temperature }),
      },
      { signal },
    );
  } catch (e) {
    if (e instanceof BridgeError && e.status === 401) throw new Error(NO_BRIDGE);
    throw e;
  }
}
