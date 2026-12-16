"use client";

// ---------------------------------------------------------------------------
// The picture agent: "what shall we make in this style?"
//
// Deliberately NOT the Style Director. The Director edits the fourteen fields
// of a look; this one never touches them. The style is already chosen, and the
// only thing being decided here is the subject — who is in the picture, where,
// doing what. Keeping the two apart is what stops a conversation about a
// subject quietly rewriting someone else's style.
//
// Every answer ends in a real subject line you can see and edit before a
// picture is drawn. With no AI key the agent says so and your own words are
// used verbatim, which still works — it is one fewer conversation, not a dead
// button.
// ---------------------------------------------------------------------------

import { useRef, useState } from "react";

import type { StyleprintApi } from "@/lib/image-studio/styleprint/useStyleprint";
import type { Styleprint } from "@/lib/image-studio/styleprint/types";
import { Icon } from "./icons";

type Turn = { role: "user" | "agent"; text: string };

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
  const [ideas, setIdeas] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [offline, setOffline] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  const send = async (message: string) => {
    const said = message.trim();
    if (!said || busy) return;
    setText("");
    setIdeas([]);
    setBusy(true);
    const past = thread.slice(-8);
    setThread([...thread, { role: "user", text: said }]);
    const out = await api.brief({ styleprintId: style.id, message: said, past });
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
          Say what you want a picture of. The agent writes the subject; <b>{style.name}</b> decides how it looks. It never changes the style.
        </p>
      </div>

      {thread.length ? (
        <div className="agent-thread" ref={box}>
          {thread.map((t, i) => (
            <p key={`${t.role}-${i}`} className={`bubble bubble-${t.role}`}>
              {t.text}
            </p>
          ))}
          {busy ? <p className="bubble bubble-agent is-thinking">Thinking about what would suit this style…</p> : null}
        </div>
      ) : (
        <div className="agent-thread agent-empty">
          <p className="muted">
            Nothing said yet. Try <b>&ldquo;my dog on a skateboard&rdquo;</b> or <b>&ldquo;something that would suit this style&rdquo;</b> — it will come back with a subject you can
            edit before anything is drawn.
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
        <button className="btn" type="submit" disabled={busy || !text.trim()}>
          <Icon name="spark" size={18} />
          <span>{busy ? "Thinking…" : "Ask the agent"}</span>
        </button>
      </form>
    </section>
  );
}
