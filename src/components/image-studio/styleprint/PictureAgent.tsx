"use client";

// ---------------------------------------------------------------------------
// The picture chat: "what shall we make in this style?"
//
// Deliberately NOT the Style Director. The Director edits the fourteen fields
// of a look; this one never touches them. The style is already chosen, and the
// only thing being decided here is the subject — who is in the picture, where,
// doing what. Keeping the two apart is what stops a conversation about a
// subject quietly rewriting someone else's style.
//
// Three things the owner asked for on 16 Dec 2026, and why each is here:
//
//   * ATTACH A PICTURE. "it should be a cool chat harness users can upload a
//     image to and talk to." The attachment is read for WHAT IS IN IT — your
//     dog, your street, your friend — and that becomes the subject. It is not
//     a style reference: the style is already decided, and saying so in the
//     panel is the difference between a feature and a surprise.
//   * A BRAIN DROPDOWN. Free first and free by default (brains.ts). A paid
//     pick says what it costs on the control itself, before it is used.
//   * A REAL THREAD. It keeps the conversation, it scrolls, and it says what
//     it is doing. The old version was one input and one line of reply.
//
// Every answer still ends in a real subject line you can see and edit before a
// picture is drawn. With no AI key the agent says so and your own words are
// used verbatim, which still works — it is one fewer conversation, not a dead
// button.
// ---------------------------------------------------------------------------

import { useRef, useState } from "react";

import type { StyleprintApi } from "@/lib/image-studio/styleprint/useStyleprint";
import type { Styleprint } from "@/lib/image-studio/styleprint/types";
import { BRAINS, DEFAULT_BRAIN, brainById } from "@/lib/image-studio/styleprint/brains";
import { Icon } from "./icons";

type Turn = { role: "user" | "agent"; text: string; shots?: string[] };

const MAX_SHOTS = 3;

async function toDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("That file couldn't be read."));
    reader.readAsDataURL(file);
  });
}

export function PictureAgent({
  api,
  style,
  onSubject,
  subject,
}: {
  api: StyleprintApi;
  style: Styleprint;
  /** Called with the subject the agent landed on. */
  onSubject: (subject: string) => void;
  /** What the prompt box holds now, so the agent can say it is already set. */
  subject: string;
}) {
  const [thread, setThread] = useState<Turn[]>([]);
  const [text, setText] = useState("");
  const [shots, setShots] = useState<string[]>([]);
  const [ideas, setIdeas] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [offline, setOffline] = useState(false);
  const [brain, setBrain] = useState(DEFAULT_BRAIN);
  const [trouble, setTrouble] = useState("");
  const box = useRef<HTMLDivElement>(null);
  const file = useRef<HTMLInputElement>(null);

  const picked = brainById(brain);

  const attach = async (list: FileList | null) => {
    if (!list?.length) return;
    setTrouble("");
    const room = MAX_SHOTS - shots.length;
    if (room <= 0) {
      setTrouble(`Three pictures is the most one message can carry. Remove one to add another.`);
      return;
    }
    const taken: string[] = [];
    for (const f of Array.from(list).slice(0, room)) {
      if (!f.type.startsWith("image/")) {
        setTrouble(`${f.name} isn't a picture, so it was left out.`);
        continue;
      }
      // ~6 MB is what the route accepts; saying so here beats a 400 later.
      if (f.size > 4_000_000) {
        setTrouble(`${f.name} is too big to send (over 4 MB). A screenshot or a smaller export works.`);
        continue;
      }
      try {
        taken.push(await toDataUrl(f));
      } catch {
        setTrouble(`${f.name} couldn't be read.`);
      }
    }
    if (taken.length) setShots([...shots, ...taken]);
    if (file.current) file.current.value = "";
  };

  const send = async (message: string) => {
    const said = message.trim();
    // A picture on its own is a real turn: it means "this, in this style".
    if ((!said && !shots.length) || busy) return;
    const sending = shots;
    const asked = said || "Make something from the picture I attached.";
    setText("");
    setShots([]);
    setIdeas([]);
    setTrouble("");
    setBusy(true);
    const past = thread.slice(-8).map((t) => ({ role: t.role, text: t.text }));
    setThread([...thread, { role: "user", text: asked, shots: sending }]);
    const out = await api.brief({ styleprintId: style.id, message: asked, past, images: sending, brain });
    setBusy(false);
    if (!out) {
      setThread((t) => [...t, { role: "agent", text: "That didn't get through. Nothing was spent — say it again." }]);
      return;
    }
    setOffline(Boolean(out.offline));
    setThread((t) => [...t, { role: "agent", text: out.reply }]);
    setIdeas(out.ideas ?? []);
    if (out.subject) onSubject(out.subject);
    requestAnimationFrame(() => box.current?.scrollTo({ top: box.current.scrollHeight, behavior: "smooth" }));
  };

  return (
    <section className="agent" aria-label={`Decide what to make in ${style.name}`}>
      <div className="agent-head">
        <h3 className="h4">
          <Icon name="spark" size={18} /> Talk it through
        </h3>
        <p className="muted">
          Say what you want a picture of, or attach one and it will read what is in it. The agent writes the subject; <b>{style.name}</b> decides how it looks. It never changes the
          style.
        </p>
      </div>

      {/* The brain, named and priced on the control. Free is first and free is
          the default — picking a paid one is the owner's call, made here. */}
      <div className="agent-brain">
        <label htmlFor="agent-brain">Brain</label>
        <select id="agent-brain" className="select" value={brain} onChange={(e) => setBrain(e.target.value)}>
          {BRAINS.map((b) => (
            <option key={b.id || "auto"} value={b.id}>
              {b.label} — {b.cost}
            </option>
          ))}
        </select>
        <p className="muted">{picked ? picked.why : ""}</p>
      </div>
      {picked && !picked.free ? (
        <p className="muted agent-offline">
          <Icon name="warn" size={14} /> {picked.label} {picked.cost.toLowerCase()} — every message you send goes on your AI allowance. The two free ones above it do the same job.
        </p>
      ) : null}

      {thread.length ? (
        <div className="agent-thread" ref={box}>
          {thread.map((t, i) => (
            <div key={`${t.role}-${i}`} className={`bubble bubble-${t.role}`}>
              {t.shots?.length ? (
                <span className="bubble-shots">
                  {t.shots.map((src, n) => (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img key={`${i}-${n}`} src={src} alt="" />
                  ))}
                </span>
              ) : null}
              <p>{t.text}</p>
            </div>
          ))}
          {busy ? (
            <div className="bubble bubble-agent is-thinking">
              <p>Looking at what would suit this style…</p>
            </div>
          ) : null}
        </div>
      ) : (
        <div className="agent-thread agent-empty">
          <p className="muted">
            Nothing said yet. Try <b>&ldquo;my dog on a skateboard&rdquo;</b> or <b>&ldquo;something that would suit this style&rdquo;</b> — or attach a photo of your own and say
            &ldquo;this&rdquo;. It comes back with a subject you can edit before anything is drawn.
          </p>
        </div>
      )}

      {ideas.length ? (
        <div className="agent-ideas">
          <span className="muted">Or try:</span>
          {ideas.map((idea) => (
            <button key={idea} type="button" className="pill" onClick={() => void send(idea)}>
              {idea}
            </button>
          ))}
        </div>
      ) : null}

      {offline ? (
        <p className="muted agent-offline">
          <Icon name="info" size={14} /> No AI key is set, so the agent is not answering — your own words go through as the subject exactly as typed, and the style still applies.
        </p>
      ) : null}
      {trouble ? (
        <p className="muted agent-offline">
          <Icon name="warn" size={14} /> {trouble}
        </p>
      ) : null}

      {/* What is attached, before it is sent, each removable. An attachment
          you cannot see or take off is the thing that sends the wrong photo. */}
      {shots.length ? (
        <div className="agent-tray">
          {shots.map((src, n) => (
            <span className="agent-shot" key={`${n}-${src.slice(24, 40)}`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={src} alt={`Attached picture ${n + 1}`} />
              <button type="button" className="btn btn-sm" onClick={() => setShots(shots.filter((_, i) => i !== n))}>
                <Icon name="close" size={16} />
                <span>Remove</span>
              </button>
            </span>
          ))}
        </div>
      ) : null}

      <form
        className="agent-ask"
        onSubmit={(e) => {
          e.preventDefault();
          void send(text);
        }}
      >
        <label className="sr-only" htmlFor="agent-say">
          What should the picture be of?
        </label>
        <input
          id="agent-say"
          className="input"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={subject ? "Change it — “make it raining”, “put him indoors”" : "A woman stepping out of a taxi outside a chip shop"}
          disabled={busy}
        />
        <input ref={file} type="file" accept="image/*" multiple className="sr-only" id="agent-attach" onChange={(e) => void attach(e.target.files)} />
        <button className="btn" type="button" onClick={() => file.current?.click()} disabled={busy || shots.length >= MAX_SHOTS}>
          <Icon name="upload" size={18} />
          <span>{shots.length ? `${shots.length} attached` : "Attach a picture"}</span>
        </button>
        <button className="btn" type="submit" disabled={busy || (!text.trim() && !shots.length)}>
          <Icon name="spark" size={18} />
          <span>{busy ? "Thinking…" : "Ask the agent"}</span>
        </button>
      </form>
    </section>
  );
}
