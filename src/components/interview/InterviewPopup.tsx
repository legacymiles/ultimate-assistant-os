"use client";

// ---------------------------------------------------------------------------
// The interview popup — somebody getting to know you.
//
// This replaces the ten-step Setup wizard. What was wrong with the wizard was
// not the styling: it was that a form asks the questions the form thought of,
// in the order the form thought of them, and a person with three businesses
// and no car had to walk past both facts to answer neither.
//
// Three things make this not just a chat in a box:
//
//   THE PROPOSAL CARDS. An answer does not get written. It comes back as a
//   card showing exactly what would be saved and where, which the owner ticks
//   or edits. That is the whole reason this feature exists — the record was
//   full of plausible invented detail, and an interview that silently filed
//   its guesses would refill it.
//
//   THE PROGRESS RAIL. Visible, labelled, and clickable: every area Jarvis
//   knows to ask about, which ones are done, and a way to jump to one. The
//   Obvious Features Law says nothing hidden, and "what else is it going to
//   ask me?" is the question a conversational onboarding normally refuses to
//   answer.
//
//   IT NEVER ENDS AND NEVER NAGS. No "step 4 of 10", no completion
//   celebration. It is a thing you come back to when you have five minutes,
//   and the one rule is that reopening it has to be pleasant.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatedCircularProgressBar } from "@/components/magicui/animated-circular-progress-bar";
import { Icon } from "../icons";
import { judgeAll } from "@/lib/capture/verdict";
import { knownContext, knownOwnerName, liveNames, liveState, writeFacts } from "@/lib/capture/live";
import { surfaceLabel, targetLabel, type CapturedFact } from "@/lib/capture/types";
import { coverage, nextTopic, openTopics, progress, progressLine } from "@/lib/interview/coverage";
import { TOPIC_BY_ID, type Topic } from "@/lib/interview/topics";
import { addTurn, loadInterview, ownerTurns, promptTurns, saveInterview } from "@/lib/interview/store";
import { markAsked, markSettled } from "@/lib/interview/coverage";
import {
  isNotApplicable,
  isSkip,
  isStop,
  type InterviewReply,
  type InterviewState,
  type TopicState,
} from "@/lib/interview/types";
import "./interview.css";

/** What the progress rail says about each area. One word each. */
const STATE_WORD: Record<TopicState, string> = {
  untouched: "Not yet",
  asked: "Asked",
  answered: "On file",
  skipped: "Skipped",
  na: "Not you",
};

function now(): string {
  return new Date().toISOString();
}

/** The provenance stamped on everything this conversation writes. */
function viaLabel(): string {
  return `Interview, ${new Date().toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}`;
}

interface Props {
  onClose: () => void;
  /** Jump straight to one area ("tell me about your vehicles"). */
  start?: string;
}

export function InterviewPopup({ onClose, start }: Props) {
  const scrimRef = useRef<HTMLDivElement | null>(null);
  const [state, setState] = useState<InterviewState>(() => loadInterview());
  const [draft, setDraft] = useState("");
  const [thinking, setThinking] = useState(false);
  /** Proposals waiting on a tick. Judged against the real record. */
  const [proposals, setProposals] = useState<CapturedFact[]>([]);
  /**
   * The last save, and how to take it back.
   *
   * `undo` is held rather than recomputed because it closes over the write
   * marks from that exact save: pressing it puts those fields back and leaves
   * anything written since alone. It is cleared once used, so one save can
   * never be undone twice.
   */
  const [saved, setSaved] = useState<{ count: number; at: number; undo?: () => number; keeps: string[] } | null>(null);
  const [undone, setUndone] = useState(0);
  const [railOpen, setRailOpen] = useState(false);

  const threadRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const opened = useRef(false);

  const names = useMemo(() => liveNames(), [state.turns.length, saved?.at]); // eslint-disable-line react-hooks/exhaustive-deps
  const rail = useMemo(() => coverage(state, names), [state, names]);
  const pct = Math.round(progress(state, names) * 100);

  const persist = useCallback((next: InterviewState) => {
    setState(next);
    saveInterview(next);
  }, []);

  // --- one turn ------------------------------------------------------------

  const ask = useCallback(
    async (base: InterviewState, forced?: string) => {
      setThinking(true);
      try {
        const open = openTopics(base, liveNames());
        const wanted = forced ? TOPIC_BY_ID[forced] : nextTopic(base, liveNames());
        // The wanted area goes first so the model prefers it, but the rest
        // stay listed: a conversation that opens a different door should be
        // allowed to walk through it.
        const ordered = wanted ? [wanted, ...open.filter((t) => t.id !== wanted.id)] : open;

        const res = await fetch("/api/jarvis/interview", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            turns: promptTurns(base),
            open: ordered.map((t) => t.id),
            pending: base.pending,
            known: knownContext(),
            ownerName: knownOwnerName(),
            firstRun: !base.greeted,
          }),
        });
        const { reply } = (await res.json()) as { reply: InterviewReply | null };
        if (!reply?.say) return;

        let next = addTurn(base, { role: "jarvis", text: reply.say, at: now(), topic: reply.topic });
        next = { ...next, greeted: true };
        if (reply.topic) next = markAsked(next, reply.topic, now());
        persist(next);

        if (reply.facts?.length) {
          // Judged HERE, against the owner's real record, exactly as the
          // capture sheet does — so "you already told me that" is possible.
          const judged = judgeAll(reply.facts, liveState(), 0);
          setProposals((prev) => [...prev, ...judged.facts]);
        }
      } catch {
        // A conversation that silently stops is worse than one that admits it.
        persist(
          addTurn(base, {
            role: "jarvis",
            text: "I lost that one — my connection, not you. Say it again?",
            at: now(),
          }),
        );
      } finally {
        setThinking(false);
      }
    },
    [persist],
  );

  // First open: greet, or pick the thread back up.
  useEffect(() => {
    if (opened.current) return;
    opened.current = true;
    const base = loadInterview();
    if (base.turns.length && !start) {
      setState(base);
      return;
    }
    void ask(base, start);
  }, [ask, start]);

  useEffect(() => {
    threadRef.current?.scrollTo({ top: threadRef.current.scrollHeight, behavior: "smooth" });
  }, [state.turns.length, thinking, proposals.length]);

  // While this sheet is open it IS the screen: the page behind goes inert, so
  // Tab cannot reach it, a screen reader does not read it, and a thumb cannot
  // land on a button of its that sits 5px from one of this sheet's, measured
  // straight through the blur. The sheet carries its own Feature Rail (the
  // topics it asks about) and its own one primary action, so the screen still
  // says what it can do and what to press first.
  // Tab used to walk straight out of this sheet and into the blurred page
  // behind it, which is a dead end with no way back.
  useEffect(() => {
    const scrim = scrimRef.current;
    if (!scrim) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Tab") return;
      const able = [...scrim.querySelectorAll<HTMLElement>('a[href], button, textarea, input, select, [tabindex]:not([tabindex="-1"])')].filter(
        (el) => !el.hasAttribute("disabled") && el.offsetParent !== null,
      );
      if (!able.length) return;
      const first = able[0];
      const last = able[able.length - 1];
      const now = document.activeElement;
      if (e.shiftKey && (now === first || !scrim.contains(now))) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && now === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, []);

  useEffect(() => {
    const scrim = scrimRef.current;
    if (!scrim) return;
    // Everything beside this sheet, all the way up to <body>: the classic way
    // to make a dialog the only thing on the screen. It does not matter which
    // page it opened over.
    const behind: HTMLElement[] = [];
    for (let node: HTMLElement | null = scrim; node && node !== document.body; node = node.parentElement) {
      for (const sib of node.parentElement?.children ?? []) {
        if (sib !== node && sib instanceof HTMLElement && !sib.hasAttribute("inert")) behind.push(sib);
      }
    }
    for (const el of behind) el.setAttribute("inert", "");
    return () => {
      for (const el of behind) el.removeAttribute("inert");
    };
  }, []);


  // --- the owner answering -------------------------------------------------

  const send = useCallback(
    (text: string) => {
      const said = text.trim();
      if (!said || thinking) return;
      setDraft("");

      let next = addTurn(state, { role: "owner", text: said, at: now(), topic: state.pending });

      // Read their intent BEFORE the model sees it, so "skip" settles the area
      // even if the model would rather keep asking. The owner's no outranks it.
      const area = state.pending;
      if (area) {
        if (isNotApplicable(said)) next = markSettled(next, area, "na", now());
        else if (isSkip(said)) next = markSettled(next, area, "skipped", now());
      }

      if (isStop(said)) {
        persist(
          addTurn(next, {
            role: "jarvis",
            text: "Of course. Everything you told me is saved and I'll stop asking — open this whenever you want to add more.",
            at: now(),
          }),
        );
        return;
      }

      persist(next);
      void ask(next);
    },
    [state, thinking, ask, persist],
  );

  // --- the proposals -------------------------------------------------------

  const patch = useCallback((id: string, change: Partial<CapturedFact>) => {
    setProposals((prev) => prev.map((f) => (f.id === id ? { ...f, ...change } : f)));
  }, []);

  const ticked = proposals.filter((f) => f.chosen);

  const saveTicked = useCallback(() => {
    if (!ticked.length) return;
    // "you", not "ai": they answered the question in their own words and
    // then ticked a card showing exactly what would be written. That is the
    // owner's own value, and marking it as a guess would send it back round
    // the confirm queue and stop AutoFill trusting it.
    const { written, failed, undo, keeps } = writeFacts(ticked, viaLabel(), "you");
    const ids = new Set(ticked.map((f) => f.id));
    setProposals((prev) => prev.filter((f) => !ids.has(f.id)));
    setUndone(0);
    setSaved({ count: written, at: Date.now(), keeps, ...(undo ? { undo } : {}) });

    if (failed.length) {
      persist(
        addTurn(state, {
          role: "jarvis",
          text: `I saved what I could, but ${failed.length === 1 ? "one of those" : `${failed.length} of those`} would not write. Nothing was lost — try that one again.`,
          at: now(),
        }),
      );
    }
  }, [ticked, persist, state]);

  const dismissProposals = useCallback(() => setProposals([]), []);

  // --- chrome --------------------------------------------------------------

  const close = useCallback(() => {
    persist({ ...state, dismissed: true });
    onClose();
  }, [state, persist, onClose]);

  const jumpTo = useCallback(
    (topic: Topic) => {
      setRailOpen(false);
      const base = addTurn(state, { role: "owner", text: `Ask me about ${topic.label.toLowerCase()}.`, at: now() });
      persist(base);
      void ask(base, topic.id);
    },
    [state, ask, persist],
  );

  const lastChips = useMemo(() => {
    const last = state.turns[state.turns.length - 1];
    if (!last || last.role !== "jarvis" || !last.topic) return [];
    return TOPIC_BY_ID[last.topic]?.chips ?? [];
  }, [state.turns]);

  return (
    <div className="iv-scrim" ref={scrimRef} role="presentation" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <section className="iv-sheet" role="dialog" aria-modal="true" aria-labelledby="iv-title">
        {/* ----- head: who this is, how far in, and a way out --------------- */}
        <header className="iv-head">
          <div className="iv-ring" data-component="@magicui/animated-circular-progress-bar">
            <AnimatedCircularProgressBar
              value={pct}
              max={100}
              min={0}
              gaugePrimaryColor="#6ee7ff"
              gaugeSecondaryColor="rgba(255,255,255,0.09)"
              className="iv-gauge"
            />
          </div>

          <div className="iv-head-words">
            <h2 className="iv-title" id="iv-title" data-standout="the one line that says what this is for">
              {state.greeted ? "Tell me more about you" : "Let me get to know you"}
            </h2>
            <p className="iv-sub">
              {progressLine(state, names)} · nothing is saved until you tick it
            </p>
          </div>

          <button type="button" className="iv-x" onClick={close} aria-label="Close" title="Close">
            <Icon.Close width={20} height={20} aria-hidden />
          </button>
        </header>

        {/* ----- the Feature Rail: every area, named, with its state -------- */}
        <div className="iv-rail-wrap" data-rail="interview">
          <button
            type="button"
            className="iv-rail-toggle"
            onClick={() => setRailOpen((v) => !v)}
            aria-expanded={railOpen}
          >
            <Icon.Folder width={16} height={16} aria-hidden />
            <span>What I ask about</span>
            <span className="iv-rail-count">{rail.filter((r) => r.state === "answered").length}/{rail.length}</span>
            <Icon.Chevron width={16} height={16} aria-hidden className={railOpen ? "iv-chev iv-flip" : "iv-chev"} />
          </button>

          {railOpen && (
            <ul className="iv-rail">
              {rail.map((row) => {
                const topic = TOPIC_BY_ID[row.id];
                if (!topic) return null;
                return (
                  <li key={row.id}>
                    <button
                      type="button"
                      className="iv-rail-item"
                      data-state={row.state}
                      onClick={() => jumpTo(topic)}
                      disabled={thinking}
                    >
                      <span className="iv-rail-label">{topic.label}</span>
                      <span className="iv-rail-state">{STATE_WORD[row.state]}</span>
                      <span className="iv-rail-why">{topic.why}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* ----- the conversation ------------------------------------------- */}
        <div className="iv-thread" ref={threadRef}>
          {!state.turns.length && !thinking && (
            <p className="iv-empty">
              This is a conversation, not a form. I ask, you answer in your own words, and you can
              skip anything or stop whenever you like.
            </p>
          )}

          {state.turns.map((turn, i) => (
            <article key={`${turn.at}-${i}`} className="iv-turn" data-who={turn.role}>
              <p className="iv-said">{turn.text}</p>
            </article>
          ))}

          {thinking && (
            <article className="iv-turn" data-who="jarvis">
              <p className="iv-said iv-typing" aria-live="polite">
                <i aria-hidden /><i aria-hidden /><i aria-hidden />
                <span className="iv-sr">Thinking</span>
              </p>
            </article>
          )}

          {/* ----- proposals: what would be written, before it is ---------- */}
          {proposals.length > 0 && (
            <section className="iv-props" aria-label="Things to save">
              <h3 className="iv-props-head">
                <Icon.Check width={16} height={16} aria-hidden />
                Save {proposals.length === 1 ? "this" : "these"}?
                <span className="iv-props-note">Untick anything you would rather I did not keep.</span>
              </h3>

              <ul className="iv-prop-list">
                {proposals.map((f) => (
                  <li key={f.id} className="iv-prop" data-verdict={f.verdict}>
                    <label className="iv-prop-tick">
                      <input
                        type="checkbox"
                        checked={f.chosen}
                        onChange={(e) => patch(f.id, { chosen: e.target.checked })}
                      />
                      <span className="iv-box" aria-hidden><Icon.Check width={14} height={14} /></span>
                      <span className="iv-sr">Save {f.label}</span>
                    </label>

                    <div className="iv-prop-main">
                      <p className="iv-prop-label">
                        {f.label}
                        {f.verdict === "conflict" && <span className="iv-prop-flag">changes what you had</span>}
                        {f.verdict === "same" && <span className="iv-prop-flag">already on file</span>}
                      </p>
                      <input
                        className="iv-prop-value"
                        value={f.value}
                        onChange={(e) => patch(f.id, { value: e.target.value })}
                        aria-label={`${f.label} value`}
                        spellCheck={false}
                      />
                      {f.verdict === "conflict" && f.current && (
                        <p className="iv-prop-was">replaces <s>{f.current}</s></p>
                      )}
                      <p className="iv-prop-where">
                        <Icon.Folder width={13} height={13} aria-hidden />
                        {targetLabel(f.target)}
                        <span className="iv-prop-surface">{surfaceLabel(f.target)}</span>
                      </p>
                    </div>
                  </li>
                ))}
              </ul>

              <div className="iv-props-foot">
                <button type="button" className="iv-ghost" onClick={dismissProposals}>
                  Keep none of it
                </button>
                <button
                  type="button"
                  className="iv-save"
                  data-primary
                  onClick={saveTicked}
                  disabled={!ticked.length}
                >
                  {ticked.length
                    ? `Save ${ticked.length} to my record`
                    : "Nothing ticked"}
                </button>
              </div>
            </section>
          )}

          {/* The bar after a save. It is not a toast: it stays until the next
              save, because the moment somebody realises they ticked the wrong
              card is a few seconds after the toast would have gone. */}
          {saved && (
            <div className="iv-saved" aria-live="polite">
              <Icon.Check2 width={14} height={14} aria-hidden />
              <span className="iv-saved-text">
                {undone
                  ? `Put ${undone} ${undone === 1 ? "answer" : "answers"} back the way ${undone === 1 ? "it" : "they"} w${undone === 1 ? "as" : "ere"}.`
                  : `Saved ${saved.count} to your record, marked \u201c${viaLabel()}\u201d so you can see where it came from.`}
                {!undone && saved.keeps.length > 0 && (
                  <>
                    {" "}
                    <span className="iv-saved-keeps">Undo leaves {saved.keeps.join(" and ")} in place.</span>
                  </>
                )}
              </span>
              {saved.undo && !undone && (
                <button
                  type="button"
                  className="iv-undo"
                  onClick={() => {
                    const n = saved.undo?.() ?? 0;
                    setUndone(n);
                    setSaved((prev) => (prev ? { ...prev, undo: undefined } : prev));
                  }}
                >
                  Undo
                </button>
              )}
            </div>
          )}
        </div>

        {/* ----- answering -------------------------------------------------- */}
        <footer className="iv-foot">
          {lastChips.length > 0 && (
            <ul className="iv-chips" aria-label="Quick answers">
              {lastChips.map((chip) => (
                <li key={chip}>
                  <button type="button" className="iv-chip" onClick={() => send(chip)} disabled={thinking}>
                    {chip}
                  </button>
                </li>
              ))}
            </ul>
          )}

          <div className="iv-compose">
            <textarea
              ref={inputRef}
              className="iv-input"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  send(draft);
                }
              }}
              placeholder="Answer in your own words — or say skip"
              rows={2}
              aria-label="Your answer"
            />
            {/* Not `disabled`: a disabled button leaves the tab order, so the
                screen's primary action could not be reached by keyboard at
                all. It stays focusable, says it is unavailable, and a press
                with nothing typed puts the cursor where the words go. */}
            <button
              type="button"
              className="iv-send"
              data-primary={proposals.length ? undefined : true}
              aria-disabled={thinking || !draft.trim() ? true : undefined}
              onClick={() => (draft.trim() && !thinking ? send(draft) : inputRef.current?.focus())}
            >
              Send
            </button>
          </div>

          <div className="iv-outs">
            <button type="button" className="iv-ghost" onClick={() => send("skip")} disabled={thinking}>
              Skip this question
            </button>
            <button type="button" className="iv-ghost" onClick={close}>
              Finish for now
            </button>
          </div>
        </footer>
      </section>
    </div>
  );
}
