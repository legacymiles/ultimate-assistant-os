"use client";

// ---------------------------------------------------------------------------
// "About to change" — the Desk's right-hand panel.
//
// The owner picked this direction on 2026-12-25 ("the desk make sure it matches
// my website color"), out of three coded mockups. It is the answer to a
// complaint he has now made twice: *"i had to go search to find it before,
// users shouldnt have to search"*.
//
// On a wide screen the card opens beside the chat instead of over it, and the
// column is there only while something waits. It used to stay all day showing
// the owner's own profile; owner, 2026-12-28: "remove the profile from the side
// i never added that."
//
// It is the SAME queue as the popup (`pendingApprovals`), answered by the same
// callbacks. There is no second approval path and no second set of wording:
// `approvalHeading` / `approvalAnswers` / `approvalTone` are shared, so the two
// can never drift into saying different things about the same card. On a narrow
// screen the panel is not rendered and the popup does its old job.
// ---------------------------------------------------------------------------

import { useEffect, useState } from "react";
import { approvalAnswers, approvalHeading, approvalTone, type Approval } from "@/lib/new-jarvis/approvals";
import "./desk-panel.css";

/** Below this the panel is not drawn at all and the popup keeps its old job. */
export const DESK_WIDE = "(min-width: 1280px)";

/** True while a media query matches. SSR-safe: false until the page is up. */
export function useMedia(query: string): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const q = window.matchMedia(query);
    const read = () => setOn(q.matches);
    read();
    q.addEventListener("change", read);
    return () => q.removeEventListener("change", read);
  }, [query]);
  return on;
}

/** True while the screen is wide enough for the panel. */
export const useDeskWide = () => useMedia(DESK_WIDE);

export function DeskPanel({
  approvals,
  onGate,
  onMemory,
  onProfile,
  onOpenProfile,
}: {
  approvals: Approval[];
  onGate: (blockId: string, answer: boolean | "always") => string | Promise<string>;
  onMemory: (proposalId: string, keep: boolean) => string | Promise<string>;
  onProfile?: (factId: string, yes: boolean) => string | Promise<string>;
  onOpenProfile?: (profileId: string, name: string) => void;
}) {
  // What just happened, held for a moment. A yes that changes nothing on screen
  // is a yes you do not trust.
  const [flash, setFlash] = useState("");
  useEffect(() => {
    if (!flash) return;
    const t = setTimeout(() => setFlash(""), 4200);
    return () => clearTimeout(t);
  }, [flash]);

  const say = async (p: string | Promise<string>) => {
    try {
      setFlash((await p) || "");
    } catch (err) {
      setFlash(err instanceof Error ? err.message : "That didn't go through.");
    }
  };

  const answer = (a: Approval, yes: boolean) => {
    if (a.kind === "gate") return say(onGate(a.blockId, yes));
    if (a.kind === "memory") return say(onMemory(a.proposalId, yes));
    if (onProfile) return say(onProfile(a.factId, yes));
    return undefined;
  };

  // Nothing waiting: no column at all. The chat gets the width back.
  if (approvals.length === 0 && !flash) return null;

  return (
    <aside className="njd" aria-label="About to change">
      <div className="njd__head">
        <h2>About to change</h2>
        <p>
          Anything Jarvis wants to add to or take off your life waits here until you answer it. You never go looking
          for a card.
        </p>
      </div>

      {flash ? <p className="njd__flash">{flash}</p> : null}

      {approvals.length > 0 && (
        <div className="njd__cards">
          {approvals.map((a) => {
            const words = approvalAnswers(a);
            return (
              <article key={a.id} className="njd__card" data-tone={approvalTone(a)}>
                <h3>{approvalHeading(a)}</h3>
                <p className="njd__what">{a.title}</p>
                <p className="njd__why">{a.why}</p>
                {a.context ? <p className="njd__ctx">{a.context}</p> : null}
                {a.kind === "profile" && a.profileId && onOpenProfile ? (
                  <button
                    type="button"
                    className="njd__all"
                    onClick={() => onOpenProfile(a.profileId as string, a.profileName)}
                  >
                    See everything on {a.profileName} first
                  </button>
                ) : null}
                <div className="njd__acts">
                  <button type="button" className="njd__yes" onClick={() => void answer(a, true)}>
                    {words.yes}
                  </button>
                  <button type="button" className="njd__no" onClick={() => void answer(a, false)}>
                    {words.no}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <p className="njd__quiet njd__foot">Undo lives in Profiles under “Changed today”.</p>
    </aside>
  );
}
