"use client";

// ---------------------------------------------------------------------------
// The way back into the interview, from Profile.
//
// What this replaced was a checklist of unfinished chores. The difference
// that matters: a checklist says "you have not done your homework", and this
// says "here is what I do not know about you yet, pick one". The second is a
// thing somebody opens voluntarily on a Tuesday.
//
// Every area is listed with its own one-line reason, which is the Obvious
// Features Law applied to a record: nothing on this card is behind a hover, a
// menu or a guess about what the app wants.
// ---------------------------------------------------------------------------

import { useMemo, useState } from "react";
import { Icon } from "../icons";
import { liveNames, loadProfileTree } from "@/lib/capture/live";
import { clearGuesses, planReset, resetSummary } from "@/lib/interview/reset";
import { STORE_KEY as PROFILE_KEY } from "@/lib/profile/model";
import { STORE_KEY as BOARD_KEY } from "@/lib/profiles/useProfiles";
import { emptyProfiles } from "@/lib/profiles/seed";
import { applyChanges } from "@/lib/profiles/changes";
import type { ProfilesData } from "@/lib/profiles/types";
import { loadLocal, saveSynced } from "@/lib/sync/appState";
import { coverage, progressLine } from "@/lib/interview/coverage";
import { TOPIC_BY_ID } from "@/lib/interview/topics";
import { loadInterview } from "@/lib/interview/store";
import type { TopicState } from "@/lib/interview/types";
import { InterviewPopup } from "./InterviewPopup";
import "./interview.css";

const WORD: Record<TopicState, string> = {
  untouched: "Not asked yet",
  asked: "Asked, nothing saved",
  answered: "On file",
  skipped: "You skipped it",
  na: "Not about you",
};

export function InterviewCard() {
  const [open, setOpen] = useState<string | null>(null);
  const [round, setRound] = useState(0);
  /** The clear-out, shown in full before anything happens. */
  const [confirming, setConfirming] = useState(false);
  const [cleared, setCleared] = useState<number | null>(null);

  const { rows, line } = useMemo(() => {
    const names = liveNames();
    const state = loadInterview();
    return { rows: coverage(state, names), line: progressLine(state, names) };
    // `round` re-reads after the popup closes, so saving something shows here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [round]);

  const missing = rows.filter((r) => r.state === "untouched" || r.state === "asked");

  // What a clear-out would remove, recomputed whenever the record changes.
  const plan = useMemo(() => {
    const board = loadLocal<ProfilesData>(BOARD_KEY, emptyProfiles());
    return planReset(loadProfileTree(), board);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [round, confirming]);

  const doomed = plan.fields.length + plan.profiles.length;

  /**
   * Clear the guesses and the seeded examples.
   *
   * Both stores, in one action, because leaving half of it would be worse
   * than leaving all of it: a record that is half invented reads as a record
   * that is trustworthy. The owner's own confirmed answers survive both.
   */
  const clearAll = () => {
    saveSynced(PROFILE_KEY, clearGuesses(loadProfileTree()));

    const board = loadLocal<ProfilesData>(BOARD_KEY, emptyProfiles());
    const examples = Object.values(board.nodes ?? {}).filter((n) => n.example && n.id !== "root");
    if (examples.length) {
      // Through `applyChanges`, the board's own tested write path, so the
      // clear-out lands in the undo log like any other change.
      const { data } = applyChanges(board, examples.map((n) => ({ op: "archive_node" as const, node: n.id })));
      // And drop the "these are example profiles" banner with them, or the
      // board goes on announcing examples that are no longer there.
      saveSynced(BOARD_KEY, { ...data, examples: false });
    }

    setCleared(doomed);
    setConfirming(false);
    setRound((n) => n + 1);
  };

  return (
    <section className="ivc" aria-labelledby="ivc-h">
      <header className="ivc-head">
        <div>
          <h3 className="ivc-title" id="ivc-h" data-standout="what Jarvis knows about you, and what it does not">
            {missing.length
              ? `${missing.length} thing${missing.length === 1 ? "" : "s"} I have not asked you about`
              : "You have told me about everything I know to ask"}
          </h3>
          <p className="ivc-sub">{line} · I never save anything without showing you first</p>
        </div>
        <button type="button" className="ivc-start" data-primary onClick={() => setOpen("")}>
          {missing.length ? "Carry on talking" : "Tell me something new"}
        </button>
      </header>

      <ul className="ivc-rail" data-rail="profile-interview">
        {rows.map((row) => {
          const topic = TOPIC_BY_ID[row.id];
          if (!topic) return null;
          return (
            <li key={row.id}>
              <button
                type="button"
                className="ivc-item"
                data-state={row.state}
                onClick={() => setOpen(row.id)}
                title={`Talk about ${topic.label.toLowerCase()}`}
              >
                <span className="ivc-item-top">
                  <span className="ivc-item-label">{topic.label}</span>
                  <span className="ivc-item-state">{WORD[row.state]}</span>
                </span>
                <span className="ivc-item-why">{topic.why}</span>
              </button>
            </li>
          );
        })}
      </ul>

      {/* ----- clearing what nobody confirmed --------------------------- */}
      <div className="ivc-reset">
        {cleared !== null ? (
          <p className="ivc-reset-done">
            Cleared {cleared} {cleared === 1 ? "entry" : "entries"} nobody had confirmed. What is left is
            yours — start a conversation above and I will fill the gaps properly.
          </p>
        ) : !doomed ? (
          <p className="ivc-reset-none">
            Nothing on file is a guess — everything here is something you confirmed.
          </p>
        ) : confirming ? (
          <div className="ivc-reset-sure">
            <p className="ivc-reset-head">
              This removes {doomed} {doomed === 1 ? "entry" : "entries"} and keeps the {plan.keeping} you
              confirmed. It cannot be undone from here.
            </p>
            <ul className="ivc-doomed">
              {[...plan.fields, ...plan.profiles].slice(0, 12).map((d) => (
                <li key={`${d.where}-${d.value}`}>
                  <span className="ivc-doomed-where">{d.where}</span>
                  <span className="ivc-doomed-value">{d.value}</span>
                  <span className="ivc-doomed-why">{d.why}</span>
                </li>
              ))}
              {doomed > 12 && <li className="ivc-doomed-more">and {doomed - 12} more</li>}
            </ul>
            <div className="ivc-reset-row">
              <button type="button" className="ivc-ghost" onClick={() => setConfirming(false)}>
                Keep it all
              </button>
              <button type="button" className="ivc-danger" onClick={clearAll}>
                Remove {doomed} {doomed === 1 ? "entry" : "entries"}
              </button>
            </div>
          </div>
        ) : (
          <div className="ivc-reset-row">
            <p className="ivc-reset-head">{resetSummary(plan)}</p>
            <button type="button" className="ivc-ghost" onClick={() => setConfirming(true)}>
              Clear what I guessed
            </button>
          </div>
        )}
      </div>

      {open !== null && (
        <InterviewPopup
          start={open || undefined}
          onClose={() => {
            setOpen(null);
            setRound((n) => n + 1);
          }}
        />
      )}
    </section>
  );
}
