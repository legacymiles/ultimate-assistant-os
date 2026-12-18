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
// Before this file there were eight hand-rolled composers — each with its own
// auto-grow textarea, its own attach button, its own idea of where the model
// picker goes (image-studio/inspire/Chat.tsx, jarvis/ChatTab.tsx,
// jarvis/SheetDirector.tsx, styleprint/PictureAgent.tsx and more). That is why
// no two chats looked alike and why a model added in one place never appeared
// in another. The fix is not a ninth: it is this one, adopted page by page.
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
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";

/** The tallest the box grows before it scrolls instead. About nine lines. */
const MAX_HEIGHT = 240;

export interface ChatComposerProps {
  value: string;
  onChange: (v: string) => void;
  /** Enter, or the send button. Never called while `busy` or with nothing to send. */
  onSend: () => void;
  placeholder?: string;
  /** A turn is in flight: the box stays readable, the button becomes a stop/spinner. */
  busy?: boolean;
  disabled?: boolean;
  /** Pictures already attached, as data URLs. Shown as thumbnails above the bar. */
  attachments?: string[];
  /** Given files from the button, a drop or a paste. Omit to hide the attach button. */
  onAttach?: (files: File[]) => void;
  onRemoveAttachment?: (index: number) => void;
  /** Most pictures one message may carry. The attach button disables at the ceiling. */
  maxAttachments?: number;
  /** Words on the attach button. Never an icon alone -- see the button itself. */
  attachLabel?: string;
  /** The page's own controls, in the dock beside attach — the model picker belongs here. */
  controls?: ReactNode;
  /** Words on the send button, for a page where "send" is not the verb ("Draw it"). */
  sendLabel?: string;
  /** One line under the dock: what this will cost, why it is disabled, what went wrong. */
  footnote?: ReactNode;
  /** Said to screen readers, since the box itself carries no visible label. */
  label?: string;
  className?: string;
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
  onRemoveAttachment,
  maxAttachments = 3,
  attachLabel = "Add a picture",
  controls,
  sendLabel = "Send",
  footnote,
  label = "Your message",
  className = "",
}: ChatComposerProps) {
  const box = useRef<HTMLTextAreaElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);

  const full = attachments.length >= maxAttachments;
  const canSend = !busy && !disabled && Boolean(value.trim() || attachments.length);

  // Grow with the text. Reset to auto first or the box can only ever get
  // taller — scrollHeight includes the height we already set.
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, MAX_HEIGHT)}px`;
    el.style.overflowY = el.scrollHeight > MAX_HEIGHT ? "auto" : "hidden";
  }, [value, attachments.length]);

  const take = useCallback(
    (list: FileList | File[] | null | undefined) => {
      if (!onAttach || !list) return;
      const pics = Array.from(list).filter((f) => f.type.startsWith("image/"));
      if (pics.length) onAttach(pics.slice(0, Math.max(0, maxAttachments - attachments.length)));
    },
    [onAttach, maxAttachments, attachments.length],
  );

  const send = () => {
    if (canSend) onSend();
  };

  return (
    <div
      className={`chat-composer rounded-2xl border transition ${over ? "border-brand" : "border-line"} ${className}`}
      onDragOver={(e) => {
        if (!onAttach) return;
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        if (!onAttach) return;
        e.preventDefault();
        setOver(false);
        take(e.dataTransfer.files);
      }}
    >
      {/* The pictures, before they are sent. An attachment you cannot see or
          take off is the thing that sends the wrong photo. */}
      {attachments.length ? (
        <ul className="flex flex-wrap gap-2 px-3 pt-3">
          {attachments.map((src, n) => (
            <li key={`${n}-${src.slice(24, 48)}`} className="relative">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={src} alt={`Attached picture ${n + 1}`} className="h-16 w-16 rounded-lg border border-line object-cover" />
              {onRemoveAttachment ? (
                <button
                  type="button"
                  onClick={() => onRemoveAttachment(n)}
                  aria-label={`Remove picture ${n + 1}`}
                  className="absolute -right-1.5 -top-1.5 grid h-5 w-5 place-items-center rounded-full border border-line bg-elevated text-[11px] leading-none text-ink-muted transition hover:text-ink"
                >
                  ×
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}

      <label className="sr-only" htmlFor="chat-composer-box">
        {label}
      </label>
      <textarea
        id="chat-composer-box"
        ref={box}
        rows={1}
        value={value}
        disabled={disabled}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        onPaste={(e) => {
          const pics = Array.from(e.clipboardData.files).filter((f) => f.type.startsWith("image/"));
          if (pics.length) {
            e.preventDefault();
            take(pics);
          }
        }}
        onKeyDown={(e) => {
          // Enter sends; Shift+Enter is a new line. The one convention every
          // chat the owner uses already follows.
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            send();
          }
        }}
        className="block w-full resize-none bg-transparent px-4 pb-2 pt-3.5 text-[14px] leading-6 text-ink outline-none placeholder:text-ink-faint disabled:opacity-60"
      />

      <div className="flex items-center gap-2 px-3 pb-3">
        {onAttach ? (
          <>
            <input
              ref={file}
              type="file"
              accept="image/*"
              multiple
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
              onClick={() => file.current?.click()}
              disabled={disabled || full}
              title={full ? `${maxAttachments} pictures is the most one message can carry.` : "Add a picture to work from"}
              className="inline-flex h-10 shrink-0 items-center gap-2 rounded-full border border-line bg-elevated px-3.5 text-sm font-medium text-ink transition hover:border-brand hover:bg-brand/10 hover:text-brand disabled:opacity-40 sm:px-4"
            >
              <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden>
                <rect x="2.25" y="3.75" width="13.5" height="10.5" rx="2" stroke="currentColor" strokeWidth="1.5" />
                <circle cx="6.75" cy="7.5" r="1.25" fill="currentColor" />
                <path d="m3 12.25 3.5-3 2.75 2.25L12 9l3 3.25" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              <span>{attachments.length ? `${attachments.length} picture${attachments.length > 1 ? "s" : ""}` : attachLabel}</span>
            </button>
          </>
        ) : null}

        {controls}

        <button
          type="button"
          onClick={send}
          disabled={!canSend}
          aria-label={sendLabel}
          className="ml-auto inline-flex h-10 shrink-0 items-center gap-2 rounded-full bg-brand px-4 text-sm font-semibold text-white transition hover:bg-brand-2 disabled:bg-elevated disabled:text-ink-faint sm:px-5"
        >
          <span>{sendLabel}</span>
          {busy ? (
            <span className="block h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" />
          ) : (
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden>
              <path d="M8 13V3.5M3.75 7.5 8 3.25l4.25 4.25" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          )}
        </button>
      </div>

      {footnote ? <p className="border-t border-line-soft px-4 py-2 text-[11px] text-ink-faint">{footnote}</p> : null}
    </div>
  );
}
