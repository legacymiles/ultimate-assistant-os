import "server-only";

import { recordCall } from "./spend";
import { aiFetch } from "./provider";
import {
  FREE_DECIDER,
  buildDecisionBody,
  isSchemaDecider,
  readDecisionResponse,
  readSchemaDecision,
  schemaDecisionBody,
  type DecisionRequest,
  type DecisionResult,
} from "./decisions";

// ---------------------------------------------------------------------------
// One call to a decision model, free rung first.
//
// Never throws, and returns null for every kind of failure: no key, a slow
// answer, a bad status, malformed JSON. Every caller treats null exactly like
// a low-confidence answer and takes its safe path — a decision model is a
// shortcut, so losing it must cost speed, never correctness.
//
// TWO ROADS, one function:
//
//   /api/alpha/decisions  Jev and Span answer here, in their own format.
//                         OpenRouter only; the Vercel gateway has no Decisions
//                         endpoint.
//   chat completions      Every other model answers the same questions through
//                         a strict JSON schema (decisions.ts
//                         schemaDecisionBody). This is how the FREE rung works,
//                         and it goes through aiFetch like everything else, so
//                         it is counted, retried and keyed in one place.
//
// FREE FIRST (the owner's rule, 2026-12-26: Nemotron for the free decisions
// instead of Jev). Unless the caller says `urgent`, the free decider is asked
// first and the model the caller NAMED is the net behind it. Nothing is lost by
// trying: a free answer that comes back empty or below the caller's confidence
// bar is indistinguishable from no answer, and the caller's own fallback runs.
// ---------------------------------------------------------------------------

const DECISIONS_URL = "https://openrouter.ai/api/alpha/decisions";

/** Past this the shortcut is no longer a shortcut. Span-01 Lite runs ~1.5 s. */
const DEFAULT_TIMEOUT_MS = 4_000;

/**
 * The free rung's own ceiling. Measured 1.1-1.7 s on 2026-12-26 with reasoning
 * off, so 3 s is a real answer's worth of room and no more: past it the paid
 * net still has to fit inside the caller's own budget.
 */
const FREE_TIMEOUT_MS = 3_000;

export function decisionsConfigured(): boolean {
  return Boolean(process.env.OPENROUTER_API_KEY);
}

export interface DecideOptions {
  timeoutMs?: number;
  app?: string;
  /**
   * Skip the free rung and go straight to the model the caller named.
   *
   * For a path a person is WAITING on — a click in the browser agent, the chat's
   * front door — where 1.2 s of free is slower than the thing it was meant to
   * speed up. Everywhere else, free first.
   */
  urgent?: boolean;
}

export async function decide(req: DecisionRequest, opts: DecideOptions = {}): Promise<DecisionResult | null> {
  if (!process.env.OPENROUTER_API_KEY) return null;
  const asked = buildDecisionBody(req);
  if (!Object.keys(asked.questions).length) return null;

  // The free rung, when the caller is not in a hurry and did not already name
  // it. Every question type it cannot answer is dropped by buildDecisionBody,
  // so a request it cannot serve at all simply produces nothing and falls
  // through.
  if (!opts.urgent && !isSchemaDecider(req.model)) {
    const free = buildDecisionBody({ ...req, model: FREE_DECIDER });
    if (Object.keys(free.questions).length === Object.keys(asked.questions).length) {
      const result = await oneCall(free, { ...opts, timeoutMs: Math.min(FREE_TIMEOUT_MS, opts.timeoutMs ?? FREE_TIMEOUT_MS) });
      if (result && Object.keys(result.answers).length) return result;
    }
  }

  return oneCall(asked, opts);
}

/** One attempt, on whichever road this model answers on. */
async function oneCall(req: DecisionRequest, opts: DecideOptions): Promise<DecisionResult | null> {
  return isSchemaDecider(req.model) ? viaSchema(req, opts) : viaDecisionsApi(req, opts);
}

/** Jev and Span: their own endpoint, their own format. */
async function viaDecisionsApi(body: DecisionRequest, opts: DecideOptions): Promise<DecisionResult | null> {
  const key = process.env.OPENROUTER_API_KEY;
  if (!key) return null;
  const started = Date.now();
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), opts.timeoutMs ?? DEFAULT_TIMEOUT_MS);
  try {
    const res = await fetch(DECISIONS_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
        "HTTP-Referer": process.env.OPENROUTER_SITE_URL || "https://bighomieai.com",
        "X-Title": "Ultimate Assistant OS",
      },
      body: JSON.stringify(body),
      signal: ctl.signal,
    });
    if (!res.ok) {
      recordCall({ model: body.model, provider: "openrouter", usage: null, app: opts.app, failed: true });
      return null;
    }
    const result = readDecisionResponse(await res.json(), Date.now() - started);
    recordCall({
      model: result.model || body.model,
      provider: "openrouter",
      usage: { prompt_tokens: result.inputTokens, completion_tokens: 0, cost: result.cost },
      app: opts.app,
    });
    return result;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Everything else: the same questions as a strict JSON schema, through aiFetch.
 *
 * aiFetch rather than a bare fetch on purpose — it is what pins a reader in
 * front of a request carrying a picture, counts the call in the ledger and
 * knows which key to use. A decision about a screenshot is the case this rung
 * was added for, and a bare fetch here would be the one image path in the hub
 * that nothing watches.
 */
async function viaSchema(req: DecisionRequest, opts: DecideOptions): Promise<DecisionResult | null> {
  const started = Date.now();
  try {
    const res = await aiFetch({
      method: "POST",
      headers: { "Content-Type": "application/json" },
      // `task.models` pins the chain to this one decider. Without it the router
      // is free to substitute a capable PAID model when the free one is busy,
      // which would turn "free decisions" into a bill nobody asked for — and a
      // decision is a shortcut, so the right answer to a busy free rung is to
      // give up and let the caller's own fallback run.
      body: JSON.stringify({ ...schemaDecisionBody(req), task: { app: opts.app ?? "decide", models: [req.model] } }),
      signal: AbortSignal.timeout(opts.timeoutMs ?? DEFAULT_TIMEOUT_MS),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as {
      model?: string;
      choices?: { message?: { content?: string } }[];
      usage?: { prompt_tokens?: number; cost?: number };
    };
    const content = json.choices?.[0]?.message?.content ?? "";
    if (!content.trim()) return null;
    return readSchemaDecision(content, req.questions, {
      model: json.model || req.model,
      cost: json.usage?.cost ?? 0,
      inputTokens: json.usage?.prompt_tokens ?? 0,
      ms: Date.now() - started,
    });
  } catch {
    return null;
  }
}
