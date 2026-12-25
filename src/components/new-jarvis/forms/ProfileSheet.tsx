"use client";

// ---------------------------------------------------------------------------
// A profile, opened.
//
// Owner, 2026-12-24: *"it should be like a popup when useers click on a profile
// it opens bigger so u can see all of the info."*
//
// It used to expand INSIDE the page, under the wall of cards — which on his
// board put his own address somewhere below the fold of a column that is 22rem
// wide on a laptop. He pressed a card, the page grew somewhere he was not
// looking, and reported that profiles do not open. He was describing exactly
// what happened.
//
// So it is a real dialog now, drawn into <body>: over everything, as wide as
// the screen allows, scrolled by itself, closed by Escape, by the backdrop or
// by a button that says Close. The same component answers both doors — the
// profile wall in Forms, and "See everything on X first" on the approval card —
// because a yes that writes to his record should never be the first time he
// sees what is on it.
//
// It shows, it does not edit. Editing is Profiles' job and it says so, with a
// button that goes there.
// ---------------------------------------------------------------------------

import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { Icon } from "../../icons";
import { cardDetail } from "@/lib/new-jarvis/forms/scope";
import { boardNow } from "@/lib/new-jarvis/forms/useIntake";
import type { ProfilesData } from "@/lib/profiles/types";

export function ProfileSheet({
  profileId,
  data,
  onClose,
  onOpenProfiles,
}: {
  /** The profile to show. "" closes it. */
  profileId: string;
  /** The board, when the caller already holds it; read fresh otherwise. */
  data?: ProfilesData | null;
  onClose: () => void;
  /** Go and edit it in Profiles. */
  onOpenProfiles?: () => void;
}) {
  const close = useRef<HTMLButtonElement>(null);

  // Escape closes, and the Close button takes the focus — this dialog can sit
  // over an approval card, and the key you hit by reflex must not answer it.
  useEffect(() => {
    if (!profileId) return;
    close.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      onClose();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [profileId, onClose]);

  if (!profileId || typeof document === "undefined") return null;

  const open = cardDetail(data ?? boardNow(), profileId);
  if (!open) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[90] flex items-end justify-center bg-black/70 p-0 backdrop-blur-sm sm:items-center sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label={`Everything on ${open.name}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      {/* House standard: glass, large, one accent, nothing hidden. The ring is
          the accent at low opacity rather than a coloured border, so a profile
          with its own hue still reads as the owner's own card underneath. */}
      <div
        className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-t-3xl border border-line bg-panel/90 shadow-[0_30px_80px_-30px_rgba(0,0,0,0.85)] ring-1 ring-accent/20 backdrop-blur-xl sm:rounded-3xl"
        data-standout="the profile, opened over the page"
      >
        <header className="flex flex-wrap items-start gap-x-3 gap-y-1 border-b border-line-soft px-5 py-4">
          <div className="min-w-0 flex-1">
            <h2 className="text-xl font-semibold tracking-tight text-ink">{open.name}</h2>
            <p className="mt-0.5 text-[15px] text-ink-muted">
              {open.facts} {open.facts === 1 ? "detail a form can use" : "details a form can use"}
              {open.hidden > 0 ? ` · ${open.hidden} kept back` : ""}
              {open.photos > 0 ? ` · ${open.photos} ${open.photos === 1 ? "photo" : "photos"}` : ""}
              {open.inside.length > 0 ? ` · ${open.inside.length} inside` : ""}
            </p>
          </div>
          <button
            ref={close}
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-line bg-elevated px-3.5 py-2 text-[15px] font-semibold text-ink transition hover:bg-panel"
          >
            <Icon.Close width={13} height={13} aria-hidden /> Close
          </button>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
          {open.facts === 0 && (
            <p className="text-[15px] leading-relaxed text-amber-300/90">
              Nothing a form can use is saved on {open.name} yet
              {open.photos > 0 || open.inside.length > 0 ? ", though it does hold " : ". "}
              {open.photos > 0 ? `${open.photos} ${open.photos === 1 ? "picture" : "pictures"}` : ""}
              {open.photos > 0 && open.inside.length > 0 ? " and " : ""}
              {open.inside.length > 0 ? open.inside.join(", ") : ""}
              {open.photos > 0 || open.inside.length > 0 ? ". " : ""}
              Tell the chat a detail — &ldquo;my address is …&rdquo; — and it comes straight back to you to keep.
            </p>
          )}

          {open.hidden > 0 && (
            <p className="mb-3 rounded-xl border border-line-soft bg-black/20 px-3 py-2 text-[15px] leading-snug text-ink-muted">
              The {open.hidden === 1 ? "one" : open.hidden} kept back {open.hidden === 1 ? "is" : "are"} marked secret or
              keep-from-AI on the profile. {open.hidden === 1 ? "It stays" : "They stay"} on your board and never reach a
              form or a model.
            </p>
          )}

          <div className="flex flex-col gap-4">
            {open.groups.map((g) => (
              <section key={g.id}>
                <h3 className="text-base font-semibold text-ink">
                  {g.self ? `On ${open.name} itself` : `Inside it · ${g.name}`}
                </h3>
                {g.sections.length === 0 && (
                  <p className="mt-0.5 text-[15px] leading-snug text-ink-muted">
                    {g.self ? "No rows on the card itself" : "Nothing saved on it"}
                    {g.photos > 0 ? ` · ${g.photos} ${g.photos === 1 ? "photo" : "photos"}` : ""}
                    {g.hidden > 0 ? ` · ${g.hidden} kept back` : ""}
                  </p>
                )}
                <div className="mt-1.5 flex flex-col gap-2.5">
                  {g.sections.map((sec) => (
                    <div key={`${g.id}-${sec.title}`} className="rounded-xl border border-line-soft bg-black/20 px-3 py-2.5">
                      <p className="text-[15px] font-medium text-ink-muted">{sec.title}</p>
                      <dl className="mt-1 grid gap-x-4 gap-y-1 sm:grid-cols-[minmax(0,14rem)_1fr]">
                        {sec.rows.map((row) => (
                          <div key={`${sec.title}-${row.k}`} className="contents">
                            <dt className="truncate text-[15px] text-ink-muted">{row.k}</dt>
                            <dd className="break-words text-[15px] text-ink">{row.v}</dd>
                          </div>
                        ))}
                      </dl>
                    </div>
                  ))}
                </div>
              </section>
            ))}
          </div>
        </div>

        <footer className="flex flex-wrap items-center gap-2 border-t border-line-soft px-5 py-3">
          <p className="min-w-0 flex-1 text-[15px] leading-snug text-ink-muted">
            To change or take off a detail, say so in the chat — &ldquo;take my old address off {open.name}&rdquo; — and it
            comes back to you to confirm.
          </p>
          {onOpenProfiles && (
            <button
              type="button"
              onClick={onOpenProfiles}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-line bg-elevated px-3.5 py-2 text-[15px] font-semibold text-ink transition hover:bg-panel"
            >
              <Icon.Launch width={13} height={13} aria-hidden /> Edit in Profiles
            </button>
          )}
        </footer>
      </div>
    </div>,
    document.body,
  );
}
