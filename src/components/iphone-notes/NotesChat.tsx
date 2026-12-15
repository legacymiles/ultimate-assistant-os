"use client";

// ---------------------------------------------------------------------------
// The Jarvis pane beside the notes.
//
// Owner's ask (2026-12-04): "there should be a chat… users should be able to
// chat with jarvis and tell it exactly what to do with the info… the model
// must be powerful like u so it can control browsers, control command lines,
// have access and knowledge tools on my jarvis etc."
//
// So it is not a second model. It is the ONE Jarvis agent, borrowed: the words
// go out through askJarvis in Do mode — the same door Camera Autopilot's "Do
// it" uses, with the browser, shell, files and App Builder tools — and the run
// comes back through liveChat, steps, gates and all, without moving the owner
// off the notes they are reading. Writing a second loop here would have meant
// a second set of gates and two agents racing for the same PC.
//
// On the standalone app page there is no agent mounted, so there is nothing to
// borrow. The pane says so in plain words and files the job in In Queue
// instead, which is where Claude Code picks it up (checklist A-rules: a PC
// that is off is never a dead end).
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BorderBeam } from "../magicui/border-beam";
import { Icon } from "../icons";
import { askJarvis } from "@/lib/new-jarvis/askEvent";
import { mine, stepLine, subscribe, type LiveChat } from "@/lib/new-jarvis/liveChat";
import { purposeById } from "@/lib/jarvis-chat/purposes";
import type { Mode } from "@/lib/new-jarvis/types";
import type { NoteView } from "@/lib/iphone-notes/engine";

const MODES: { id: Mode; label: string; hint: string }[] = [
  { id: "do", label: "Do", hint: "Work the job end to end — browser, PC, files, building." },
  { id: "ask", label: "Ask", hint: "Just answer. Nothing on your PC is touched." },
  { id: "browse", label: "Browse", hint: "Drive the browser: open, read, click, fill." },
];
/**
 * The lane this pane asks in (src/lib/jarvis-chat/purposes.ts).
 *
 * A purpose is not a smaller agent — the tools, the brain and the gates are the
 * same everywhere. It only says what this chat reaches for FIRST, which here is
 * filing what the owner wrote down. Without it a turn sent from this pane would
 * open with the main chat's instructions and the notes lane would be lost on
 * the way over.
 */
const PURPOSE = purposeById("notes");

/**
 * The note's own words sent with the question, so "file this" means something.
 *
 * The whole note, up to what a note can hold (`MAX_BODY`). At 1,200 the chat was
 * answering about a note it had only seen the first third of — and this pane
 * exists precisely so the owner can say "that's not what I meant" about the
 * parts further down.
 */
const NOTE_CHARS = 20_000;
/**
 * What this pane has sent, kept for the tab's lifetime.
 *
 * Closing the widget sheet unmounts the pane while the run carries on in Chat.
 * Without this the conversation would simply be gone on reopening, with the
 * agent still working — so it is remembered for the session, and nowhere else:
 * the run itself is already recorded in Chat's own ledger.
 */
const SENT_KEY = "iphone-notes:chat-sent";

function loadSent(): { text: string; at: number }[] {
  try {
    const raw = JSON.parse(sessionStorage.getItem(SENT_KEY) || "[]") as unknown;
    if (!Array.isArray(raw)) return [];
    return raw.filter((r): r is { text: string; at: number } => Boolean(r) && typeof r === "object" && typeof (r as { text?: unknown }).text === "string" && typeof (r as { at?: unknown }).at === "number").slice(-20);
  } catch {
    return [];
  }
}

type Filed = { id: string; text: string; at: number; note: string; answer: string; failed?: boolean };

function withNote(text: string, note: NoteView | null): string {
  if (!note) return text;
  const body = note.body.trim().slice(0, NOTE_CHARS);
  return `${text}\n\nThis is about my iPhone note "${note.title}":\n${body}`;
}

export function NotesChat({ note, inJarvis, onClearNote }: { note: NoteView | null; inJarvis: boolean; onClearNote: () => void }) {
  const [chat, setChat] = useState<LiveChat | null>(null);
  const [sent, setSent] = useState<{ text: string; at: number }[]>([]);
  const [filed, setFiled] = useState<Filed[]>([]);
  const [text, setText] = useState("");
  const [mode, setMode] = useState<Mode>("do");
  const [attach, setAttach] = useState(true);
  const [busy, setBusy] = useState(false);
  /** Phone only: the pane is docked to the bottom and opens over the notes. */
  const [open, setOpen] = useState(false);
  const feed = useRef<HTMLDivElement>(null);

  useEffect(() => subscribe(setChat), []);
  useEffect(() => setSent(loadSent()), []);
  useEffect(() => {
    try {
      sessionStorage.setItem(SENT_KEY, JSON.stringify(sent));
    } catch {
      /* private window — the pane just starts empty next time */
    }
  }, [sent]);
  // Chat is only borrowable when Jarvis is actually mounted around this pane.
  const agent = inJarvis ? chat : null;

  const blocks = useMemo(() => (agent ? mine(agent.blocks, sent) : []), [agent, sent]);
  const working = blocks.some((b) => b.status === "running" || b.status === "waiting");
  const gate = blocks.find((b) => b.gate)?.gate ?? null;
  const gateBlock = blocks.find((b) => b.gate) ?? null;

  useEffect(() => {
    const el = feed.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [blocks, filed, working]);

  const send = useCallback(async () => {
    const words = text.trim();
    if (!words || busy) return;
    const full = withNote(words, attach ? note : null);
    setText("");
    if (agent) {
      // The agent makes the block; this pane claims it back by words + time.
      setSent((s) => [...s.slice(-19), { text: full, at: Date.now() }]);
      askJarvis({ text: full, send: true, mode, purpose: PURPOSE.id });
      return;
    }
    // No agent on this page: In Queue is where the job waits for Claude Code.
    setBusy(true);
    const row: Filed = { id: `f_${Date.now()}`, text: words, at: Date.now(), note: note?.title ?? "", answer: "" };
    try {
      const res = await fetch("/api/new-jarvis/requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "add", text: full }),
      });
      if (!res.ok) throw new Error(((await res.json().catch(() => ({}))) as { error?: string }).error || "Couldn't file that.");
      row.answer = "Filed in In Queue. Open Jarvis to have it run now, or leave it for Claude Code.";
    } catch (e) {
      row.answer = e instanceof Error ? e.message : "Couldn't file that.";
      row.failed = true;
    } finally {
      setFiled((f) => [...f, row]);
      setBusy(false);
    }
  }, [text, busy, attach, note, agent, mode]);

  const empty = !blocks.length && !filed.length;

  return (
    <aside className="ipn-panel ipn-chat" aria-label="Jarvis" data-open={open || undefined} data-component="@magicui/border-beam">
      {/* The real component, restyled to this page: the border lights only
          while a run is actually in flight, so it reports rather than decorates. */}
      {working && <BorderBeam size={120} duration={3.6} borderWidth={1.5} colorFrom="#3be3ff" colorTo="#aef3ff" className="rounded-[inherit]" />}

      <header className="ipn-chat-head">
        <span className="ipn-chat-dot" data-on={working || undefined} aria-hidden />
        <div className="min-w-0">
          <p className="ipn-display ipn-chat-name">Jarvis</p>
          <p className="ipn-faint ipn-mono ipn-chat-tools">{agent ? "browser · shell · files · app builder" : "not open here — jobs wait in In Queue"}</p>
        </div>
        {/* Phone only: the pane is docked to the bottom of the screen so the
            bar is always in reach, and opens over the notes when asked. */}
        <button type="button" className="ipn-chat-grab" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
          <span className="sr-only">{open ? "Close the chat" : "Open the chat"}</span>
          <Icon.Chevron width={14} height={14} aria-hidden />
        </button>
        {note && (
          <button type="button" className="ipn-chat-pill" onClick={onClearNote} title={`About “${note.title}” — tap to stop sending it`}>
            <span className="ipn-mono">about this note</span>
            <Icon.Close width={10} height={10} aria-hidden />
          </button>
        )}
      </header>

      <div className="ipn-chat-feed" ref={feed}>
        {empty && (
          <p className="ipn-chat-hello ipn-soft">
            {agent
              ? "Tell Jarvis exactly what to do with a note — “only add the tent and the water filter”, “file this under the music studio”, “build it instead”. It has the browser, your PC and the app builder."
              : "Open this inside Jarvis to talk to the agent. From here, what you type is filed in In Queue instead."}
          </p>
        )}

        {blocks.map((b) => (
          <div key={b.id} className="ipn-turn">
            <p className="ipn-said">{b.command.split("\n\nThis is about my iPhone note")[0]}</p>
            {b.steps.map((s) => {
              const line = stepLine(s.tool, s.summary);
              return (
                <p key={s.id} className="ipn-step ipn-mono" data-status={s.status}>
                  <span className="ipn-step-tool">{line.tool}</span> {line.text}
                  {s.error ? <span className="ipn-step-bad"> — {s.error}</span> : null}
                </p>
              );
            })}
            {b.note && <p className="ipn-faint ipn-chat-note">{b.note}</p>}
            {b.answer && <p className="ipn-answer">{b.answer}</p>}
            {b.error && <p className="ipn-bad">{b.error}</p>}
            {b.status === "running" && !b.gate && <p className="ipn-mono ipn-working">working…</p>}
          </div>
        ))}

        {filed.map((f) => (
          <div key={f.id} className="ipn-turn">
            <p className="ipn-said">{f.text}</p>
            <p className={f.failed ? "ipn-bad" : "ipn-answer"}>{f.answer}</p>
          </div>
        ))}
      </div>

      {gate && gateBlock && agent && (
        <div className="ipn-gate" role="alertdialog" aria-label="Jarvis needs your yes">
          <p className="ipn-kicker">Needs your yes</p>
          <p className="ipn-gate-what">{gate.summary}</p>
          {gate.why && <p className="ipn-faint">{gate.why}</p>}
          <div className="ipn-item-actions">
            <button type="button" className="ipn-btn ipn-btn--go" onClick={() => agent.answerGate(gate.stepId, true)}>
              <Icon.Check width={13} height={13} aria-hidden /> Yes, do it
            </button>
            <button type="button" className="ipn-btn" onClick={() => agent.answerGate(gate.stepId, false)}>
              <Icon.Close width={12} height={12} aria-hidden /> No
            </button>
          </div>
        </div>
      )}

      <form
        className="ipn-chat-bar"
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
      >
        <div className="ipn-chat-box">
          <textarea
            className="ipn-input ipn-chat-input"
            rows={1}
            value={text}
            placeholder={note ? `Tell Jarvis what to do with “${note.title}”…` : PURPOSE.placeholder}
            aria-label="Tell Jarvis what to do"
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void send();
              }
            }}
          />
          <button type="submit" className="ipn-send" disabled={!text.trim() || busy} aria-label="Send to Jarvis">
            <Icon.Send width={14} height={14} aria-hidden />
          </button>
        </div>
        <div className="ipn-chat-modes">
          {MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              className="ipn-mode ipn-mono"
              aria-pressed={mode === m.id}
              title={m.hint}
              disabled={!agent}
              onClick={() => setMode(m.id)}
            >
              {m.label}
            </button>
          ))}
          {note && (
            <label className="ipn-mono ipn-chat-attach">
              <input type="checkbox" checked={attach} onChange={(e) => setAttach(e.target.checked)} />
              send the note
            </label>
          )}
          {working && gateBlock === null && blocks.length > 0 && (
            <button type="button" className="ipn-mono ipn-mode" onClick={() => agent?.stop(blocks[blocks.length - 1].id)}>
              Stop
            </button>
          )}
        </div>
      </form>
    </aside>
  );
}
