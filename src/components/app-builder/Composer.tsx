"use client";

// App Builder's side of the one message box (chat-shell/ChatComposer): videos
// are read right here (frames + narration) before anything is sent. The box
// itself, its photo slot, Talk and Send belong to the shared composer.

import { MAX_PROMPT_CHARS } from "@/lib/new-jarvis/promptLimit";
import { useEffect, useRef, useState } from "react";
import { ChatComposer } from "@/components/chat-shell/ChatComposer";
import { ACCEPT, MAX_ITEMS, prepare, type PreparedMedia } from "@/lib/app-builder/media";
import { SlashSkills, withSkill } from "../new-jarvis/SlashSkills";
import { ChatVoiceButton } from "../voice/ChatVoiceButton";
import { useHubVoice } from "../voice/VoiceProvider";

const isMedia = (f: File) => f.type.startsWith("video/") || f.type.startsWith("image/");

/** What was read out of a recording, in words. */
function read(m: PreparedMedia): string {
  return `${m.name}: ${m.duration ? `${Math.round(m.duration)}s, ` : ""}${m.frames.length} frames${m.sound ? " and its sound" : ""}`;
}

interface Props {
  busy: boolean;
  onSend: (text: string, media: PreparedMedia[]) => void;
  placeholder: string;
  /** The big first-screen version. */
  hero?: boolean;
  sendLabel?: string;
  autoFocus?: boolean;
  onTyping?: (length: number) => void;
  /** Lets the parent drop text in (example chips). */
  textRef?: React.MutableRefObject<((t: string) => void) | null>;
}

export function Composer({ busy, onSend, placeholder, hero, sendLabel, autoFocus, onTyping, textRef }: Props) {
  const [text, setText] = useState("");
  const [media, setMedia] = useState<PreparedMedia[]>([]);
  const [reading, setReading] = useState(0);
  const [problem, setProblem] = useState("");
  const box = useRef<HTMLTextAreaElement>(null);
  const hub = useHubVoice();

  useEffect(() => {
    if (autoFocus) box.current?.focus();
  }, [autoFocus]);

  if (textRef) {
    textRef.current = (t: string) => {
      setText(t);
      onTyping?.(t.length);
    };
  }

  const add = (files: File[]) => {
    const usable = files.filter(isMedia);
    if (usable.length < files.length) setProblem("Only videos and pictures can be attached.");
    const room = MAX_ITEMS - media.length - reading;
    if (usable.length > room) setProblem(`Up to ${MAX_ITEMS} attachments at once — the rest were left out.`);
    for (const f of usable.slice(0, Math.max(0, room))) {
      setReading((n) => n + 1);
      void prepare(f)
        .then((m) => setMedia((list) => [...list, m]))
        .catch((e: unknown) => setProblem(e instanceof Error ? e.message : `Couldn't read ${f.name}.`))
        .finally(() => setReading((n) => n - 1));
    }
  };

  const canSend = !busy && reading === 0 && (text.trim().length >= (media.length ? 0 : 3) || media.length > 0);
  const send = () => {
    if (!canSend) return;
    onSend(text.trim(), media);
    setText("");
    setMedia([]);
    setProblem("");
    onTyping?.(0);
  };

  const clips = media.filter((m) => m.kind === "video");

  return (
    <div
      className="ab-say"
      // The shared box keeps only the files it can take; the ones it leaves
      // out are named here rather than vanishing.
      onDropCapture={(e) => {
        if ([...e.dataTransfer.files].some((f) => !isMedia(f))) setProblem("Only videos and pictures can be attached.");
      }}
    >
      <ChatComposer
        value={text}
        onChange={(t) => {
          setText(t);
          onTyping?.(t.length);
        }}
        onSend={send}
        canSend={canSend}
        busy={busy}
        textareaRef={box}
        minHeight={hero ? 96 : 0}
        maxLength={MAX_PROMPT_CHARS}
        placeholder={placeholder}
        label={placeholder}
        accept={ACCEPT}
        attachLabel="Attach a screen recording or pictures of an app or workflow"
        attachments={media.map((m) => ({ src: m.thumb, name: m.name }))}
        // Past the real ceiling `add` says so in words, so the slot stays.
        maxAttachments={99}
        onAttach={add}
        onRemoveAttachment={(n) => setMedia((l) => l.filter((_, i) => i !== n))}
        onPaste={(e) => {
          const files = [...e.clipboardData.files];
          if (files.length) {
            e.preventDefault();
            add(files);
          }
        }}
        above={<SlashSkills text={text} onPick={(skill) => setText(withSkill(text, skill))} />}
        // The hub's voice talks to this agent and reads the answer back. With
        // no hub around it (a framed App Builder), the box's own mic types.
        mic={!hub?.allowed}
        trailing={<ChatVoiceButton size="sm" busy={busy} />}
        sendLabel={hero ? (busy ? (media.length ? "Watching…" : "Waking the agent…") : sendLabel ?? "Start building") : sendLabel}
        footnote={
          reading > 0
            ? `Watching ${reading === 1 ? "your attachment" : `${reading} attachments`}…`
            : clips.length
              ? clips.map(read).join(" · ")
              : undefined
        }
      />
      {problem && (
        <p className="ab-say-note" role="status">
          {problem}
        </p>
      )}
    </div>
  );
}
