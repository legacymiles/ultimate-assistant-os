"use client";

// ---------------------------------------------------------------------------
// "About to change" — the Desk's right-hand panel.
//
// The owner picked this direction on 2026-12-25 ("the desk make sure it matches
// my website color"), out of three coded mockups. It is the answer to a
// complaint he has now made twice: *"i had to go search to find it before,
// users shouldnt have to search"*.
//
// The popup already brought a card to him. The panel goes one step further: on
// a wide screen there is a column that ALWAYS says what Jarvis wants to change
// about his life, and what it currently knows about the profile in play. A card
// is never an event you might miss — it is a place you can look.
//
// It is the SAME queue as the popup (`pendingApprovals`), answered by the same
// callbacks. There is no second approval path and no second set of wording:
// `approvalHeading` / `approvalAnswers` / `approvalTone` are shared, so the two
// can never drift into saying different things about the same card. On a narrow
// screen the panel is not rendered and the popup does its old job.
// ---------------------------------------------------------------------------

import { useEffect, useState } from "react";
import { approvalAnswers, approvalHeading, approvalTone, type Approval } from "@/lib/new-jarvis/approvals";
import { cardDetail, scopeBoard } from "@/lib/new-jarvis/forms/scope";
import type { ProfilesData } from "@/lib/profiles/types";
import "./desk-panel.css";

/** Below this the panel is not drawn at all and the popup keeps its old job. */
export const DESK_WIDE = "(min-width: 1280px)";

/** True while the screen is wide enough for the panel. SSR-safe. */
export function useDeskWide(): boolean {
  const [wide, setWide] = useState(false);
  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const q = window.matchMedia(DESK_WIDE);
    const read = () => setWide(q.matches);
    read();
    q.addEventListener("change", read);
    return () => q.removeEventListener("change", read);
  }, []);
  return wide;
}

export function DeskPanel({
  approvals,
  board,
  onGate,
  onMemory,
  onProfile,
  onOpenProfile,
}: {
  approvals: Approval[];
  /** The profiles board, for "what it already knows". Null while it loads. */
  board: ProfilesData | null | undefined;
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

  // The profile in play: whichever one the top card is about, else his own.
  const first = approvals.find((a) => a.kind === "profile" && a.profileId);
  const personal = scopeBoard(board).personal;
  const showId = (first && first.kind === "profile" ? first.profileId : "") || personal?.id || "";
  const detail = showId ? cardDetail(board, showId) : null;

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

      {approvals.length === 0 ? (
        <p className="njd__quiet">Nothing waiting on you.</p>
      ) : (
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

      {detail ? (
        <section className="njd__known">
          <p className="njd__known-t">
            {detail.name.toUpperCase()} · {detail.facts} DETAIL{detail.facts === 1 ? "" : "S"}
            {detail.hidden > 0 ? ` · ${detail.hidden} HELD BACK` : ""}
          </p>
          <ul>
            {detail.groups
              .flatMap((g) => g.sections.flatMap((s) => s.rows))
              .slice(0, 6)
              .map((r, i) => (
                <li key={`${r.k}-${i}`}>
                  <span>{r.k}</span>
                  <b>{r.v}</b>
                </li>
              ))}
            {detail.hidden > 0 ? (
              <li>
                <span>kept back</span>
                <span className="njd__lock">{detail.hidden} HELD BACK</span>
              </li>
            ) : null}
          </ul>
          {onOpenProfile && showId ? (
            <button type="button" className="njd__all njd__all--quiet" onClick={() => onOpenProfile(showId, detail.name)}>
              Open {detail.name}
            </button>
          ) : null}
        </section>
      ) : null}

      <p className="njd__quiet njd__foot">Undo lives in Profiles under “Changed today”.</p>
    </aside>
  );
}
