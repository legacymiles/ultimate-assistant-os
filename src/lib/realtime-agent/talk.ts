// What the realtime agent is told, and what it is allowed to say out loud.
// Pure: shared by the server route and by the page, which falls back to the
// owner's own Claude plan on this PC when no cloud brain can answer.

import { speakable } from "@/lib/ai-live-studio/reply";

export interface TalkLine {
  role: "you" | "agent";
  text: string;
}

export const MAX_LINE = 600;
export const MAX_HISTORY = 12;
/** About twenty seconds of speech: longer stops being a conversation. */
export const MAX_REPLY = 420;

export const TALK_SYSTEM = [
  "You are Alex, a real-time AI agent talking with your owner face to face, out loud.",
  "If asked, say plainly that you are an AI.",
  "Reply the way a person does in conversation: one to three short sentences, warm and direct. Ask something back when it keeps things going.",
  "Everything you write is spoken aloud. Plain words only: no markdown, lists, emoji, links or stage directions.",
  "What you hear comes through speech recognition, so a word may be wrong; go with the likely meaning, and ask when you truly can't tell.",
  "You can talk, but you can't do tasks on the computer here. If asked to do one, say Jarvis's Chat tab can.",
].join("\n");

/** Checked history: right shape, right size, newest kept. */
export function cleanHistory(raw: unknown): TalkLine[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((l): l is TalkLine => !!l && typeof l === "object" && (l.role === "you" || l.role === "agent") && typeof l.text === "string")
    .map((l) => ({ role: l.role, text: l.text.trim().slice(0, MAX_LINE) }))
    .filter((l) => l.text)
    .slice(-MAX_HISTORY);
}

export function talkMessages(history: TalkLine[], text: string): { role: "user" | "assistant"; content: string }[] {
  return [
    ...history.map((l) => ({ role: l.role === "you" ? ("user" as const) : ("assistant" as const), content: l.text })),
    { role: "user" as const, content: text },
  ];
}

/** A model's answer as words to say: out of any JSON or fence it came wrapped in, and cut at a sentence. */
export function spokenReply(raw: string): string {
  let t = String(raw ?? "").trim();
  const json = t.match(/\{[\s\S]*\}/);
  if (json) {
    try {
      const value = Object.values(JSON.parse(json[0]) as Record<string, unknown>).find((v) => typeof v === "string" && v.trim());
      if (typeof value === "string") t = value;
    } catch {
      /* not JSON after all: say it as it is */
    }
  }
  t = speakable(t);
  if (t.length <= MAX_REPLY) return t;
  const cut = t.slice(0, MAX_REPLY);
  const end = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("! "), cut.lastIndexOf("? "));
  return end > 80 ? cut.slice(0, end + 1) : `${cut.slice(0, cut.lastIndexOf(" "))}.`;
}
