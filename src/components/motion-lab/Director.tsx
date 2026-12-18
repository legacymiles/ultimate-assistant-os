"use client";

// ---------------------------------------------------------------------------
// The director — the right-hand pane, where the film is actually made.
//
// It does not think here. The words go to `useMotionLab.direct`, which asks
// through the ONE harness (`@/lib/jarvis-brain`): the owner's PC Claude first,
// then the cloud, then a free model, and if nothing answers at all, the rules
// in `direct.ts`. Every turn records WHICH of those answered, because a change
// made by the rules is not the same thing as a change made by a model and the
// owner is entitled to know which they got.
//
// What a turn shows: the reply, what it changed in plain words, and anything it
// had to leave out. "Nothing needed changing" is a real answer and is printed
// as one, rather than a silent no-op.
// ---------------------------------------------------------------------------

import { useEffect, useRef, useState } from "react";

import { AnimatedShinyText } from "@/components/magicui/animated-shiny-text";
import { MicButton } from "@/components/jarvis/MicButton";
import { useDictation } from "@/lib/new-jarvis/useDictation";
import { STARTERS } from "@/lib/motion-lab/direct";
import type { DirectorTurn, SavedPrompt } from "@/lib/motion-lab/types";

interface Props {
  turns: DirectorTurn[];
  prompts: SavedPrompt[];
  busy: boolean;
  brain: string;
  ready: boolean;
  onSend: (said: string) => void;
  onSavePrompt: (text: string) => void;
}

export function Director({ turns, prompts, busy, brain, ready, onSend, onSavePrompt }: Props) {
  const [text, setText] = useState("");
  const log = useRef<HTMLDivElement>(null);
  const dictation = useDictation(() => text, setText);

  useEffect(() => {
    const el = log.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [turns.length, busy]);

  const send = () => {
    const said = text.trim();
    if (!said || busy || !ready) return;
    onSavePrompt(said);
    onSend(said);
    setText("");
  };

  return (
    <section className="ml-pane ml-pane--chat ml-reveal" aria-label="Direct the film">
      <div className="ml-pane__head">
        <h2 className="ml-pane__title">Direct it</h2>
        {busy ? <AnimatedShinyText className="ml-item__meta">{brain || "thinking"}…</AnimatedShinyText> : null}
      </div>

      <div className="ml-chat__log" ref={log}>
        {turns.length === 0 ? (
          /* The transcript's empty state. It used to be one paragraph pinned
             to the top of a tall empty column, which read as a layout fault.
             Now it fills the space it is given and shows what a direction
             actually sounds like. */
          <div className="ml-chat__blank">
            <p className="ml-empty">
              Say what you want to see. It changes only what you asked about — the rest of the film stays exactly as it
              is, so you can keep going sentence by sentence.
            </p>
            <p className="ml-chat__egtitle">Things people say</p>
            <ul className="ml-chat__eg">
              {STARTERS.slice(0, 4).map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ul>
          </div>
        ) : null}

        {turns.map((t) => (
          <article key={t.id} className={`ml-turn ml-turn--${t.role}${t.error ? " ml-turn--error" : ""}`}>
            <p style={{ margin: 0 }}>{t.text}</p>
            {t.changed?.length ? (
              <div className="ml-turn__changed">
                {t.changed.map((c, i) => (
                  <span className="ml-tag" key={i}>
                    {c}
                  </span>
                ))}
              </div>
            ) : null}
            {t.brain ? (
              <div className="ml-turn__changed">
                <span className="ml-tag">
                  {t.brain === "rules" ? "answered by the built-in rules, not a model" : `answered by ${t.brain}`}
                </span>
              </div>
            ) : null}
            {t.error && t.role === "jarvis" ? <p className="ml-check__found" style={{ marginBottom: 0 }}>{t.error}</p> : null}
          </article>
        ))}
      </div>

      <div className="ml-chat__form">
        <textarea
          className="ml-chat__box"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
              e.preventDefault();
              send();
            }
          }}
          placeholder={ready ? "A gold ball bouncing down an enormous staircase in a futuristic city…" : "Add a song first, then tell me what to build."}
          aria-label="What should change"
          disabled={!ready}
        />
        <div className="ml-transport" style={{ padding: 0 }}>
          <button type="button" className="ml-btn ml-btn--primary ml-btn--big" onClick={send} disabled={busy || !ready || !text.trim()}>
            {busy ? "Working…" : ready ? "Make the change" : "Add a song first"}
          </button>
          {dictation.supported ? <MicButton dictation={dictation} /> : null}
        </div>
        {dictation.error ? <p className="ml-check__found">{dictation.error}</p> : null}

        {ready && turns.length < 3 ? (
          <div className="ml-starters">
            {STARTERS.map((s) => (
              <button key={s} type="button" className="ml-starter" onClick={() => setText(s)}>
                {s}
              </button>
            ))}
          </div>
        ) : null}

        {prompts.length ? (
          <div className="ml-group">
            <div className="ml-group__head">
              <span>Your prompts</span>
              <span>{prompts.length}</span>
            </div>
            <div className="ml-starters">
              {prompts.slice(0, 8).map((p) => (
                <button key={p.id} type="button" className="ml-starter" title={`Used ${p.uses}×`} onClick={() => setText(p.text)}>
                  {p.text.length > 56 ? `${p.text.slice(0, 56)}…` : p.text}
                </button>
              ))}
            </div>
          </div>
        ) : null}
      </div>
    </section>
  );
}
