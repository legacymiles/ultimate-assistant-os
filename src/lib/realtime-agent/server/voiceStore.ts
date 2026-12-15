import "server-only";

// Which of Google's voices the "Your own face" agent speaks in.
//
//   .realtime-agent-voice.json   (server_docs, service role only)
//
// One small record: the voice, whether the photo picked it or the owner did,
// and which face it was picked for (see `mayAutoPick` in voices.ts). Kept on
// the server rather than in the browser so the phone and the laptop open the
// same agent with the same voice. Not per-account, for the same reason the
// chosen face isn't: one owner-only page, one Anam gallery.

import { readDoc, writeDoc } from "@/lib/server/docStore";
import { dataDir } from "@/lib/recall/dataDir";
import { readVoiceChoice, type VoiceChoice } from "@/lib/realtime-agent/voices";

const DOC = ".realtime-agent-voice.json";

export async function storedVoice(): Promise<VoiceChoice | null> {
  try {
    return readVoiceChoice(await readDoc<unknown>(DOC, dataDir()));
  } catch {
    // Unreadable means "never chosen": the session falls back to the default
    // voice, which is what it did before there was a choice at all.
    return null;
  }
}

export async function saveVoice(choice: VoiceChoice): Promise<boolean> {
  const clean = readVoiceChoice(choice);
  if (!clean) return false;
  try {
    return await writeDoc(DOC, dataDir(), { ...clean, savedAt: new Date().toISOString() });
  } catch {
    return false;
  }
}
