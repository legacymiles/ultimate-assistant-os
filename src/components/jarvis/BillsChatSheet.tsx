"use client";

// ---------------------------------------------------------------------------
// The Bills chat, as a sheet over the calendar.
//
// This is NOT a chat. It is the ONE Jarvis harness, in its bills lane:
// <JarvisChatPane purpose="bills" /> already does the brain ladder, the lane
// chips, the step ledger, the gates and the In Queue fallback, and a second
// chat loop in here would mean a second set of gates and a second brain
// fallback that dead-ends. See skills/jarvis-chat-harness and
// scripts/check-chats.mjs, which fails the build over exactly that.
//
// Drawn through SheetPortal for the reason the other dialogs are: the
// Dashboard's blurred scroll pane makes a `fixed` child stick to the pane
// instead of the screen, so a sheet left in place renders where nobody can
// see it.
// ---------------------------------------------------------------------------

import { useEffect } from "react";
import { JarvisChatPane } from "../jarvis-chat/JarvisChatPane";
import { SheetPortal } from "../new-jarvis/Widgets";
import { Icon } from "../icons";

/** What the owner can say, so an empty sheet is not a blank stare. */
const EXAMPLES = [
  "I pay Spectrum $89.99 on the 12th every month",
  "What's due this week?",
  "I paid the electric yesterday",
  "Rent moved to the 5th",
  "Pause my gym membership",
  "Electric is Duke Energy, off my Chase card",
];

export function BillsChatSheet({
  onClose,
  onChanged,
}: {
  onClose: () => void;
  /**
   * Called when the sheet closes, so the tab re-reads the blob.
   *
   * The chat writes bills through the same store the tab reads, in this same
   * browser, but it does it inside the harness rather than through the tab's
   * own state. Without this, a bill added by talking would not appear until
   * something else happened to refresh.
   */
  onChanged: () => void;
}) {
  // Escape closes it. A sheet over a calendar that traps the owner is worse
  // than no sheet.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const close = () => {
    onChanged();
    onClose();
  };

  return (
    <SheetPortal>
      <div
        className="fixed inset-0 z-[1000] flex items-end justify-center bg-black/60 p-0 sm:items-center sm:p-4"
        role="dialog"
        aria-modal="true"
        aria-label="Bills chat"
        onClick={(e) => {
          if (e.target === e.currentTarget) close();
        }}
      >
        <div className="flex h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-t-2xl border border-line bg-panel shadow-2xl sm:h-[76vh] sm:rounded-2xl">
          <div className="flex items-center gap-2 border-b border-line px-4 py-3">
            <span className="grid h-7 w-7 place-items-center rounded-lg bg-panel-2 text-ink-muted">
              <Icon.Chat width={14} height={14} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold text-ink">Bills</span>
              <span className="block text-[11px] text-ink-faint">
                Tell me what you pay and when. I&apos;ll keep the calendar right.
              </span>
            </span>
            <button
              onClick={close}
              aria-label="Close bills chat"
              className="rounded-lg border border-line px-2 py-1.5 text-xs text-ink-muted transition hover:bg-panel-2 hover:text-ink"
            >
              Done
            </button>
          </div>

          <div className="border-b border-line px-4 py-2">
            <p className="mb-1.5 text-[10px] uppercase tracking-wide text-ink-faint">Things you can say</p>
            <ul className="flex flex-wrap gap-1.5">
              {EXAMPLES.map((e) => (
                <li
                  key={e}
                  className="rounded-full border border-line-soft bg-panel-2 px-2 py-1 text-[11px] text-ink-muted"
                >
                  {e}
                </li>
              ))}
            </ul>
          </div>

          <div className="min-h-0 flex-1 overflow-hidden">
            {/* queueFolder: where a job waits when the PC agent is off, so a
                bill the owner dictated is never silently dropped. */}
            <JarvisChatPane
              purpose="bills"
              queueFolder="app:jarvis"
              accent="#5fd38d"
              className="h-full"
            />
          </div>
        </div>
      </div>
    </SheetPortal>
  );
}
