"use client";

// ---------------------------------------------------------------------------
// The message box on the stage: how the owner talks to Jarvis, the 24/7
// Queue's commander. The box itself is the one every chat has (ChatComposer);
// this holds what is the queue's own:
//
//   pictures  shrunk in the browser (chatMedia.prepareMedia), sent as reference
//             pictures the planner LOOKS at and every filed task keeps
//   model     cloud models only: the queue plans on the server, so the "my
//             subscription" brains (which need the PC) are not offered
// ---------------------------------------------------------------------------

import { useEffect, useState } from "react";
import { ChatComposer } from "../chat-shell/ChatComposer";
import { prepareMedia, type ChatMedia } from "@/lib/new-jarvis/chatMedia";
import { MAX_REFS } from "@/lib/queue247/refs";

const MODEL_KEY = "q247.model:v1";

export function useQueueModel(): [string, (id: string) => void] {
  const [model, setModel] = useState("");
  useEffect(() => {
    try {
      setModel(localStorage.getItem(MODEL_KEY) ?? "");
    } catch {
      /* private mode: Auto */
    }
  }, []);
  const pick = (id: string) => {
    setModel(id);
    try {
      localStorage.setItem(MODEL_KEY, id);
    } catch {
      /* the pick still holds for this visit */
    }
  };
  return [model, pick];
}

export interface Outgoing {
  text: string;
  media: ChatMedia[];
}

export function JarvisComposer({
  onSend,
  busy,
  disabled,
  model,
  onModel,
  inputRef,
}: {
  onSend: (o: Outgoing) => Promise<boolean>;
  busy: boolean;
  disabled: boolean;
  model: string;
  onModel: (id: string) => void;
  inputRef: React.RefObject<HTMLTextAreaElement | null>;
}) {
  const [text, setText] = useState("");
  const [media, setMedia] = useState<ChatMedia[]>([]);
  const [preparing, setPreparing] = useState(0);
  const [problem, setProblem] = useState<string | null>(null);

  // The box quietly leaves out what it can't take, so say what was left out.
  const explain = (list: FileList | null) => {
    if (!list?.length) return;
    const pics = Array.from(list).filter((f) => f.type.startsWith("image/")).length;
    const notes: string[] = [];
    if (pics < list.length) notes.push("Only pictures go in here. Use Recreate a video for clips.");
    if (pics > MAX_REFS - media.length) notes.push(`Up to ${MAX_REFS} pictures per message.`);
    setProblem(notes.length ? notes.join(" ") : null);
  };

  const addFiles = async (files: File[]) => {
    const take = files.slice(0, Math.max(0, MAX_REFS - media.length));
    if (!take.length) return;
    setPreparing((n) => n + take.length);
    for (const f of take) {
      try {
        const m = await prepareMedia(f);
        setMedia((list) => (list.length < MAX_REFS ? [...list, m] : list));
      } catch (e) {
        setProblem((e as Error).message);
      } finally {
        setPreparing((n) => n - 1);
      }
    }
  };

  const send = async () => {
    const t = text.trim();
    if ((!t && !media.length) || busy || preparing) return;
    const ok = await onSend({ text: t, media });
    if (ok) {
      setText("");
      setMedia([]);
      setProblem(null);
    }
  };

  return (
    <div
      onDropCapture={(e) => explain(e.dataTransfer.files)}
      onPasteCapture={(e) => explain(e.clipboardData.files)}
      onChangeCapture={(e) => {
        const el = e.target;
        if (el instanceof HTMLInputElement && el.type === "file") explain(el.files);
      }}
    >
      <ChatComposer
        value={text}
        onChange={setText}
        onSend={() => void send()}
        textareaRef={inputRef}
        busy={busy}
        disabled={disabled}
        canSend={!preparing && Boolean(text.trim() || media.length)}
        placeholder={disabled ? "Jarvis can take orders once the queue is connected." : "Tell Jarvis what you want done…"}
        label="Tell Jarvis what you want done"
        model={{ value: model, onChange: onModel, cloudOnly: true }}
        attachments={media.map((m) => ({ src: m.thumb, name: m.name }))}
        maxAttachments={MAX_REFS}
        attachLabel="Attach reference pictures"
        onAttach={(files) => void addFiles(files)}
        onRemoveAttachment={(n) => setMedia((list) => list.filter((_, i) => i !== n))}
        footnote={problem ? <span role="status">{problem}</span> : preparing ? <span role="status">Reading your picture…</span> : undefined}
      />
    </div>
  );
}
