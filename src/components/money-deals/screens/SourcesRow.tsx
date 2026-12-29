"use client";

// One source on the ledger: what it gives, its kind and reach, whether it
// needs an account, the link (opened already searched for the current place
// when the site takes a search link, else its home page — the line under it
// says which), the owner's 1-5 rating, Pause/Resume, and a details panel with
// the note, the feed and Remove.

import { memo, useEffect, useState } from "react";
import type { Source } from "@/lib/money-deals/sources";
import {
  hostLabel,
  kindLabel,
  type opensLine,
} from "@/lib/money-deals/sourcelist";

const STAR = (
  <svg viewBox="0 0 14 14" aria-hidden="true">
    <path d="M7 1.2l1.75 3.6 3.95.55-2.86 2.78.68 3.92L7 10.2l-3.52 1.85.68-3.92L1.3 5.35l3.95-.55z" />
  </svg>
);

/** A data feed that is a plain address can be opened; one with a {placeholder} or a note is shown as text. */
function feedLink(api: string): string | null {
  const first = api.trim().split(/\s+/)[0] ?? "";
  return /^https?:\/\/\S+$/.test(first) && !/[{}]/.test(first) ? first : null;
}

export interface SourceRowActions {
  onRate: (s: Source, rating: number) => void;
  onPause: (s: Source) => void;
  onToggle: (id: string) => void;
  onNote: (s: Source, note: string) => void;
  onRemove: (s: Source) => void;
  onReset: (s: Source) => void;
}

export const SourcesRow = memo(function SourcesRow({
  source: s,
  n,
  opens: o,
  open,
  fresh,
  edited,
  actions,
}: {
  source: Source;
  n: number;
  opens: ReturnType<typeof opensLine>;
  open: boolean;
  fresh: boolean;
  /** A built-in source the owner changed (rating, pause, note). */
  edited: boolean;
  actions: SourceRowActions;
}) {
  const rating = s.rating ?? 0;
  const panelId = `sr-more-${s.id}`;
  const [note, setNote] = useState(s.note ?? "");
  useEffect(() => setNote(s.note ?? ""), [s.note]);
  const dirty = note.trim() !== (s.note ?? "").trim();

  return (
    <li
      className={`sr-item${s.paused ? " paused" : ""}${fresh ? " fresh" : ""}${open ? " open" : ""}`}
      data-id={s.id}
      id={`sr-r-${s.id}`}
    >
      <div className="sr-row">
        <span className="no num">{String(n).padStart(3, "0")}</span>
        <div className="nm">
          <b>
            <span>{s.name}</span>
            {s.origin === "owner" && <i className="sr-tag own">Yours</i>}
            {s.paused && <i className="sr-tag pz">Paused</i>}
            {s.unverified && (
              <i
                className="sr-tag unv"
                title="It exists, but a fetch could not confirm it (login wall or rate limit)"
              >
                Unconfirmed
              </i>
            )}
            {s.api && (
              <i className="sr-tag" title="Has a JSON / RSS / map endpoint">
                Feed
              </i>
            )}
          </b>
          <p>{s.why}</p>
        </div>
        <span className="kd">
          {kindLabel(s.category)}
          <br />
          <span>{s.app === "property" ? "Property" : "Deals"}</span>
        </span>
        <span className="rc">{s.reach || s.scope}</span>
        <span className={`ac ${s.needsAccount ? "y" : "n"}`}>
          {s.needsAccount ? "Sign-in" : "None"}
        </span>
        <span className="op">
          <a
            href={o.href}
            target="_blank"
            rel="noopener noreferrer"
            className={o.searched ? undefined : "fd"}
            aria-label={`Open ${s.name} — ${o.searched ? "already searched for your place" : "its home page"}`}
          >
            <span>{o.label}</span> ↗
          </a>
          <small className={o.needs ? "need" : undefined}>{o.hint}</small>
        </span>
        <span
          className="sr-stars"
          role="group"
          aria-label={`Your rating for ${s.name}`}
        >
          {[1, 2, 3, 4, 5].map((i) => (
            <button
              key={i}
              type="button"
              className={i <= rating ? "on" : undefined}
              aria-label={
                rating === i ? `Clear your ${i} of 5 rating` : `Rate ${i} of 5`
              }
              aria-pressed={i <= rating}
              onClick={() => actions.onRate(s, rating === i ? 0 : i)}
            >
              {STAR}
            </button>
          ))}
        </span>
        <span className="sr-rowacts">
          <button
            type="button"
            className="sr-sm sr-pz"
            aria-pressed={!!s.paused}
            onClick={() => actions.onPause(s)}
          >
            {s.paused ? "Resume" : "Pause"}
          </button>
          <button
            type="button"
            className="sr-sm more"
            aria-expanded={open}
            aria-controls={panelId}
            aria-label={`${open ? "Hide" : "Show"} details for ${s.name}`}
            onClick={() => actions.onToggle(s.id)}
          >
            <i aria-hidden="true" />
          </button>
        </span>
      </div>
      {open && (
        <div className="sr-more" id={panelId}>
          <div>
            <span className="lbl">What it gives</span>
            <p>{s.why}</p>
            <div style={{ marginTop: 12 }}>
              <label htmlFor={`sr-note-${s.id}`}>Your note</label>
              <div className="sr-inp">
                <textarea
                  id={`sr-note-${s.id}`}
                  value={note}
                  placeholder="What works here, when they post, the login you use…"
                  onChange={(e) => setNote(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && dirty)
                      actions.onNote(s, note.trim());
                  }}
                />
              </div>
            </div>
          </div>
          <dl className="sr-facts">
            <dt>Home page</dt>
            <dd>
              <a href={s.url} target="_blank" rel="noopener noreferrer">
                {hostLabel(s.url)} ↗
              </a>
            </dd>
            <dt>Search link</dt>
            <dd>
              {s.searchUrl ? (
                <code>{s.searchUrl}</code>
              ) : (
                "None — opens the home page"
              )}
            </dd>
            {s.api && (
              <>
                <dt>Data feed</dt>
                <dd>
                  {feedLink(s.api) ? (
                    <a
                      href={feedLink(s.api) ?? undefined}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {hostLabel(s.api)} ↗
                    </a>
                  ) : (
                    <code>{s.api}</code>
                  )}
                </dd>
              </>
            )}
            <dt>Reach</dt>
            <dd>{s.reach || s.scope}</dd>
            <dt>Account</dt>
            <dd>
              {s.needsAccount
                ? "Needs a sign-in to bid or see everything"
                : "Free to look, no account"}
            </dd>
            <dt>Checked</dt>
            <dd>
              {s.origin === "owner"
                ? "Added by you"
                : `${s.checked ?? "in the 2026-12-27 sweep"}${s.unverified ? " · not confirmed" : ""}`}
            </dd>
          </dl>
          <div className="sr-acts">
            <button
              type="button"
              className="btn primary"
              disabled={!dirty}
              onClick={() => actions.onNote(s, note.trim())}
            >
              {dirty
                ? "Save note"
                : s.note
                  ? "Note saved"
                  : "Type a note to save it"}
            </button>
            {edited && (
              <button
                type="button"
                className="btn"
                onClick={() => actions.onReset(s)}
              >
                Put back the original
              </button>
            )}
            <button
              type="button"
              className="btn danger"
              onClick={() => actions.onRemove(s)}
            >
              {s.origin === "owner"
                ? "Delete this source"
                : "Remove from the list"}
            </button>
          </div>
        </div>
      )}
    </li>
  );
});
