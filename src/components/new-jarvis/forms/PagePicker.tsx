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
//
// THE DEAD END THIS FIXES (owner, 2026-12-24: "the 'show open pages' button
// still does not work … if i click it it should be working"). The button was
// `disabled` whenever the PC helper was not running, and the paste-an-address
// box was hidden behind the same condition. So on a computer with the helper
// off — which is most of the time — pressing it did nothing at all and there
// was no other way forward. A disabled button is indistinguishable from a
// broken one.
//
// Now the button is never disabled and pressing it always lands somewhere:
//
//   helper running  → the real list of pages open in the browser Jarvis drives
//   helper off      → the two ways forward, both of them real: start the helper
//                     right here (one press, `connectPc`), or paste the address
//                     and Jarvis opens it in its own window the moment it comes
//                     up — the address is HELD, not lost
//
// A website cannot read the tabs of the browser it is being read in. No website
// can; Chrome does not expose them, and that is not a bug to work around. So
// the panel says so in plain words rather than implying the list is coming.
// ---------------------------------------------------------------------------

import { useEffect, useRef, useState } from "react";
import { Icon } from "../../icons";
import { connectPc } from "@/lib/new-jarvis/bridge";
import { normalUrl } from "@/lib/new-jarvis/forms/scope";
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
  onOpen,
  onConnected,
}: {
  pages: OpenPage[];
  busy: boolean;
  /** The tabId currently chosen, or "" for none. */
  picked: string;
  paired: boolean;
  onPick: (tabId: string) => void;
  onRefresh: () => void;
  /** Open an address in the browser Jarvis drives and pick it. */
  onOpen?: (address: string) => void;
  /** The helper just came up — re-read its health so `paired` catches up. */
  onConnected?: () => void;
}) {
  const [address, setAddress] = useState("");
  const [pressed, setPressed] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [note, setNote] = useState("");
  /** An address given while the helper was off, opened the moment it is on. */
  const [held, setHeld] = useState("");
  /** The clock time of the last press, so a press that finds nothing still answers. */
  const [checkedAt, setCheckedAt] = useState("");
  const box = useRef<HTMLInputElement | null>(null);
  const ways = useRef<HTMLDivElement | null>(null);
  const good = Boolean(normalUrl(address));

  // The held address is the promise this panel made; keep it.
  useEffect(() => {
    if (!paired || !held || !onOpen) return;
    const url = held;
    setHeld("");
    setNote(`Opening ${url} now.`);
    onOpen(url);
  }, [held, onOpen, paired]);

  /**
   * The one big button. It always does something, and the something is SEEN.
   *
   * The owner pressed this on the live site twice and said "nothing happens"
   * both times (2026-12-24). The second time was measured here with a real
   * click: before the press the step read "Nothing is open in the browser
   * Jarvis drives yet", during it "Looking…", and after it THE SAME SENTENCE.
   * His helper was reachable all along, so the empty-list branch — not the
   * unpaired one — is the one he was in, and that branch said the same thing
   * before and after. A press whose answer was already on screen is a press
   * that did nothing.
   *
   * So the answer is withheld until it IS an answer: before a press, one line
   * telling you to press; after it, a panel with the time it looked, what it
   * found, and the cursor in the box that gets you the rest of the way.
   */
  function press() {
    setNote("");
    setPressed(true);
    // Seconds, not minutes: two presses inside the same minute showed the
    // same time, which is the complaint all over again.
    setCheckedAt(new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit", second: "2-digit" }));
    if (paired) onRefresh();
    window.setTimeout(() => {
      ways.current?.scrollIntoView({ block: "nearest" });
      box.current?.focus();
    }, 0);
  }

  async function start() {
    setConnecting(true);
    setNote("");
    try {
      const ok = await connectPc();
      onConnected?.();
      setNote(
        ok
          ? "Connected. Reading what is open…"
          : "That did not come up. Start Jarvis on this PC from its own window, then press Show my open pages again.",
      );
      if (ok) onRefresh();
    } catch {
      setNote("That did not come up. Start Jarvis on this PC from its own window, then press the button again.");
    } finally {
      setConnecting(false);
    }
  }

  function submitAddress(e: React.FormEvent) {
    e.preventDefault();
    if (!good || !onOpen) return;
    const url = address.trim();
    setAddress("");
    if (paired) {
      setNote("");
      onOpen(url);
      return;
    }
    // Held rather than refused. The owner has done their part.
    setHeld(url);
    setNote(`Saved. Press Start Jarvis on this PC and ${url} opens there, ready to fill.`);
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={press}
          disabled={busy || connecting}
          className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-line bg-panel px-4 py-2.5 text-base font-semibold text-ink transition hover:bg-elevated disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Icon.Refresh width={15} height={15} />
          {busy ? "Looking…" : paired && pages.length ? "Check again" : "Show my open pages"}
        </button>
        {pages.length > 0 && (
          <span className="text-[15px] text-ink-muted">
            {pages.length} {pages.length === 1 ? "page" : "pages"} open — pick the one with the form on it.
            {checkedAt ? ` Looked at ${checkedAt}.` : ""}
          </span>
        )}
      </div>

      {/* Before the press: one line, so nothing is hidden and the button has a
          reason. After it: the answer, which is what makes the press visible. */}
      {!pressed && (
        <p className="rounded-lg border border-line-soft bg-black/20 px-3 py-2 text-[15px] leading-snug text-ink-muted">
          {paired ? (
            <>
              Jarvis drives a browser window of its own on this PC. Press{" "}
              <strong className="text-ink">Show my open pages</strong> to look in it.
            </>
          ) : (
            <>
              This PC is not connected yet. Press <strong className="text-ink">Show my open pages</strong> and Jarvis
              gives you the two ways to get the form in front of it.
            </>
          )}
        </p>
      )}

      {/* Pressed, helper up, and it found nothing. This is the branch the owner
          was in: it has to say that it LOOKED, and when. */}
      {paired && pressed && !busy && !pages.length && (
        <div ref={ways} className="rounded-lg border border-accent/50 bg-accent/[0.07] px-3 py-2.5">
          <h4 className="text-base font-semibold text-ink">
            Nothing is open in Jarvis&apos;s own browser{checkedAt ? ` — looked at ${checkedAt}` : ""}
          </h4>
          <p className="mt-1 text-[15px] leading-snug text-ink-muted">
            That window is its own, not the one you are reading this in — a website cannot list the tabs of the browser
            it is read in, and no website can. Paste the form&apos;s address in the box below and Jarvis opens it there,
            ready to fill.
          </p>
        </div>
      )}

      {!paired && pressed && (
        <div ref={ways} className="rounded-lg border border-accent/50 bg-accent/[0.07] px-3 py-2.5">
          <h4 className="text-base font-semibold text-ink">Two ways to get the form in front of Jarvis</h4>
          <p className="mt-1 text-[15px] leading-snug text-ink-muted">
            A website cannot list the tabs you have open — no website can, and Jarvis is a website here. What it CAN do
            is drive a browser of its own on this PC.
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void start()}
              disabled={connecting}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-accent px-4 py-2 text-[15px] font-semibold text-canvas transition hover:bg-accent-2 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Icon.Launch width={14} height={14} />
              {connecting ? "Starting…" : "Start Jarvis on this PC"}
            </button>
            <span className="text-[15px] text-ink-muted">
              then this list fills itself — or paste the form&apos;s address below and Jarvis opens it there.
            </span>
          </div>
        </div>
      )}

      {/* Always here: not only when the list is empty, and not only when the
          helper is up. The form the owner wants is usually one they have the
          link to, and an address given while the helper is off is held, not
          thrown away. */}
      {onOpen && (
        <form className="flex flex-wrap items-center gap-2" onSubmit={submitAddress}>
          <label htmlFor="forms-open-address" className="sr-only">
            The form&apos;s web address
          </label>
          <input
            id="forms-open-address"
            ref={box}
            type="text"
            inputMode="url"
            autoComplete="off"
            spellCheck={false}
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            placeholder="Paste the form's address — dmv.ca.gov/apply"
            className="min-h-11 min-w-0 flex-1 rounded-xl border border-line bg-black/30 px-3 py-2 text-[15px] text-ink outline-none transition placeholder:text-ink-faint focus:border-accent/60"
          />
          <button
            type="submit"
            disabled={!good || busy}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-line bg-panel px-4 py-2 text-[15px] font-semibold text-ink transition hover:bg-elevated disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Icon.Launch width={14} height={14} />
            {busy ? "Opening…" : paired ? "Open it" : "Hold it for me"}
          </button>
          {address && !good && (
            <span className="w-full text-[15px] text-amber-300/90">
              That does not look like a web address yet — paste the whole thing, like dmv.ca.gov/apply.
            </span>
          )}
        </form>
      )}

      {note && <p className="text-[15px] leading-snug text-emerald-300/90">{note}</p>}
      {held && !note && (
        <p className="text-[15px] leading-snug text-ink-muted">
          Holding <strong className="text-ink">{held}</strong> until this PC connects.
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
