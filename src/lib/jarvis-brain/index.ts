"use client";

// ---------------------------------------------------------------------------
// Jarvis's one brain, for any page.
//
// There are two places a thought can happen — the owner's Claude plan on their
// PC, and a cloud model through OpenRouter — and until now every surface wired
// them up itself. Five call sites, five different answers to "what if the
// first one fails": Recall stepped down and said so, Alex tried the cloud
// first, the Chat threw the failure at the owner and stopped mid-job, the
// Client Review brief retried one model id and gave up, a mockup lane just
// died. The owner met the worst of those as "Claude isn't signed in on this
// PC" and a chat that would not answer, with a perfectly good cloud brain one
// function call away.
//
// So: ONE door. askBrain walks the ladder (./ladder.ts), and a rung that fails
// is a step down with one sentence attached, not the end of the turn. The only
// error a person can see is every rung failing, and that sentence names them
// all.
//
// The rungs are injected rather than hardcoded, which is what lets five
// different surfaces — each with its own route, its own reply shape and its
// own system prompt — share one ladder. planBrain and cloudBrain below are the
// two everyone actually wants; tests pass their own.
//
// For a page that just wants words back, askJarvisText is the whole API.
// ---------------------------------------------------------------------------

import { BridgeError, call } from "@/lib/new-jarvis/bridge";
import { askLocal } from "@/lib/new-jarvis/localLlm";
import { plainCloudError, plainBridgeError, plainSiteError } from "@/lib/new-jarvis/plainErrors";
import { reportCaught } from "@/lib/site-errors/client";
import type { StepResponse, WireMessage } from "@/lib/new-jarvis/runner";
import { exhaustedMessage, isAbort, ladder, stepNote, type BrainId, type LadderOptions, type Rung } from "./ladder";

export { BRAIN_LABEL, exhaustedMessage, FREE_BRAIN_MODEL, ladder, stepNote } from "./ladder";
export type { BrainId, LadderOptions, Rung } from "./ladder";
/** Re-exported so a page imports its whole brain surface from one place. */
export type { WireMessage } from "@/lib/new-jarvis/runner";

/** What a rung answers with. The same shape the Chat's runner already consumes. */
export type BrainReply = Omit<StepResponse, "error">;

export interface BrainAnswer extends BrainReply {
  /** Which brain actually answered. */
  brain: BrainId;
  /** One sentence when the ladder had to step down; "" when the first pick answered. */
  note: string;
}

/** Runs one rung. Returning is an answer; throwing steps down the ladder. */
export type RungRunner = (rung: Rung) => Promise<BrainReply>;

export interface AskBrainOptions extends LadderOptions {
  plan: RungRunner;
  cloud: RungRunner;
  /**
   * The free rung at the bottom of the ladder.
   *
   * Defaults to `cloud`, which is almost always right: the free rung is the
   * same route, the same system prompt and the same tools, with a free model
   * named instead of the paid default. A surface only passes its own when its
   * cloud runner cannot take a model id at all.
   */
  free?: RungRunner;
  /**
   * A model on the owner's own graphics card, through Bionic on their PC.
   *
   * It has NO default, unlike `free`. Falling back to `cloud` here would be a
   * lie rather than a fallback: the rung exists to answer on their hardware,
   * for nothing, and quietly spending cloud credit while the picker still says
   * "my GPU" is worse than not offering it. With no runner the rung is skipped
   * and the ladder steps to the cloud OUT LOUD, with a note saying so.
   */
  local?: RungRunner;
  /**
   * Fired the moment the ladder steps down.
   *
   * Separate from the `note` on the answer because a long turn should SAY it
   * switched while it is still working, not reveal it at the end.
   */
  onNote?: (note: string) => void;
}

/**
 * Think once, on the best brain that will actually answer.
 *
 * Throws only when every rung failed (the message names each one) or when the
 * owner stopped the run — a stop is never a reason to try another brain, and
 * spending cloud credit on a turn somebody cancelled is exactly the behaviour
 * this guard exists to prevent.
 */
export async function askBrain(o: AskBrainOptions): Promise<BrainAnswer> {
  const rungs = ladder(o);
  if (!rungs.length) throw new Error(exhaustedMessage([]));

  const failures: { rung: Rung; why: string }[] = [];
  for (let i = 0; i < rungs.length; i += 1) {
    const rung = rungs[i];
    try {
      const runner =
        rung.brain === "plan"
          ? o.plan
          : rung.brain === "local"
            ? o.local
            : rung.brain === "free"
              ? (o.free ?? o.cloud)
              : o.cloud;
      if (!runner) throw new Error("No model on this PC is set up to answer.");
      const reply = await runner(rung);
      // No words and nothing to do is not an answer. It used to end the turn with
      // a blank reply; now it steps down like any other failure.
      if (!reply.toolCall && !reply.malformed && !String(reply.text ?? "").trim()) throw new Error("it sent back an empty answer");
      const last = failures[failures.length - 1];
      return { ...reply, brain: rung.brain, note: last ? stepNote(last.rung, rung, last.why) : "" };
    } catch (e) {
      if (isAbort(e)) throw e;
      const why = plainBrainError(e);
      failures.push({ rung, why });
      const next = rungs[i + 1];
      if (next) o.onNote?.(stepNote(rung, next, why));
    }
  }
  const out = new Error(exhaustedMessage(failures));
  reportCaught(out, "jarvis-brain: every brain failed");
  throw out;
}

/** Browser and server shorthand, in words a person can act on. */
export function plainReason(message: string): string {
  if (!message) return "it didn't say why";
  if (/^(TypeError: )?(failed to fetch|load failed|networkerror\b.*|fetch failed)$/i.test(message)) return "the connection dropped, so check your internet";
  if (/^(unauthori[sz]ed|sign in required|401)$/i.test(message)) return "you're signed out, so sign in again";
  if (/^(rate[ -]?limited|too many requests|429)$/i.test(message)) return "it's busy right now, so try again in a minute";
  if (/timed? ?out/i.test(message) && message.length < 60) return "it took too long to answer";
  return message;
}

/** Whatever went wrong on a rung, as a sentence. Bridge failures get the bridge's vocabulary. */
export function plainBrainError(e: unknown): string {
  if (e instanceof BridgeError) return plainBridgeError(e.status, e.message);
  const message = String((e as Error)?.message ?? e ?? "").trim();
  return plainReason(message);
}

// --- the two rungs everyone wants ------------------------------------------

/**
 * A signal that fires on the owner's stop OR a deadline.
 *
 * The two are told apart by the error name downstream (see isAbort), so a slow
 * brain steps down the ladder while a cancelled run stops dead.
 */
function signalFor(signal?: AbortSignal, ms?: number): AbortSignal | undefined {
  if (!ms) return signal;
  const deadline = AbortSignal.timeout(ms);
  if (!signal) return deadline;
  return typeof AbortSignal.any === "function" ? AbortSignal.any([signal, deadline]) : signal;
}

export interface PlanBrainOptions {
  /** The instructions. For the Chat these come from the route's prepare step. */
  system: string;
  /** The tools the brain may ask for, in OpenAI shape. Omit for a raw text answer. */
  tools?: unknown[];
  messages: WireMessage[];
  /**
   * Raw: the caller owns the reply format, so the one-JSON-move protocol is
   * not added. What an app agent with its own answer shape wants.
   */
  raw?: boolean;
  /** Room for the answer. A caller writing a storyboard or a plan needs thousands, not hundreds. */
  maxTokens?: number;
  signal?: AbortSignal;
  timeoutMs?: number;
}

/** The owner's own Claude plan, through the official Claude Code on their PC. */
export function planBrain(o: PlanBrainOptions): RungRunner {
  return async (rung) =>
    (await call<BrainReply>(
      "brain/claude",
      {
        system: o.system,
        ...(o.tools?.length ? { tools: o.tools } : {}),
        ...(o.raw ? { raw: true } : {}),
        ...(o.maxTokens === undefined ? {} : { maxTokens: o.maxTokens }),
        messages: o.messages,
        ...(rung.model ? { model: rung.model } : {}),
      },
      { signal: signalFor(o.signal, o.timeoutMs) },
    )) as BrainReply;
}

/**
 * A model on the owner's own graphics card, through Bionic on their PC.
 *
 * Same door as planBrain — the bridge — because Bionic itself sends no CORS
 * headers and a tab cannot reach it at all. See `localLlm.ts`.
 *
 * It answers with plain text and no tools. That is a property of the models,
 * not a shortcut: a 4B abliterated build does not drive this app's tool
 * protocol reliably, and a half-followed tool call is worse than none. A turn
 * that needs tools belongs on a rung that has them.
 */
export function localBrain(o: {
  system?: string;
  messages: WireMessage[];
  maxTokens?: number;
  signal?: AbortSignal;
}): RungRunner {
  return async (rung) => {
    const answer = await askLocal({
      model: rung.model,
      messages: [
        ...(o.system ? [{ role: "system" as const, content: o.system }] : []),
        ...o.messages.map((m) => ({
          role: m.role === "assistant" ? ("assistant" as const) : ("user" as const),
          content: typeof m.content === "string" ? m.content : JSON.stringify(m.content),
        })),
      ],
      ...(o.maxTokens === undefined ? {} : { maxTokens: o.maxTokens }),
      signal: o.signal,
    });
    return { text: answer.text, model: rung.model };
  };
}

export interface CloudBrainOptions {
  /** The route that thinks. Defaults to the generic one, which any page can use. */
  url?: string;
  /** Merged into the request body. The surface's own context goes here. */
  body?: Record<string, unknown>;
  messages?: WireMessage[];
  /**
   * Turn the route's JSON into a reply.
   *
   * Defaults to taking the body as-is, which fits every route in this repo
   * that already answers {toolCall, assistant, text, model}. A route with its
   * own shape passes its own reader rather than being rewritten.
   */
  read?: (data: Record<string, unknown>) => BrainReply;
  signal?: AbortSignal;
  timeoutMs?: number;
}

/** A cloud model through the site's own route, so the key never reaches the browser. */
export function cloudBrain(o: CloudBrainOptions): RungRunner {
  return async (rung) => {
    const res = await fetch(o.url ?? "/api/jarvis-brain", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: signalFor(o.signal, o.timeoutMs),
      body: JSON.stringify({
        ...(o.body ?? {}),
        ...(o.messages ? { messages: o.messages } : {}),
        ...(rung.model ? { model: rung.model } : {}),
      }),
    });
    // A timeout page or a crash is HTML, not JSON — say what that means rather
    // than throwing a parse error at the owner.
    const data = (await res.json().catch(() => null)) as ({ error?: string } & Record<string, unknown>) | null;
    if (!data) {
      reportCaught(`not JSON, status ${res.status}`, `jarvis-brain ${o.url ?? "/api/jarvis-brain"}`);
      throw new Error(plainSiteError(res.status));
    }
    if (!res.ok) throw new Error(data.error ?? plainCloudError(res.status, ""));
    return o.read ? o.read(data) : (data as BrainReply);
  };
}

// --- the one-liner for a page ----------------------------------------------

export interface AskJarvisTextOptions {
  /** What to ask. Becomes the single user turn. */
  prompt: string;
  /** Who Jarvis is being, for this page. */
  system?: string;
  /** The owner's model pick, as chatModels ids it. Defaults to Auto (cloud Claude). */
  model?: string;
  /** Is the PC agent up and paired? A page that never checks should pass false. */
  planReachable?: boolean;
  /** Is Bionic answering on this PC? Same rule: a page that never checks passes false. */
  localReachable?: boolean;
  prefer?: BrainId;
  /** Point at another route when the page has one of its own. */
  cloud?: Omit<CloudBrainOptions, "messages" | "signal">;
  signal?: AbortSignal;
  timeoutMs?: number;
  onNote?: (note: string) => void;
}

/**
 * Words in, words out, on whichever brain answers. The whole API for a page
 * that does not drive tools.
 */
export async function askJarvisText(o: AskJarvisTextOptions): Promise<{ text: string; brain: BrainId; model: string; note: string }> {
  const messages: WireMessage[] = [{ role: "user", content: o.prompt }];
  const system = o.system ?? "You are Jarvis, the owner's assistant. Answer plainly and briefly.";
  const answer = await askBrain({
    model: o.model ?? "",
    planReachable: o.planReachable ?? false,
    prefer: o.prefer,
    onNote: o.onNote,
    localReachable: o.localReachable ?? false,
    plan: planBrain({ system, messages, raw: true, signal: o.signal, timeoutMs: o.timeoutMs }),
    local: localBrain({ system, messages, signal: o.signal }),
    cloud: cloudBrain({ ...(o.cloud ?? {}), body: { system, raw: true, ...(o.cloud?.body ?? {}) }, messages, signal: o.signal, timeoutMs: o.timeoutMs }),
  });
  return { text: String(answer.text ?? "").trim(), brain: answer.brain, model: String(answer.model ?? ""), note: answer.note };
}
