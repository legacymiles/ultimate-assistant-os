"use client";

// Chat (was Reverse Prompt): drop, paste or pick an image, and then TALK to the
// vision model about it — "write the prompt behind this", "what lens is that",
// "make it colder", "write it for a poster" — each answer carrying the prompt
// forward instead of starting again.
//
// NOTHING RUNS ON UPLOAD. A picture waits in the bar until you send it with
// your own words (owner's rule, 4 Dec 2026). The screen used to read the
// picture the moment it landed and hand back a recreation prompt nobody had
// asked for; if what you actually wanted was a poster version, or just to know
// the lens, that first answer was a guess you then had to talk it out of. So
// the bar is on screen from the first second and the first prompt is yours.
//
// The look is "Glass conversation", picked from three coded mockups on
// 2 Dec 2026: picture sticky on the left, conversation in a blurred glass
// column on the right, a hairline iris rule down the model's side, and the
// prompt it is converging on as a card inside the newest answer with Magic UI's
// border beam running round it.

import { useCallback, useEffect, useRef, useState } from "react";
import { BookmarkPlus, Check, Copy, ImagePlus, Paperclip, Pencil, ScanSearch, Sparkles, Wand2, X } from "lucide-react";
import { BorderBeam } from "@/components/magicui/border-beam";
import { extractChips } from "@/lib/image-studio/inspire/extract";
import type { Chip, InspireImage } from "@/lib/image-studio/inspire/types";
import { api, fileToDataUrl, imageFiles } from "./api";
import { PromptDNA } from "./PromptDNA";
import { PublishDialog } from "./PublishDialog";
import { useInspire } from "./store";
import { Spinner } from "./ui";

const MAX = 4;

interface Shot {
  id: string;
  dataUrl: string;
  name: string;
}

interface WrittenPrompt {
  version: number;
  text: string;
  chips: Chip[];
  analysis: Record<string, string>;
}

interface Message {
  id: string;
  role: "user" | "assistant";
  text: string;
  /** References added with this message, shown as chips on the bubble. */
  shots?: Shot[];
  /** Set when this answer wrote or changed the prompt. */
  prompt?: WrittenPrompt;
  warning?: string;
}

const ANALYSIS_LABELS: [string, string][] = [
  ["subject", "Main subject"],
  ["details", "Identifying details"],
  ["clothing", "Clothing & materials"],
  ["pose", "Pose & position"],
  ["background", "Background"],
  ["camera", "Camera & framing"],
  ["lighting", "Lighting"],
  ["palette", "Colour palette"],
  ["style", "Style & rendering"],
  ["textures", "Textures"],
  ["composition", "Composition"],
  ["mood", "Mood"],
];

/**
 * The four one-tap requests under the thread.
 *
 * They are no longer a nicety: with nothing generated on upload, a chip IS the
 * one-click way to get the recreation prompt, which is why "Write the prompt
 * behind it" leads before there is one. Once a prompt exists that chip has
 * nothing left to ask for, so it gives its place to the commonest edit.
 */
const STARTERS = ["What is the lighting?", "Which camera and lens?", "Write it for a poster"];
const FIRST_STARTER = "Write the prompt behind it";
const NEXT_STARTER = "Make it darker";

let seq = 0;
const nextId = () => `${Date.now()}-${(seq += 1)}`;

/** Model answers arrive as plain text; blank lines are paragraphs, "- " lines a list. */
function Prose({ text }: { text: string }) {
  const blocks: { kind: "p" | "ul"; lines: string[] }[] = [];
  for (const raw of text.split(/\n{2,}/)) {
    for (const line of raw.split("\n")) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      const bullet = /^[-*•]\s+/.test(trimmed);
      const last = blocks[blocks.length - 1];
      if (bullet && last?.kind === "ul") last.lines.push(trimmed.replace(/^[-*•]\s+/, ""));
      else blocks.push({ kind: bullet ? "ul" : "p", lines: [bullet ? trimmed.replace(/^[-*•]\s+/, "") : trimmed] });
    }
  }
  return (
    <>
      {blocks.map((b, i) =>
        b.kind === "ul" ? (
          <ul key={i}>
            {b.lines.map((l, j) => (
              <li key={j}>{l}</li>
            ))}
          </ul>
        ) : (
          <p key={i}>{b.lines.join(" ")}</p>
        ),
      )}
    </>
  );
}

export function Chat() {
  const { requireSignIn, sendToBuilder, savePrompt, upsertOwnImage, copy, toast, me, refreshMe } = useInspire();
  const [shots, setShots] = useState<Shot[]>([]);
  const [messages, setMessages] = useState<Message[]>([]);
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [draft, setDraft] = useState("");
  const [pending, setPending] = useState<Shot[]>([]);
  const [editing, setEditing] = useState(false);
  const [editDraft, setEditDraft] = useState("");
  const [drawer, setDrawer] = useState<"chips" | "analysis" | null>(null);
  const [saving, setSaving] = useState(false);
  const [savedImage, setSavedImage] = useState<InspireImage | null>(null);
  const [publishing, setPublishing] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const streamRef = useRef<HTMLDivElement>(null);
  const boxRef = useRef<HTMLTextAreaElement>(null);

  // The prompt as it stands: the newest one any answer wrote, or the hand edit.
  const written = [...messages].reverse().find((m) => m.prompt)?.prompt ?? null;
  const livePrompt = editing ? editDraft : (written?.text ?? "");
  const liveChips = written ? (editing && editDraft !== written.text ? extractChips(editDraft) : written.chips) : [];

  // Every picture lands in `pending` — attached to the bar, not yet sent. It
  // only becomes part of the conversation (`shots`) when you press send, which
  // is the whole point of the screen: the model never sees a picture before it
  // sees what you wanted from it.
  const addFiles = useCallback(async (files: File[]) => {
    setError("");
    if (!files.length) return setError("That wasn't an image. Try a PNG, JPG or WebP.");
    const next: Shot[] = [];
    for (const f of files.slice(0, MAX)) {
      try {
        next.push({ id: nextId(), dataUrl: await fileToDataUrl(f, 1536, 0.9), name: f.name || "Pasted image" });
      } catch (e) {
        setError((e as Error).message);
      }
    }
    if (!next.length) return;
    setPending((p) => [...p, ...next].slice(0, MAX));
  }, []);

  // Paste anywhere on this screen.
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const files = imageFiles(e.clipboardData?.items);
      if (!files.length) return;
      e.preventDefault();
      void addFiles(files);
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [addFiles]);

  // Newest message in view, the way a chat should behave.
  useEffect(() => {
    const el = streamRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, busy]);

  const send = (text: string) =>
    requireSignIn("chat about your images", async () => {
      const said = text.trim();
      if (!said || busy) return;
      const added = pending;
      const all = [...shots, ...added].slice(0, MAX);
      // It can only talk about a picture it has been given, so say that here
      // rather than letting the route answer "Add an image to analyse".
      if (!all.length) return setError("Add a picture first — the paperclip, a drop, or Ctrl/⌘ + V. I can only talk about a picture you have given me.");
      const mine: Message = { id: nextId(), role: "user", text: said, shots: added.length ? added : undefined };
      const history = [...messages, mine];
      setMessages(history);
      setShots(all);
      setDraft("");
      setPending([]);
      setBusy(true);
      setError("");
      try {
        const r = await api.post<{ reply: string; prompt?: string; chips?: Chip[]; analysis?: Record<string, string>; warning?: string }>("/ai", {
          action: "chat",
          images: all.map((s) => s.dataUrl),
          turns: history.map((m) => ({ role: m.role, text: m.text })),
          prompt: livePrompt,
        });
        setMessages((prev) => [
          ...prev,
          {
            id: nextId(),
            role: "assistant",
            text: r.reply,
            warning: r.warning,
            prompt: r.prompt
              ? {
                  version: (written?.version ?? 0) + 1,
                  text: r.prompt,
                  chips: r.chips?.length ? r.chips : extractChips(r.prompt),
                  // The reading of the picture is written once, with the first
                  // prompt, and carried forward: what the model SAW does not
                  // change when the prompt is reworded.
                  analysis: written?.analysis && Object.keys(written.analysis).length ? written.analysis : (r.analysis ?? {}),
                }
              : undefined,
          },
        ]);
        if (r.prompt) setEditing(false);
        void refreshMe();
      } catch (e) {
        // The turn stays in the thread; only the answer failed, and the person
        // can press send again on the same words.
        setError((e as Error).message);
      } finally {
        setBusy(false);
      }
    });

  const saveAll = () =>
    requireSignIn("save to your library", async () => {
      if (!written || !shots[0]) return;
      setSaving(true);
      try {
        const r = await api.post<{ image: InspireImage }>("/images", {
          image: shots[0].dataUrl,
          source: "reverse",
          visibility: "private",
          title: shots[0].name.replace(/\.[^.]+$/, "").slice(0, 80) || "Chat prompt",
          prompt: livePrompt,
          chips: liveChips,
        });
        upsertOwnImage(r.image);
        setSavedImage(r.image);
        await savePrompt({ text: livePrompt, chips: liveChips, origin: "reverse", title: r.image.title, imageId: r.image.id });
      } catch (e) {
        toast((e as Error).message, { tone: "bad" });
      } finally {
        setSaving(false);
      }
    });

  const reset = () => {
    setShots([]);
    setMessages([]);
    setPending([]);
    setDraft("");
    setError("");
    setEditing(false);
    setDrawer(null);
    setSavedImage(null);
  };

  // `lead` is the picture the conversation is actually about; `stageLead` also
  // covers one that is attached but not sent yet, so the stage shows what you
  // just dropped instead of an empty slot beside a full bar.
  const starters = [written ? NEXT_STARTER : FIRST_STARTER, ...STARTERS];
  const lead = shots[0];
  const stageLead = lead ?? pending[0] ?? null;
  const onStage = shots.length ? shots : pending;

  return (
    <div>
      <header className="insp-page-head">
        <div style={{ maxWidth: 660 }}>
          <span className="insp-kicker">Chat</span>
          <h1 className="insp-h1" style={{ margin: "12px 0 14px" }}>
            Talk to it about
            <br />
            your picture.
          </h1>
          <p className="insp-muted" style={{ margin: 0, fontSize: 15.5, lineHeight: 1.65 }}>
            Add a picture, then tell it what you want — the prompt behind it, a version for a poster, or just a question about the light. It waits for you to ask.
          </p>
        </div>
        {(shots.length > 0 || pending.length > 0 || messages.length > 0) && (
          <button type="button" className="insp-btn insp-btn-quiet" onClick={reset}>
            Start over
          </button>
        )}
      </header>

      <div
        className="insp-chat"
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          void addFiles(imageFiles(e.dataTransfer.files));
        }}
      >
        <div className="insp-chat-stage">
          {stageLead ? (
            <div className="insp-chat-plate" data-standout="plate" data-waiting={!lead || undefined}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={stageLead.dataUrl} alt="Your reference" />
              <span className="insp-chat-cap">
                {stageLead.name}
                {!lead && <span className="insp-faint"> · not sent yet</span>}
              </span>
            </div>
          ) : (
            <button
              type="button"
              className="insp-chat-slot"
              data-over={over}
              onClick={() => fileRef.current?.click()}
              aria-label="Add a picture"
            >
              <span className="insp-chat-slot-icon">
                <ImagePlus size={26} />
              </span>
              <span className="insp-h2">Your picture goes here</span>
              <span className="insp-faint" style={{ fontSize: 13, lineHeight: 1.7 }}>
                Drop it, paste it with Ctrl/⌘ + V,
                <br />
                or use the paperclip in the bar.
                <br />
                Up to {MAX} references.
              </span>
            </button>
          )}
        <div style={{ display: "flex", gap: 9, alignItems: "center", flexWrap: "wrap" }}>
            {onStage.map((s, i) => (
              <span key={s.id} style={{ position: "relative" }}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img className="insp-chat-thumb" src={s.dataUrl} alt={s.name} {...(i === 0 ? { "data-lead": "" } : {})} />
                <button
                  type="button"
                  aria-label={`Remove ${s.name}`}
                  onClick={() => {
                    // A sent picture is part of the conversation and the last
                    // one cannot go; an attached one is always removable.
                    setPending((all) => all.filter((x) => x.id !== s.id));
                    setShots((all) => (all.length > 1 ? all.filter((x) => x.id !== s.id) : all));
                  }}
                  disabled={!!lead && shots.length < 2 && shots.some((x) => x.id === s.id)}
                  style={{ position: "absolute", top: -6, right: -6, width: 20, height: 20, borderRadius: 999, background: "var(--ink)", color: "#0a0a0c", display: "grid", placeItems: "center", opacity: !!lead && shots.length < 2 && shots.some((x) => x.id === s.id) ? 0.4 : 1 }}
                >
                  <X size={11} strokeWidth={3} />
                </button>
              </span>
            ))}
            {onStage.length > 0 && onStage.length < MAX && (
              <button type="button" className="insp-btn insp-btn-icon" style={{ width: 60, height: 60, borderRadius: 14 }} onClick={() => fileRef.current?.click()} aria-label="Add another reference">
                <ImagePlus size={18} />
              </button>
            )}
          </div>
          {onStage.length > 1 && (
            <p className="insp-faint" style={{ margin: 0, fontSize: 12.5, lineHeight: 1.6 }}>
              The first image leads; the rest add shared style and subject details.
            </p>
          )}
          {me && !me.ai && <div className="insp-note">No AI key is set, so only measurable things — shape, brightness and colour — can be described. Add OPENROUTER_API_KEY for a real conversation.</div>}
        </div>

        <div className="insp-convo">
          <div className="insp-convo-top">
            <span className="insp-live-dot" data-idle={!lead || undefined} aria-hidden />
            <span className="insp-kicker" style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              {lead ? `Reading ${lead.name}` : "Nothing read yet"}
              {lead && shots.length > 1 ? ` · ${shots.length - 1} reference${shots.length > 2 ? "s" : ""}` : ""}
            </span>
            {/* Not "Save chat": this keeps the image, the prompt as it stands
                and its chips. The conversation itself is not stored, and a
                button that says otherwise is a promise the screen cannot keep. */}
            <button
              type="button"
              className="insp-btn insp-btn-sm insp-btn-quiet"
              onClick={() => void saveAll()}
              disabled={!written || saving || !!savedImage}
              title="Save the image, the prompt as it stands and its chips to your library"
            >
              {saving ? <Spinner size={12} /> : savedImage ? <Check size={13} /> : <BookmarkPlus size={13} />} {savedImage ? "Saved" : "Save to library"}
            </button>
          </div>

          <div className="insp-stream" ref={streamRef} data-empty={!messages.length && !busy ? "" : undefined}>
            {!messages.length && !busy && (
              <div className="insp-chat-invite">
                <span className="insp-av" data-role="assistant" aria-hidden>
                  AI
                </span>
                <p>Add a picture and say what you want from it. I will not write anything until you ask — so the first prompt is yours, not a guess.</p>
              </div>
            )}
            {messages.map((m) => {
              const live = !!m.prompt && m.prompt === written;
              return (
                <div key={m.id} className="insp-msg" data-role={m.role}>
                  <span className="insp-av" data-role={m.role} aria-hidden>
                    {m.role === "assistant" ? "AI" : "You"}
                  </span>
                  <div className="insp-bubble">
                    {m.shots?.map((s) => (
                      <span key={s.id} className="insp-shotchip">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={s.dataUrl} alt="" /> {s.name}
                      </span>
                    ))}
                    <Prose text={m.text} />
                    {m.warning && (
                      <div className="insp-note" style={{ marginTop: 11 }}>
                        {m.warning}
                      </div>
                    )}
                    {m.prompt && (
                      <div className="insp-promptcard" {...(live ? { "data-live": "", "data-component": "@magicui/border-beam" } : {})}>
                        {live && <BorderBeam size={150} duration={7} borderWidth={1.5} colorFrom="#6366f1" colorTo="#ad2bee" />}
                        <header>
                          <span className="insp-kicker">
                            Recreation prompt · v{m.prompt.version}
                            {live ? " · live" : ""}
                          </span>
                          <button type="button" className="insp-btn insp-btn-sm" onClick={() => void copy(live ? livePrompt : m.prompt!.text, "Prompt copied")}>
                            <Copy size={13} /> Copy
                          </button>
                          {live && (
                            <button
                              type="button"
                              className="insp-btn insp-btn-sm"
                              aria-pressed={editing}
                              onClick={() => {
                                setEditDraft(written!.text);
                                setEditing((e) => !e);
                              }}
                            >
                              {editing ? <Check size={13} /> : <Pencil size={13} />} {editing ? "Done" : "Edit"}
                            </button>
                          )}
                        </header>
                        {live && editing ? (
                          <div className="insp-promptcard-body">
                            <textarea className="insp-textarea" value={editDraft} onChange={(e) => setEditDraft(e.target.value)} rows={7} aria-label="Edit the prompt" />
                          </div>
                        ) : (
                          <p className="insp-promptcard-body" style={{ margin: 0 }}>
                            {live ? livePrompt : m.prompt.text}
                          </p>
                        )}
                        {live && drawer === "chips" && (
                          <div className="insp-promptcard-drawer">
                            <PromptDNA prompt={livePrompt} chips={liveChips} hidePrompt />
                          </div>
                        )}
                        {live && drawer === "analysis" && Object.keys(written!.analysis).length > 0 && (
                          <div className="insp-promptcard-drawer">
                            <dl style={{ display: "grid", gridTemplateColumns: "150px 1fr", gap: "8px 14px", margin: "14px 0 0", fontSize: 13.5 }}>
                              {ANALYSIS_LABELS.filter(([k]) => written!.analysis[k]).map(([k, label]) => (
                                <div key={k} style={{ display: "contents" }}>
                                  <dt className="insp-faint">{label}</dt>
                                  <dd style={{ margin: 0 }}>{written!.analysis[k]}</dd>
                                </div>
                              ))}
                            </dl>
                          </div>
                        )}
                        {live && (
                          <footer>
                            <button
                              type="button"
                              className="insp-btn insp-btn-sm insp-btn-primary"
                              onClick={() => sendToBuilder(liveChips, { replace: true, origin: { kind: "reverse", label: lead.name || "your image" }, history: livePrompt })}
                            >
                              <Wand2 size={13} /> Open in Prompt Builder
                            </button>
                            <button type="button" className="insp-btn insp-btn-sm" onClick={() => void saveAll()} disabled={saving || !!savedImage}>
                              {saving ? <Spinner size={12} /> : savedImage ? <Check size={13} /> : <BookmarkPlus size={13} />} {savedImage ? "Saved to library" : "Save image, prompt & chips"}
                            </button>
                            <button type="button" className="insp-btn insp-btn-sm" aria-pressed={drawer === "chips"} onClick={() => setDrawer((d) => (d === "chips" ? null : "chips"))}>
                              <Sparkles size={13} /> Ingredients ({liveChips.length})
                            </button>
                            {Object.keys(written!.analysis).length > 0 && (
                              <button type="button" className="insp-btn insp-btn-sm insp-btn-quiet" aria-pressed={drawer === "analysis"} onClick={() => setDrawer((d) => (d === "analysis" ? null : "analysis"))}>
                                <ScanSearch size={13} /> What the model saw
                              </button>
                            )}
                            {savedImage && (
                              <button type="button" className="insp-btn insp-btn-sm insp-btn-quiet" onClick={() => setPublishing(true)}>
                                Publish to Explore…
                              </button>
                            )}
                          </footer>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}

            {busy && (
              <div className="insp-msg" data-role="assistant">
                <span className="insp-av" data-role="assistant" aria-hidden>
                  AI
                </span>
                <div className="insp-bubble" role="status">
                  <span className="insp-typing" aria-label={messages.length ? "Thinking" : "Reading the image"}>
                    <i />
                    <i />
                    <i />
                  </span>
                  <span className="insp-faint" style={{ marginLeft: 10, fontSize: 12.5 }}>
                    {messages.length ? "Looking again…" : "Reading the image…"}
                  </span>
                </div>
              </div>
            )}
          </div>

          {!busy && (
            <div className="insp-starters">
              {starters.map((s) => (
                <button key={s} type="button" className="insp-starter" onClick={() => void send(s)}>
                  {s}
                </button>
              ))}
            </div>
          )}

          <div className="insp-composer">
            {pending.length > 0 && (
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 10 }}>
                {pending.map((s) => (
                  <span key={s.id} className="insp-shotchip" style={{ margin: 0 }}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={s.dataUrl} alt="" /> {s.name} <span className="insp-faint">· ready to send</span>
                    <button type="button" aria-label={`Remove ${s.name}`} onClick={() => setPending((p) => p.filter((x) => x.id !== s.id))}>
                      <X size={12} />
                    </button>
                  </span>
                ))}
              </div>
            )}
            <form
              className="insp-composer-row"
              onSubmit={(e) => {
                e.preventDefault();
                void send(draft);
              }}
            >
              <button type="button" className="insp-composer-btn" onClick={() => fileRef.current?.click()} aria-label="Attach an image" disabled={shots.length + pending.length >= MAX}>
                <Paperclip size={18} />
              </button>
              <textarea
                ref={boxRef}
                value={draft}
                onChange={(e) => {
                  setDraft(e.target.value);
                  const el = e.currentTarget;
                  el.style.height = "auto";
                  el.style.height = `${Math.min(160, el.scrollHeight)}px`;
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    void send(draft);
                  }
                }}
                rows={1}
                maxLength={2000}
                placeholder={lead ? "Ask about the picture, or say how the prompt should change…" : "Say what you want from your picture…"}
                aria-label="Message"
              />
              <button type="submit" className="insp-send" disabled={busy || !draft.trim()} aria-label="Send">
                {busy ? <Spinner size={14} /> : <span style={{ fontSize: 15, lineHeight: 1 }}>↑</span>}
              </button>
            </form>
            <div className="insp-composer-note">
              <span>Drop or paste a picture anywhere · Ctrl/⌘ + V</span>
              <span className="insp-faint">·</span>
              <span>Every prompt it writes describes only what is visible.</span>
            </div>
            {error && (
              <div className="insp-error" style={{ marginTop: 10 }}>
                {error}
              </div>
            )}
          </div>
        </div>
      </div>
      <input ref={fileRef} type="file" accept="image/*" multiple hidden onChange={(e) => void addFiles(imageFiles(e.target.files))} />
      {savedImage && <PublishDialog open={publishing} onClose={() => setPublishing(false)} image={savedImage} />}
    </div>
  );
}
