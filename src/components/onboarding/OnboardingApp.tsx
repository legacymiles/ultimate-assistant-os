"use client";

// ---------------------------------------------------------------------------
// Onboarding — the chat whose whole job is getting the owner's record right.
//
// The owner's ask (2026-12-11): "its just my jarvis harness chatbot but it is
// specified for saving information for the user … not just 1 time onboarding
// but a chat the user can go to whenever … and showing the user on this app
// where u will be saving information into the which profile, or folder it can
// be multiple and a combination of both."
//
// Three things that follow from that, and that this file is built around:
//
//   1  IT IS THE ONE HARNESS, not a new chat. Words go out through the single
//      door (`src/lib/jarvis-brain` → askBrain), so it gets the ladder for
//      free: Claude on the owner's PC when it is paired, the hub's own
//      interview route when it is not, and a free model under that. The lane
//      is registered in `src/lib/jarvis-chat/purposes.ts` like every other
//      page's. There is no second chat loop here and `npm run check:chats`
//      will fail the build if one appears.
//
//   2  THE DESTINATIONS ARE THE FEATURE. Every fact the conversation turns up
//      sits on a card naming the exact profile and folder it is heading into,
//      with a beam drawn from the words that produced it. A fact can go to
//      several places at once — that is `src/lib/onboarding/destinations.ts`,
//      which expands one card with three homes back into three ordinary
//      CapturedFacts at save time so the write path stays the single shared
//      one (`capture/live.ts`).
//
//   3  IT IS RETURNABLE. The transcript, which areas are covered and which
//      were declined all live in the interview store, so this opens where it
//      left off and never re-asks a settled topic.
//
// Nothing here writes on its own. The model proposes, the cards show, the
// owner ticks, and only then does `writeFacts` run.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatedBeam } from "../magicui/animated-beam";
import { AnimatedList } from "../magicui/animated-list";
import { MagicCard } from "../magicui/magic-card";
import { Icon } from "../icons";
import { askBrain, cloudBrain, planBrain, plainBrainError } from "@/lib/jarvis-brain";
import { adoptFacts } from "@/lib/onboarding/adopt";
import { judgeAll } from "@/lib/capture/verdict";
import { liveNames, liveState, knownContext, knownOwnerName, writeFacts } from "@/lib/capture/live";
import {
  CORRECTION_LINE,
  CORRECTION_NOTE,
  checkSecret,
  greeting,
  isCorrection,
  line as mkLine,
  parseReply,
  type ChatLine,
} from "@/lib/onboarding/chat";
import {
  factsToWrite,
  isLive,
  placementLine,
  placementsFor,
  mergePlacements,
  saveCount,
  toggleHome,
  type Placement,
} from "@/lib/onboarding/destinations";
import { interviewMessages, interviewSystem, offlineSay } from "@/lib/interview/prompt";
import { addTurn, loadInterview, promptTurns, saveInterview, hasAnswered } from "@/lib/interview/store";
import { markAsked, markSettled, nextTopic, openTopics, progressLine } from "@/lib/interview/coverage";
import { isNotApplicable, isSkip, isStop, type InterviewState } from "@/lib/interview/types";
import { useDictation } from "@/lib/new-jarvis/useDictation";
import { purposeById } from "@/lib/jarvis-chat/purposes";
import type { CapturedFact } from "@/lib/capture/types";
import "./onboarding.css";

const PURPOSE = purposeById("onboarding");

/** What the page can do, said out loud. The house standard's Feature Rail. */
const RAIL: { icon: React.ReactNode; label: string; line: string }[] = [
  { icon: <Icon.Bot width={20} height={20} />, label: "Tell me anything", line: "Your work, family, businesses, cars" },
  { icon: <Icon.Folder width={20} height={20} />, label: "See where it lands", line: "Every profile and folder, before saving" },
  { icon: <Icon.Edit width={20} height={20} />, label: "Fix what's wrong", line: "Replaces an entry instead of adding one" },
  { icon: <Icon.Refresh width={20} height={20} />, label: "Undo a save", line: "Puts those exact fields back" },
  { icon: <Icon.Lock width={20} height={20} />, label: "Secrets refused", line: "Passwords never enter your record" },
];

export interface OnboardingAppProps {
  /** Rendered inside another screen: drops the page chrome, keeps the app. */
  embedded?: boolean;
}

export function OnboardingApp({ embedded = false }: OnboardingAppProps) {
  const [state, setState] = useState<InterviewState | null>(null);
  const [lines, setLines] = useState<ChatLine[]>([]);
  const [placements, setPlacements] = useState<Placement[]>([]);
  const [factsById, setFactsById] = useState<Map<string, CapturedFact>>(new Map());
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [saved, setSaved] = useState<{ homes: number; undo?: () => number; keeps: string[] } | null>(null);
  const [undone, setUndone] = useState(0);

  const stage = useRef<HTMLDivElement>(null);
  const anchor = useRef<HTMLDivElement>(null);
  const cardRefs = useRef(new Map<string, HTMLElement>());
  const scroller = useRef<HTMLDivElement>(null);
  const boxRef = useRef<HTMLTextAreaElement>(null);

  const dictation = useDictation(
    () => text,
    (t) => setText(t),
  );

  // --- open where we left off ----------------------------------------------
  useEffect(() => {
    const s = loadInterview();
    setState(s);
    const names = liveNames();
    const next = nextTopic(s, names);
    setLines([
      mkLine("jarvis", greeting({ name: knownOwnerName(), answered: hasAnswered(s), next: next?.label }), {
        ...(next ? { topic: next.id } : {}),
        ...(next?.chips?.length ? { chips: next.chips } : {}),
      }),
    ]);
  }, []);

  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: "smooth" });
  }, [lines.length, busy]);

  const names = useMemo(() => (state ? liveNames() : null), [state]);
  const coverage = useMemo(() => (state && names ? progressLine(state, names) : ""), [state, names]);

  const add = useCallback((l: ChatLine) => setLines((prev) => [...prev, l]), []);

  // --- the one door ---------------------------------------------------------
  const ask = useCallback(
    async (said: string, correcting: boolean, s: InterviewState) => {
      const nm = liveNames();
      const open = openTopics(s, nm);
      const pending = nextTopic(s, nm);
      const ctx = {
        open,
        ...(pending ? { pending } : {}),
        known: knownContext(),
        ...(knownOwnerName() ? { ownerName: knownOwnerName()! } : {}),
        firstRun: !hasAnswered(s),
      };
      const system = [
        interviewSystem(ctx),
        PURPOSE.specialty ? `THIS CHAT: ${PURPOSE.title} — ${PURPOSE.specialty}.` : "",
        correcting ? CORRECTION_NOTE : "",
        'Reply as JSON only: {"say": "...", "topic": "...", "chips": ["..."], "facts": [...]}.',
      ]
        .filter(Boolean)
        .join("\n\n");

      const turns = promptTurns(addTurn(s, { role: "owner", text: said, at: new Date().toISOString() }));
      const messages = interviewMessages(turns);

      const answer = await askBrain({
        model: "",
        planReachable: false,
        onNote: setNote,
        plan: planBrain({ system, messages, raw: true }),
        cloud: cloudBrain({
          url: "/api/jarvis/interview",
          body: {
            turns,
            open: open.map((t) => t.id),
            ...(pending ? { pending: pending.id } : {}),
            known: ctx.known,
            ...(ctx.ownerName ? { ownerName: ctx.ownerName } : {}),
            firstRun: ctx.firstRun,
          },
          messages,
          // The route answers in the interview shape; hand it on as text so
          // the plan rung and this rung come back the same way.
          read: (data) => ({ text: JSON.stringify((data as { reply?: unknown }).reply ?? data) }),
        }),
      });

      const parsed = parseReply(String(answer.text ?? ""));
      const raw = parsed.raw as { facts?: unknown } | undefined;
      // adoptFacts is the trust boundary, and it has to read BOTH shapes: the
      // hub route hands back facts it has already coerced, the PC rung hands
      // back the model's own JSON. Running the raw coercer on an already
      // coerced fact silently drops it, which is what emptied this panel.
      const facts = adoptFacts(raw?.facts);
      return { ...parsed, facts };
    },
    [],
  );

  const send = useCallback(
    async (raw?: string) => {
      const said = (raw ?? text).trim();
      if (!said || busy || !state) return;
      dictation.stop();
      setText("");
      setNote("");
      add(mkLine("you", said));

      // 1. A credential never reaches a model or the record, and the owner is
      //    told so rather than left to assume.
      const secret = checkSecret(said);
      if (secret.found) add(mkLine("jarvis", secret.line, { notice: "secret" }));

      // 2. Skip / stop / not-applicable are read before any model sees them,
      //    so a declined area is settled locally and never re-asked.
      const pending = names ? nextTopic(state, names) : null;
      const at = new Date().toISOString();
      if (pending && (isSkip(said) || isNotApplicable(said))) {
        const how = isNotApplicable(said) ? "na" : "skipped";
        const next = markSettled(state, pending.id, how, at);
        setState(next);
        saveInterview(addTurn(next, { role: "owner", text: said, at }));
        const after = names ? nextTopic(next, names) : null;
        add(
          mkLine(
            "jarvis",
            after
              ? `Noted — leaving ${pending.label.toLowerCase()} alone. ${after.questions[0]}`
              : `Noted — leaving ${pending.label.toLowerCase()} alone. That's everything I had to ask. Tell me anything else whenever.`,
            { ...(after ? { topic: after.id } : {}), ...(after?.chips?.length ? { chips: after.chips } : {}) },
          ),
        );
        return;
      }
      if (isStop(said)) {
        saveInterview(addTurn(state, { role: "owner", text: said, at }));
        add(mkLine("jarvis", "Stopping there. Everything you ticked is saved, and this picks up here next time."));
        return;
      }

      const correcting = isCorrection(said);
      if (correcting) add(mkLine("jarvis", CORRECTION_LINE, { notice: "correction" }));

      setBusy(true);
      try {
        const reply = await ask(secret.safe, correcting, state);
        const next = addTurn(
          pending ? markAsked(state, pending.id, at) : state,
          { role: "owner", text: secret.safe, at },
        );
        const withSay = reply.say
          ? addTurn(next, { role: "jarvis", text: reply.say, at: new Date().toISOString(), ...(reply.topic ? { topic: reply.topic } : {}) })
          : next;
        setState(withSay);
        saveInterview(withSay);

        if (reply.say) {
          add(
            mkLine("jarvis", reply.say, {
              ...(reply.topic ? { topic: reply.topic } : {}),
              ...(reply.chips?.length ? { chips: reply.chips } : {}),
            }),
          );
        }

        if (reply.facts.length) {
          const judged = judgeAll(reply.facts, liveState(), 0);
          if (judged.facts.length) {
            setFactsById((prev) => {
              const m = new Map(prev);
              for (const f of judged.facts) m.set(f.id, f);
              return m;
            });
            // Merged by MEANING, not by factId. The model re-reads the whole
            // conversation each turn and re-proposes earlier facts in new
            // words, with a fresh id every time, so an id check never sees the
            // repeat and the panel offers to save the same cat twice.
            setPlacements((prev) => mergePlacements(prev, placementsFor(judged.facts, liveNames())));
          }
        }
      } catch (e) {
        // Never a dead end: the topic table's own question is better than an
        // apology, and the owner can keep going.
        const nm = liveNames();
        const fallback = offlineSay({
          open: openTopics(state, nm),
          known: knownContext(),
          firstRun: !hasAnswered(state),
        });
        add(
          mkLine("jarvis", `${plainBrainError(e)} Carrying on from memory — ${fallback.say}`, {
            ...(fallback.topic ? { topic: fallback.topic } : {}),
            ...(fallback.chips?.length ? { chips: fallback.chips } : {}),
          }),
        );
      } finally {
        setBusy(false);
      }
    },
    [add, ask, busy, dictation, names, state, text],
  );

  // --- saving ---------------------------------------------------------------
  const counts = saveCount(placements);

  const save = useCallback(() => {
    const facts = factsToWrite(placements.filter(isLive), factsById);
    if (!facts.length) return;
    const where = `Onboarding, ${new Date().toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}`;
    // "you", not "ai": these are the owner's own words, shown on a card
    // naming every destination, and ticked. Writing them as a guess would
    // send them back round the confirm queue and stop AutoFill using them.
    const { written, failed, undo, keeps } = writeFacts(facts, where, "you");
    setSaved({ homes: written, ...(undo ? { undo } : {}), keeps });
    setUndone(0);
    setPlacements([]);
    setFactsById(new Map());
    add(
      mkLine(
        "jarvis",
        failed.length
          ? `Saved ${written}. ${failed.join(" and ")} did not take it — nothing else was lost.`
          : `Saved. ${written} ${written === 1 ? "entry" : "entries"} written, with today's date and this conversation as the source.`,
        { notice: "saved" },
      ),
    );
  }, [add, factsById, placements]);

  const undoSave = useCallback(() => {
    if (!saved?.undo) return;
    const back = saved.undo();
    setUndone(back);
    setSaved((s) => (s ? { ...s, undo: undefined } : s));
    add(mkLine("jarvis", `Put ${back} ${back === 1 ? "entry" : "entries"} back the way they were.`, { notice: "undone" }));
  }, [add, saved]);

  const live = placements.filter(isLive);
  const primaryIsSave = live.length > 0;

  return (
    <div className={`ob${embedded ? " ob--embed" : ""}`} data-app="onboarding">
      <div className="ob-grain" aria-hidden="true" />

      {!embedded && (
        <header className="ob-head">
          <p className="ob-eyebrow">Your record</p>
          <h1 className="ob-title" data-standout>
            Tell me about you
          </h1>
          <p className="ob-sub">
            {PURPOSE.tagline} Come back whenever — it picks up where you left off.
            {coverage ? <span className="ob-cov"> {coverage}</span> : null}
          </p>
        </header>
      )}

      <nav className="ob-rail" data-rail="onboarding" aria-label="What this page does">
        {RAIL.map((r) => (
          <div className="ob-rail__item" key={r.label}>
            <span className="ob-rail__icon" aria-hidden="true">
              {r.icon}
            </span>
            <span className="ob-rail__text">
              <span className="ob-rail__label">{r.label}</span>
              <span className="ob-rail__line">{r.line}</span>
            </span>
          </div>
        ))}
      </nav>

      <div className="ob-stage" ref={stage}>
        <section className="ob-chat" aria-label="Conversation">
          <div className="ob-scroll" ref={scroller}>
            {lines.map((l) => (
              <div key={l.id} className={`ob-line ob-line--${l.role}${l.notice ? ` ob-line--${l.notice}` : ""}`}>
                <p className="ob-bubble">{l.text}</p>
                {l.chips?.length ? (
                  <div className="ob-chips">
                    {l.chips.map((c) => (
                      <button key={c} type="button" className="ob-chip" onClick={() => void send(c)} disabled={busy}>
                        {c}
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>
            ))}
            {busy && <p className="ob-thinking">Thinking…</p>}
            {note && <p className="ob-note">{note}</p>}
            <div ref={anchor} className="ob-anchor" aria-hidden="true" />
          </div>

          <div className="ob-composer">
            <textarea
              ref={boxRef}
              className="ob-box"
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void send();
                }
              }}
              placeholder={PURPOSE.placeholder}
              aria-label="Tell Jarvis about yourself"
              rows={2}
            />
            <div className="ob-composer__row">
              {dictation.supported && (
                <button
                  type="button"
                  className={`ob-mic${dictation.on ? " on" : ""}`}
                  onClick={dictation.toggle}
                  aria-label={dictation.on ? "Stop talking and keep the words" : "Talk instead of typing"}
                  title={dictation.on ? "Stop talking and keep the words" : "Talk instead of typing"}
                >
                  <Icon.Mic width={20} height={20} />
                  <span>{dictation.on ? "Listening" : "Talk"}</span>
                </button>
              )}
              <button
                type="button"
                className="ob-send"
                onClick={() => void send()}
                disabled={busy || !text.trim()}
                {...(primaryIsSave ? {} : { "data-primary": true })}
              >
                <Icon.Send width={20} height={20} />
                <span>Send</span>
              </button>
            </div>
            {dictation.error && <p className="ob-err">{dictation.error}</p>}
          </div>
        </section>

        <section className="ob-dest" aria-label="Where this is going">
          <h2 className="ob-dest__title">Where this is going</h2>
          {live.length === 0 && placements.length === 0 ? (
            // The empty state carries the page's real component, because the
            // beam layer below renders nothing until there is something to
            // save — and a first-run screen is exactly when this panel has to
            // explain itself rather than look broken.
            <MagicCard
              data-component="@magicui/magic-card"
              className="ob-empty"
              mode="orb"
              surface="transparent"
              restingBorder="transparent"
              gradientFrom="hsl(190 90% 62%)"
              gradientTo="hsl(258 85% 62%)"
              glowFrom="hsl(190 90% 62%)"
              glowTo="hsl(258 85% 62%)"
              glowSize={320}
              glowBlur={70}
              glowOpacity={0.45}
            >
              <p className="ob-empty__lead">Nothing waiting to be saved.</p>
              <p className="ob-empty__line">
                As you answer, each piece of information appears here with the exact profile and folder it would be
                written to. One answer can land in several places, and you choose which. Nothing is written until you
                press Save.
              </p>
            </MagicCard>
          ) : (
            <AnimatedList className="ob-cards" data-component="@magicui/animated-list" delay={450}>
              {placements.map((p) => (
                <article
                  key={p.cardId}
                  className={`ob-card${isLive(p) ? "" : " off"}`}
                  ref={(el) => {
                    if (el) cardRefs.current.set(p.factId, el);
                    else cardRefs.current.delete(p.factId);
                  }}
                >
                  <header className="ob-card__head">
                    <span className="ob-card__label">{p.label}</span>
                    <span className="ob-card__value">{p.value}</span>
                  </header>
                  {p.current ? (
                    <p className="ob-card__was">
                      replaces <s>{p.current}</s>
                    </p>
                  ) : null}
                  <p className="ob-card__quote">“{p.quote}”</p>
                  <ul className="ob-homes">
                    {p.homes.map((h) => (
                      <li key={h.id}>
                        <button
                          type="button"
                          className={`ob-home${h.on ? " on" : ""}`}
                          onClick={() => setPlacements((prev) => prev.map((x) => (x.cardId === p.cardId ? toggleHome(x, h.id) : x)))}
                          aria-pressed={h.on}
                        >
                          <span className="ob-home__tick" aria-hidden="true">
                            {h.on ? <Icon.Check width={16} height={16} /> : null}
                          </span>
                          <span className="ob-home__text">
                            <span className="ob-home__label">{h.label}</span>
                            <span className="ob-home__why">{h.why}</span>
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                  <p className="ob-card__sum">{placementLine(p)}</p>
                </article>
              ))}
            </AnimatedList>
          )}

          {primaryIsSave && (
            <div className="ob-save">
              <button type="button" className="ob-save__btn" onClick={save} data-primary>
                Save {counts.facts} {counts.facts === 1 ? "answer" : "answers"} to {counts.homes}{" "}
                {counts.homes === 1 ? "place" : "places"}
              </button>
              <p className="ob-save__line">Written with today's date and this conversation as the source.</p>
            </div>
          )}
        </section>

        {/* The beam: from the words you just said to each destination. */}
        <div className="ob-beams" data-component="@magicui/animated-beam" aria-hidden="true">
          {live.map((p, i) => (
            <AnimatedBeam
              key={p.cardId}
              containerRef={stage}
              fromRef={anchor}
              toRef={{ current: cardRefs.current.get(p.factId) ?? null }}
              curvature={-60 - i * 18}
              duration={4.5}
              delay={i * 0.25}
              pathColor="rgba(255,255,255,0.10)"
              pathWidth={2}
              pathOpacity={1}
              gradientStartColor="#47e8ff"
              gradientStopColor="#7c5cff"
            />
          ))}
        </div>
      </div>

      {saved && (
        <div className="ob-saved" role="status">
          <span className="ob-saved__text">
            {undone > 0
              ? `Put ${undone} ${undone === 1 ? "entry" : "entries"} back.`
              : `Saved ${saved.homes} ${saved.homes === 1 ? "entry" : "entries"}.`}
          </span>
          {saved.keeps.length > 0 && (
            <span className="ob-saved__keeps">Undo leaves {saved.keeps.join(", ")} in place.</span>
          )}
          {saved.undo && (
            <button type="button" className="ob-undo" onClick={undoSave}>
              Undo
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export default OnboardingApp;
