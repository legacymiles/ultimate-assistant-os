// A brain fast enough to talk to, that still answers when the paid one is out
// of credit.
//
// The live agents need words in about a second. On 2026-11-29 the hub's
// OpenRouter balance was spent and the Vercel AI Gateway's free tier refuses
// Claude, so every live reply was a stock line. The free tier does serve these
// small models, in 0.5–0.8 s — so they are the net here (and the first choice
// where a caller asks for free first).
//
// Kept apart from aiFetch on purpose: this reaches the gateway with the
// deployment's own identity (Vercel's OIDC token, sent with each request when
// the project has it on), and switching that on inside aiFetch would move every
// background call in the hub onto the free balance and empty it.

import { aiConfigured, aiFetch } from "./provider";

const GATEWAY = "https://ai-gateway.vercel.sh/v1/chat/completions";

/** Small, quick, and on the gateway's free tier (all measured 2026-11-29). */
export const FREE_FAST_MODELS = ["google/gemini-2.5-flash-lite", "meta/llama-3.3-70b", "openai/gpt-4o-mini"];

interface Message {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface LiveAsk {
  messages: Message[];
  maxTokens: number;
  temperature: number;
  signal?: AbortSignal;
  /** The caller's preferred paid model. Left out = free models only. */
  model?: string;
}

/** The token Vercel hands a running function, when the project has OIDC on. */
function requestToken(): string {
  const ctx = (globalThis as Record<symbol, unknown>)[Symbol.for("@vercel/request-context")] as
    | { get?: () => { headers?: Record<string, string | undefined> } | undefined }
    | undefined;
  try {
    return ctx?.get?.()?.headers?.["x-vercel-oidc-token"] ?? "";
  } catch {
    return "";
  }
}

function gatewayKey(): string {
  return process.env.AI_GATEWAY_API_KEY || process.env.VERCEL_OIDC_TOKEN || requestToken();
}

/** Can anything answer at all? */
export function liveBrainConfigured(): boolean {
  return Boolean(gatewayKey()) || aiConfigured();
}

/** The words in a chat-completions reply, or "". */
export function replyText(json: unknown): string {
  const c = (json as { choices?: { message?: { content?: unknown } }[] } | null)?.choices?.[0]?.message?.content;
  return typeof c === "string" ? c.trim() : "";
}

/** A paid provider that just refused or stalled is not asked again for a while. */
const PAID_REST_MS = 5 * 60_000;
/**
 * The paid model's share of the wait. With no credit, aiFetch walks every model
 * at every provider being refused; that took the whole 8 s a live reply has.
 */
const PAID_MS = 3_000;
let paidRestUntil = 0;

/**
 * One reply's text, or null when nothing could answer. An abort is thrown, so
 * a caller that cancelled can tell that from a failure.
 */
export async function liveReply(ask: LiveAsk): Promise<string | null> {
  const shape = { messages: ask.messages, max_tokens: ask.maxTokens, temperature: ask.temperature };

  if (ask.model && aiConfigured() && Date.now() >= paidRestUntil) {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), PAID_MS);
    const passOn = () => ctrl.abort();
    ask.signal?.addEventListener("abort", passOn);
    try {
      const res = await aiFetch({
        method: "POST",
        signal: ctrl.signal,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...shape, model: ask.model }),
      });
      if (res.ok) {
        const text = replyText(await res.json());
        if (text) return text;
      } else paidRestUntil = Date.now() + PAID_REST_MS;
    } catch (e) {
      if (ask.signal?.aborted) throw e;
      paidRestUntil = Date.now() + PAID_REST_MS;
    } finally {
      clearTimeout(t);
      ask.signal?.removeEventListener("abort", passOn);
    }
  }

  const key = gatewayKey();
  if (!key) return null;
  for (const model of FREE_FAST_MODELS) {
    try {
      const res = await fetch(GATEWAY, {
        method: "POST",
        signal: ask.signal,
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
        body: JSON.stringify({ ...shape, model }),
      });
      if (!res.ok) continue;
      const text = replyText(await res.json());
      if (text) return text;
    } catch (e) {
      if (ask.signal?.aborted) throw e;
    }
  }
  return null;
}
