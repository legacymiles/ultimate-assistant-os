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

export interface ClearSteps {
  ask: string;
  askHint?: string;
  settings: string;
  settingsHint?: string;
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
  /**
   * Narrow column: keep every control's words, but put them on ONE row.
   *
   * In a 22rem studio column the full-size buttons wrapped — "Add a picture"
   * on its own line, then Talk and Send on a second, three different heights
   * between them. That is what the owner was looking at when he said the chat
   * was ugly (2026-12-26). Compact shortens the attach label and matches all
   * three heights; it never takes a word off a button, because an unlabelled
   * icon is the failure this composer was built to end.
   */
  compact?: boolean;
  mic?: boolean;
  /** Words on the send button, for a page where "send" is not the verb ("Draw it"). */
  sendLabel?: string;
  /** Marks Send as THIS page's one primary action (data-primary). Set it on a
   *  page whose main job is the chat; leave it off where the page's primary is
   *  something else, so a screen never carries two. */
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
  /** "bar" is the one-line-dock look every chat uses. "clear" is the numbered two-step page the owner picked for Styleprint: 1 say it, 2 settings, then one big button. */
  layout?: "bar" | "clear";
  /** The step wording for layout "clear". */
  clear?: ClearSteps;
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
  compact = false,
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
  layout = "bar",
  clear,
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
  // What the attach button says once something is on it. "3 pictures" is wrong
  // when one of them is a song, so the noun follows what is really attached.
  const attachedLabel = shown.every((a) => (a.kind ?? "image") === "image")
    ? `${attachments.length} picture${attachments.length > 1 ? "s" : ""}`
    : `${attachments.length} attached`;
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
    if (canSend) onSend();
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

  // The pieces both layouts share. Written once, placed by the layout.
  const thumbsEl = (
    <>
      {shown.length ? (
        <ul className="flex flex-wrap gap-2 px-3 pt-3">
          {shown.map((a, n) => (
            <li key={`${n}-${a.src.slice(24, 48)}`} className="relative">
              {a.kind === "video" ? (
                <video
                  src={a.src}
                  muted
                  playsInline
                  aria-label={a.name ?? `Attached clip ${n + 1}`}
                  className="h-16 w-16 rounded-lg border border-line object-cover"
                />
              ) : a.kind === "file" ? (
                <span className="grid h-16 w-16 place-items-center rounded-lg border border-line px-1 text-center text-[10px] leading-tight text-ink-muted">
                  <span className="line-clamp-3 break-all">{a.name ?? "file"}</span>
                </span>
              ) : (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={a.src}
                  alt={a.name ?? `Attached picture ${n + 1}`}
                  className="h-16 w-16 rounded-lg border border-line object-cover"
                />
              )}
              {onRemoveAttachment ? (
                <button
                  type="button"
                  onClick={() => onRemoveAttachment(n)}
                  aria-label={`Remove ${a.name ?? `picture ${n + 1}`}`}
                  className="absolute -right-1.5 -top-1.5 grid h-5 w-5 place-items-center rounded-full border border-line bg-elevated text-[11px] leading-none text-ink-muted transition hover:text-ink"
                >
                  ×
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
    </>
  );
  const fieldEl = (
    <>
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
        className="block w-full resize-none bg-transparent px-4 pb-2 pt-3.5 text-[14px] leading-6 text-ink outline-none placeholder:text-ink-faint disabled:opacity-60"
      />
    </>
  );
  const attachEl = (
    <>
        {canAttach ? (
          <>
            <input
              ref={file}
              type="file"
              accept={accept}
              multiple
              // A visually hidden input is still an input: without a name, axe
              // reports it as a critical "form elements must have labels", and
              // a screen reader reaches an unexplained control. The visible
              // button beside it is the label sighted people get.
              aria-label="Attach a picture or a file"
              className="sr-only"
              onChange={(e) => {
                take(e.target.files);
                if (file.current) file.current.value = "";
              }}
            />
            {/* The Obvious Features Law, in one control. This was a 32px
                circle holding a bare grey "+" with no words, and the owner's
                report was simply "i cant even see the button for uploading
                images in the chat". A picture is the main thing you bring to
                an image chat; it gets a real button that says so. */}
            <button
              type="button"
              onClick={() => (onAttachClick ? onAttachClick() : file.current?.click())}
              disabled={disabled || full}
              title={full ? `${maxAttachments} is the most one message can carry.` : attachLabel}
              className={`inline-flex shrink-0 items-center gap-2 rounded-full border border-line bg-elevated font-medium text-ink transition hover:border-brand hover:bg-brand/10 hover:text-brand disabled:opacity-40 ${
                compact ? "h-11 gap-1.5 px-2.5 text-[14px]" : "h-10 px-3.5 text-[15px] sm:px-4"
              }`}
            >
              <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden>
                <rect x="2.25" y="3.75" width="13.5" height="10.5" rx="2" stroke="currentColor" strokeWidth="1.5" />
                <circle cx="6.75" cy="7.5" r="1.25" fill="currentColor" />
                <path d="m3 12.25 3.5-3 2.75 2.25L12 9l3 3.25" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              <span>{attachments.length ? attachedLabel : compact ? "Picture" : attachLabel}</span>
            </button>
          </>
        ) : null}
    </>
  );
  const micEl = (
    <>
          {mic ? (
            <button
              type="button"
              onClick={pressMic}
              title={talk.on ? "Stop listening" : "Talk instead of typing"}
              aria-label={talk.on ? "Stop listening" : "Talk instead of typing"}
              aria-pressed={talk.on}
              data-on={talk.on || undefined}
              className={`inline-flex shrink-0 items-center gap-2 rounded-full border font-medium transition ${
                compact ? "h-11 gap-1.5 px-2.5 text-[14px]" : "h-10 px-3.5 text-[15px] sm:px-4"
              } ${
                talk.on
                  ? "border-brand bg-brand/15 text-brand"
                  : "border-line bg-elevated text-ink hover:border-brand hover:bg-brand/10 hover:text-brand"
              }`}
            >
              {talk.on ? (
                <span className="block h-2.5 w-2.5 animate-pulse rounded-[2px] bg-current" aria-hidden />
              ) : (
                <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden>
                  <rect x="6.5" y="2.25" width="5" height="8.5" rx="2.5" stroke="currentColor" strokeWidth="1.5" />
                  <path d="M4 8.25a5 5 0 0 0 10 0M9 13.25v2.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                </svg>
              )}
              <span>{talk.on ? "Listening" : "Talk"}</span>
            </button>
          ) : null}
    </>
  );
  const sendEl = (
    <>
          {/* While a turn runs, the one button calls it off rather than sitting
              there as a spinner you cannot press. Without `onStop` it is the
              spinner, because there is nothing to stop. Both buttons are the
              same height as attach, and both say what they do: an unlabelled
              icon is not a control. */}
          {busy && onStop ? (
            <button
              type="button"
              onClick={onStop}
              title="Stop"
              className="inline-flex h-10 shrink-0 items-center gap-2 rounded-full border border-line bg-elevated px-3.5 text-sm font-medium text-ink transition hover:border-brand hover:bg-brand/10 hover:text-brand sm:px-4"
            >
              <span className="block h-2.5 w-2.5 rounded-[2px] bg-current" aria-hidden />
              <span>Stop</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={send}
              disabled={!canSend}
              data-primary={sendIsPrimary ? "" : undefined}
              title={sendLabel}
              className={`chat-send relative inline-flex shrink-0 items-center gap-2 overflow-hidden font-bold tracking-wide text-white shadow-[0_10px_30px_rgba(124,92,255,.42)] transition hover:brightness-110 disabled:text-ink-faint disabled:shadow-none ${
                compact ? "h-11 gap-1.5 rounded-full px-4 text-[14px]" : "h-12 rounded-2xl px-5 text-[16px] sm:px-6"
              }`}
            >
              {/* The sheen is what tells the eye this is the one thing to press.
                  Reduced-motion users get the button without the movement. */}
              <span className="chat-send-sheen" aria-hidden />
              <span className="relative">{sendLabel}</span>
              {busy ? (
                <span className="block h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" />
              ) : (
                <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden>
                  <path d="M8 13V3.5M3.75 7.5 8 3.25l4.25 4.25" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              )}
            </button>
          )}
    </>
  );
  const footEl = (
    <>
      {talk.error || micNote ? (
        <p className="border-t border-line-soft px-4 py-2 text-[15px] text-brand">{talk.error || micNote}</p>
      ) : footnote ? (
        <p className="border-t border-line-soft px-4 py-2 text-[15px] text-ink-muted">{footnote}</p>
      ) : null}
    </>
  );

  if (layout === "clear") {
    return (
      <div
        className={`chat-composer chat-clear relative rounded-2xl border transition ${over ? "border-brand" : "border-line"} ${className}`}
        {...dataAttrs}
        {...dragProps}
      >
        {overlay}
        {thumbsEl}
        {above}
        <label className="sr-only" htmlFor={boxId}>
          {label}
        </label>
        <section className="cc-step">
          <header className="cc-steplabel">
            <span className="cc-num">1</span>
            <h3>{clear?.ask ?? "What do you want?"}</h3>
            {clear?.askHint ? <span>{clear.askHint}</span> : null}
          </header>
          {fieldEl}
          <div className="cc-attach">{attachEl}</div>
        </section>
        <section className="cc-step">
          <header className="cc-steplabel">
            <span className="cc-num">2</span>
            <h3>{clear?.settings ?? "Settings"}</h3>
            {clear?.settingsHint ? <span>{clear.settingsHint}</span> : null}
          </header>
          <div className="cc-settings">{controls}</div>
        </section>
        <div className="cc-go">
          {micEl}
          {trailing}
          {sendEl}
        </div>
        {footEl}
      </div>
    );
  }

  return (
    <div
      className={`chat-composer relative rounded-2xl border transition ${over ? "border-brand" : "border-line"} ${className}`}
      {...dataAttrs}
      {...dragProps}
    >
      {overlay}
      {thumbsEl}
      {above}
      <label className="sr-only" htmlFor={boxId}>
        {label}
      </label>
      {fieldEl}
      {/* compact: in a 22rem studio column the full-size controls wrapped onto
          two ragged rows. One row, no wrap, same height on all three. */}
      <div className={compact ? "flex flex-nowrap items-center gap-1.5 px-2 pb-2" : "flex flex-wrap items-center gap-2 px-3 pb-3"}>
        {attachEl}
        {controls}
        <span className="ml-auto flex shrink-0 items-center gap-2">
          {micEl}
          {trailing}
          {sendEl}
        </span>
      </div>
      {footEl}
    </div>
  );
}
