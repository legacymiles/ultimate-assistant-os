"use client";

// ---------------------------------------------------------------------------
// Jarvis in Profiles — the one interface for finding and filing anything.
//
// Four sizes, and the owner is always in charge of which:
//   orb   — while scrolling and browsing by hand
//   bar   — resting state on every page; focus offers questions for this page
//   peek  — a quick question answers in one card above the bar
//   full  — the conversation: tell Jarvis things, drop photos, review changes
//
// Nothing Jarvis proposes is saved until the owner taps Save, and every save
// lands in Changed today with an Undo. The brain is the owner's harness on
// their PC when it is on (lib/profiles/brain.ts), the cloud otherwise, and the
// offline reader when neither can answer.
// ---------------------------------------------------------------------------

import { AnimatePresence, motion } from "motion/react";
import {
  ArrowUp, ArrowUpRight, Check, ChevronDown, ChevronUp, Copy, Eye, Images, Minimize2, Move, Paperclip, Pencil, Plus, ShieldCheck, Trash2, Undo2, X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from "react";
import { ask } from "@/lib/profiles/brain";
import type { Turn } from "@/lib/profiles/agent";
import type { Found } from "@/lib/profiles/found";
import { applyChanges, describeChanges, type ChangeLine } from "@/lib/profiles/changes";
import { headline, headlineParts, readRename, splitHeadline, targetOf } from "@/lib/profiles/intent";
import { ROOT } from "@/lib/profiles/seed";
import { findItem, hueOf, mediaUnder, pathTo, resolveNode, whereLabel } from "@/lib/profiles/tree";
import type { AgentActions, Change, Media, ProfilesData } from "@/lib/profiles/types";
import type { ProfilesStore } from "@/lib/profiles/useProfiles";
import { useVoiceTarget } from "../voice/VoiceProvider";
import { ChatVoiceAvatar } from "../voice/ChatVoiceAvatar";
import { fileToMedia, MediaTile, Mark } from "./bits";
import { describeIdentity, identifyImage } from "@/lib/identity/match";

export type JarvisMode = "bar" | "full";

interface Pending {
  changes: Change[];
  lines: ChangeLine[];
  on: boolean[];
  state: "waiting" | "saved" | "cancelled" | "undone";
  logId?: string;
  skipped?: string[];
  focus?: string | null;
  /**
   * The one record line the card reads back — "RENAME · My Son → Leonard".
   * Derived from the CHANGES, never from what a brain said about them, so the
   * words above the slip and the write underneath it cannot disagree.
   */
  readback?: string;
  /** The profile every change lands on, known before anything is applied. */
  writesTo?: string;
  /** The other honest reading of the same sentence, as a button. */
  instead?: { label: string; text: string; changes: Change[] };
}

type Msg =
  | { id: string; role: "user"; text: string; media?: Media[] }
  | { id: string; role: "jarvis"; text: string; status: "thinking" | "done" | "error"; by?: string; note?: string; actions?: AgentActions; pending?: Pending; ask: string; found?: Found[] };

const uid = () => Math.random().toString(36).slice(2, 10);
const sty = (o: Record<string, string | number>) => o as CSSProperties;
const GLOBAL_ASKS = ["What email do I use for my printing suppliers?", "What is the gas code at my job?", "Show me pictures of my son"];

export interface JarvisProps {
  store: ProfilesStore;
  here: string;
  mode: JarvisMode;
  setMode: (m: JarvisMode) => void;
  scrolled: boolean;
  peek: boolean;
  setPeek: (v: boolean) => void;
  request: { text: string; send: boolean; n: number } | null;
  brainLabel: string;
  resetNonce: number;
  go: (id: string, opts?: { highlight?: string; gallery?: boolean }) => void;
  lightbox: (list: Media[], i: number) => void;
  toast: (t: string) => void;
}

export function Jarvis(p: JarvisProps) {
  const { store, here, mode, setMode, peek, setPeek } = p;
  const { data } = store;
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [bar, setBar] = useState("");
  const [draft, setDraft] = useState("");
  const [focused, setFocused] = useState(false);
  const [attach, setAttach] = useState<Media[]>([]);
  const [scope, setScope] = useState<"all" | "here">("all");
  const [showToday, setShowToday] = useState(false);
  const [busy, setBusy] = useState(false);
  const [reveal, setReveal] = useState<Set<string>>(new Set());
  const barInput = useRef<HTMLInputElement>(null);
  const area = useRef<HTMLTextAreaElement>(null);
  const thread = useRef<HTMLDivElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const abort = useRef<AbortController | null>(null);
  const dataRef = useRef(data);
  dataRef.current = data;

  // After a new profile is saved, the conversation stays with it, so the
  // answers to its intake questions are filed there — until the page moves.
  const [focus, setFocus] = useState<string | null>(null);
  useEffect(() => setFocus(null), [here]);
  const chatHere = focus && data.nodes[focus] && !data.nodes[focus].archived ? focus : here;
  const hereNode = data.nodes[chatHere];
  const hue = hueOf(data, chatHere);

  // Fresh conversation (Settings → Start fresh).
  useEffect(() => {
    if (p.resetNonce) setMsgs([]);
  }, [p.resetNonce]);

  useEffect(() => {
    if (here === ROOT) setScope("all");
  }, [here]);

  // "/" focuses the bar from anywhere that is not already a text field.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      const typing = t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable);
      if (e.key === "/" && !typing) {
        e.preventDefault();
        if (mode === "full") area.current?.focus();
        else barInput.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mode]);

  useEffect(() => {
    thread.current?.scrollTo({ top: thread.current.scrollHeight, behavior: "smooth" });
  }, [msgs, mode]);

  useEffect(() => {
    if (mode === "full") setTimeout(() => area.current?.focus(), 60);
  }, [mode]);

  // --- talking -----------------------------------------------------------------

  const send = useCallback(
    async (raw: string, from: "bar" | "full", media: Media[] = []): Promise<string> => {
      const text = raw.trim();
      if ((!text && !media.length) || busy) return busy ? "I'm still answering the last one." : "";
      const d = dataRef.current;
      const history: Turn[] = msgs
        .filter((m) => m.role === "user" || (m.role === "jarvis" && m.status === "done"))
        .map((m) => ({ role: m.role === "user" ? "user" : "assistant", text: m.text }));
      const user: Msg = { id: uid(), role: "user", text: text || (media.length === 1 ? "A photo" : `${media.length} photos`), media: media.length ? media : undefined };
      const jid = uid();
      setMsgs((m) => [...m, user, { id: jid, role: "jarvis", text: "", status: "thinking", ask: text }]);
      if (from === "bar") setPeek(true);
      if (media.length) setMode("full");
      setBusy(true);
      abort.current?.abort();
      const ctl = new AbortController();
      abort.current = ctl;
      // Who is in the first photo, by the faces enrolled in Profiles. Sure
      // matches can decide where it is filed; unsure ones only inform the ask.
      const firstPhoto = media.find((m) => m.kind === "photo" && m.src);
      const faces = firstPhoto?.src ? await identifyImage(firstPhoto.src).catch(() => null) : null;
      const facesLine = faces ? describeIdentity(faces) : "";
      const message = media.length ? `${text || "Here are some photos."}\n[The owner attached ${media.length} ${media.length === 1 ? "photo" : "photos/videos"}. Put the profile id they belong in as "media".]${facesLine ? `\n${facesLine}` : ""}` : text;
      try {
        const a = await ask({
          data: d,
          here: chatHere,
          scope,
          message,
          history,
          signal: ctl.signal,
          onText: (s) => setMsgs((m) => m.map((x) => (x.id === jid && x.role === "jarvis" ? { ...x, text: s } : x))),
        });
        const changes = [...(a.actions.changes ?? [])];
        let words = a.text;
        if (media.length) {
          // One person recognised for sure is a better guess than "the page I'm on".
          const recognised = faces?.sure.length === 1 ? faces.sure[0].identityId : null;
          const target = a.actions.media ?? a.actions.open ?? resolveNode(d, text, chatHere)?.id ?? recognised ?? (chatHere !== ROOT ? chatHere : null);
          if (target && d.nodes[target]) {
            changes.push({ op: "add_media", node: target, media });
            if (!a.actions.changes?.length && a.by !== "harness") words = `I'll file ${media.length === 1 ? "it" : `all ${media.length}`} in ${d.nodes[target].name}'s photos.`;
          } else words = `${words}\n\nWhich profile should ${media.length === 1 ? "this go" : "these go"} in? Open it, or tell me.`.trim();
        }
        // Read the owner's own sentence independently of the brain, so the
        // card can offer the OTHER honest reading ("you meant the row?") no
        // matter which brain answered. See lib/profiles/intent.ts.
        const said = text ? readRename(d, text, chatHere) : null;
        const sameReading = Boolean(said?.instead && said.changes[0]?.op === changes[0]?.op);
        const pending: Pending | undefined = changes.length
          ? {
              changes,
              lines: describeChanges(d, changes),
              on: changes.map(() => true),
              state: "waiting",
              readback: headline(d, changes),
              writesTo: targetOf(d, changes),
              instead: sameReading ? said!.instead : undefined,
            }
          : undefined;
        if (pending && from === "bar") setMode("full");
        setMsgs((m) =>
          m.map((x) =>
            x.id === jid
              ? { id: jid, role: "jarvis", ask: text, text: words, status: "done", by: a.label, note: a.note, actions: { ...a.actions, media: media.length ? undefined : a.actions.media }, pending, found: a.found }
              : x,
          ),
        );
        // "Open the heat press" — go there straight away.
        if (a.actions.open && !changes.length && /^(open|go to|take me|jump|show me)\b/i.test(text)) p.go(a.actions.open);
        // What the voice reads back: the words, plus a nudge when changes wait for Save.
        return pending
          ? `${words} ${pending.lines.length === 1 ? "One change is" : `${pending.lines.length} changes are`} waiting for you to tap Save.`
          : words;
      } catch (e) {
        if ((e as Error).name === "AbortError") {
          setMsgs((m) => m.filter((x) => x.id !== jid));
          return "";
        }
        setMsgs((m) => m.map((x) => (x.id === jid ? { id: jid, role: "jarvis", ask: text, text: `Something went wrong: ${(e as Error).message}`, status: "error" } : x)));
        return `Something went wrong: ${(e as Error).message}`;
      } finally {
        setBusy(false);
      }
    },
    [busy, chatHere, msgs, p, scope, setMode, setPeek],
  );

  // The hub's voice (components/voice): "Jarvis, …" on any Profiles page comes
  // here, answers in the peek card or the open chat, and is read back.
  const voiceTarget = useVoiceTarget({
    id: "profiles-chat",
    label: hereNode && chatHere !== ROOT ? `Profiles · ${hereNode.name}` : "Profiles",
    kind: "chat",
    // Profiles is only mounted while it is on screen (its own page, or the
    // Profile pane inside Jarvis), so it outranks Jarvis's main chat then.
    priority: 35,
    send: (text) => send(text, mode === "full" ? "full" : "bar"),
  });

  // Requests from the page ("Add details with Jarvis", chips, settings).
  useEffect(() => {
    if (!p.request) return;
    if (p.request.send) {
      setMode("full");
      void send(p.request.text, "full");
    } else {
      setMode("full");
      setDraft(p.request.text);
      setTimeout(() => {
        const el = area.current;
        if (el) {
          el.focus();
          el.setSelectionRange(el.value.length, el.value.length);
        }
      }, 80);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.request?.n]);

  const save = (id: string) => {
    const m = msgs.find((x) => x.id === id);
    if (!m || m.role !== "jarvis" || !m.pending) return;
    const chosen = m.pending.changes.filter((_, i) => m.pending!.on[i]);
    if (!chosen.length) return;
    const r = store.apply(chosen, m.pending.lines.filter((_, i) => m.pending!.on[i]).map((l) => l.title).join(" · "));
    const made = Object.values(r.created)[0];
    if (made) setFocus(made);
    setMsgs((all) => all.map((x) => (x.id === id && x.role === "jarvis" && x.pending ? { ...x, pending: { ...x.pending, state: "saved", logId: r.logId, skipped: r.skipped, focus: r.focus } } : x)));
  };

  /**
   * "Not what I meant" — swap the slip for the other honest reading of the
   * same sentence, in place, so the owner corrects a misread without retyping
   * the whole request.
   */
  const useInstead = (id: string) =>
    setMsgs((all) =>
      all.map((x) => {
        if (x.id !== id || x.role !== "jarvis" || !x.pending?.instead) return x;
        const next = x.pending.instead.changes;
        return {
          ...x,
          text: x.pending.instead.text,
          pending: {
            ...x.pending,
            changes: next,
            lines: describeChanges(dataRef.current, next),
            on: next.map(() => true),
            readback: headline(dataRef.current, next),
            writesTo: targetOf(dataRef.current, next),
            instead: undefined,
          },
        };
      }),
    );

  const setPending = (id: string, patch: Partial<Pending>) =>
    setMsgs((all) => all.map((x) => (x.id === id && x.role === "jarvis" && x.pending ? { ...x, pending: { ...x.pending, ...patch } } : x)));

  const onFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    const made = (await Promise.all([...files].slice(0, 24).map(fileToMedia))).filter((m): m is Media => Boolean(m));
    if (!made.length) p.toast("Those files aren't photos or videos");
    setAttach((a) => [...a, ...made]);
    setMode("full");
  };

  const last = [...msgs].reverse().find((m): m is Extract<Msg, { role: "jarvis" }> => m.role === "jarvis");
  const waiting = [...msgs].reverse().find((m): m is Extract<Msg, { role: "jarvis" }> => m.role === "jarvis" && m.pending?.state === "waiting");
  const asks = hereNode?.asks?.length ? hereNode.asks : GLOBAL_ASKS;
  const orb = p.scrolled && !focused && mode === "bar" && !peek && !bar;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const todays = data.log.filter((l) => l.at >= today.getTime());

  // --- render ------------------------------------------------------------------

  const card = (m: Extract<Msg, { role: "jarvis" }>, compact = false) => (
    <JarvisBody
      m={m}
      data={data}
      compact={compact}
      mask={data.settings.mask}
      reveal={reveal}
      setReveal={(id) => setReveal((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; })}
      go={(id, opts) => { setPeek(false); setMode("bar"); p.go(id, opts); }}
      lightbox={p.lightbox}
      toast={p.toast}
      ask={(t) => void send(t, compact ? "bar" : "full")}
      save={() => save(m.id)}
      cancel={() => setPending(m.id, { state: "cancelled" })}
      toggle={(i) => m.pending && setPending(m.id, { on: m.pending.on.map((v, k) => (k === i ? !v : v)) })}
      undo={() => { if (m.pending?.logId) { store.undo(m.pending.logId); setPending(m.id, { state: "undone" }); } }}
      openFull={() => { setPeek(false); setMode("full"); }}
      instead={() => useInstead(m.id)}
    />
  );

  return (
    <>
      <AnimatePresence>
        {mode === "full" ? (
          <>
            <motion.div key="scrim" className="pf-scrim" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setMode("bar")} />
            <motion.section
              key="sheet"
              className="pf-sheet"
              role="dialog"
              aria-modal="true"
              aria-label="Jarvis"
              style={sty({ "--h": hue })}
              initial={{ opacity: 0, y: 40, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 30, scale: 0.98 }}
              transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
            >
              <div className="pf-convo">
                <span className="pf-grab" aria-hidden />
                <div className="pf-s-head">
                  <span className={`pf-orb${busy ? " busy" : ""}`} />
                  <div className="pf-s-title">
                    <strong>Jarvis</strong>
                    <span>{p.brainLabel}</span>
                  </div>
                  {chatHere !== ROOT && hereNode ? (
                    <div className="pf-scope" role="group" aria-label="Search where">
                      <button type="button" aria-pressed={scope === "all"} onClick={() => setScope("all")}>Everywhere</button>
                      <button type="button" aria-pressed={scope === "here"} onClick={() => setScope("here")}>In {hereNode.name}</button>
                    </div>
                  ) : null}
                  <div className="pf-s-tools">
                    {todays.length ? (
                      <button type="button" className="pf-btn" aria-expanded={showToday} onClick={() => setShowToday((v) => !v)}>
                        Today · {todays.length}
                        {showToday ? <ChevronUp /> : <ChevronDown />}
                      </button>
                    ) : null}
                    <button type="button" className="pf-ib" onClick={() => setMode("bar")} aria-label="Shrink to the bar">
                      <Minimize2 />
                    </button>
                  </div>
                </div>
                {showToday ? (
                  <div className="pf-today">
                    {todays.map((l) => (
                      <div key={l.id} className={`pf-lg${l.undone ? " undone" : ""}`} style={sty({ "--c": l.hue })}>
                        <i />
                        <div>
                          {l.text}
                          <small>{l.where}</small>
                        </div>
                        {!l.undone ? (
                          <button type="button" className="pf-btn" style={{ padding: "4px 10px", fontSize: 12 }} onClick={() => store.undo(l.id)}>
                            Undo
                          </button>
                        ) : null}
                      </div>
                    ))}
                  </div>
                ) : null}
                <div className="pf-thread" ref={thread} aria-live="polite">
                  {!msgs.length ? (
                    <div className="pf-welcome">
                      <h2>{chatHere !== ROOT && hereNode ? `What should I know about ${hereNode.name}?` : "Tell me anything. I'll file it."}</h2>
                      <p>Ask where something is, or tell me something new in your own words: a person, a code, a date, a purchase. I&apos;ll work out where it belongs and ask before saving. Drop photos in and I&apos;ll file those too.</p>
                      <div className="pf-chips">
                        {asks.map((t) => (
                          <button key={t} type="button" className="pf-chip" onClick={() => void send(t, "full")}>
                            {t}
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : null}
                  {msgs.map((m) =>
                    m.role === "user" ? (
                      <motion.div key={m.id} className="pf-u" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
                        {m.media?.length ? (
                          <div className="pf-u-media">
                            {m.media.slice(0, 8).map((x) => (
                              <MediaTile key={x.id} m={x} />
                            ))}
                          </div>
                        ) : null}
                        {m.text}
                      </motion.div>
                    ) : (
                      <motion.div key={m.id} className="pf-a" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
                        <span className={`pf-orb${m.status === "thinking" ? " busy" : ""}`} />
                        {card(m)}
                      </motion.div>
                    ),
                  )}
                </div>
                <form
                  className="pf-composer"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void send(draft, "full", attach);
                    setDraft("");
                    setAttach([]);
                  }}
                >
                  {attach.length ? (
                    <div className="pf-attach">
                      {attach.map((x) => (
                        <MediaTile key={x.id} m={x} onClick={() => setAttach((a) => a.filter((y) => y.id !== x.id))} />
                      ))}
                    </div>
                  ) : null}
                  <textarea
                    ref={area}
                    id="pf-composer"
                    onFocus={voiceTarget.touch}
                    rows={1}
                    value={draft}
                    placeholder={chatHere !== ROOT && hereNode ? `Tell Jarvis about ${hereNode.name}, or ask anything…` : "Tell Jarvis something, or ask anything…"}
                    onChange={(e) => {
                      setDraft(e.target.value);
                      e.target.style.height = "auto";
                      e.target.style.height = `${Math.min(160, e.target.scrollHeight)}px`;
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.shiftKey) {
                        e.preventDefault();
                        e.currentTarget.form?.requestSubmit();
                      }
                    }}
                    onPaste={(e) => {
                      if (e.clipboardData.files.length) {
                        e.preventDefault();
                        void onFiles(e.clipboardData.files);
                      }
                    }}
                  />
                  <div className="pf-c-row">
                    <input ref={file} id="pf-attach" type="file" accept="image/*,video/*" multiple hidden onChange={(e) => { void onFiles(e.target.files); e.target.value = ""; }} />
                    <button type="button" className="pf-ib" onClick={() => file.current?.click()} aria-label="Attach photos or videos">
                      <Paperclip />
                    </button>
                    {/* The one voice button: Jarvis's avatar (owner, 2026-11-22 —
                        "there should only be 1 tts button"). It talks to this
                        chat through the hub voice, replacing the old Dictate mic. */}
                    <ChatVoiceAvatar size="sm" busy={busy} />
                    <span className="pf-hint">
                      <ShieldCheck />
                      Jarvis asks before saving anything
                    </span>
                    <button type="submit" className="pf-send" aria-label="Send" disabled={busy || (!draft.trim() && !attach.length)}>
                      <ArrowUp />
                    </button>
                  </div>
                </form>
              </div>
            </motion.section>
          </>
        ) : null}
      </AnimatePresence>

      {mode === "bar" ? (
        <div className="pf-j">
          <AnimatePresence>
            {peek && last ? (
              <motion.div
                key="peek"
                className="pf-float"
                style={sty({ "--h": hue })}
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 10 }}
                transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
              >
                <div className="pf-peekc">
                  <div className="pf-peekc-row">
                    <span className={`pf-orb${last.status === "thinking" ? " busy" : ""}`} style={sty({ "--s": "20px" })} />
                    <span className="pf-src">{last.status === "thinking" ? "THINKING…" : (last.by ?? "").toUpperCase()}</span>
                    <span className="pf-sp">
                      <button type="button" className="pf-btn" onClick={() => { setPeek(false); setMode("full"); }}>
                        Open chat
                      </button>
                      <button type="button" className="pf-ib" style={{ width: 32, height: 32 }} onClick={() => setPeek(false)} aria-label="Close">
                        <X />
                      </button>
                    </span>
                  </div>
                  {card(last, true)}
                </div>
              </motion.div>
            ) : focused && !bar && !peek ? (
              <motion.div key="suggest" className="pf-float pf-suggest pf-chips" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 6 }}>
                {asks.slice(0, 3).map((t) => (
                  <button key={t} type="button" className="pf-chip" onMouseDown={(e) => e.preventDefault()} onClick={() => void send(t, "bar")}>
                    <b>{/^(remember|add|move|change|i )/i.test(t) ? "Tell" : "Ask"}</b> · {t}
                  </button>
                ))}
              </motion.div>
            ) : null}
          </AnimatePresence>

          <AnimatePresence mode="wait" initial={false}>
            {orb ? (
              <motion.button
                key="orb"
                type="button"
                className="pf-fab"
                aria-label="Ask Jarvis"
                initial={{ opacity: 0, scale: 0.6 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.6 }}
                transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
                onClick={() => setTimeout(() => barInput.current?.focus(), 30)}
                onFocus={() => setTimeout(() => barInput.current?.focus(), 30)}
              >
                <span className="pf-orb" />
              </motion.button>
            ) : (
              <motion.form
                key="bar"
                className={`pf-bar${focused ? " focus" : ""}`}
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 16 }}
                transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
                onSubmit={(e) => {
                  e.preventDefault();
                  void send(bar, "bar");
                  setBar("");
                }}
              >
                {/* Jarvis's avatar in place of the decorative orb: tap it to talk. */}
                <ChatVoiceAvatar size="sm" busy={busy} />
                <input
                  ref={barInput}
                  id="pf-bar"
                  value={bar}
                  autoComplete="off"
                  onChange={(e) => setBar(e.target.value)}
                  onFocus={() => {
                    setFocused(true);
                    voiceTarget.touch();
                  }}
                  onBlur={() => setTimeout(() => setFocused(false), 120)}
                  placeholder={chatHere !== ROOT && hereNode ? `Ask about ${hereNode.name}, or tell Jarvis something…` : "Ask about anything, or tell Jarvis something new"}
                  aria-label="Ask or tell Jarvis"
                />
                {bar ? (
                  <button type="submit" className="pf-send" aria-label="Ask" disabled={busy}>
                    <ArrowUp />
                  </button>
                ) : (
                  <>
                    <span className="pf-kbd">/</span>
                    <span className="pf-vr" />
                    <button type="button" className="pf-exp" onClick={() => { setPeek(false); setMode("full"); }} aria-label="Open the chat">
                      {msgs.length ? <span className="pf-badge" /> : null}
                      <span>Chat</span>
                      <ChevronUp />
                    </button>
                  </>
                )}
              </motion.form>
            )}
          </AnimatePresence>
        </div>
      ) : null}
    </>
  );
}

// --- one Jarvis message ------------------------------------------------------------

function JarvisBody({ m, data, compact, mask, reveal, setReveal, go, lightbox, toast, ask, save, cancel, toggle, undo, openFull, instead }: {
  m: Extract<Msg, { role: "jarvis" }>;
  data: ProfilesData;
  compact: boolean;
  mask: boolean;
  reveal: Set<string>;
  setReveal: (id: string) => void;
  go: (id: string, opts?: { highlight?: string; gallery?: boolean }) => void;
  lightbox: (list: Media[], i: number) => void;
  toast: (t: string) => void;
  ask: (t: string) => void;
  save: () => void;
  cancel: () => void;
  toggle: (i: number) => void;
  undo: () => void;
  openFull: () => void;
  instead: () => void;
}) {
  if (m.status === "thinking" && !m.text)
    return (
      <div className="pf-a-body">
        <span className="pf-typing" aria-label="Jarvis is thinking">
          <i />
          <i />
          <i />
        </span>
      </div>
    );
  // A change set is the answer; source cards beside it are clutter.
  const sources = (m.pending ? (m.actions?.sources ?? []).filter((id) => /^(mem|rec):/.test(id)) : (m.actions?.sources ?? [])).slice(0, compact ? 1 : 4);
  const mediaNode = m.actions?.media && data.nodes[m.actions.media] ? m.actions.media : null;
  const media = mediaNode ? mediaUnder(data, mediaNode) : [];
  const openNode = m.actions?.open && data.nodes[m.actions.open] ? data.nodes[m.actions.open] : null;
  const pend = m.pending;
  return (
    <div className="pf-a-body">
      {m.text ? <p>{rich(m.text)}</p> : null}
      {sources.map((id) => {
        const elsewhere = m.found?.find((x) => x.id === id);
        if (elsewhere)
          return (
            <div key={id} className="pf-rc" style={sty({ "--h": elsewhere.source === "Memory" ? 268 : elsewhere.source === "Photos" ? 34 : 198 })}>
              {elsewhere.src ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img className="pf-thumb" src={elsewhere.src} alt="" />
              ) : null}
              <div className="pf-rc-main">
                <div className="pf-src">
                  <span className="pf-tag">{elsewhere.source}</span>
                  {elsewhere.where}
                </div>
                <div className="pf-rc-v">{elsewhere.title}</div>
                {elsewhere.text ? <div className="pf-rc-t">{elsewhere.text}</div> : null}
              </div>
            </div>
          );
        const f = findItem(data, id);
        if (f) {
          const hidden = f.item.secret && mask && !reveal.has(f.item.id);
          const h = hueOf(data, f.node.id);
          return (
            <div key={id} className="pf-rc" style={sty({ "--h": h })}>
              <div className="pf-rc-main">
                <div className="pf-src">
                  <span className="pf-tag">Profile</span>
                  {whereLabel(data, f.node.id)} › {f.section.title.toUpperCase()}
                </div>
                <div className={`pf-rc-v${f.item.secret ? " big" : ""}`}>
                  {f.item.k} ·{" "}
                  {hidden ? (
                    <button type="button" className="pf-mask" onClick={() => setReveal(f.item.id)} aria-label={`Show ${f.item.k}`}>
                      <Eye /> ••••<em>Show</em>
                    </button>
                  ) : (
                    f.item.v
                  )}
                </div>
              </div>
              <button
                type="button"
                className="pf-ib"
                style={{ width: 32, height: 32 }}
                aria-label={`Copy ${f.item.k}`}
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(f.item.v);
                    toast(`Copied ${f.item.k}`);
                  } catch {
                    toast("Your browser blocked copying");
                  }
                }}
              >
                <Copy />
              </button>
              <button type="button" className="pf-ib" style={{ width: 32, height: 32 }} aria-label={`Go to ${f.node.name}`} onClick={() => go(f.node.id, { highlight: f.item.id })}>
                <ArrowUpRight />
              </button>
            </div>
          );
        }
        const n = data.nodes[id];
        if (!n) return null;
        const h = hueOf(data, n.id);
        return (
          <button key={id} type="button" className="pf-rc" style={sty({ "--h": h })} onClick={() => go(n.id)}>
            <Mark node={n} hue={h} size={32} soft={n.kind === "thing"} />
            <div className="pf-rc-main">
              <div className="pf-src">
                <span className="pf-tag">Profile</span>
                {whereLabel(data, n.id)}
              </div>
              <div className="pf-rc-v">{n.sub || n.label}</div>
            </div>
            <ArrowUpRight />
          </button>
        );
      })}
      {/* Pages a researched answer came from — the same card as a profile
          source, so a web answer reads as part of the app rather than a
          bolted-on browser. Opened in a new tab: the owner is mid-conversation. */}
      {(m.actions?.links ?? []).slice(0, compact ? 1 : 3).map((l) => {
        let host = l.url;
        try {
          host = new URL(l.url).hostname.replace(/^www\./, "");
        } catch {
          /* show the raw address */
        }
        return (
          <a key={l.url} className="pf-rc" href={l.url} target="_blank" rel="noopener noreferrer" style={sty({ "--h": 210 })}>
            <div className="pf-rc-main">
              <div className="pf-src">
                <span className="pf-tag">Web</span>
                {host}
              </div>
              <div className="pf-rc-v">{l.title}</div>
            </div>
            <ArrowUpRight />
          </a>
        );
      })}
      {media.length ? (
        <>
          <div className="pf-strip">
            {media.slice(0, compact ? 3 : 6).map((x, i) => (
              <MediaTile key={x.id} m={x} onClick={() => lightbox(media, i)} />
            ))}
          </div>
          <div>
            <button type="button" className="pf-btn" onClick={() => go(mediaNode!, { gallery: true })}>
              <Images /> Open gallery
            </button>
          </div>
        </>
      ) : null}
      {openNode && !pend && !sources.includes(openNode.id) ? (
        <div>
          <button type="button" className="pf-btn" onClick={() => go(openNode.id)}>
            Open {openNode.name} <ArrowUpRight />
          </button>
        </div>
      ) : null}
      {pend ? (
        compact && pend.state === "waiting" ? (
          <div>
            <button type="button" className="pf-btn go" onClick={openFull}>
              Review {pend.lines.length} {pend.lines.length === 1 ? "change" : "changes"}
            </button>
          </div>
        ) : (
          <ChangeCard pend={pend} data={data} mask={mask} save={save} cancel={cancel} toggle={toggle} undo={undo} go={go} instead={instead} />
        )
      ) : null}
      {/* Chips show in the small peek card too: when Jarvis asks "which of
          these did you mean?", hiding the answers leaves a question with no
          way to answer it. Measured live on 2026-12-27. */}
      {m.actions?.chips?.length ? (
        <div className="pf-chips">
          {(compact ? m.actions.chips.slice(0, 3) : m.actions.chips).map((c) => (
            <button key={c} type="button" className="pf-chip" onClick={() => ask(c)}>
              {c}
            </button>
          ))}
        </div>
      ) : null}
      {!compact && m.by ? <span className="pf-by">{m.by.toUpperCase()}</span> : null}
      {!compact && m.note ? <span className="pf-note">{m.note}</span> : null}
    </div>
  );
}

/** Models write **bold** and `code`; show them as such instead of raw marks. */
function rich(text: string) {
  return text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).map((part, i) =>
    part.startsWith("**") && part.endsWith("**") ? (
      <strong key={i} style={{ fontWeight: 600, color: "var(--pf-ink)" }}>{part.slice(2, -2)}</strong>
    ) : part.startsWith("`") && part.endsWith("`") ? (
      <code key={i} style={{ fontFamily: "var(--pf-mono)", fontSize: "0.92em" }}>{part.slice(1, -1)}</code>
    ) : (
      part
    ),
  );
}

const MARK = { "+": Plus, edit: Pencil, move: Move, remove: Trash2 } as const;

/**
 * The stamp: move it across the slip to file the change.
 *
 * Tap it and it travels by itself \u2014 a save is still one tap, because the house
 * rule is big and obvious, not clever. Dragging it is the same action done by
 * hand, and it is what stops a stray tap writing to a profile. Keyboard: it is
 * an ordinary button, so Enter and Space save.
 */
function Stamp({ label, hue, disabled, save }: { label: string; hue: number; disabled: boolean; save: () => void }) {
  const track = useRef<HTMLDivElement>(null);
  const [x, setX] = useState(0);
  const [gone, setGone] = useState(false);
  const drag = useRef<{ from: number; at: number; moved: boolean } | null>(null);

  const knob = useRef<HTMLButtonElement>(null);
  /** How far the stamp can go: the track, less the stamp and its padding. */
  const travel = () => Math.max(0, (track.current?.clientWidth ?? 0) - (knob.current?.offsetWidth ?? 124) - 10);

  const land = () => {
    setGone(true);
    setX(travel());
    window.setTimeout(save, 180);
  };

  const onDown = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (disabled) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { from: e.clientX, at: x, moved: false };
  };
  const onMove = (e: ReactPointerEvent<HTMLButtonElement>) => {
    const d = drag.current;
    if (!d || disabled) return;
    const next = Math.min(travel(), Math.max(0, d.at + (e.clientX - d.from)));
    if (Math.abs(e.clientX - d.from) > 4) d.moved = true;
    setX(next);
  };
  const onUp = () => {
    const d = drag.current;
    drag.current = null;
    if (!d || disabled) return;
    // Dragged most of the way, or simply tapped: both file it. Anything less
    // springs back, so a half-pull is never a half-save.
    if (!d.moved || x > travel() * 0.55) land();
    else setX(0);
  };

  return (
    <div ref={track} className={`pf-stamp${gone ? " go" : ""}`} style={sty({ "--h": hue })}>
      <span>{disabled ? "nothing ticked" : "tap or drag to save"}</span>
      <button
        ref={knob}
        type="button"
        disabled={disabled}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={() => { drag.current = null; setX(0); }}
        onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); land(); } }}
        style={{ translate: `${x}px 0`, transition: drag.current ? "none" : "translate .45s cubic-bezier(.16,1,.3,1)" }}
      >
        {label}
      </button>
    </div>
  );
}


function ChangeCard({ pend, data, mask, save, cancel, toggle, undo, go, instead }: { pend: Pending; data: ProfilesData; mask: boolean; save: () => void; cancel: () => void; toggle: (i: number) => void; undo: () => void; go: (id: string) => void; instead: () => void }) {
  const [review, setReview] = useState(false);
  const n = pend.on.filter(Boolean).length;
  const target = pend.focus && data.nodes[pend.focus] ? data.nodes[pend.focus] : null;
  // The profile this writes to, known BEFORE anything is applied — the owner's
  // ask: "it should show the profile it is being saved to and the information
  // being saved to it".
  const writes = pend.writesTo && data.nodes[pend.writesTo] ? data.nodes[pend.writesTo] : null;
  const hue = writes ? hueOf(data, writes.id) : undefined;
  // While it waits, the line follows what is ticked. Once it is signed, the
  // slip keeps the words it was signed with \u2014 re-deriving them from the data
  // after the fact reads "Leonard \u2192 Leonard".
  const parts = useMemo(
    () => (pend.state === "waiting" ? headlineParts(data, pend.changes.filter((_, i) => pend.on[i])) : splitHeadline(pend.readback ?? "")),
    [data, pend.changes, pend.on, pend.state, pend.readback],
  );
  return (
    <div className="pf-changes">
      <div className="pf-ch-head">
        <b>
          {pend.lines.length} {pend.lines.length === 1 ? "change" : "changes"}
        </b>
        {pend.state === "waiting" ? "waiting for your OK" : pend.state === "saved" ? "saved" : pend.state === "undone" ? "undone" : "cancelled"}
        <span className="pf-pill">{pend.state === "waiting" ? "NOTHING SAVED YET" : pend.state === "saved" ? "IN CHANGED TODAY" : ""}</span>
      </div>
      {parts ? (
        <p className="pf-readback">
          <span className="pf-op">{parts.op}</span>
          {parts.of ? <> \u00b7 {parts.of}</> : null}
          {parts.was !== undefined ? (
            <>
              {" \u00b7 "}
              <span className="pf-was">{parts.was}</span> {"\u2192"} <span className="pf-now">{parts.now}</span>
            </>
          ) : null}
          {parts.more ? <> \u00b7 {parts.more}</> : null}
        </p>
      ) : null}
      {writes ? (
        <button type="button" className="pf-writes" style={sty({ "--h": hue ?? 198 })} onClick={() => go(writes.id)}>
          <Mark node={writes} hue={hue ?? 198} size={34} />
          <span>
            <small>SAVING TO</small>
            <b>{writes.name}</b>
            <i>{whereLabel(data, writes.id, false)}</i>
          </span>
          <ArrowUpRight />
        </button>
      ) : null}
      {pend.lines.map((l, i) => {
        const Icon = MARK[l.mark];
        return (
          <div key={i} className={`pf-ch${pend.on[i] ? "" : " off"}`}>
            {review && pend.state === "waiting" ? (
              <button type="button" role="checkbox" aria-checked={pend.on[i]} className="pf-mk" onClick={() => toggle(i)} aria-label={`Include ${l.title}`}>
                {pend.on[i] ? <Check /> : null}
              </button>
            ) : (
              <span className={`pf-mk ${l.mark}`}>
                <Icon />
              </span>
            )}
            <div>
              {l.title}
              {l.detail ? <small>{l.detail}</small> : null}
            </div>
            <span className="pf-where">{l.where}</span>
          </div>
        );
      })}
      {pend.state === "waiting" ? <Stamp label={n === pend.lines.length ? (n === 1 ? "Save it" : `Save all ${n}`) : `Save ${n}`} hue={hue ?? 198} disabled={!n} save={save} /> : null}
      <div className="pf-ch-act">
        {pend.state === "waiting" ? (
          <>
            {pend.instead ? (
              <button type="button" className="pf-btn" onClick={instead}>
                {pend.instead.label}
              </button>
            ) : null}
            <button type="button" className="pf-btn" onClick={() => setReview((r) => !r)}>
              {review ? "Done choosing" : "Review each"}
            </button>
            <button type="button" className="pf-btn" onClick={cancel}>
              Cancel
            </button>
          </>
        ) : pend.state === "saved" ? (
          <>
            <button type="button" className="pf-btn" onClick={undo}>
              <Undo2 /> Undo
            </button>
            {target ? (
              <button type="button" className="pf-btn" onClick={() => go(target.id)}>
                Open {target.name} <ArrowUpRight />
              </button>
            ) : null}
            {pend.skipped?.length ? <span className="pf-note">{pend.skipped.join(" ")}</span> : null}
          </>
        ) : null}
      </div>
    </div>
  );
}

