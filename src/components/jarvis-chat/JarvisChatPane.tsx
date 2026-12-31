"use client";

// ---------------------------------------------------------------------------
// The one chat pane, mounted in any studio.
//
// The owner's rule (2026-12-04): "there should be 1 unified chat harness that
// does everything but all pages can have a different purpose." This is the
// pane half of that. The agent half is already singular and must stay that
// way: the tools run on the owner's PC through a bridge only the tab can hold
// open, so there is exactly ONE agent per tab and every other surface borrows
// it (src/lib/new-jarvis/liveChat.ts). A second loop here would mean a second
// set of gates and two agents racing for the same desk.
//
// So a pane is: words out through askJarvis carrying its purpose, steps and
// gates back through liveChat, and a lane that changes what the agent reaches
// for first — never what it is able to do. Ask the video chat to push to
// GitHub and it will; it just stops and asks first, because that is not what
// the owner came to this page to do.
//
// Where no agent is mounted (a studio opened as its own page, not inside
// Jarvis), the turn runs right here with the web, the page's own tools and
// In Queue for PC work (src/lib/jarvis-chat/alone.ts). A PC that is off is never
// a dead end: checklist rule A.
//
// Look: First Light, and only First Light (owner, 2026-12-29: "it needs to have
// 1 look"). It is drawn in chat-shell/first-light.css and no host re-skins it.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChatComposer, type ChatAttachment } from "@/components/chat-shell/ChatComposer";
import { AnimatedList } from "../magicui/animated-list";
import { AnimatedShinyText } from "../magicui/animated-shiny-text";
import { Markdown } from "../jarvis/Markdown";
import { njChat } from "@/lib/fonts";
import { askJarvis } from "@/lib/new-jarvis/askEvent";
import { mine, subscribe, type LiveChat } from "@/lib/new-jarvis/liveChat";
import { reportCaught } from "@/lib/site-errors/client";
import { runAlone, type PageHands } from "@/lib/jarvis-chat/alone";
import { prepare } from "@/lib/app-builder/media";
import { laneChips, purposeById, type PurposeId } from "@/lib/jarvis-chat/purposes";
import { historyOf, transcript, type AloneTurn, type Turn, type TurnCard, type TurnStep } from "@/lib/jarvis-chat/transcript";
import { useChatModel } from "@/lib/new-jarvis/useChatModel";
import { useWake } from "@/lib/jarvis-chat/useWake";
import { wakeLine } from "@/lib/jarvis-chat/wake";
import type { Block } from "@/lib/new-jarvis/types";
import "../chat-shell/first-light.css";

/** A picture as a data URL, or "" when the browser could not read it. */
function asDataUrl(file: File): Promise<string> {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : "");
    reader.onerror = () => resolve("");
    reader.readAsDataURL(file);
  });
}

/** What a page hands back when it did the job itself. */
export interface JobAnswer {
  text: string;
  note?: string;
  steps?: TurnStep[];
  card?: TurnCard;
}

export interface JobTurn {
  text: string;
  files: File[];
  /** The conversation so far, so "rate that one 8" knows which one. */
  history: { role: "user" | "assistant"; content: string }[];
  /** The router pick. */
  model: string;
  signal: AbortSignal;
}

export interface JarvisChatPaneProps {
  /** Which lane this page is. See src/lib/jarvis-chat/purposes.ts. */
  purpose: PurposeId;
  /**
   * Where a job goes when there is no agent on this page: an In Queue folder,
   * e.g. "app:website-studio". The studio knows its own folder; this pane
   * should not have to guess it.
   */
  queueFolder?: string;
  /**
   * Words another part of the page put in the box, for the owner to read and
   * send — never sent for them.
   *
   * This is how a screen hands a job to the chat without becoming a second
   * chat: the client folder's "have Jarvis do these clicks" writes the request
   * here, and the one harness still sends it, still gates it, and still falls
   * back to In Queue with the PC off. `at` is what makes the same text twice
   * land twice.
   */
  ask?: { text: string; at: number };
  /**
   * This page's own tools. With them the turn always runs here, on the page
   * that owns the data, whether or not an agent is mounted: the Jarvis tab
   * cannot write a row into a database only this page holds.
   */
  hands?: PageHands;
  /**
   * The thing on the page this chat is talking about (the iPhone note that is
   * open). Its words go with every message and it is named above the box, with
   * a button to stop sending it. The person's own bubble shows only what they typed.
   */
  about?: { title: string; text: string; onClear: () => void };
  /** Puts a Hide button in the header, for a host that opens and closes the chat. */
  onHide?: () => void;
  /**
   * Told about every turn this pane sends, after the harness has it. Lets the
   * page MIRROR what was sent (3D Assets puts an attached photo on its table at
   * once) without becoming a second chat: it cannot change, stop or answer the
   * turn — the harness still sends, gates and falls back exactly as before.
   */
  onSent?: (turn: { text: string; files: File[] }) => void;
  /**
   * The page's own job for a turn, when there is no agent to borrow. Returns
   * the sentence to show once the page has really started it, or null to let
   * the pane answer or file the turn as usual. Throws with plain words when it
   * should have started and couldn't. 3D Assets starts a build this way, so a
   * photo or a described machine is never parked in In Queue.
   */
  onJob?: (turn: JobTurn) => Promise<string | JobAnswer | null>;
  /**
   * The page's quick reader, run before ANY brain - the borrowed agent
   * included. For the asks a page can answer exactly without a model: Forms
   * reads "my birthday is ..." and "rename X to Y" here and puts the card up
   * itself (owner, 2026-12-27: "i cant even add my birthday to my chat"). A
   * string is the answer and ends the turn; null sends the turn on exactly as
   * before. Never for a turn with pictures - those always go to the agent.
   */
  read?: (text: string) => string | null;
  /**
   * Drawn at the end of the conversation, above the composer — for whatever
   * this chat is waiting on the person to answer (owner, 2026-12-28: *"just
   * change how the chat looks"*). A card put here is read in the same glance
   * as the reply that proposed it, instead of over the middle of the page.
   */
  below?: React.ReactNode;
  /**
   * Handed the composer, so what is drawn in `below` can put the cursor in it.
   *
   * Owner, 2026-12-28, looking at the card in the chat: *"i dont see the chat
   * at the bottom of the keep it? how will users respond and say what they
   * want to change i keep saying that"*. A card with only Keep it and Not that
   * is a two-answer question; talking back is the third answer, and it needs
   * something that puts him in the box rather than leaving him to find it.
   */
  composerRef?: React.MutableRefObject<HTMLTextAreaElement | null>;
  /**
   * Keep the message box on screen while the chat is.
   *
   * Owner, 2026-12-29: *"add the chat bar so i can respond back it should be a
   * back and forth converstion"*. In a long page the thread grows and the box
   * walks off the bottom, so the answer to a card has nowhere to be typed.
   * Sticky keeps the bar where he is looking WITHOUT capping the pane's height
   * or changing the page he already approved.
   */
  stickyComposer?: boolean;
  className?: string;
}

const STARTED = "That didn't go through.";

export function JarvisChatPane({
  purpose: id,
  queueFolder = "app:jarvis",
  ask,
  onHide,
  onSent,
  onJob,
  hands,
  about,
  read,
  below,
  composerRef,
  stickyComposer = false,
  className = "",
}: JarvisChatPaneProps) {
  const purpose = purposeById(id);
  const wake = useWake();
  // The model pick, and it is the SAME one the Chat tab and every harness
  // surface uses (nj.chat-model:v1): one list, one pick, everywhere.
  const { model, setModel } = useChatModel();
  const [chat, setChat] = useState<LiveChat | null>(null);
  const [text, setText] = useState("");
  // Pictures for the next turn. The agent takes them as a drop.
  const [files, setFiles] = useState<File[]>([]);
  // Turns answered here, with no agent to borrow. A LIST, because this is a
  // conversation; transcript.ts folds it together with the agent's own blocks.
  const [alone, setAlone] = useState<AloneTurn[]>([]);
  const [thinking, setThinking] = useState(false);
  const stopRef = useRef<AbortController | null>(null);
  // What a failed turn needs to run again: its words and its pictures.
  const retryRef = useRef(new Map<number, { text: string; files: File[] }>());
  // The words this pane sent, so it can claim its own blocks out of the one
  // shared stack (liveChat.mine explains why text+time and not an id).
  const sentRef = useRef<{ text: string; at: number }[]>([]);
  const [sentN, setSentN] = useState(0);
  // What was really sent, to what the person typed, so `about` never fills their bubble.
  const typedRef = useRef(new Map<string, string>());
  const ownBox = useRef<HTMLTextAreaElement | null>(null);
  // The caller's ref when it passed one, so `below` can focus the same box.
  const boxRef = composerRef ?? ownBox;

  useEffect(() => subscribe(setChat), []);
  useEffect(() => () => stopRef.current?.abort(), []);

  // Filled, not sent: the owner reads what the page asked for before it runs.
  useEffect(() => {
    if (ask?.text) setText(ask.text);
  }, [ask]);

  // The owner's rule is that you SEE the picture you attached, so each file
  // gets an object URL for as long as it is waiting to be sent.
  const [previews, setPreviews] = useState<ChatAttachment[]>([]);
  useEffect(() => {
    const made = files.map((f) => ({
      src: URL.createObjectURL(f),
      name: f.name,
      kind: f.type.startsWith("video/") ? ("video" as const) : f.type.startsWith("image/") ? ("image" as const) : ("file" as const),
    }));
    setPreviews(made);
    return () => {
      for (const p of made) URL.revokeObjectURL(p.src);
    };
  }, [files]);

  const blocks = useMemo(
    () => mine(chat?.blocks ?? [], sentRef.current),
    // sentN is the dependency that matters: sentRef is a box, and mutating a
    // box does not re-render anything.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [chat, sentN],
  );
  const latest: Block | undefined = blocks[blocks.length - 1];
  /** The conversation, oldest first: this pane's turns, however they were answered. */
  const turns = useMemo(
    () => transcript(blocks, alone).map((t) => ({ ...t, you: typedRef.current.get(t.you) ?? t.you })),
    [blocks, alone],
  );
  const logRef = useRef<HTMLDivElement | null>(null);
  const running = blocks.find((b) => b.status === "running" || b.status === "waiting");
  const busy = Boolean(running) || thinking;
  const borrowed = chat !== null && !hands;

  const send = useCallback(
    async (again?: { text: string; files: File[] }) => {
      const t = (again?.text ?? text).trim();
      const mineFiles = again?.files ?? files;
      if ((!t && !mineFiles.length) || busy) return;
      const words = t || "Look at this and tell me what you can do with it.";
      const full = about ? `${words}\n\nThis is about "${about.title}":\n${about.text}` : words;
      const history = historyOf(turns);
      setText("");
      setFiles([]);
      onSent?.({ text: words, files: [...mineFiles] });

      if (read && !mineFiles.length) {
        const said = read(words);
        if (said) {
          setAlone((list) => [...list, { you: words, at: Date.now(), text: said }]);
          return;
        }
      }

      if (borrowed) {
        if (full !== words) typedRef.current.set(full, words);
        sentRef.current.push({ text: full, at: Date.now() });
        setSentN((n) => n + 1);
        askJarvis({ text: full, files: mineFiles, send: true, mode: purpose.mode, purpose: purpose.id });
        return;
      }

      // Answered here. The words go up FIRST, with no answer on them: waiting
      // for the reply to show both is how a pane looks dead.
      const at = Date.now();
      const patch = (p: Partial<AloneTurn>) => setAlone((list) => list.map((a) => (a.at === at ? { ...a, ...p } : a)));
      const stop = new AbortController();
      stopRef.current = stop;
      setThinking(true);
      setAlone((list) => [...list, { you: words, at, text: "" }]);
      try {
        const pics = (await Promise.all(mineFiles.filter((f) => f.type.startsWith("image/")).map(asDataUrl))).filter(Boolean);
        if (pics.length) patch({ pics });
        if (onJob) {
          const said = await onJob({ text: words, files: [...mineFiles], history, model, signal: stop.signal });
          if (said) {
            patch(typeof said === "string" ? { text: said } : said);
            return;
          }
        }
        // A clip is watched as stills, in order, read in this tab. Nothing raw goes up.
        const stills: string[] = [];
        const clips: string[] = [];
        for (const clip of mineFiles.filter((f) => f.type.startsWith("video/")).slice(0, 2)) {
          const made = await prepare(clip);
          const every = Math.max(1, Math.ceil(made.frames.length / 6));
          const some = made.frames.filter((_, i) => i % every === 0);
          stills.push(...some);
          clips.push(`${some.length} stills in order from the clip "${clip.name}". You can see it but not hear it.`);
        }
        if (stills.length && !pics.length) patch({ pics: stills.slice(0, 1) });
        const out = await runAlone({
          purpose,
          text: clips.length ? `${full}\n\n(Attached: ${clips.join(" ")})` : full,
          images: [...pics, ...stills],
          hands,
          history,
          model,
          planReachable: wake.plan,
          queueFolder,
          signal: stop.signal,
          onSteps: (steps) => patch({ steps }),
          onNote: (note) => patch({ note }),
        });
        patch(out);
      } catch (e) {
        if (stop.signal.aborted) {
          patch({ text: "Stopped." });
          return;
        }
        reportCaught(e, `jarvis-chat/${purpose.id}`);
        // The words and the pictures wait on the turn itself, behind Try again.
        retryRef.current.set(at, { text: words, files: mineFiles });
        patch({ error: e instanceof Error && e.message ? e.message : STARTED });
      } finally {
        if (stopRef.current === stop) stopRef.current = null;
        setThinking(false);
      }
    },
    [about, borrowed, busy, files, hands, model, onJob, onSent, purpose, queueFolder, read, text, turns, wake.plan],
  );

  const retry = (turn: Turn) => {
    const kept = retryRef.current.get(turn.at) ?? { text: turn.you, files: [] };
    setAlone((list) => list.filter((a) => a.at !== turn.at));
    void send(kept);
  };

  const undo = async (turn: Turn) => {
    if (!turn.card?.undo) return;
    const patch = (p: Partial<AloneTurn>) => setAlone((list) => list.map((a) => (a.at === turn.at ? { ...a, ...p } : a)));
    try {
      const said = await turn.card.undo();
      patch({ card: undefined, text: said });
    } catch (e) {
      reportCaught(e, `jarvis-chat/${purpose.id}/undo`);
      patch({ note: e instanceof Error ? e.message : "That couldn't be undone. Try again." });
    }
  };

  const newChat = () => {
    stopRef.current?.abort();
    sentRef.current = [];
    setSentN((n) => n + 1);
    setAlone([]);
    setText("");
    setFiles([]);
    boxRef.current?.focus();
  };

  // Follow the conversation down inside the pane only. scrollIntoView moved the
  // whole page under a chat that sits halfway down one.
  const last = turns[turns.length - 1];
  useEffect(() => {
    const el = logRef.current;
    if (el && turns.length) el.scrollTop = el.scrollHeight;
  }, [turns.length, last?.answer, last?.steps?.length, last?.error]);

  const asleep = wakeLine(wake);

  return (
    <section
      className={`jv-pane ${njChat.variable} ${className}`}
      data-purpose={purpose.id}
      data-skin="chat"
      data-sticky={stickyComposer || undefined}
      aria-label={`Jarvis, ${purpose.title}`}
    >
      <header className="jv-head">
        <div>
          <h2>Jarvis</h2>
          <p>
            {purpose.title}
            {wake.probed ? null : (
              <>
                {" · "}
                <AnimatedShinyText shimmerWidth={60}>waking…</AnimatedShinyText>
              </>
            )}
          </p>
        </div>
        {turns.length > 0 && (
          <button type="button" className="jv-btn" onClick={newChat}>
            New chat
          </button>
        )}
        {onHide && (
          <button type="button" className="jv-btn" onClick={onHide}>
            Hide
          </button>
        )}
      </header>

      <div className="jv-log" ref={logRef} data-chat-log tabIndex={0} role="log" aria-label="Conversation">
        {asleep && (
          <div className="jv-err" style={{ marginBottom: 18 }}>
            <p>{asleep}</p>
            <button type="button" className="jv-btn" onClick={wake.refresh}>
              Check again
            </button>
          </div>
        )}

        {!turns.length && (
          <div className="jv-hi">
            <h3>{purpose.tagline}</h3>
            {/* Pressing one writes it in the box and leaves the cursor there. It
                never sends for you. */}
            <ul className="jv-try">
              {laneChips(purpose)
                .slice(0, 4)
                .map((chip) => chip.charAt(0).toUpperCase() + chip.slice(1))
                .map((chip) => (
                  <li key={chip}>
                    <button
                      type="button"
                      className="jv-btn"
                      onClick={() => {
                        setText(chip);
                        boxRef.current?.focus();
                      }}
                    >
                      {chip}
                    </button>
                  </li>
                ))}
            </ul>
          </div>
        )}

        {turns.map((turn) => (
          <article key={turn.id} className="jv-turn">
            {(turn.you || turn.pics?.length) && (
              <div className="jv-me" data-long={turn.you.length > 220 || /https?:/i.test(turn.you) || undefined}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {turn.pics?.[0] && <img src={turn.pics[0]} alt="The picture you sent" />}
                <p>{turn.you}</p>
              </div>
            )}
            <Did turn={turn} />
            {turn.note && <p className="jv-note">{turn.note}</p>}
            {turn.answer && (
              <div className="jv-ans">
                <Markdown text={turn.answer} />
              </div>
            )}
            {turn.card && (
              <div className="jv-card">
                <header>
                  <span>{turn.card.title}</span>
                  {turn.card.undo && (
                    <button type="button" className="jv-btn" onClick={() => void undo(turn)}>
                      Undo
                    </button>
                  )}
                </header>
                {turn.card.rows.map((r, n) => (
                  <div key={`${r.name}-${n}`} className="jv-item" data-best={r.best || undefined}>
                    <span>
                      <b>{r.name}</b>
                      {r.detail && <small>{r.detail}</small>}
                    </span>
                    {r.figure && (
                      <strong>
                        {r.figure}
                        {r.figureNote && <small>{r.figureNote}</small>}
                      </strong>
                    )}
                  </div>
                ))}
              </div>
            )}
            {turn.error && (
              <div className="jv-err" role="alert">
                <p>{turn.error}</p>
                <div className="jv-row">
                  {/signed? ?(in|out)|sign in/i.test(turn.error) && (
                    <a className="jv-btn jv-go" href={`/login?next=${encodeURIComponent(typeof window === "undefined" ? "/" : window.location.pathname)}`}>
                      Sign in
                    </a>
                  )}
                  <button type="button" className="jv-btn" onClick={() => retry(turn)}>
                    Try again
                  </button>
                </div>
              </div>
            )}
            {turn.status === "running" && !turn.answer && !turn.steps?.length && (
              <p className="jv-dots" role="status">
                <i />
                <i />
                <i /> Thinking
              </p>
            )}
          </article>
        ))}

        {/* A gate the borrowed run is waiting on, answered where the owner is
            standing. answerGate takes the BLOCK's id, not the step's: Chat keeps
            one resolver per run, and passing the step's matched nothing. */}
        {latest?.gate && chat ? (
          <div className="jv-gate" style={{ marginTop: 18 }}>
            <p>{latest.gate.summary}</p>
            {latest.gate.why && <p>{latest.gate.why}</p>}
            <div className="jv-row">
              <button type="button" className="jv-btn jv-go" onClick={() => chat.answerGate(latest.id, true)}>
                Yes
              </button>
              {latest.gate.kind && (
                <button type="button" className="jv-btn" onClick={() => chat.answerGate(latest.id, "always")}>
                  Always
                </button>
              )}
              <button type="button" className="jv-btn" onClick={() => chat.answerGate(latest.id, false)}>
                No
              </button>
            </div>
          </div>
        ) : null}

        {/* Whatever this chat is waiting on, as the last thing in the
            conversation, read in the same glance as the reply that proposed it. */}
        {below}
      </div>

      <div className="jv-dock">
        {about && (
          <button type="button" className="jv-btn jv-about" onClick={about.onClear}>
            <span>About “{about.title}”</span>
            <b>Clear</b>
          </button>
        )}
        <ChatComposer
          value={text}
          onChange={setText}
          onSend={() => void send()}
          onStop={() => (running ? chat?.stop(running.id) : stopRef.current?.abort())}
          textareaRef={boxRef}
          busy={busy}
          placeholder={purpose.placeholder}
          label={`Message Jarvis, ${purpose.title}`}
          model={{ value: model, onChange: setModel }}
          attachments={previews}
          // Six is the agent's own ceiling (askEvent MAX_FILES).
          maxAttachments={6}
          attachLabel="Add a photo or video"
          accept="image/*,video/*"
          onAttach={(chosen) => setFiles((list) => [...list, ...chosen].slice(0, 6))}
          onRemoveAttachment={(n) => setFiles((list) => list.filter((_, i) => i !== n))}
        />
      </div>
    </section>
  );
}

/** What it did: live while it works, one line you can open once it is done. */
function Did({ turn }: { turn: Turn }) {
  const steps = turn.steps ?? [];
  if (!steps.length) return null;
  const list = (
    // The registry list draws newest first; a ledger reads oldest first.
    <AnimatedList className="jv-steps flex-col-reverse items-stretch gap-0" data-component="magicui/animated-list">
      {steps.map((s) => (
        <div key={s.id} className="jv-step" data-state={s.state}>
          <span>
            <b>{s.label}</b>
            {s.detail && <small>{s.detail}</small>}
            {s.sites?.length ? (
              <span className="jv-sites">
                {s.sites.map((site) => (
                  <a key={site.url} href={site.url} target="_blank" rel="noreferrer noopener">
                    {site.title}
                  </a>
                ))}
              </span>
            ) : null}
          </span>
        </div>
      ))}
    </AnimatedList>
  );
  if (turn.status === "running") return list;
  const failed = steps.filter((s) => s.state === "failed").length;
  return (
    <details className="jv-did">
      <summary className="jv-btn">
        <span>
          {steps.length === 1 ? steps[0].label : `Did ${steps.length} things`}
          {failed && steps.length > 1 ? `, ${failed} didn't work` : ""}
        </span>
        <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="m5.5 8 4.5 4.5L14.5 8" />
        </svg>
      </summary>
      {list}
    </details>
  );
}
