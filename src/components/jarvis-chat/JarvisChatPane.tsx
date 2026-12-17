"use client";

// ---------------------------------------------------------------------------
// The one chat pane, mounted in any studio.
//
// The owner's rule (2026-12-04): "there should be 1 unified chat harness that
// does everything but all pages can have a different purpose." This is the
// pane half of that. The agent half is already singular and must stay that
// way: the tools run on the owner's PC through a bridge only the tab can hold
// open, so there is exactly ONE agent per tab and every other surface borrows
// it (src/lib/new-jarvis/liveChat.ts). A second loop here would mean a second
// set of gates and two agents racing for the same desk.
//
// So a pane is: words out through askJarvis carrying its purpose, steps and
// gates back through liveChat, and a lane that changes what the agent reaches
// for first — never what it is able to do. Ask the video chat to push to
// GitHub and it will; it just stops and asks first, because that is not what
// the owner came to this page to do.
//
// Where no agent is mounted (a studio opened as its own page, not inside
// Jarvis), the pane says so in plain words and files the job in In Queue. A PC
// that is off is never a dead end — checklist rule A.
//
// Look: the host studio's own skin, with one borrowed accent. The only
// continuous motion is the border beam, and it runs only while a step is
// really executing, so the light means work.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatedList } from "../magicui/animated-list";
import { AnimatedShinyText } from "../magicui/animated-shiny-text";
import { MagicCard } from "../magicui/magic-card";
import { BorderBeam } from "../magicui/border-beam";
import { askJarvis } from "@/lib/new-jarvis/askEvent";
import { askJarvisText } from "@/lib/jarvis-brain";
import { mine, stepLine, subscribe, type LiveChat } from "@/lib/new-jarvis/liveChat";
import { fileRequest } from "@/lib/studio-home/fileRequest";
import { laneChips, purposeById, purposeNote, type PurposeId } from "@/lib/jarvis-chat/purposes";
import { useWake } from "@/lib/jarvis-chat/useWake";
import { wakeLine } from "@/lib/jarvis-chat/wake";
import type { Block } from "@/lib/new-jarvis/types";

/** A picture as a data URL, or "" when the browser could not read it. */
function asDataUrl(file: File): Promise<string> {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : "");
    reader.onerror = () => resolve("");
    reader.readAsDataURL(file);
  });
}

export interface JarvisChatPaneProps {
  /** Which lane this page is. See src/lib/jarvis-chat/purposes.ts. */
  purpose: PurposeId;
  /**
   * Where a job goes when there is no agent on this page: an In Queue folder,
   * e.g. "app:website-studio". The studio knows its own folder; this pane
   * should not have to guess it.
   */
  queueFolder?: string;
  /** The host's accent, so the beam and the chips belong to this studio. */
  accent?: string;
  /**
   * Words another part of the page put in the box, for the owner to read and
   * send — never sent for them.
   *
   * This is how a screen hands a job to the chat without becoming a second
   * chat: the client folder's "have Jarvis do these clicks" writes the request
   * here, and the one harness still sends it, still gates it, and still falls
   * back to In Queue with the PC off. `at` is what makes the same text twice
   * land twice.
   */
  ask?: { text: string; at: number };
  /**
   * Answer here when there is no agent to borrow.
   *
   * Without this a studio opened as its own page files EVERY turn in In
   * Queue, including "who is this channel for?" — which is the same dead end
   * as the old "Claude isn't signed in on this PC", with a working cloud
   * brain one call away. With it, questions get answered on the spot and only
   * work that needs the PC is filed.
   */
  brainWhenAlone?: boolean;
  className?: string;
}

const BEAM_TO = "#8b7bff";

export function JarvisChatPane({
  purpose: id,
  queueFolder = "app:jarvis",
  accent = "#47e8ff",
  ask,
  brainWhenAlone = false,
  className = "",
}: JarvisChatPaneProps) {
  const purpose = purposeById(id);
  const wake = useWake();
  const [chat, setChat] = useState<LiveChat | null>(null);
  const [text, setText] = useState("");
  const [filed, setFiled] = useState("");
  // Pictures for the next turn. The agent takes them as a drop; with no agent
  // they ride along to In Queue, where Claude Code can open them.
  const [files, setFiles] = useState<File[]>([]);
  // What a brain answered when there was no agent to borrow. Held here rather
  // than in liveChat because no run exists to hang it on.
  const [alone, setAlone] = useState<{ text: string; note: string } | null>(null);
  const [thinking, setThinking] = useState(false);
  const pick = useRef<HTMLInputElement | null>(null);
  // The words this pane sent, so it can claim its own blocks out of the one
  // shared stack (liveChat.mine explains why text+time and not an id).
  const sentRef = useRef<{ text: string; at: number }[]>([]);
  const [sentN, setSentN] = useState(0);

  useEffect(() => subscribe(setChat), []);

  // Filled, not sent: the owner reads what the page asked for before it runs.
  useEffect(() => {
    if (ask?.text) setText(ask.text);
  }, [ask]);

  const blocks = useMemo(
    () => mine(chat?.blocks ?? [], sentRef.current),
    // sentN is the dependency that matters: sentRef is a box, and mutating a
    // box does not re-render anything.
    [chat, sentN],
  );
  const latest: Block | undefined = blocks[blocks.length - 1];
  const working = blocks.some((b) => b.status === "running" || b.status === "waiting");
  const borrowed = chat !== null;

  const send = useCallback(async () => {
    const t = text.trim();
    if (!t) return;
    setText("");
    setFiled("");
    setAlone(null);

    if (borrowed) {
      sentRef.current.push({ text: t, at: Date.now() });
      setSentN((n) => n + 1);
      askJarvis({ text: t, files, send: true, mode: purpose.mode, purpose: purpose.id });
      setFiles([]);
      return;
    }

    // No agent on this page, and two different jobs hide behind that:
    //
    //  - a QUESTION, which a cloud brain answers right here.
    //  - WORK, which needs the PC and goes to In Queue, pictures included.
    //
    // Attached pictures decide which it is: a turn carrying them is material
    // to work from, not a question, so it is filed where it can be opened.
    if (brainWhenAlone && !files.length) {
      setThinking(true);
      try {
        const answer = await askJarvisText({
          prompt: t,
          system: `${purposeNote(purpose)}\n\nYou are answering from inside the studio with no agent on this page, so you cannot run tools this turn. Answer properly anyway. If doing it needs the owner's PC, say so in one short line and tell them to attach it or send it to In Queue — never refuse, and never say this is not what this chat is for.`,
        });
        setAlone({ text: answer.text, note: answer.note });
        return;
      } catch (e) {
        // Every brain failed. Fall through and file it rather than leave them
        // holding an error with nothing done.
        setFiled(e instanceof Error ? `${e.message} Filing it in In Queue instead.` : "No brain answered. Filing it in In Queue instead.");
      } finally {
        setThinking(false);
      }
    }

    try {
      const images = (await Promise.all(files.map(asDataUrl))).filter(Boolean);
      const state = await fileRequest(queueFolder, `${purpose.title}: ${t}`, images);
      setFiled(state === "filed" ? `Filed in In Queue (${queueFolder}).` : `Already waiting in In Queue (${queueFolder}).`);
      setFiles([]);
    } catch (e) {
      setFiled(e instanceof Error ? e.message : "In Queue didn't take it.");
    }
  }, [borrowed, brainWhenAlone, files, purpose, queueFolder, text]);

  const asleep = wakeLine(wake);

  return (
    <section
      className={`flex min-h-0 flex-col gap-3 ${className}`}
      style={{ ["--jcp-accent" as string]: accent }}
      data-purpose={purpose.id}
    >
      {/* The lane, felt rather than read: the spotlight follows the pointer in
          this studio's own accent, so a glance says which chat this is. */}
      <MagicCard
        mode="gradient"
        gradientColor={accent}
        gradientOpacity={0.14}
        gradientSize={160}
        className="rounded-lg"
        data-component="magicui/magic-card"
      >
        <header className="flex flex-wrap items-baseline gap-x-2 gap-y-1 px-2.5 py-2">
          <h2 className="text-[13px] font-semibold tracking-tight">{purpose.title}</h2>
          <p className="text-[11.5px] text-ink-muted">{purpose.tagline}</p>
          <span className="ml-auto flex items-center gap-1.5 text-[11px] text-ink-muted" title="Which brain answers here">
            <span
              aria-hidden
              className="size-1.5 rounded-full"
              style={{ background: wake.plan || wake.cloud ? "var(--jcp-accent)" : "#6b7280" }}
            />
            {/* Coming alive, not sitting dead: the greeting shimmers only while
                the wake is still asking, and settles the moment it answers. */}
            {wake.probed ? (
              wake.plan ? "your Claude" : wake.cloud ? "cloud model" : "no brain"
            ) : (
              <AnimatedShinyText shimmerWidth={60}>waking…</AnimatedShinyText>
            )}
          </span>
        </header>
      </MagicCard>

      {asleep && (
        <p className="rounded-md border border-line-soft bg-black/20 px-2.5 py-2 text-[11.5px] leading-snug text-ink-muted">
          {asleep}{" "}
          <button type="button" className="underline" onClick={wake.refresh}>
            Check again
          </button>
        </p>
      )}

      {!blocks.length && (
        <ul className="flex flex-wrap gap-1.5">
          {laneChips(purpose).map((chip) => (
            <li
              key={chip}
              className="rounded-full border border-line-soft px-2 py-0.5 text-[11px] text-ink-muted"
            >
              {chip}
            </li>
          ))}
        </ul>
      )}

      {/* The ledger. Each row lands when the work that produced it finished,
          which is why the list is handed a delay of 0 (see animated-list). */}
      {latest?.steps.length ? (
        <AnimatedList className="min-h-0 items-stretch gap-1.5 overflow-y-auto" data-component="magicui/animated-list">
          {latest.steps.map((s) => {
            const line = stepLine(s.tool, s.summary);
            return (
              <div
                key={s.id}
                className="flex items-baseline gap-2 rounded-md border border-line-soft bg-black/20 px-2.5 py-1.5 text-[11.5px]"
              >
                <span className="shrink-0 tabular-nums text-ink-muted">{s.n}</span>
                <span className="shrink-0 font-medium" style={{ color: "var(--jcp-accent)" }}>
                  {line.tool}
                </span>
                <span className="min-w-0 flex-1 truncate text-ink-muted">{line.text}</span>
                <span className="shrink-0 text-ink-muted">
                  {s.status === "ok" ? "done" : s.status === "failed" ? "failed" : s.status === "refused" ? "no" : s.status === "waiting" ? "asking" : "…"}
                </span>
              </div>
            );
          })}
        </AnimatedList>
      ) : null}

      {/* A gate the borrowed run is waiting on, answered where the owner is
          standing rather than back in Chat.

          answerGate takes the BLOCK's id, not the step's: Chat keeps one
          resolver per run (ChatView passes `b.id`). Passing gate.stepId here
          looked right and silently matched nothing — the Yes did nothing at
          all and the card sat on "asking" forever. It went unseen because the
          other two panes live in apps with no agent mounted, so their work is
          filed in In Queue and never reaches a gate; the Bills sheet is the
          first pane that runs inside the Jarvis shell. */}
      {latest?.gate && chat ? (
        <div className="rounded-md border border-line-soft bg-black/30 p-2.5 text-[11.5px]">
          <p className="font-medium">{latest.gate.summary}</p>
          {latest.gate.why && <p className="mt-0.5 text-ink-muted">{latest.gate.why}</p>}
          <div className="mt-2 flex gap-1.5">
            <button
              type="button"
              className="rounded border border-line-soft px-2 py-1"
              onClick={() => chat.answerGate(latest.id, true)}
            >
              Yes
            </button>
            {latest.gate.kind && (
              <button
                type="button"
                className="rounded border border-line-soft px-2 py-1 text-ink-muted"
                onClick={() => chat.answerGate(latest.id, "always")}
              >
                Always
              </button>
            )}
            <button
              type="button"
              className="rounded border border-line-soft px-2 py-1 text-ink-muted"
              onClick={() => chat.answerGate(latest.id, false)}
            >
              No
            </button>
          </div>
        </div>
      ) : null}

      {/* The brain changed mid-turn: say so, once, above the answer. */}
      {latest?.note && <p className="text-[11px] leading-snug text-ink-muted">{latest.note}</p>}
      {latest?.answer && <p className="text-[12.5px] leading-relaxed whitespace-pre-wrap">{latest.answer}</p>}
      {latest?.error && <p className="text-[11.5px] leading-snug text-ink-muted">{latest.error}</p>}
      {filed && <p className="text-[11.5px] text-ink-muted">{filed}</p>}
      {thinking && <p className="text-[11.5px] text-ink-muted">Thinking…</p>}
      {alone?.note && <p className="text-[11px] leading-snug text-ink-muted">{alone.note}</p>}
      {alone?.text && <p className="text-[12.5px] leading-relaxed whitespace-pre-wrap">{alone.text}</p>}
      {!borrowed && !filed && !alone && !thinking && (
        <p className="text-[11px] leading-snug text-ink-muted">
          {brainWhenAlone
            ? "Jarvis isn't open on this page, so there's no agent to borrow. Questions are answered right here; anything that needs your PC — or any picture you attach — goes to In Queue."
            : "Jarvis isn't open on this page, so there's no agent to borrow. What you send goes to In Queue and Claude Code picks it up."}
        </p>
      )}

      {files.length > 0 && (
        <ul className="flex flex-wrap gap-1.5">
          {files.map((f, i) => (
            <li key={`${f.name}-${i}`} className="flex items-center gap-1 rounded border border-line-soft px-1.5 py-0.5 text-[11px] text-ink-muted">
              <span className="max-w-[12rem] truncate">{f.name}</span>
              <button
                type="button"
                aria-label={`Remove ${f.name}`}
                onClick={() => setFiles((list) => list.filter((_, n) => n !== i))}
                className="text-ink-muted hover:text-ink"
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="relative rounded-lg border border-line-soft bg-black/20">
        {/* The only continuous motion in the pane, and only while a step is
            really running. A beam that is always on says nothing. */}
        {working && <BorderBeam size={120} duration={6} colorFrom={accent} colorTo={BEAM_TO} borderWidth={1.5} />}
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              void send();
            }
          }}
          rows={2}
          placeholder={purpose.placeholder}
          aria-label={`${purpose.title} — what should Jarvis do?`}
          className="w-full resize-none bg-transparent px-2.5 py-2 text-[12.5px] outline-none placeholder:text-ink-muted"
        />
        <div className="flex items-center justify-between gap-2 px-2.5 pb-2">
          <span className="text-[10.5px] text-ink-muted">
            {working || thinking ? "working…" : borrowed ? "Enter to send" : brainWhenAlone ? "Enter to ask" : "goes to In Queue"}
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => pick.current?.click()}
              className="rounded border border-line-soft px-2 py-1 text-[11.5px] text-ink-muted hover:text-ink"
            >
              + Picture
            </button>
            <input
              ref={pick}
              type="file"
              accept="image/*,video/*"
              multiple
              className="hidden"
              onChange={(e) => {
                const chosen = Array.from(e.target.files ?? []);
                // Clearing the value is what makes picking the same file twice work.
                e.target.value = "";
                // Six is the agent's own ceiling (askEvent MAX_FILES).
                if (chosen.length) setFiles((list) => [...list, ...chosen].slice(0, 6));
              }}
            />
            <button
              type="button"
              onClick={() => void send()}
              disabled={!text.trim() || thinking}
              className="rounded border border-line-soft px-2.5 py-1 text-[11.5px] disabled:opacity-40"
            >
              Send
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
