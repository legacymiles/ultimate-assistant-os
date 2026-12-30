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
// Jarvis), the pane says so in plain words and files the job in In Queue. A PC
// that is off is never a dead end — checklist rule A.
//
// Look: the host studio's own skin, with one borrowed accent. The only
// continuous motion is the border beam, and it runs only while a step is
// really executing, so the light means work.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChatComposer, type ChatAttachment } from "@/components/chat-shell/ChatComposer";
import { AnimatedList } from "../magicui/animated-list";
import { AnimatedShinyText } from "../magicui/animated-shiny-text";
import { MagicCard } from "../magicui/magic-card";
import { BorderBeam } from "../magicui/border-beam";
import { ModelPicker } from "../new-jarvis/ModelPicker";
import { askJarvis } from "@/lib/new-jarvis/askEvent";
import { askJarvisText } from "@/lib/jarvis-brain";
import { mine, stepLine, subscribe, type LiveChat } from "@/lib/new-jarvis/liveChat";
import { fileRequest } from "@/lib/studio-home/fileRequest";
import { laneChips, purposeById, purposeNote, type PurposeId } from "@/lib/jarvis-chat/purposes";
import { transcript, type AloneTurn } from "@/lib/jarvis-chat/transcript";
import { useChatModel } from "@/lib/new-jarvis/useChatModel";
import { useWake } from "@/lib/jarvis-chat/useWake";
import { wakeLine } from "@/lib/jarvis-chat/wake";
import type { Block } from "@/lib/new-jarvis/types";
// This sheet used to be imported by the DOCK alone, so a host that mounts the
// pane directly (the sourcing desk, 3D Assets, Website Studio) never loaded
// it: the four ground colours below resolved to nothing and the header could
// not stack. Imported here it travels with the component that needs it,
// however that component is mounted.
import "./jarvis-chat.css";

/** A picture as a data URL, or "" when the browser could not read it. */
function asDataUrl(file: File): Promise<string> {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : "");
    reader.onerror = () => resolve("");
    reader.readAsDataURL(file);
  });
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
  /** The host's accent, so the beam and the chips belong to this studio. */
  accent?: string;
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
   * Answer here when there is no agent to borrow.
   *
   * Without this a studio opened as its own page files EVERY turn in In
   * Queue, including "who is this channel for?" — which is the same dead end
   * as the old "Claude isn't signed in on this PC", with a working cloud
   * brain one call away. With it, questions get answered on the spot and only
   * work that needs the PC is filed.
   */
  brainWhenAlone?: boolean;
  /**
   * Draw the panel's one border, header strip and footer strip (the default).
   *
   * The owner picked the Clean direction on 2026-12-26 after "I SAID MAKE THE
   * CHAT DIFFERENT ITS UGLY": one box round the whole chat instead of a
   * bordered card, a bordered model row and a bordered input all sitting
   * inside the host's own bordered panel. A host that already draws a box
   * round the pane (the dock) passes false so there is still only one.
   */
  shell?: boolean;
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
  onJob?: (turn: { text: string; files: File[] }) => Promise<string | null>;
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

const BEAM_TO = "#8b7bff";

export function JarvisChatPane({
  purpose: id,
  queueFolder = "app:jarvis",
  accent = "#47e8ff",
  ask,
  brainWhenAlone = false,
  shell = true,
  onSent,
  onJob,
  read,
  below,
  composerRef,
  stickyComposer = false,
  className = "",
}: JarvisChatPaneProps) {
  const purpose = purposeById(id);
  const wake = useWake();
  // The model pick, and it is the SAME one the Chat tab and every harness
  // surface uses (nj.chat-model:v1). The owner asked for the dropdown on this
  // pane too (2026-12-24: "it should have the llm dropdown") — one list, one
  // pick, so changing it here changes which brain the borrowed agent runs on.
  const { model, setModel } = useChatModel();
  const [chat, setChat] = useState<LiveChat | null>(null);
  const [text, setText] = useState("");
  const [filed, setFiled] = useState("");
  // Pictures for the next turn. The agent takes them as a drop; with no agent
  // they ride along to In Queue, where Claude Code can open them.
  const [files, setFiles] = useState<File[]>([]);
  // What a brain answered when there was no agent to borrow. Held here rather
  // than in liveChat because no run exists to hang it on.
  //
  // A LIST, not the last one: the pane shows a conversation now, and a pane
  // with no agent (a studio opened as its own page) would otherwise be the one
  // place that still forgot everything said before this sentence.
  const [alone, setAlone] = useState<AloneTurn[]>([]);
  const [thinking, setThinking] = useState(false);
  // The words this pane sent, so it can claim its own blocks out of the one
  // shared stack (liveChat.mine explains why text+time and not an id).
  const sentRef = useRef<{ text: string; at: number }[]>([]);
  const [sentN, setSentN] = useState(0);
  // The box itself, so pressing one of the lane chips leaves the cursor in it.
  const ownBox = useRef<HTMLTextAreaElement | null>(null);
  // The caller's ref when it passed one, so `below` can focus the same box.
  const boxRef = composerRef ?? ownBox;

  useEffect(() => subscribe(setChat), []);

  // Filled, not sent: the owner reads what the page asked for before it runs.
  useEffect(() => {
    if (ask?.text) setText(ask.text);
  }, [ask]);

  // What the composer shows above the bar. The owner's rule is that you SEE
  // the picture you attached, and a filename chip is not seeing it — so each
  // file gets an object URL for as long as it is waiting to be sent, and the
  // URL is revoked the moment it stops being one of them. A clip is shown as a
  // clip; anything else (a track) keeps its name, because there is no frame.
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
    [chat, sentN],
  );
  const latest: Block | undefined = blocks[blocks.length - 1];
  /** The conversation, oldest first — this pane's turns, however they were answered. */
  const turns = useMemo(() => transcript(blocks, alone), [blocks, alone]);
  const endRef = useRef<HTMLDivElement | null>(null);
  const working = blocks.some((b) => b.status === "running" || b.status === "waiting");
  const borrowed = chat !== null;

  const send = useCallback(async () => {
    const t = text.trim();
    if (!t) return;
    setText("");
    setFiled("");
    onSent?.({ text: t, files: [...files] });

    if (read && !files.length) {
      const said = read(t);
      if (said) {
        setAlone((list) => [...list, { you: t, at: Date.now(), text: said }]);
        return;
      }
    }

    if (borrowed) {
      sentRef.current.push({ text: t, at: Date.now() });
      setSentN((n) => n + 1);
      askJarvis({ text: t, files, send: true, mode: purpose.mode, purpose: purpose.id });
      setFiles([]);
      return;
    }

    if (onJob) {
      const at = Date.now();
      try {
        const said = await onJob({ text: t, files: [...files] });
        if (said) {
          setAlone((list) => [...list, { you: t, at, text: said }]);
          setFiles([]);
          return;
        }
      } catch (e) {
        // The words and the pictures go back in the box, so trying again is one tap.
        setText(t);
        setFiled(e instanceof Error ? e.message : "That didn't start. Try again.");
        return;
      }
    }

    // No agent on this page, and two different jobs hide behind that:
    //
    //  - a QUESTION, which a cloud brain answers right here.
    //  - WORK, which needs the PC and goes to In Queue, pictures included.
    //
    // Attached pictures decide which it is: a turn carrying them is material
    // to work from, not a question, so it is filed where it can be opened.
    if (brainWhenAlone && !files.length) {
      setThinking(true);
      // The question goes up FIRST, with no answer on it. Waiting for the
      // reply to show both is how the pane used to look dead for forty
      // seconds with the owner's own words nowhere on screen.
      const at = Date.now();
      setAlone((list) => [...list, { you: t, at, text: "" }]);
      try {
        const answer = await askJarvisText({
          prompt: t,
          ...(model ? { model } : {}),
          system: `${purposeNote(purpose)}\n\nYou are answering from inside the studio with no agent on this page, so you cannot run tools this turn. Answer properly anyway. If doing it needs the owner's PC, say so in one short line and tell them to attach it or send it to In Queue — never refuse, and never say this is not what this chat is for.`,
        });
        setAlone((list) => list.map((a) => (a.at === at ? { ...a, text: answer.text, note: answer.note } : a)));
        return;
      } catch (e) {
        // Every brain failed. Fall through and file it rather than leave them
        // holding an error with nothing done.
        const why = e instanceof Error ? `${e.message} Filing it in In Queue instead.` : "No brain answered. Filing it in In Queue instead.";
        setAlone((list) => list.map((a) => (a.at === at ? { ...a, error: why } : a)));
        setFiled(why);
      } finally {
        setThinking(false);
      }
    }

    try {
      const images = (await Promise.all(files.map(asDataUrl))).filter(Boolean);
      const state = await fileRequest(queueFolder, `${purpose.title}: ${t}`, images);
      setFiled(state === "filed" ? `Filed in In Queue (${queueFolder}).` : `Already waiting in In Queue (${queueFolder}).`);
      setFiles([]);
    } catch (e) {
      setFiled(e instanceof Error ? e.message : "In Queue didn't take it.");
    }
  }, [borrowed, brainWhenAlone, files, model, onJob, onSent, purpose, queueFolder, read, text]);

  // Follow the conversation down as it grows, the way every chat does. Not
  // smooth: a pane that animates on every token fights the reader's own
  // scrolling, and this fires on each new turn and each arriving answer.
  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [turns.length, turns[turns.length - 1]?.answer]);

  const asleep = wakeLine(wake);

  return (
    <section
      className={`flex min-h-0 flex-col ${shell ? "overflow-hidden rounded-2xl border border-line bg-panel" : "gap-3"} ${className}`}
      style={{ ["--jcp-accent" as string]: accent }}
      data-purpose={purpose.id}
    >
      {/* ONE header row, because this used to be three stacked boxes — a
          bordered card holding the title, a second rule holding "Thinking
          with" and a third border around the model button, all inside the
          host's own bordered panel. The owner, 2026-12-26: "I SAID MAKE THE
          CHAT DIFFERENT ITS UGLY". He picked the Clean direction: one border
          round the whole panel, and the name, the state and the model on a
          single line. */}
      {/* The lane, felt rather than read: the spotlight follows the pointer in
          this studio's own accent. It is the header's SURFACE now, not a card
          around it — restingBorder is transparent, so away from the pointer
          there is no second edge, and the panel still reads as one box. Both
          registry components are part of this pane's contract
          (pane.render.test.ts): every chat that adopts it inherits them, and
          the design check fails a page carrying none. */}
      <MagicCard
        mode="gradient"
        gradientColor={accent}
        gradientOpacity={0.1}
        gradientSize={200}
        gradientFrom={accent}
        gradientTo={accent}
        restingBorder="transparent"
        surface="var(--color-panel-2)"
        className={shell ? "rounded-none border-0" : "rounded-xl"}
        data-component="magicui/magic-card"
      >
      <header
        // jcp-head lets the model picker drop to its own line when the pane is
        // narrow. Mounted as a side column (the sourcing desk, 340px) the name
        // truncated to "So…" and the brain line to "your Cla…", because the
        // picker keeps its natural width and the title gives way. That reads as
        // broken rather than as abbreviated, and every host that stands this
        // pane on its end would have hit it.
        className={`jcp-head flex items-center gap-2.5 px-3 py-2.5 ${shell ? "border-b border-line" : "rounded-xl border border-line"}`}
      >
        <span
          aria-hidden
          className="grid size-8 shrink-0 place-items-center rounded-[10px] border"
          style={{ borderColor: `color-mix(in oklab, ${accent} 40%, transparent)`, background: `color-mix(in oklab, ${accent} 10%, transparent)` }}
        >
          <span
            className="size-2 rounded-full"
            style={{
              background: wake.plan || wake.cloud ? "var(--jcp-accent)" : "#6b7280",
              boxShadow: wake.plan || wake.cloud ? "0 0 8px var(--jcp-accent)" : undefined,
            }}
          />
        </span>
        <span className="min-w-0 flex-1 basis-0">
          <h2 className="truncate text-[15px] font-semibold tracking-tight">{purpose.title}</h2>
          {/* Under the name: which brain is answering, so that fact keeps a
              place of its own. It shimmers only while the wake is still
              asking, and settles the moment it answers. */}
          <span className="block truncate text-[15px] text-ink-muted" title="Which brain answers here">
            {wake.probed ? (
              wake.plan ? "your Claude" : wake.cloud ? "cloud model" : "no brain"
            ) : (
              <AnimatedShinyText shimmerWidth={60}>waking…</AnimatedShinyText>
            )}
          </span>
        </span>
        {/* The dropdown the owner asked for, on the same line as the name.
            Still 44px tall and still carrying the model's own words — it is
            the row below it that went, not the control. */}
        <ModelPicker
          value={model}
          onChange={setModel}
          // No ceiling at all, in the end. Measured live twice: a fixed
          // 11.5rem clipped the label on a wide pane, and a percentage is
          // worse — ModelPicker wraps its button in a shrink-0 div, so a %
          // resolves against a box the button itself sizes. That shrink-0 is
          // also why no ceiling is needed: the picker keeps its natural width
          // and the TITLE truncates, which is the one thing on this panel you
          // already know.
          className="inline-flex min-h-11 items-center gap-1.5 truncate rounded-xl border border-line bg-panel px-2.5 py-2 text-[15px] font-semibold text-ink transition hover:border-line-soft hover:bg-elevated"
        />
      </header>
      </MagicCard>

      {/* The body: everything that is the conversation, in one scroller, so
          the panel has a middle instead of a stack of loose slabs. */}
      <div className={`flex min-h-[7rem] flex-1 flex-col gap-2.5 overflow-y-auto ${shell ? "px-3 py-3" : ""}`} data-chat-log>
      {/* A panel with a hole in the middle looks broken. One line saying what
          this chat is for, until there is a conversation to put there. */}
      {!turns.length && !asleep && !filed && borrowed && (
        <p className="m-auto max-w-[22rem] text-center text-[15px] leading-relaxed text-ink-muted">
          {purpose.tagline}
        </p>
      )}
      {asleep && (
        <p className="rounded-md border border-line-soft bg-[color:var(--jcp-sunken)] px-2.5 py-2 text-[15px] leading-snug text-ink-muted">
          {asleep}{" "}
          <button type="button" className="underline" onClick={wake.refresh}>
            Check again
          </button>
        </p>
      )}

      {/* The ledger. Each row lands when the work that produced it finished,
          which is why the list is handed a delay of 0 (see animated-list). */}
      {latest?.steps.length ? (
        <AnimatedList className="min-h-0 items-stretch gap-1.5 overflow-y-auto" data-component="magicui/animated-list">
          {latest.steps.map((s) => {
            const line = stepLine(s.tool, s.summary);
            return (
              <div
                key={s.id}
                className="flex items-baseline gap-2 rounded-md border border-line-soft bg-[color:var(--jcp-sunken)] px-2.5 py-1.5 text-[15px]"
              >
                <span className="shrink-0 tabular-nums text-ink-muted">{s.n}</span>
                <span className="shrink-0 font-medium" style={{ color: "var(--jcp-accent)" }}>
                  {line.tool}
                </span>
                <span className="min-w-0 flex-1 truncate text-ink-muted">{line.text}</span>
                <span className="shrink-0 text-ink-muted">
                  {s.status === "ok" ? "done" : s.status === "failed" ? "failed" : s.status === "refused" ? "no" : s.status === "waiting" ? "asking" : "…"}
                </span>
              </div>
            );
          })}
        </AnimatedList>
      ) : null}

      {/* A gate the borrowed run is waiting on, answered where the owner is
          standing rather than back in Chat.

          answerGate takes the BLOCK's id, not the step's: Chat keeps one
          resolver per run (ChatView passes `b.id`). Passing gate.stepId here
          looked right and silently matched nothing — the Yes did nothing at
          all and the card sat on "asking" forever. It went unseen because the
          other two panes live in apps with no agent mounted, so their work is
          filed in In Queue and never reaches a gate; the Bills sheet is the
          first pane that runs inside the Jarvis shell. */}
      {latest?.gate && chat ? (
        <div className="rounded-md border border-line-soft bg-[color:var(--jcp-sunken-2)] p-2.5 text-[15px]">
          <p className="font-medium">{latest.gate.summary}</p>
          {latest.gate.why && <p className="mt-0.5 text-ink-muted">{latest.gate.why}</p>}
          <div className="mt-2 flex gap-1.5">
            <button
              type="button"
              className="rounded border border-line-soft px-2 py-1"
              onClick={() => chat.answerGate(latest.id, true)}
            >
              Yes
            </button>
            {latest.gate.kind && (
              <button
                type="button"
                className="rounded border border-line-soft px-2 py-1 text-ink-muted"
                onClick={() => chat.answerGate(latest.id, "always")}
              >
                Always
              </button>
            )}
            <button
              type="button"
              className="rounded border border-line-soft px-2 py-1 text-ink-muted"
              onClick={() => chat.answerGate(latest.id, false)}
            >
              No
            </button>
          </div>
        </div>
      ) : null}

      {/* THE CONVERSATION.
          
          This pane used to render the latest answer and nothing else — not the
          question that caused it, and nothing said before. The owner's words,
          2026-12-24: "it should be a chat harness that i can respond to". You
          cannot reply to something you cannot see. So: every turn, his words
          over the answer, oldest at the top, scrolled to the newest. */}
      {turns.length > 0 && (
        <div className="flex flex-col gap-3">
          {turns.map((turn) => (
            <article key={turn.id} className="flex flex-col gap-1.5">
              {turn.you && (
                <p className="self-end max-w-[85%] rounded-lg rounded-br-sm border border-line-soft bg-[color:var(--jcp-mine)] px-2.5 py-1.5 text-[15px] leading-relaxed whitespace-pre-wrap">
                  {turn.you}
                </p>
              )}
              {turn.note && <p className="text-[15px] leading-snug text-ink-muted">{turn.note}</p>}
              {turn.answer && (
                <p className="text-[15px] leading-relaxed whitespace-pre-wrap">{turn.answer}</p>
              )}
              {turn.error && <p className="text-[15px] leading-snug text-[color:var(--jcp-warn)]">{turn.error}</p>}
              {turn.status === "running" && !turn.answer && (
                <p className="text-[15px] text-ink-muted">
                  <AnimatedShinyText shimmerWidth={70}>thinking…</AnimatedShinyText>
                </p>
              )}
            </article>
          ))}
        </div>
      )}

      {filed && <p className="text-[15px] text-ink-muted">{filed}</p>}
      {!borrowed && !filed && !turns.length && !thinking && (
        <p className="text-[15px] leading-snug text-ink-muted">
          {onJob
            ? "Attach a photo or describe it, and it starts on your PC. Questions are answered right here."
            : brainWhenAlone
            ? "Jarvis isn't open on this page, so there's no agent to borrow. Questions are answered right here; anything that needs your PC — or any picture you attach — goes to In Queue."
            : "Jarvis isn't open on this page, so there's no agent to borrow. What you send goes to In Queue and Claude Code picks it up."}
        </p>
      )}
      {/* Whatever this chat is waiting on, as the last thing in the
          conversation — read in the same glance as the reply that proposed
          it, and scrolling with it. */}
      {below}
        <div ref={endRef} />
      </div>

      {/* What this chat reaches for first, as buttons rather than the five
          bare words on three ragged lines they were. Pressing one writes it in
          the box and leaves the cursor there — it never sends for you, which
          is the same rule the rest of the pane runs on. */}
      {!turns.length && (
        <ul className={`flex flex-wrap gap-1.5 ${shell ? "px-3 pb-3" : ""}`}>
          {laneChips(purpose).map((chip) => (
            <li key={chip}>
              <button
                type="button"
                onClick={() => {
                  setText(chip);
                  boxRef.current?.focus();
                }}
                className="inline-flex min-h-11 items-center rounded-full border border-line bg-panel-2 px-3.5 text-[15px] text-ink-muted transition hover:border-[color:var(--jcp-accent)] hover:text-ink"
              >
                {chip}
              </button>
            </li>
          ))}
        </ul>
      )}

      <div
        className={[
          shell ? "border-t border-line bg-panel-2 p-2.5" : "",
          // bottom-28 clears the fixed dock; z keeps it over the thread.
          stickyComposer ? "sticky bottom-28 z-20 rounded-2xl bg-panel-2/95 backdrop-blur lg:bottom-4" : "",
        ]
          .filter(Boolean)
          .join(" ")}
      >
      {/* The one composer (chat-shell/ChatComposer). Every pane that mounts
          this component — and every studio that mounts a pane — gets the same
          growing box, the same thumbnails and the same Enter as Chat itself.
          The beam stays: it is drawn inside the composer's own border through
          `overlay`, so it still traces the box it belongs to. */}
      <ChatComposer
        value={text}
        onChange={setText}
        onSend={() => void send()}
        textareaRef={boxRef}
        // A pane lives in a 22rem column, where three full-width pill buttons
        // wrapped onto two ragged rows. Compact keeps every word on them and
        // puts them on one line at the same height.
        compact
        busy={working || thinking}
        placeholder={purpose.placeholder}
        label={`${purpose.title} — what should Jarvis do?`}
        attachments={previews}
        // Six is the agent's own ceiling (askEvent MAX_FILES).
        maxAttachments={6}
        accept="image/*,video/*"
        onAttach={(chosen) => setFiles((list) => [...list, ...chosen].slice(0, 6))}
        onRemoveAttachment={(n) => setFiles((list) => list.filter((_, i) => i !== n))}
        footnote={working || thinking ? "working…" : borrowed ? "Enter to send" : brainWhenAlone ? "Enter to ask" : "goes to In Queue"}
        overlay={
          // The only continuous motion in the pane, and only while a step is
          // really running. A beam that is always on says nothing.
          working ? <BorderBeam size={120} duration={6} colorFrom={accent} colorTo={BEAM_TO} borderWidth={1.5} /> : null
        }
      />
      </div>
    </section>
  );
}
