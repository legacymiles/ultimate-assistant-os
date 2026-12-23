"use client";

// ---------------------------------------------------------------------------
// Which of your open pages has the form on it?
//
// "Read the form and fill it" used to mean "whatever page the browser happens
// to be looking at", which is a coin toss the moment more than one tab is open
// — and it is how the button came to look broken: it read the wrong page,
// found no form, and said "there is no form on this page" about a page the
// owner was not thinking of.
//
// So the page is a CHOICE, made before anything is read, from the real list the
// browser answers with (`browser/tabs`). Each row is the page's own title and
// its host, big enough to hit on a phone, because the owner recognises a form
// by its site and not by a tab index.
// ---------------------------------------------------------------------------

import { Icon } from "../../icons";
import type { OpenPage } from "@/lib/new-jarvis/forms/useFormAssistant";

/** The host, as a person reads it. A page with no address shows its title only. */
export function hostOf(url: string): string {
  try {
    return new URL(url).host.replace(/^www\./, "");
  } catch {
    return "";
  }
}

/** The path after the host, trimmed. "/apply/step-2" says more than a title sometimes. */
function pathOf(url: string): string {
  try {
    const u = new URL(url);
    const p = `${u.pathname}${u.search}`;
    return p === "/" ? "" : p.length > 48 ? `${p.slice(0, 47)}…` : p;
  } catch {
    return "";
  }
}

export function PagePicker({
  pages,
  busy,
  picked,
  paired,
  onPick,
  onRefresh,
}: {
  pages: OpenPage[];
  busy: boolean;
  /** The tabId currently chosen, or "" for none. */
  picked: string;
  paired: boolean;
  onPick: (tabId: string) => void;
  onRefresh: () => void;
}) {
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={onRefresh}
          disabled={busy || !paired}
          className="inline-flex items-center gap-2 rounded-xl border border-line bg-panel px-4 py-2.5 text-base font-semibold text-ink transition hover:bg-elevated disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Icon.Refresh width={15} height={15} />
          {busy ? "Looking…" : pages.length ? "Check again" : "Show my open pages"}
        </button>
        {pages.length > 0 && (
          <span className="text-[15px] text-ink-muted">
            {pages.length} {pages.length === 1 ? "page" : "pages"} open — pick the one with the form on it.
          </span>
        )}
      </div>

      {!paired && (
        <p className="rounded-lg border border-line-soft bg-black/20 px-3 py-2 text-[15px] leading-snug text-ink-muted">
          This PC is not connected yet, so Jarvis cannot see what is open. Press <strong className="text-ink">Connect</strong> on
          the Chat tab, then come back — the list fills itself.
        </p>
      )}

      {paired && !busy && !pages.length && (
        <p className="rounded-lg border border-line-soft bg-black/20 px-3 py-2 text-[15px] leading-snug text-ink-muted">
          Nothing is open in the browser Jarvis drives yet. Ask it in the chat below to open the form&apos;s address, or press
          the button above once you have.
        </p>
      )}

      {pages.length > 0 && (
        <ul className="flex flex-col gap-2" role="radiogroup" aria-label="Open pages">
          {pages.map((p) => {
            const on = p.tabId === picked;
            const host = hostOf(p.url);
            return (
              <li key={p.tabId}>
                <button
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => onPick(on ? "" : p.tabId)}
                  className={`flex w-full items-start gap-3 rounded-xl border px-3 py-3 text-left transition ${
                    on
                      ? "border-accent/60 bg-accent/10"
                      : "border-line bg-panel hover:border-line-soft hover:bg-elevated"
                  }`}
                >
                  <span
                    aria-hidden
                    className={`mt-0.5 grid size-5 shrink-0 place-items-center rounded-full border ${
                      on ? "border-accent bg-accent text-canvas" : "border-line text-transparent"
                    }`}
                  >
                    <Icon.Check width={12} height={12} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-base font-medium text-ink">
                      {p.title?.trim() || host || "Untitled page"}
                    </span>
                    <span className="mt-0.5 flex items-center gap-1.5 text-[15px] text-ink-muted">
                      <Icon.Globe width={11} height={11} className="shrink-0" />
                      <span className="truncate">
                        {host || p.url}
                        {pathOf(p.url)}
                      </span>
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
