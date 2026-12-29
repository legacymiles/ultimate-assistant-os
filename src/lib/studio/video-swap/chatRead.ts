"use client";

// ---------------------------------------------------------------------------
// The chat side of the casting popup: one function each chat hands its harness.
//
// Two ways in, because a chat turn arrives two ways:
//
//   1. TYPED, nothing attached — `castingRead` is the pane's `read`, which runs
//      before any brain. No model, no network, no wait: the sheet is up in the
//      same frame the owner pressed send. That is the Speed half of felix, and
//      it is why the reader in casting.ts is pure.
//   2. WITH A CLIP — the harness never gives `read` a turn carrying pictures
//      (they always go to the agent, by design), so that path belongs to the
//      model: the `video_swap` hub tool, handled in NewJarvis, which hands the
//      turn's own clip straight into the sheet.
//
// Both end in the SAME event (openEvent.ts) and the same reader (casting.ts),
// so there is one rule about when the sheet opens, not two.
// ---------------------------------------------------------------------------

import { loadLocal } from "@/lib/sync/appState";
import { BOARD_KEY } from "@/lib/social-personas/key";
import { personaChoices, type PersonaBoardLike } from "@/lib/personas-swap/personas";
import { castingAsk, type CastingPersona } from "./casting";
import { openCasting } from "./openEvent";

/**
 * The owner's personas, read from the Personas Studio board.
 *
 * Read on demand rather than held: a sentence naming a persona arrives maybe
 * once a day, and subscribing the whole board into every chat on every page to
 * be ready for it is a cost paid by every page load that never casts anybody.
 */
export function castingPersonas(): CastingPersona[] {
  const board = loadLocal<PersonaBoardLike>(BOARD_KEY, {});
  return personaChoices(board).map((p) => ({
    id: p.id,
    name: p.name,
    username: p.handle,
    avatar: p.avatar,
  }));
}

/**
 * A pane's `read`: open the sheet and answer in one line, or return null and
 * let the turn go to the brain exactly as before.
 */
export function castingRead(text: string): string | null {
  const ask = castingAsk(text, castingPersonas());
  if (!ask) return null;
  openCasting(ask, []);
  return ask.said;
}

/**
 * The `video_swap` hub tool's half: the model decided, so the sheet opens with
 * whatever the owner attached to that turn. `text` is their own sentence, not
 * the model's paraphrase — the sheet prints it back to them.
 */
export function castingFromTool(text: string, files: File[]): { said: string; cast: string[] } | null {
  const ask = castingAsk(text, castingPersonas());
  // The model called the tool, so the sheet opens even when the reader was
  // unsure: refusing here would be the chat saying no to a thing it had already
  // decided to do. A reading that failed still yields a blank sheet.
  const open = ask ?? castingAsk(`custom video swap: ${text}`, castingPersonas());
  if (!open) return null;
  openCasting(open, files);
  return { said: open.said, cast: open.seed.cast.filter((c) => c.asName).map((c) => c.asName) };
}
