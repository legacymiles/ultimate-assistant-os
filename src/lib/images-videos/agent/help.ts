"use client";

// For the sentences the reader does not catch. Jarvis's one harness puts them
// into words the reader knows, and the reader decides again. The model never
// names an action, sees a photo, or gets anything but the typed sentence, so
// the worst it can do is suggest something the person then says no to.

import { askJarvisText } from "@/lib/jarvis-brain";
import { purposeById } from "@/lib/jarvis-chat/purposes";
import { understand, type Around, type Command } from "./understand";

const LANE = purposeById("shoebox");

export const SYSTEM = `You are ${LANE.title}. You specialise in ${LANE.specialty}.
Rewrite what the person said as ONE of these short commands, keeping their own names and words:
find <people, days, places or things> | open <page or album> | keep <pile> | keep <pile> in <album> | call this <name> | add the word <word> | add a note: <words> | where is this saved | how much space is left | free up my phone | clean up doubles | undo that
Answer with the command only. If none of them fits, answer NONE.`;

export type Ask = (o: { prompt: string; system: string; signal?: AbortSignal; timeoutMs?: number }) => Promise<{ text: string }>;

/** Always answers. With no key, no PC or no signal it says what it can do instead. */
export async function understandWithHelp(text: string, around: Around = {}, o: { signal?: AbortSignal; ask?: Ask } = {}): Promise<Command> {
  const first = understand(text, around);
  if (first.do !== "unknown" || !text.trim()) return first;
  try {
    const { text: said } = await (o.ask ?? askJarvisText)({ prompt: text.slice(0, 500), system: SYSTEM, signal: o.signal, timeoutMs: 12_000 });
    const line = said.split("\n")[0].replace(/^["'`\s]+|["'`\s]+$/g, "").slice(0, 300);
    return !line || /^none\b/i.test(line) ? first : understand(line, around);
  } catch {
    // askBrain has already logged why every brain failed; the plain answer still stands.
    return first;
  }
}
