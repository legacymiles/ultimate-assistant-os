"use client";

// ---------------------------------------------------------------------------
// THE composer. One shape for every chat the owner has.
//
// The owner's rule, 17 Dec 2026: *"most of the chat harnesses should look the
// same … it is a minimal chat interface where users can add images and then u
// see the image. as u type the chatbar gets bigger … there is pretty much 1
// way this jarvis chat harness should look. lets keep the look universal so
// theres no more confusion on that either on any of my apps."*
//
// Before this file there were a dozen hand-rolled composers — each with its own
// auto-grow textarea, its own attach button, its own idea of where the model
// picker goes (image-studio/inspire/Chat.tsx, jarvis/ChatTab.tsx,
// jarvis/SheetDirector.tsx, styleprint/PictureAgent.tsx and more). That is why
// no two chats looked alike and why a model added in one place never appeared
// in another. The fix is not a thirteenth: it is this one, adopted page by page.
//
// What it is, and nothing more:
//
//   a growing box        — it starts one line and grows with the text to a
//                          ceiling, then scrolls. Never a fixed `rows={3}`
//                          well you type into the middle of.
//   pictures you see     — attachments are thumbnails above the bar, each
//                          removable. Drag a file onto it or paste one.
//   a dock               — one row under the text: attach on the left, the
//                          page's own controls beside it, send on the right.
//                          The model picker goes in `controls`, so every chat
//                          offers the SAME list (src/lib/new-jarvis/chatModels).
//
// It owns no state but the textarea's height and the drag highlight. The text,
// the attachments and what sending means all belong to the page — this is the
// look and the keyboard behaviour, not a chat engine.
//
// Pages that need more than this get a SLOT, never a fork: `above` for a
// page's own tiles (Chat's named references carry badges and an @token, which
// a plain thumbnail cannot), `overlay` for something drawn inside the border
// (the pane's BorderBeam), `controls` and `trailing` for its own dock buttons,
// `onStop` for a turn you can call off. Keep adding props here; do not copy
// this file.
//
// The look is LOCKED: First Light, the owner's pick of 2026-12-29 ("it needs to
// have 1 look" · "lock in First Light and build it in every app"). It lives in
// ./first-light.css and it is the same on a dark studio and a paper page. A host
// gives this box a place to stand; it never gives it a skin.
// ---------------------------------------------------------------------------

import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type ClipboardEvent as ReactClipboardEvent,
  type FocusEvent as ReactFocusEvent,
  type DragEvent as ReactDragEvent,
  type ReactNode,
  type RefObject,
} from "react";
import { useDictation } from "@/lib/new-jarvis/useDictation";
import { njChat } from "@/lib/fonts";
import { ModelPicker } from "@/components/new-jarvis/ModelPicker";
import "./first-light.css";

/** The tallest the box grows before it scrolls instead. About nine lines. */
const MAX_HEIGHT = 240;

/**
 * One attached thing. A bare string is a picture, which is every caller that
 * only ever takes pictures; the object form is for a chat that also takes
 * clips or a track, where an `<img>` would show a broken frame.
 */
export interface ChatAttachment {
  /** A data URL or an object URL. */
  src: string;
  /** Shown under a clip and used in the remove button's label. */
  name?: string;
  kind?: "image" | "video" | "file";
}

/**
 * Does this file match what the attach button asked for?
 *
 * Exported because the accept list is the thing that silently drops a file:
 * the first version filtered `image/*` whatever `accept` said, so a pane that
 * took clips showed the owner nothing when they attached one.
 */
export function fileMatchesAccept(file: File, accept: string): boolean {
  const name = file.name.toLowerCase();
  return accept
    .split(",")
    .map((t) => t.trim().toLowerCase())
    .filter(Boolean)
    .some((token) => {
      if (token === "*/*" || token === "*") return true;
      if (token.startsWith(".")) return name.endsWith(token);
      if (token.endsWith("/*")) return file.type.startsWith(`${token.slice(0, -1)}`);
      return file.type === token;
    });
}

function asAttachment(a: string | ChatAttachment): ChatAttachment {
  return typeof a === "string" ? { src: a, kind: "image" } : { kind: "image", ...a };
}

export interface ChatComposerProps {
  value: string;
  onChange: (v: string) => void;
  /** Enter, or the send button. Never called while `busy` or with nothing to send. */
  onSend: () => void;
  placeholder?: string;
  /** A turn is in flight: the box stays readable, the button becomes a stop/spinner. */
  busy?: boolean;
  disabled?: boolean;
  /** Pictures already attached. Shown as thumbnails above the bar. */
  attachments?: (string | ChatAttachment)[];
  /** Given files from the button, a drop or a paste. Omit to hide the attach button. */
  onAttach?: (files: File[]) => void;
  /**
   * Press the attach button instead of opening a file dialog here.
   *
   * Chat's picker belongs to the shell around it — it trims a clip and reads a
   * track before either becomes an attachment — so that chat hands the press
   * back rather than letting this component open a second, dumber dialog.
   * Drops and pastes still arrive through `onAttach`.
   */
  onAttachClick?: () => void;
  onRemoveAttachment?: (index: number) => void;
  /** Most pictures one message may carry. The attach button disables at the ceiling. */
  maxAttachments?: number;
  /** What the attach button takes, as an `accept` attribute. Also filters drops and pastes. */
  accept?: string;
  /**
   * Words on the attach button. Never an icon alone — see the button itself.
   *
   * The wording is the only part a page chooses: "Add a picture" by default,
   * and a chat that takes more than pictures says what it takes ("Image, clip
   * or audio"). Leaving the words off is not an option any more — the bare +
   * is what the owner could not find.
   */
  attachLabel?: string;
  /** The page's own controls, in the dock beside attach — the model picker belongs here. */
  controls?: ReactNode;
  /** The dock's right end, just before send: a mic, a voice avatar. */
  trailing?: ReactNode;
  /**
   * The built-in talk-to-type mic. ON everywhere by default.
   *
   * The owner, 2026-12-25: *"all chats should have a mic so i can just talk to
   * it."* Only two chats had one, so every pane that mounts this composer —
   * which is all of them — gets it here rather than each one remembering.
   * Pass false only where the page already puts its own mic in `trailing`.
   */
  mic?: boolean;
  /** Words on the send button, for a page where "send" is not the verb ("Draw it"). */
  sendLabel?: string;
  /**
   * Marks Send as THIS page's one primary action (data-primary). Set it on a
   * page whose main job is the chat; leave it off where the page's primary is
   * something else, so a screen never carries two.
   */
  sendIsPrimary?: boolean;
  /** One line under the dock: what this will cost, why it is disabled, what went wrong. */
  footnote?: ReactNode;
  /**
   * Above the box, where the built-in thumbnails would go. A page with richer
   * tiles of its own (Chat's numbered, nameable references) passes them here
   * and leaves `attachments` empty, so it keeps what its tiles can do.
   */
  above?: ReactNode;
  /** Drawn inside the bordered box, for something absolutely positioned (a BorderBeam). */
  overlay?: ReactNode;
  /** Call the turn off. With this, the send button becomes a stop button while busy. */
  onStop?: () => void;
  /** The page's own handle on the box: caret work, focus, dictation. */
  textareaRef?: RefObject<HTMLTextAreaElement | null>;
  /**
   * Runs before the composer's own Enter handling. Call `preventDefault()` to
   * keep the key — that is how a page with an open @mention menu makes Enter
   * pick a row instead of sending.
   */
  onKeyDown?: (e: ReactKeyboardEvent<HTMLTextAreaElement>) => void;
  onClick?: (e: ReactMouseEvent<HTMLTextAreaElement>) => void;
  onBlur?: (e: ReactFocusEvent<HTMLTextAreaElement>) => void;
  onFocus?: (e: ReactFocusEvent<HTMLTextAreaElement>) => void;
  /** Runs before the composer takes pictures off the clipboard. */
  onPaste?: (e: ReactClipboardEvent<HTMLTextAreaElement>) => void;
  maxLength?: number;
  /** The box cannot shrink below this many pixels. Chat's hero bar is taller than its docked one. */
  minHeight?: number;
  /**
   * The page's own answer to "is there anything to send?", when words and the
   * built-in attachments are not the whole story — Chat can send on media
   * alone, and cannot send while a clip is still being read.
   */
  canSend?: boolean;
  /** `data-*` the page's CSS keys off, set on the composer's outer box. */
  dataAttrs?: Record<string, string | undefined>;
  /** Readable, not typeable — Chat while it is listening, showing what it heard. */
  readOnly?: boolean;
  /** Said to screen readers, since the box itself carries no visible label. */
  label?: string;
  className?: string;
  /**
   * The router: which model answers. Every chat that thinks passes this, so the
   * same list sits in the same place everywhere. Left out only where no model
   * is involved, because a picker that changes nothing is a lie.
   */
  model?: { value: string; onChange: (id: string) => void; cloudOnly?: boolean };
}

export function ChatComposer({
  value,
  onChange,
  onSend,
  placeholder = "Ask for anything…",
  busy = false,
  disabled = false,
  attachments = [],
  onAttach,
  onAttachClick,
  onRemoveAttachment,
  maxAttachments = 3,
  accept = "image/*",
  attachLabel = "Add a picture",
  controls,
  trailing,
  mic = true,
  sendLabel = "Send",
  sendIsPrimary = false,
  footnote,
  above,
  overlay,
  onStop,
  textareaRef,
  onKeyDown,
  onClick,
  onBlur,
  onFocus,
  onPaste,
  maxLength,
  minHeight = 0,
  readOnly = false,
  canSend: canSendProp,
  dataAttrs,
  label = "Your message",
  className = "",
  model,
}: ChatComposerProps) {
  const own = useRef<HTMLTextAreaElement>(null);
  const box = textareaRef ?? own;
  const file = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  // Two chats can sit on one page (the Jarvis shell beside a studio's pane),
  // and a hardcoded id made the second box's label point at the first.
  const boxId = useId();

  // Talk to type. The browser does the listening, so it works the same on every
  // model — including one that takes no audio, which is when the owner found
  // the old mic greyed out and unclickable. Words land in the box; nothing is
  // sent until he presses Send.
  const valueRef = useRef(value);
  valueRef.current = value;
  const talk = useDictation(
    () => valueRef.current,
    (next) => onChange(next),
  );
  const [micNote, setMicNote] = useState("");
  const pressMic = () => {
    // Never a disabled mic. A control that cannot be pressed and does not say
    // why is the dead end he reported; this one answers.
    if (!talk.supported) {
      setMicNote("This browser can't listen. Chrome, Edge or Safari can — or keep typing, it all works the same.");
      return;
    }
    setMicNote("");
    talk.toggle();
  };

  const shown = attachments.map(asAttachment);
  const full = attachments.length >= maxAttachments;
  // The word on the photo slot says what this chat really takes.
  const slotWord = /video|audio|\*\/\*|\.(mp3|wav)/.test(accept) ? "Photo or clip" : "Photo";
  const canAttach = Boolean(onAttach || onAttachClick);
  const canSend = !busy && !disabled && (canSendProp ?? Boolean(value.trim() || attachments.length));

  // Grow with the text. Reset to auto first or the box can only ever get
  // taller — scrollHeight includes the height we already set.
  useEffect(() => {
    const fit = () => {
      const el = box.current;
      if (!el) return;
      el.style.height = "auto";
      el.style.height = `${Math.max(minHeight, Math.min(el.scrollHeight, MAX_HEIGHT))}px`;
      el.style.overflowY = el.scrollHeight > MAX_HEIGHT ? "auto" : "hidden";
    };
    // After layout, not during it: measured too early the box comes back one
    // line tall and stays there until the next keystroke.
    const f = requestAnimationFrame(fit);
    window.addEventListener("resize", fit);
    return () => {
      cancelAnimationFrame(f);
      window.removeEventListener("resize", fit);
    };
  }, [box, value, attachments.length, minHeight]);

  const take = useCallback(
    (list: FileList | File[] | null | undefined) => {
      if (!onAttach || !list) return;
      const keep = Array.from(list).filter((f) => fileMatchesAccept(f, accept));
      if (keep.length) onAttach(keep.slice(0, Math.max(0, maxAttachments - attachments.length)));
    },
    [onAttach, accept, maxAttachments, attachments.length],
  );

  const send = () => {
    if (!canSend) return;
    // The mic remembers what was in the box when it opened, so left running it
    // would put the sent message straight back with the next word it heard.
    talk.stop();
    onSend();
  };


  const dragProps = {
    onDragOver: (e: ReactDragEvent<HTMLDivElement>) => {
      if (!onAttach) return;
      e.preventDefault();
      setOver(true);
    },
    onDragLeave: () => setOver(false),
    onDrop: (e: ReactDragEvent<HTMLDivElement>) => {
      if (!onAttach) return;
      e.preventDefault();
      setOver(false);
      take(e.dataTransfer.files);
    },
  };

  return (
    <div
      className={`chat-composer ${njChat.variable} ${className}`}
      data-skin="chat"
      data-over={over || undefined}
      {...dataAttrs}
      {...dragProps}
    >
      {overlay}
      {above}
      <label className="sr-only" htmlFor={boxId}>
        {label}
      </label>
      {talk.on ? (
        <div className="cc-wave" aria-hidden>
          {Array.from({ length: 24 }, (_, i) => (
            <i key={i} style={{ animationDuration: `${380 + ((i * 97) % 340)}ms` }} />
          ))}
        </div>
      ) : null}
      <div className="cc-top" data-attach={canAttach || undefined} data-many={shown.length > 1 || undefined}>
        {canAttach || shown.length ? (
          <div className="cc-shots">
            {shown.map((a, n) => (
              <button
                key={`${n}-${a.src.slice(24, 48)}`}
                type="button"
                className="cc-shot"
                disabled={!onRemoveAttachment}
                onClick={() => onRemoveAttachment?.(n)}
                aria-label={`Remove ${a.name ?? (a.kind === "video" ? `clip ${n + 1}` : `picture ${n + 1}`)}`}
              >
                {a.kind === "video" ? (
                  <video src={a.src} muted playsInline aria-hidden />
                ) : a.kind === "file" ? (
                  <span className="cc-shot__file">{a.name ?? "file"}</span>
                ) : (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img src={a.src} alt={a.name ?? `Attached picture ${n + 1}`} />
                )}
                {onRemoveAttachment ? <em>Remove</em> : null}
              </button>
            ))}
            {canAttach && !full ? (
              <button
                type="button"
                className="cc-slot"
                // The Obvious Features Law: the place a picture goes is a slot
                // you can see, in every chat, with its word on it.
                onClick={() => (onAttachClick ? onAttachClick() : file.current?.click())}
                disabled={disabled}
                title={attachLabel}
                aria-label={attachLabel}
              >
                <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <rect x="2.5" y="4" width="15" height="12" rx="2.5" />
                  <circle cx="7" cy="8.3" r="1.3" />
                  <path d="m3.5 14 4-3.6 3 2.6 2.5-2.4 4 3.6" />
                </svg>
                <span>{shown.length ? "Add more" : slotWord}</span>
              </button>
            ) : null}
            {canAttach ? (
              <input
                ref={file}
                type="file"
                accept={accept}
                multiple
                tabIndex={-1}
                // Hidden, but still an input: without a name axe reports a
                // critical, and a screen reader meets an unexplained control.
                aria-label="Attach a picture or a file"
                className="sr-only"
                onChange={(e) => {
                  take(e.target.files);
                  if (file.current) file.current.value = "";
                }}
              />
            ) : null}
          </div>
        ) : null}
        <textarea
          id={boxId}
          ref={box}
          rows={1}
          value={value}
          disabled={disabled}
          readOnly={readOnly}
          placeholder={placeholder}
          {...(maxLength ? { maxLength } : {})}
          onChange={(e) => onChange(e.target.value)}
          onClick={onClick}
          onBlur={onBlur}
          onFocus={onFocus}
          onPaste={(e) => {
            onPaste?.(e);
            if (e.defaultPrevented) return;
            const pics = Array.from(e.clipboardData.files).filter((f) => fileMatchesAccept(f, accept));
            if (pics.length) {
              e.preventDefault();
              take(pics);
            }
          }}
          onKeyDown={(e) => {
            // The page first: an open @mention or /skill menu owns Enter and the
            // arrows while it is up, and says so by preventing the default.
            onKeyDown?.(e);
            if (e.defaultPrevented) return;
            // Enter sends; Shift+Enter is a new line. The one convention every
            // chat the owner uses already follows.
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              send();
            }
          }}
          className="cc-field"
        />
      </div>
      <div className="cc-bar">
        {mic ? (
          <button type="button" onClick={pressMic} title={talk.on ? "Stop listening" : "Talk instead of typing"} aria-pressed={talk.on} className="jv-btn">
            {talk.on ? (
              <svg viewBox="0 0 20 20" fill="currentColor" aria-hidden>
                <rect x="5.5" y="5.5" width="9" height="9" rx="1.5" />
              </svg>
            ) : (
              <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <rect x="7.2" y="2.5" width="5.6" height="9.5" rx="2.8" />
                <path d="M4.5 9.5a5.5 5.5 0 0 0 11 0M10 15v2.5" />
              </svg>
            )}
            <span>{talk.on ? "Stop" : "Talk"}</span>
          </button>
        ) : null}
        {model ? <ModelPicker value={model.value} onChange={model.onChange} cloudOnly={model.cloudOnly} up className="jv-btn cc-router" /> : null}
        {controls ? <div className="cc-extras">{controls}</div> : null}
        <span className="cc-end">
          {trailing}
          {/* While a turn runs, the one button calls it off rather than sitting
              there as a spinner you cannot press. Without `onStop` it is the
              spinner, because there is nothing to stop. */}
          {busy && onStop ? (
            <button type="button" onClick={onStop} title="Stop" className="jv-btn jv-go">
              <span>Stop</span>
              <svg viewBox="0 0 20 20" fill="currentColor" aria-hidden>
                <rect x="5.5" y="5.5" width="9" height="9" rx="1.5" />
              </svg>
            </button>
          ) : (
            <button
              type="button"
              // Not `disabled`: that leaves the tab order, so Send could not be
              // reached by keyboard. It says it is unavailable instead, and a
              // press with nothing typed puts the cursor where the words go.
              onClick={() => (canSend ? send() : box.current?.focus())}
              aria-disabled={canSend ? undefined : true}
              data-primary={sendIsPrimary ? "" : undefined}
              title={sendLabel}
              className="chat-send jv-btn jv-go"
            >
              <span>{sendLabel}</span>
              {busy ? (
                <span className="cc-spin" aria-hidden />
              ) : (
                <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d="M10 16V4.5M5 9.2l5-5 5 5" />
                </svg>
              )}
            </button>
          )}
        </span>
      </div>
      {talk.error || micNote ? (
        <p className="cc-foot" data-warn>
          {talk.error || micNote}
        </p>
      ) : footnote ? (
        <div className="cc-foot">{footnote}</div>
      ) : null}
    </div>
  );
}
