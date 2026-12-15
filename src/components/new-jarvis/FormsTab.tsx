"use client";

// ---------------------------------------------------------------------------
// Forms: the one place that says how an application gets filled in.
//
// The capability was finished and reachable from nowhere. Its two halves had
// been built — the browser extension that works inside any website, and the
// Form Assistant that drives the browser on the PC — and the only screen that
// ever carried the install button went away with the old Record tab, so the
// extension could not be put into a browser at all and the facts it captured
// had nowhere to be confirmed.
//
// This is not that tab coming back. The Life Record IS the Profile and stays
// there; what lives here is the ACT of filling something in:
//
//   · the extension, and whether this browser has it,
//   · what it has saved out of the applications already filled in, waiting to
//     be kept or dropped,
//   · the button that fills a form in the browser Jarvis drives.
//
// Leading with the captures, not the setup, is deliberate: once this is wired
// up the reason to open this tab is "something is waiting", and the install
// panel knows to shrink itself to a line once the browser is connected.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useState } from "react";
import { Icon } from "../icons";
import { useRemotePull } from "@/lib/sync/useSync";
import { RecordCaptures } from "../jarvis/RecordCaptures";
import { getRecord, saveRecord, RECORD_KEY } from "@/lib/jarvis/record/store";
import type { LifeRecord } from "@/lib/jarvis/record/types";

/**
 * Publish the fillable half of the record.
 *
 * The extension types from a snapshot this app keeps server-side, because a
 * content script on someone else's website cannot read this browser's storage.
 * Sensitive fields are stripped before anything is written down, server-side,
 * on purpose — so this is not the record, it is the part of it that may be
 * typed into a form.
 */
function publish(record: LifeRecord) {
  void fetch("/api/jarvis/record/snapshot", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ record }),
  }).catch(() => {
    // A failed publish only means the extension fills from a slightly older
    // snapshot. It must never cost the owner the edit they just made.
  });
}

export function FormsTab({ onFillForm, paired }: { onFillForm?: () => void; paired?: boolean }) {
  const [record, setRecord] = useState<LifeRecord>(() => getRecord());

  useRemotePull(RECORD_KEY, () => setRecord(getRecord()));

  // On open, not only on change. The record is edited in the Profile now, and
  // nothing there publishes — so without this the extension would fill a form
  // from whatever was true the last time this exact tab was used.
  useEffect(() => {
    publish(getRecord());
  }, []);

  const change = useCallback((next: LifeRecord) => {
    const saved = saveRecord(next);
    setRecord(saved);
    publish(saved);
  }, []);

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-4 p-4 sm:p-6">
      <header>
        <h2 className="text-lg font-semibold tracking-tight text-ink">Forms</h2>
        <p className="mt-1 max-w-[70ch] text-xs leading-relaxed text-ink-muted">
          Applications, sign-ups and benefits portals, filled in from what Jarvis already knows about
          you — and what it learns from the ones you fill in yourself. Nothing is ever submitted for
          you.
        </p>
      </header>

      {/* What the extension has sent in, and the one-press install if it is not
          in this browser yet. The setup panel is inside this section rather
          than above it because it is the same subject. */}
      <RecordCaptures record={record} onChange={change} />

      <section className="rounded-xl border border-line bg-panel">
        <header className="px-3 py-2.5">
          <h3 className="text-sm font-semibold text-ink">Fill a form that is open on your PC</h3>
          <p className="mt-0.5 max-w-[70ch] text-[11px] leading-snug text-ink-faint">
            For a form in the browser Jarvis drives: it reads every box, says what it is putting in
            each one and where that came from, fills them, then checks they took. Your own Chrome
            tabs are the extension&apos;s job, above — no website lets another one read it.
          </p>
        </header>
        <div className="flex flex-wrap items-center gap-2 border-t border-line-soft px-3 py-2.5">
          <button
            type="button"
            onClick={() => onFillForm?.()}
            disabled={!paired || !onFillForm}
            className="inline-flex items-center gap-1.5 rounded-lg bg-brand px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-brand-2 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Icon.File width={14} height={14} /> Read the form and fill it
          </button>
          <p className="text-[11px] text-ink-faint">
            {paired
              ? "Opens the Form Assistant over the page Jarvis has open."
              : "Needs this PC connected — press Connect on the Chat tab first."}
          </p>
        </div>
      </section>

      <section className="rounded-xl border border-line bg-panel px-3 py-2.5">
        <h3 className="text-sm font-semibold text-ink">What it will not do</h3>
        <ul className="mt-1.5 space-y-1 text-[11px] leading-snug text-ink-faint">
          <li>
            <span className="text-ink-muted">Submit anything.</span> Both halves stop at a filled-in
            form. Pressing send stays yours, watching or not.
          </li>
          <li>
            <span className="text-ink-muted">Read a password.</span> Password boxes, hidden inputs,
            file pickers and CAPTCHAs are not fields as far as either half is concerned.
          </li>
          <li>
            <span className="text-ink-muted">Send a number it cannot place.</span> A value the
            matcher finds no Record field for is left in the page — that is why a card number typed
            into an unrecognised box never reaches this app.
          </li>
          <li>
            <span className="text-ink-muted">Keep your Social Security number on the server.</span>{" "}
            It is stripped before the snapshot is written. If you want it typed in for you, it goes
            in the extension&apos;s own options, on that computer only.
          </li>
        </ul>
      </section>
    </div>
  );
}
