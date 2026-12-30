"use client";

// ---------------------------------------------------------------------------
// The Jarvis pane beside the notes.
//
// Owner's ask (2026-12-04): "there should be a chat… users should be able to
// chat with jarvis and tell it exactly what to do with the info…". And on
// 2026-12-29: one look, and "the chat harness in every app should work."
//
// So this only decides where the shared chat STANDS and which note it is about.
// The turns, the steps, the gates, the look and the answer on a page with no
// agent are JarvisChatPane's. This pane used to draw its own and, on the
// standalone page, filed every message in In Queue instead of answering it.
//
// A column on a laptop. On a phone, a button that opens it over the notes.
// ---------------------------------------------------------------------------

import { useState } from "react";
import { JarvisChatPane } from "@/components/jarvis-chat/JarvisChatPane";
import { njChat } from "@/lib/fonts";
import type { NoteView } from "@/lib/iphone-notes/engine";

/** The whole note, up to what a note can hold (`MAX_BODY`), so "that's not what I meant" works about any part of it. */
const NOTE_CHARS = 20_000;

export function NotesChat({ note, onClearNote }: { note: NoteView | null; onClearNote: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <aside className="ipn-chat" aria-label="Jarvis" data-open={open || undefined}>
      <button type="button" className={`jv-open ${njChat.variable} ipn-chat-ask`} aria-expanded={open} onClick={() => setOpen(true)}>
        Ask Jarvis
      </button>
      <JarvisChatPane
        purpose="notes"
        queueFolder="app:iphone-notes"
        className="ipn-chat-pane"
        onHide={open ? () => setOpen(false) : undefined}
        about={
          note
            ? { title: note.title, text: `My iPhone note "${note.title}":\n${note.body.trim().slice(0, NOTE_CHARS)}`, onClear: onClearNote }
            : undefined
        }
      />
    </aside>
  );
}
