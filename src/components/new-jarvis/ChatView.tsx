"use client";

// ---------------------------------------------------------------------------
// Chat — Jarvis as a chat app.
//
//   Chats        a drawer with every conversation, newest first, under Today /
//                Yesterday / Previous 7 days / Older. Find, rename, delete.
//   centre       the conversation, oldest at the top: what you said, large;
//                then what Jarvis did and what it answered.
//   composer     Send, Add photo or video, Pick an app and Talk are always
//                there. Everything else is one press away under More.
//
// The page being built sits beside this in ChatBench. The look is the owner's
// pick of 2026-12-28 ("2 polished"): docs/mockups/jarvis-chat-pages.
// ---------------------------------------------------------------------------

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Icon } from "../icons";
import { Markdown } from "../jarvis/Markdown";
import { GateCard, ms, StepRow } from "./Blocks";
import { ModelPicker } from "./ModelPicker";
import { BorderBeam } from "../magicui/border-beam";
import { ChatComposer } from "@/components/chat-shell/ChatComposer";
import "./new-jarvis-chat.css";
import { ACCEPT_CHAT_MEDIA, type ChatMedia } from "@/lib/new-jarvis/chatMedia";
import { modelLabel } from "@/lib/new-jarvis/chatModels";
import { groupThreads, type Thread } from "@/lib/new-jarvis/threads";
import { fixFor, type ErrorFix } from "@/lib/new-jarvis/errorFix";
import { shownAsk } from "@/lib/new-jarvis/mockupPick";
import { elapsed, type Block, type Mode } from "@/lib/new-jarvis/types";
import { focusHint, type Focus } from "@/lib/capture/focus";
import type { VoiceState } from "@/lib/new-jarvis/useWakeVoice";
import { TRUSTS, type Trust } from "@/lib/new-jarvis/trust";
import { AppPicker } from "./AppPicker";
import { useMedia } from "./DeskPanel";
import { SlashSkills, withSkill } from "./SlashSkills";

export interface ComposerProps {
  value: string;
  onChange: (v: string) => void;
  onSubmit: () => void;
  mode: Mode;
  onMode: (m: Mode) => void;
  /** How much happens without being asked. See trust.ts. */
  trust: Trust;
  onTrust: (t: Trust) => void;
  voiceState: VoiceState;
  heard: string;
  micSupported: boolean;
  onMic: () => void;
  busy: boolean;
  model: string;
  onModel: (id: string) => void;
  media: ChatMedia[];
  onFiles: (files: File[]) => void;
  onRemoveMedia: (id: string) => void;
  preparing: number;
  /** Opens Goal check: Felix's intake and the prompt enhancer. */
  onEnhance?: () => void;
  /** Set when what's typed is about building or fixing something, e.g. "New app or feature". */
  goalHint?: string | null;
  /**
   * Opens a browser on the PC that Jarvis can see and drive (bridge
   * "browser/open"). It needs the local agent, so with nothing paired this is
   * DISABLED rather than hidden: a control that vanishes reads as a missing
   * feature, and the owner goes hunting for a setting that was never there.
   */
  onBrowser?: () => void;
  /** Shares the screen and keeps watching it, until the red pulse is pressed (WatchDock). */
  onWatch?: () => void;
  /** Opens Read my screen — it proposes facts off the screen, the owner keeps what is true. */
  onScan?: () => void;
  /**
   * Opens the Form Assistant over the browser Jarvis is driving. Gated on
   * `paired` like Browser is, and for the same reason: it reads a page on the
   * PC. Disabled rather than hidden, so it does not read as missing.
   */
  onForms?: () => void;
  /**
   * Who this conversation is about, and the profiles to choose from.
   *
   * It is a DEFAULT, not an override: see lib/capture/focus. Shown in the bar
   * rather than in a settings pane because it changes what happens to the next
   * thing you say, and a control that changes the next thing you say belongs
   * next to the box you say it in.
   */
  focus?: Focus | null;
  focusOptions?: Focus[];
  onFocus?: (focus: Focus | null) => void;
  /** Whether the local agent is connected. Both of the above need it. */
  paired?: boolean;
  /**
   * The bar's voice button, the one control that starts and stops talking (components/voice/ChatVoiceButton). Falls back to
   * a plain mic where none is given.
   */
  voiceSlot?: ReactNode;
}

export function ChatView({
  threads,
  active,
  blocks,
  composer,
  notice,
  above,
  paired,
  pc,
  onNew,
  onSelect,
  onRename,
  onDelete,
  onAnswerGate,
  onRerun,
  onStop,
  onFix,
}: {
  threads: Thread[];
  /** The open conversation; null = a new one, not started yet. */
  active: string | null;
  /** The open conversation's blocks, oldest first. */
  blocks: Block[];
  composer: ComposerProps;
  /** A one-line problem to show over the composer (a file that could not be read). */
  notice?: string;
  /** Rendered just above the composer — the reflex strip. */
  above?: ReactNode;
  paired: boolean;
  /** "Connect this PC" — the hero card on an empty chat, a slim strip over the composer otherwise. */
  pc?: (variant: "hero" | "strip") => ReactNode;
  onNew: () => void;
  onSelect: (id: string) => void;
  onRename: (id: string, title: string) => void;
  onDelete: (id: string) => void;
  onAnswerGate: (blockId: string, answer: boolean | "always") => void;
  onRerun: (block: Block) => void;
  onStop: (blockId: string) => void;
  /** Runs the one-press fix offered under an error that names a chore. */
  onFix?: (fix: ErrorFix) => void;
}) {
  const [side, setSide] = useState(false);
  const [find, setFind] = useState("");
  const picker = useRef<HTMLInputElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const stick = useRef(true);

  // The drawer covers the chat, so Escape closes it.
  useEffect(() => {
    if (!side) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setSide(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [side]);

  const shown = useMemo(() => {
    const q = find.trim().toLowerCase();
    return q ? threads.filter((t) => t.title.toLowerCase().includes(q)) : threads;
  }, [threads, find]);
  const groups = useMemo(() => groupThreads(shown), [shown]);
  const current = threads.find((t) => t.id === active);
  const empty = blocks.length === 0;

  // Follow the conversation down as it grows, unless the owner has scrolled
  // up to read something — then leave them where they are.
  useLayoutEffect(() => {
    const el = scroller.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  });
  useEffect(() => {
    stick.current = true;
    const el = scroller.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [active]);

  const pickKind = (accept: string) => {
    const input = picker.current;
    if (!input) return;
    input.accept = accept;
    input.click();
  };

  const select = (id: string) => {
    onSelect(id);
    setSide(false);
    requestAnimationFrame(() => field.current?.focus());
  };
  const [hop, setHop] = useState(0);
  const startNew = () => {
    onNew();
    setSide(false);
    // Already on an empty chat there is nothing to clear, so the chat bar
    // answers instead: it hops, with the cursor in it. A button that looks
    // like it did nothing is the failure the owner cannot report.
    if (empty) setHop((n) => n + 1);
    requestAnimationFrame(() => field.current?.focus());
  };

  const bar = (
    <Composer
      {...composer}
      fieldRef={field}
      docked={!empty}
      onAttach={() => pickKind(ACCEPT_CHAT_MEDIA)}
      notice={notice}
      above={above}
    />
  );

  return (
    <div className="njc" data-side={side || undefined}>
      <input
        ref={picker}
        type="file"
        multiple
        hidden
        accept={ACCEPT_CHAT_MEDIA}
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = "";
          if (files.length) composer.onFiles(files);
        }}
      />

      {/* --- past conversations ------------------------------------------ */}
      <aside className="njc-side" aria-label="Conversations">
        <div className="njc-side__head">
          <button type="button" className="njc-new" onClick={startNew}>
            <Icon.Plus width={15} height={15} />
            New chat
          </button>
          <button type="button" className="njc-btn njc-side__close" onClick={() => setSide(false)}>
            Close
          </button>
        </div>
        <label className="njc-find">
          <Icon.Search width={13} height={13} />
          <input value={find} onChange={(e) => setFind(e.target.value)} placeholder="Search chats" aria-label="Search chats" />
        </label>
        <nav className="njc-list">
          {groups.length === 0 && (
            <p className="njc-list__none">{find ? "No chat called that." : "Your conversations will show up here."}</p>
          )}
          {groups.map((g) => (
            <section key={g.label}>
              <h3 className="njc-list__label">{g.label}</h3>
              <ul>
                {g.items.map((t) => (
                  <ThreadRow
                    key={t.id}
                    thread={t}
                    on={t.id === active}
                    onOpen={() => select(t.id)}
                    onRename={(title) => onRename(t.id, title)}
                    onDelete={() => onDelete(t.id)}
                  />
                ))}
              </ul>
            </section>
          ))}
        </nav>
      </aside>
      {side && <button type="button" className="njc-scrim" aria-label="Hide conversations" onClick={() => setSide(false)} />}

      {/* --- the conversation --------------------------------------------- */}
      <section className="njc-main">
        <header className="njc-top">
          <button type="button" className="njc-btn" onClick={() => setSide(true)} aria-expanded={side}>
            <Icon.Menu width={18} height={18} aria-hidden />
            Chats
          </button>
          {current ? <h2 className="njc-top__title">{current.title}</h2> : <span className="njc-top__title" />}
          <button type="button" className="njc-btn" onClick={startNew}>
            <Icon.Plus width={18} height={18} aria-hidden />
            New chat
          </button>
        </header>

        {empty ? (
          <div className="njc-hero">
            <h2 className="njc-hero__title">What are we building?</h2>
            <p className="njc-hero__sub">
              Say it the way you’d say it out loud. I know your apps, so just use the name.
            </p>
            <div key={hop} className="njc-hero__bar" data-hop={hop || undefined} data-standout="chat-bar">
              {bar}
              <BorderBeam size={140} duration={9} borderWidth={3} colorFrom="#0b7a55" colorTo="#ffc94d" dataComponent="@magicui/border-beam" />
            </div>
            {/* What this page can do: an icon, a word and one line each. */}
            <div className="njc-hero__kinds" role="group" aria-label="What I can work with" data-rail="chat">
              <button type="button" className="njc-chip" style={{ "--i": 0 } as React.CSSProperties} onClick={() => pickKind("image/*")}>
                <Icon.Image width={20} height={20} /> <span>Pictures<small>Read or change a photo</small></span>
              </button>
              <button type="button" className="njc-chip" style={{ "--i": 1 } as React.CSSProperties} onClick={() => pickKind("video/*")}>
                <Icon.Film width={20} height={20} /> <span>Video<small>Watch a clip for you</small></span>
              </button>
              <button type="button" className="njc-chip" style={{ "--i": 2 } as React.CSSProperties} onClick={() => pickKind("audio/*")}>
                <Icon.Waveform width={20} height={20} /> <span>Audio<small>Listen and write it down</small></span>
              </button>
              {/* The two that hand Jarvis a sense rather than a file. Same chip,
                  same stagger — they are the same kind of offer, so they should
                  not announce themselves as a different one. */}
              <button
                type="button"
                className="njc-chip"
                style={{ "--i": 3 } as React.CSSProperties}
                disabled={!paired}
                onClick={() => composer.onBrowser?.()}
                title={paired ? "Open a browser Jarvis can see and drive" : "Needs the local agent — connect this PC first"}
              >
                <Icon.Globe width={20} height={20} /> <span>Browser<small>{paired ? "Use websites for you" : "Connect this PC first"}</small></span>
              </button>
              {/* NOT gated on `paired`, unlike Browser: the picture is taken in
                  this tab and never touches the local agent. */}
              <button
                type="button"
                className="njc-chip"
                style={{ "--i": 4 } as React.CSSProperties}
                onClick={() => composer.onWatch?.()}
                // The browser draws the picker, outside the page, so the dead
                // button watcher sees nothing and logged every slow choice.
                data-inert=""
                title="Share your screen and talk to me about what's on it"
              >
                <Icon.Eye width={20} height={20} /> <span>Screen<small>Talk about what you see</small></span>
              </button>
              <button
                type="button"
                className="njc-chip"
                style={{ "--i": 5 } as React.CSSProperties}
                disabled={!paired}
                onClick={() => composer.onForms?.()}
                title={paired ? "Fill a form on the page from your Profile" : "Needs the local agent — connect this PC first"}
              >
                <Icon.File width={20} height={20} /> <span>Fill a form<small>{paired ? "From your saved details" : "Connect this PC first"}</small></span>
              </button>
            </div>
            <ul className="njc-hero__try">
              {SUGGESTIONS.map((s, i) => (
                <li key={s}>
                  <button
                    type="button"
                    className="njc-try"
                    style={{ "--i": i + 5 } as React.CSSProperties}
                    onClick={() => {
                      composer.onChange(s);
                      field.current?.focus();
                    }}
                  >
                    {s}
                  </button>
                </li>
              ))}
            </ul>
            {!paired && pc?.("hero")}
          </div>
        ) : (
          <div className="njc-body">
            <div className="njc-talk">
            <div
              ref={scroller}
              className="njc-scroll"
              onScroll={(e) => {
                const el = e.currentTarget;
                stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
              }}
            >
              <div className="njc-stream">
                {blocks.map((b) => (
                  <Turn
                    key={b.id}
                    block={b}
                    onAnswerGate={(yes) => onAnswerGate(b.id, yes)}
                    onRerun={() => onRerun(b)}
                    onStop={() => onStop(b.id)}
                    onFix={onFix}
                  />
                ))}
              </div>
            </div>
            <div className="njc-dock">
              {!paired && pc?.("strip")}
              {bar}
            </div>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}

const SUGGESTIONS = [
  "Make the Baby No Scroll start button huge",
  "Build a booking site for a barber",
  "What's on my calendar this week?",
];

// ---------------------------------------------------------------------------

function ThreadRow({
  thread,
  on,
  onOpen,
  onRename,
  onDelete,
}: {
  thread: Thread;
  on: boolean;
  onOpen: () => void;
  onRename: (title: string) => void;
  onDelete: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(thread.title);
  const [confirm, setConfirm] = useState(false);

  if (editing) {
    return (
      <li className="njc-row" data-on={on || undefined}>
        <input
          autoFocus
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={() => {
            if (draft.trim()) onRename(draft.trim());
            setEditing(false);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.currentTarget.blur();
            if (e.key === "Escape") {
              setDraft(thread.title);
              setEditing(false);
            }
          }}
          className="njc-row__edit"
          aria-label="Chat name"
        />
      </li>
    );
  }
  return (
    <li className="njc-row" data-on={on || undefined}>
      <button type="button" className="njc-row__open" onClick={onOpen} title={thread.title}>
        {thread.title}
      </button>
      {confirm ? (
        <span className="njc-row__confirm">
          <button type="button" onClick={onDelete}>
            Delete
          </button>
          <button type="button" onClick={() => setConfirm(false)}>
            Keep
          </button>
        </span>
      ) : (
        <span className="njc-row__tools">
          <button
            type="button"
            onClick={() => {
              setDraft(thread.title);
              setEditing(true);
            }}
            aria-label={`Rename ${thread.title}`}
            title="Rename"
          >
            <Icon.Edit width={12} height={12} />
          </button>
          <button type="button" onClick={() => setConfirm(true)} aria-label={`Delete ${thread.title}`} title="Delete">
            <Icon.Trash width={12} height={12} />
          </button>
        </span>
      )}
    </li>
  );
}

// ---------------------------------------------------------------------------

/** One request: what was said, then what Jarvis did and answered. */
/**
 * The error, and the thing that fixes it.
 *
 * The sentence stays exactly as it was — an owner who would rather do it by
 * hand should still be told how — and the button goes under it only for the
 * errors where Jarvis can do the walking itself. See lib/new-jarvis/errorFix.ts
 * for why it is matched on words rather than a code.
 */
function FixOffer({ text, onFix }: { text: string; onFix?: (fix: ErrorFix) => void }) {
  const fix = fixFor(text);
  if (!fix || !onFix) return null;
  return (
    <div className="mt-1.5 flex flex-wrap items-center gap-2">
      <button
        type="button"
        className="njc-chip"
        style={{ "--i": 0 } as React.CSSProperties}
        onClick={() => onFix(fix)}
      >
        {fix.label}
      </button>
      {/* The button cannot finish the job — it can only remove the hunting —
          so what is left to do is said next to it, not implied. */}
      <span className="text-[11px] leading-relaxed text-ink-faint">{fix.then}</span>
    </div>
  );
}

export function Turn({
  block,
  onAnswerGate,
  onRerun,
  onStop,
  onFix,
}: {
  block: Block;
  onAnswerGate: (answer: boolean | "always") => void;
  onRerun: () => void;
  onStop: () => void;
  onFix?: (fix: ErrorFix) => void;
}) {
  const said = shownAsk(block.command);
  const live = block.status === "running" || block.status === "waiting";
  const [, tick] = useState(0);
  useEffect(() => {
    if (!live) return;
    const t = setInterval(() => tick((n) => n + 1), 250);
    return () => clearInterval(t);
  }, [live]);
  const [openSteps, setOpenSteps] = useState<boolean | null>(null);
  const stepsOpen = openSteps ?? live;
  const lastDone = live ? "" : [...block.steps].reverse().find((s) => s.status === "ok" || s.status === "failed")?.id ?? "";
  const thinking = block.status === "running" && !block.answer;

  return (
    <article className="njc-turn" data-status={block.status}>
      <div className="njc-you" data-long={said.length > 180 || undefined}>
        {block.media?.length ? (
          <div className="njc-you__media">
            {block.media.map((m, i) => (
              <span key={i} className="njc-thumb" title={m.name}>
                <img src={m.thumb} alt={m.name} />
                {m.kind !== "image" && <em>{m.kind}</em>}
              </span>
            ))}
          </div>
        ) : null}
        <p className="njc-you__text">{said}</p>
      </div>

      <div className="njc-jarvis">
        <div className="njc-jarvis__body">
          <div className="njc-meta">
            <span className="njc-meta__name">Jarvis</span>
            {block.model !== undefined && <span>{modelLabel(block.model)}</span>}
            <span data-num>{ms(elapsed(block))}</span>
            {live ? (
              <button type="button" onClick={onStop} className="njc-meta__act">
                Stop
              </button>
            ) : (
              <button type="button" onClick={onRerun} className="njc-meta__act" title="Ask again">
                <Icon.Refresh width={11} height={11} /> Again
              </button>
            )}
          </div>

          {block.steps.length > 0 && (
            <div className="njc-steps">
              <button type="button" className="njc-steps__toggle" onClick={() => setOpenSteps(!stepsOpen)} aria-expanded={stepsOpen}>
                <Icon.Chevron width={10} height={10} className={stepsOpen ? "rotate-90" : ""} />
                {live ? "Working" : "Worked"} through {block.steps.length} step{block.steps.length === 1 ? "" : "s"}
              </button>
              {stepsOpen && (
                <ol className="nj-ledger space-y-1.5 pt-1.5">
                  {block.steps.map((s) => (
                    <StepRow key={s.id} step={s} autoOpen={s.id === lastDone} />
                  ))}
                </ol>
              )}
            </div>
          )}

          {block.gate && (
            <div className="njc-gate">
              <GateCard gate={block.gate} onAnswer={onAnswerGate} />
            </div>
          )}

          {/* The brain changed mid-turn — said quietly, above the answer. */}
          {/* Only when it did answer: "answered instead" above a failure was untrue. */}
          {block.note && !block.error && (
            <>
              <p className="njc-note">{block.note}</p>
              <FixOffer text={block.note} onFix={onFix} />
            </>
          )}

          {/* Pictures draw_image made. Above the words, because the picture IS
              the answer — the sentence under it is the caption. */}
          {block.drawn?.length ? (
            <div className="njc-drawn" data-n={block.drawn.length}>
              {block.drawn.map((d, i) => (
                <figure key={i} className="njc-drawn__one">
                  <img src={d.image} alt="" loading="lazy" />
                  <figcaption>
                    <span>{d.label}</span>
                    <a href={d.image} download={`jarvis-${Date.now()}-${i + 1}.jpg`}>
                      Save
                    </a>
                  </figcaption>
                </figure>
              ))}
            </div>
          ) : null}

          {block.answer && (
            <div className="njc-answer">
              <Markdown text={block.answer} />
            </div>
          )}
          {block.error && (
            <>
              <p className="njc-error">{block.error}</p>
              <FixOffer text={block.error} onFix={onFix} />
            </>
          )}
          {thinking && !block.gate && (
            <p className="njc-thinking">
              <i />
              <i />
              <i />
              <span>{block.steps.length ? "Working out the next step" : "Thinking"}</span>
            </p>
          )}
        </div>
      </div>
    </article>
  );
}

// ---------------------------------------------------------------------------

/** The chat bar — the Studio composer's shape: a card with the field on top and the controls under it. */
function Composer({
  value,
  onChange,
  onSubmit,
  trust,
  onTrust,
  voiceState,
  heard,
  micSupported,
  onMic,
  onBrowser,
  onWatch,
  onScan,
  onForms,
  focus,
  focusOptions,
  onFocus,
  paired,
  busy,
  model,
  onModel,
  media,
  onRemoveMedia,
  onFiles,
  preparing,
  onEnhance,
  goalHint,
  fieldRef,
  docked,
  voiceSlot,
  onAttach,
  notice,
  above,
}: ComposerProps & {
  fieldRef: React.RefObject<HTMLTextAreaElement | null>;
  docked: boolean;
  onAttach: () => void;
  notice?: string;
  above?: ReactNode;
}) {
  const hearing = voiceState === "hearing";
  const wide = useMedia("(min-width: 700px)");
  const [more, setMore] = useState(false);
  const shownText = hearing && heard ? heard : value;
  const canSend = Boolean(value.trim() || media.length) && preparing === 0;

  // Grows with the text up to a ceiling, measured after layout settles.
  useEffect(() => {
    const el = fieldRef.current;
    if (!el) return;
    const fit = () => {
      el.style.height = "auto";
      el.style.height = `${Math.max(docked ? 26 : 56, Math.min(el.scrollHeight, 220))}px`;
    };
    const f = requestAnimationFrame(fit);
    window.addEventListener("resize", fit);
    return () => {
      cancelAnimationFrame(f);
      window.removeEventListener("resize", fit);
    };
  }, [value, docked, fieldRef]);

  // "/" focuses the bar from anywhere; Escape lets go.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      const typing = t?.tagName === "INPUT" || t?.tagName === "TEXTAREA" || t?.isContentEditable;
      if (e.key === "/" && !typing) {
        e.preventDefault();
        fieldRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [fieldRef]);

  return (
    <div className="njc-composer-wrap" data-docked={docked || undefined}>
      {above}
      {notice && <p className="njc-notice">{notice}</p>}
      {/* The one composer (chat-shell/ChatComposer). This is the chat the
          owner is in most, so it is the one that had to end up identical to
          the rest rather than the one allowed to stay special. What is Chat's
          own rides in slots: the media strip and the / skills menu in `above`,
          the browser, screen, form, focus and model controls in `controls`,
          the mic in `trailing`. Listening still freezes the box and shows what
          it heard — that is `readOnly`, not a second textarea. */}
      <ChatComposer
        // The chat IS this page, so Send is its one primary action.
        sendIsPrimary
        // This chat puts its own wake-word mic in `trailing` (it SENDS what it
        // hears); the composer's built-in talk-to-type one would be a second.
        mic={false}
        value={shownText}
        onChange={onChange}
        onSend={onSubmit}
        busy={busy}
        readOnly={hearing}
        canSend={canSend}
        dataAttrs={{ "data-armed": String(canSend), "data-hearing": String(hearing), "data-busy": busy ? "true" : undefined }}
        textareaRef={fieldRef}
        minHeight={docked ? 26 : 56}
        className="njc-composer nj-command"
        placeholder={
          hearing ? "Listening…" : voiceState === "waiting" ? 'Ask for anything, or say "Jarvis"' : "Ask for anything"
        }
        label="Message Jarvis"
        attachLabel={wide ? "Add photo or video" : "Photo"}
        accept="image/*,video/*,audio/*"
        maxAttachments={99}
        onAttachClick={onAttach}
        onAttach={(files) => onFiles(files)}
        onKeyDown={(e) => {
          if (e.key === "Escape") e.currentTarget.blur();
        }}
        above={
          <>
          {(media.length > 0 || preparing > 0) && (
            <div className="njc-composer__media">
              {media.map((m) => (
                <span key={m.id} className="njc-thumb" title={m.trimmed ?? m.name}>
                  <img src={m.thumb} alt={m.name} />
                  {m.kind !== "image" && <em>{m.kind}</em>}
                  <button type="button" onClick={() => onRemoveMedia(m.id)} aria-label={`Remove ${m.name}`}>
                    <Icon.Close width={9} height={9} />
                  </button>
                </span>
              ))}
              {preparing > 0 && <span className="njc-thumb njc-thumb--reading">reading…</span>}
            </div>
          )}
            <SlashSkills text={value} onPick={(skill) => onChange(withSkill(value, skill))} />
            {more && (
              <div className="njc-more" role="group" aria-label="More options" data-skin="chat">
                <div className="njc-more__row">
                  {onBrowser && (
                    <button type="button" onClick={onBrowser} disabled={!paired} className="njc-btn" title={paired ? "Open a browser Jarvis can see and drive" : "Connect this PC first"}>
                      <Icon.Globe width={18} height={18} aria-hidden /> Open a browser
                    </button>
                  )}
                  {onWatch && (
                    <button type="button" onClick={onWatch} data-inert="" className="njc-btn" title="Share your screen and talk to me about what's on it">
                      <Icon.Eye width={18} height={18} aria-hidden /> Watch my screen
                    </button>
                  )}
                  {onScan && (
                    <button type="button" onClick={onScan} className="njc-btn" title="Read what is on your screen and keep what is true">
                      <Icon.File width={18} height={18} aria-hidden /> Save facts from my screen
                    </button>
                  )}
                  {onForms && (
                    <button type="button" onClick={onForms} disabled={!paired} className="njc-btn" title={paired ? "Fill a form on the page from your Profile" : "Connect this PC first"}>
                      <Icon.File width={18} height={18} aria-hidden /> Fill a form
                    </button>
                  )}
                  {onEnhance && (
                    <button type="button" onClick={onEnhance} disabled={!value.trim()} className="njc-btn" title="Set the end goal and turn this into a stronger prompt">
                      <Icon.Sparkles width={18} height={18} aria-hidden /> Improve my prompt
                    </button>
                  )}
                </div>
                <div className="njc-more__row">
                  <span className="njc-more__label">Brain</span>
                  {/* Wrapped so the picker's own flex order stays inside it. */}
                  <span className="njc-model">
                    <ModelPicker value={model} onChange={onModel} up={docked} />
                  </span>
                  {onFocus && focusOptions && focusOptions.length > 0 && (
                    <label className="njc-focus" title={focusHint(focus ?? null)}>
                      <span className="njc-focus__label">About</span>
                      <select
                        className="njc-focus__select"
                        value={focus?.id ?? ""}
                        onChange={(e) => onFocus(focusOptions.find((f) => f.id === e.target.value) ?? null)}
                      >
                        <option value="">Anyone</option>
                        {focusOptions.map((f) => (
                          <option key={f.id} value={f.id}>
                            {f.name}
                            {f.kind === "business" ? " (business)" : ""}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                </div>
                <div className="njc-more__row" role="group" aria-label="How much Jarvis does without asking">
                  <span className="njc-more__label">Trust</span>
                  {TRUSTS.map((t) => (
                    <button key={t.id} type="button" className="njc-btn" aria-pressed={trust === t.id} onClick={() => onTrust(t.id)} title={t.hint}>
                      {t.label}
                    </button>
                  ))}
                  <p className="njc-more__hint">{TRUSTS.find((t) => t.id === trust)?.hint}</p>
                </div>
              </div>
            )}
          </>
        }
        controls={
          <>
            <AppPicker onPick={(title) => {
              onChange(value.trim() ? `${title}: ${value}` : `${title}: `);
              requestAnimationFrame(() => fieldRef.current?.focus());
            }} />
            {wide && docked && onWatch && (
              <button type="button" className="njc-btn" onClick={onWatch} data-inert="" title="Share your screen and talk to me about what's on it">
                <Icon.Eye width={18} height={18} aria-hidden /> Screen
              </button>
            )}
            <button type="button" className="njc-btn" onClick={() => setMore((m) => !m)} aria-expanded={more}>
              More
              <Icon.Chevron width={12} height={12} className={more ? "-rotate-90" : "rotate-90"} aria-hidden />
            </button>
          </>
        }
        trailing={
          <>
            {voiceSlot ? (
              <span>{voiceSlot}</span>
            ) : (
              <button
                type="button"
                onClick={onMic}
                disabled={!micSupported}
                className="njc-icon njc-voice"
                data-on={voiceState !== "off" || undefined}
                data-state={voiceState}
                title={!micSupported ? "This browser cannot listen. Chrome, Edge or Safari can." : voiceState === "off" ? "Talk to Jarvis" : "Stop"}
                aria-label={voiceState === "off" ? "Talk to Jarvis" : "Stop"}
              >
                {voiceState === "off" ? <Icon.Mic width={15} height={15} /> : <Icon.Square width={12} height={12} />}
              </button>
            )}
          </>
        }
      />
      {/* How much it does without asking stays in sight, even with More shut. */}
      <p className="njc-hint">
        {goalHint && onEnhance && (
          <button type="button" onClick={onEnhance}>
            {goalHint}? Set the end goal first
          </button>
        )}
        <button type="button" onClick={() => setMore(true)}>
          Trust: {TRUSTS.find((t) => t.id === trust)?.label}
        </button>
      </p>
    </div>
  );
}
