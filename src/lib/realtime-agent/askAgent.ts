"use client";

// What Alex says back. The free cloud brain first (about a second); when no
// cloud can answer, the owner's own Claude plan through the PC helper (a few
// seconds). Shared by the Realtime Agent and the TikTok Live agent's talk.

import { call } from "@/lib/new-jarvis/bridge";
import { TALK_SYSTEM, spokenReply, talkMessages, type TalkLine } from "./talk";

const CLOUD_MS = 11_000;
const PLAN_MS = 30_000;

/** The owner's Claude plan, for when nothing else answers. Null when it can't either. */
export async function askClaudePlan(system: string, messages: { role: "user" | "assistant"; content: string }[]): Promise<string | null> {
  try {
    const r = await call<{ text?: string }>(
      "brain/claude",
      { raw: true, system: `${system}\nReply with only the words you say.`, messages, model: "claude-haiku-4-5" },
      { signal: AbortSignal.timeout(PLAN_MS) },
    );
    return spokenReply(r.text ?? "") || null;
  } catch {
    return null;
  }
}

export async function askAgent(text: string, history: TalkLine[]): Promise<string> {
  let limited = "";
  try {
    const res = await fetch("/api/realtime-agent/talk", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text, history }),
      signal: AbortSignal.timeout(CLOUD_MS),
    });
    const j = (await res.json().catch(() => ({}))) as { reply?: string | null; error?: string };
    if (res.ok && j.reply) return j.reply;
    if (res.status === 429) limited = j.error ?? "";
  } catch {
    /* no cloud: his own plan is next */
  }
  if (limited) throw new Error(limited);
  const own = await askClaudePlan(TALK_SYSTEM, talkMessages(history, text));
  if (own) return own;
  throw new Error("Alex heard you, but no AI could answer just now. Add credit in OpenRouter, or sign in to Claude on this PC.");
}
