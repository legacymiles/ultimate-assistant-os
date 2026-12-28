"use client";

// Soundprint — Classify's third tab (Jarvis Audio Studio › Classify › Soundprint).
//
// Upload a song → it is MEASURED here (tempo, key, sections, drops) and HEARD by
// the listening model (voices, arrangement) → Jarvis gives a producer's read →
// you talk it through → the chat rewrites both halves of the Soundprint: the
// short overview you read, and the full A–L generation prompt Create Music
// receives. Saving always adds a version; nothing saved is overwritten.
//
// All the work lives in useSoundprint (src/lib/soundprint/useSoundprint.ts) and
// the chat goes through the one Jarvis harness (askBrain, via turn.ts). This
// file only draws. Look: the "As asked" direction the owner picked 2026-12-27
// (docs/superpowers/specs/soundprint/design/pages/board.html).

import { useEffect, useMemo, useRef, useState } from "react";
import { useSoundprint } from "@/lib/soundprint/useSoundprint";
import { sendToCreateMusic } from "@/lib/soundprint/handoff";
import { fullPrompt, overviewParagraphs } from "@/lib/soundprint/spec";
import { fmtTime } from "@/lib/soundprint/moments";
import {
  PROMPT_SECTIONS,
  type PromptSectionId,
  type SoundprintRecord,
  type SoundprintSummary,
  type SoundSource,
} from "@/lib/soundprint/types";
import { Library } from "./Library";
import { Wave, type WaveHandle } from "./Wave";
import "./soundprint.css";

const ACCEPT =
  ".mp3,.wav,.m4a,.aac,.flac,.ogg,.oga,.opus,.aif,.aiff,.webm,audio/*";
const PLACEHOLDERS = [
  "Tell Jarvis what you like — “the little sound before the drop”…",
  "Ask about a moment — “what happens at 1:15?”",
  "Change it — “keep the exchange, make the beat darker”",
  "Go deeper — “why does the second chorus feel bigger?”",
];

export function SoundprintStudio() {
  const sp = useSoundprint();
  const fileInput = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [toast, setToast] = useState("");

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(""), 5000);
    return () => clearTimeout(t);
  }, [toast]);

  const pickFiles = () => fileInput.current?.click();
  const onFiles = (list: FileList | File[] | null) => {
    const files = Array.from(list ?? []);
    if (files.length) void sp.addFiles(files);
  };

  const use = (pick: { id: string; version: number; name: string }) => {
    if (!sendToCreateMusic(pick))
      setToast(
        "This browser blocked the hand-off. Open Create › Song Creator and pick it there.",
      );
  };

  return (
    <div
      className={`spx ${dragging ? "is-drag" : ""}`}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setDragging(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        onFiles(e.dataTransfer.files);
      }}
    >
      <input
        ref={fileInput}
        type="file"
        accept={ACCEPT}
        multiple
        hidden
        onChange={(e) => (onFiles(e.target.files), (e.target.value = ""))}
      />

      {sp.error && (
        <div className="spx-note is-err spx-banner" role="alert">
          <p>{sp.error.text}</p>
          {sp.error.retry && (
            <button
              type="button"
              className="spx-big"
              onClick={() => (sp.clearError(), sp.error?.retry?.())}
            >
              Try again
            </button>
          )}
          <button type="button" className="spx-ghost" onClick={sp.clearError}>
            Dismiss
          </button>
        </div>
      )}
      {toast && (
        <div className="spx-note is-warn spx-banner" role="status">
          <p>{toast}</p>
        </div>
      )}

      {sp.rec ? (
        <Workspace sp={sp} onAddSong={pickFiles} onUse={use} />
      ) : (
        <>
          <Drop onPick={pickFiles} />
          <Library
            items={sp.items}
            state={sp.libState}
            error={sp.libError}
            onRetry={() => void sp.refresh()}
            onOpen={(id) => void sp.open(id)}
            onUse={(s: SoundprintSummary) =>
              use({ id: s.id, version: s.version, name: s.name })
            }
            onAction={sp.libraryAction}
            onCombine={(ids) => void sp.combine(ids)}
            onNew={pickFiles}
          />
        </>
      )}
      {dragging && (
        <div className="spx-dropveil" aria-hidden>
          <span>Drop to analyse</span>
        </div>
      )}
    </div>
  );
}

function Drop({ onPick }: { onPick: () => void }) {
  return (
    <section className="spx-drop" data-standout>
      <div className="spx-mono">
        MP3 · WAV · M4A · FLAC · OGG — up to 60 MB, up to 6 songs
      </div>
      <h1 className="spx-h1 spx-hero">Drop a song you love</h1>
      <p className="spx-lede">
        Jarvis measures it, listens to it, and talks it through with you like a
        producer. What you keep becomes a Soundprint you can use in Create
        Music.
      </p>
      <div className="spx-bar spx-center">
        <button type="button" className="spx-big" onClick={onPick}>
          Choose a song
        </button>
      </div>
      <ol className="spx-steps" data-component="animated-beam">
        {[
          ["Upload", "Your file stays private to you."],
          ["Discover", "A producer's read of what makes it work."],
          ["Collaborate", "Say what you like. Ask about any moment."],
          ["Save", "Reuse it in Create Music any time."],
        ].map(([h, p], i) => (
          <li key={h}>
            <b>{i + 1}</b>
            <span className="spx-h3">{h}</span>
            <span className="spx-dim">{p}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

// ----- the workspace ---------------------------------------------------------------

type SP = ReturnType<typeof useSoundprint>;

function Workspace({
  sp,
  onAddSong,
  onUse,
}: {
  sp: SP;
  onAddSong: () => void;
  onUse: (p: { id: string; version: number; name: string }) => void;
}) {
  const rec = sp.rec as SoundprintRecord;
  const [active, setActive] = useState(rec.sources[0]?.id ?? "");
  const [mini, setMini] = useState(false);
  const wave = useRef<WaveHandle>(null);
  const source =
    rec.sources.find((s) => s.id === active) ?? rec.sources[0] ?? null;

  useEffect(() => {
    if (!rec.sources.some((s) => s.id === active) && rec.sources[0])
      setActive(rec.sources[0].id);
  }, [rec.sources, active]);

  const playMoment = (sourceId: string, at: number) => {
    if (sourceId !== source?.id) setActive(sourceId);
    // Let the player for that song mount first.
    setTimeout(
      () => wave.current?.playAt(at),
      sourceId !== source?.id ? 250 : 0,
    );
  };

  return (
    <div className="spx-wrap">
      <main className="spx-main">
        <div className="spx-crumbs">
          <button type="button" className="spx-ghost" onClick={sp.close}>
            ← Your Soundprints
          </button>
          {sp.saveState === "saving" && (
            <span className="spx-dim">Saving the working copy…</span>
          )}
          {sp.saveState === "saved" && (
            <span className="spx-dim">Working copy saved</span>
          )}
          {sp.saveState === "failed" && (
            <span className="spx-dim is-bad">Not saved — see above</span>
          )}
        </div>

        <section
          className={`spx-glass spx-deck ${mini ? "is-mini" : ""}`}
          aria-label="The song"
        >
          {rec.sources.length > 1 && (
            <div
              className="spx-srcs"
              role="tablist"
              aria-label="Songs in this Soundprint"
            >
              {rec.sources.map((s) => (
                <button
                  key={s.id}
                  role="tab"
                  type="button"
                  aria-selected={s.id === source?.id}
                  className="spx-srctab"
                  onClick={() => setActive(s.id)}
                >
                  {s.name}
                </button>
              ))}
            </div>
          )}
          {source ? (
            <>
              <div className="spx-bar">
                <h2 className="spx-h2">{source.name}</h2>
                <span className="spx-mono">{describe(source)}</span>
              </div>
              <Stage sp={sp} source={source} />
              <Wave
                key={source.id}
                ref={wave}
                source={source}
                src={sp.srcFor(source)}
                onMiniPlayer={setMini}
              />
              <div className="spx-bar spx-deckfoot">
                <button
                  type="button"
                  className="spx-ghost"
                  onClick={onAddSong}
                  disabled={rec.sources.length >= 6 || !!sp.busy}
                >
                  + Add another song
                </button>
                {source.hearing === null &&
                  (source.measured || source.audioKey) &&
                  (!sp.stages[source.id] ||
                    sp.stages[source.id].stage === "done" ||
                    sp.stages[source.id].stage === "failed") && (
                    <button
                      type="button"
                      className="spx-ghost"
                      onClick={() => void sp.listenAgain(source.id)}
                      disabled={!!sp.busy}
                    >
                      Listen again
                    </button>
                  )}
                <RemoveSong
                  onRemove={() => void sp.removeSource(source.id)}
                  disabled={!!sp.busy}
                  name={source.name}
                />
              </div>
            </>
          ) : rec.parents.length ? (
            <div className="spx-parents">
              <h2 className="spx-h2">Combined from</h2>
              {rec.parents.map((p) => (
                <span key={p.id} className="spx-pill">
                  {p.name}
                </span>
              ))}
              <button type="button" className="spx-ghost" onClick={onAddSong}>
                + Add a song too
              </button>
            </div>
          ) : (
            <div className="spx-parents">
              <p className="spx-dim">No song yet.</p>
              <button type="button" className="spx-big" onClick={onAddSong}>
                Choose a song
              </button>
            </div>
          )}
        </section>

        <Chat sp={sp} onMoment={playMoment} />
      </main>

      <Side sp={sp} onUse={onUse} />
    </div>
  );
}

function changedLabel(ids: string[]): string {
  if (ids.includes("all")) return "the whole Soundprint";
  const secs = PROMPT_SECTIONS.filter((x) => ids.includes(x.id));
  if (ids.length > 3) {
    const extra = ids.filter((id) => !secs.some((x) => x.id === id));
    const parts = [
      ...extra,
      secs.length
        ? `${secs.length} section${secs.length === 1 ? "" : "s"} (${secs.map((x) => x.letter).join(" ")})`
        : "",
    ].filter(Boolean);
    return parts.length > 1
      ? `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`
      : parts[0];
  }
  return ids
    .map((id) => {
      const sec = PROMPT_SECTIONS.find((x) => x.id === id);
      return sec ? `${sec.letter} · ${sec.label}` : id;
    })
    .join(", ");
}

function describe(s: SoundSource): string {
  const m = s.measured;
  const bits = [fmtTime(s.durationSec)];
  if (m) {
    bits.push(
      `${m.bpm} BPM measured${m.bpmConfidence < 0.5 ? " (unsure)" : ""}`,
    );
    if (m.key) bits.push(`${m.key}${m.keyConfidence < 0.5 ? " ~" : ""}`);
  }
  return bits.join(" · ");
}

function Stage({ sp, source }: { sp: SP; source: SoundSource }) {
  const st = sp.stages[source.id];
  const steps: { id: string; label: string; small: string }[] = [
    {
      id: "measuring",
      label: "Measured",
      small: "tempo, key, sections, drops",
    },
    {
      id: "uploading",
      label: "Saved privately",
      small: `${(source.bytes / 1048576).toFixed(1)} MB`,
    },
    { id: "listening", label: "Listened", small: "the whole song" },
    { id: "read", label: "First read", small: "Jarvis writes the overview" },
  ];
  if (!st || st.stage === "done") {
    const notes = source.notes.filter(Boolean);
    return notes.length ? (
      <p className="spx-dim spx-notes">{notes.join(" ")}</p>
    ) : null;
  }
  const order = ["measuring", "uploading", "listening", "done"];
  const at = order.indexOf(st.stage);
  const why =
    st.stage === "failed"
      ? [st.note, ...source.notes].filter(Boolean)[0]
      : null;
  return (
    <>
      <ol className="spx-pipe" aria-live="polite">
        {steps.map((s, i) => (
          <li
            key={s.id}
            className={
              st.stage === "failed"
                ? i === 0
                  ? "is-bad"
                  : ""
                : i < at
                  ? "is-done"
                  : i === at
                    ? "is-now"
                    : ""
            }
          >
            {i < at ? "✓ " : ""}
            {s.label}
            <small>{i === at && st.note ? st.note : s.small}</small>
          </li>
        ))}
      </ol>
      {why && (
        <p className="spx-dim spx-notes" role="alert">
          {why} Remove it and add another song, or try the file in another
          format.
        </p>
      )}
    </>
  );
}

function RemoveSong({
  onRemove,
  disabled,
  name,
}: {
  onRemove: () => void;
  disabled: boolean;
  name: string;
}) {
  const [ask, setAsk] = useState(false);
  if (!ask)
    return (
      <button
        type="button"
        className="spx-ghost spx-push"
        onClick={() => setAsk(true)}
        disabled={disabled}
      >
        Remove this song
      </button>
    );
  return (
    <span className="spx-bar spx-push">
      <span className="spx-dim">
        Remove “{name}”? Its moments leave the chat.
      </span>
      <button type="button" className="spx-ghost" onClick={() => setAsk(false)}>
        Keep
      </button>
      <button
        type="button"
        className="spx-big is-danger"
        onClick={() => (setAsk(false), onRemove())}
      >
        Remove
      </button>
    </span>
  );
}

// ----- the conversation ------------------------------------------------------------

function Chat({
  sp,
  onMoment,
}: {
  sp: SP;
  onMoment: (sourceId: string, at: number) => void;
}) {
  const rec = sp.rec as SoundprintRecord;
  const [text, setText] = useState("");
  const [ph, setPh] = useState(0);
  const end = useRef<HTMLDivElement>(null);
  const last = rec.chat[rec.chat.length - 1];
  const suggestions = last?.role === "jarvis" ? (last.suggestions ?? []) : [];

  useEffect(() => {
    end.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [rec.chat.length, sp.busy]);
  useEffect(() => {
    if (text) return;
    const t = setInterval(
      () => setPh((p) => (p + 1) % PLACEHOLDERS.length),
      4200,
    );
    return () => clearInterval(t);
  }, [text]);

  const send = (say: string) => {
    if (!say.trim() || sp.busy) return;
    setText("");
    void sp.send(say);
  };

  return (
    <section
      className="spx-glass spx-chat"
      aria-label="Talk it through with Jarvis"
    >
      <div className="spx-log" aria-live="polite">
        {!rec.chat.length && !sp.busy && (
          <p className="spx-dim">
            Jarvis&apos;s first read lands here as soon as the song has been
            measured and heard.
          </p>
        )}
        {rec.chat.map((t) => (
          <div
            key={t.id}
            className={`spx-msg ${t.role === "user" ? "is-user" : ""}`}
          >
            <span className="spx-who">
              {t.role === "user" ? "You" : "Jarvis"}
              {t.brain ? <em> · {t.brain}</em> : null}
            </span>
            <p>{t.text}</p>
            {(t.moment || t.changed?.length || t.listened || t.note) && (
              <div className="spx-msgfoot">
                {t.moment && (
                  <button
                    type="button"
                    className="spx-chip is-heard is-inline"
                    onClick={() =>
                      onMoment(t.moment!.sourceId, t.moment!.atSec)
                    }
                  >
                    ▶ {fmtTime(t.moment.atSec)}
                  </button>
                )}
                {t.listened && (
                  <span className="spx-pill">
                    listened again {fmtTime(t.listened.startSec)}–
                    {fmtTime(t.listened.endSec)}
                  </span>
                )}
                {t.changed?.length ? (
                  <span className="spx-pill is-chg">
                    Rewrote {changedLabel(t.changed)}
                  </span>
                ) : null}
                {t.note && <span className="spx-dim">{t.note}</span>}
              </div>
            )}
          </div>
        ))}
        {sp.busy && (
          <div className="spx-msg">
            <span className="spx-who">Jarvis</span>
            <p className="spx-thinking">
              {sp.busy.label}
              <i />
              <i />
              <i />
            </p>
          </div>
        )}
        <div ref={end} />
      </div>

      {suggestions.length > 0 && !sp.busy && (
        <div className="spx-sugg">
          {suggestions.slice(0, 4).map((s) => (
            <button key={s} type="button" onClick={() => send(s)}>
              {s}
            </button>
          ))}
        </div>
      )}

      <form
        className="spx-comp"
        data-component="placeholders-and-vanish-input"
        onSubmit={(e) => {
          e.preventDefault();
          send(text);
        }}
      >
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              send(text);
            }
          }}
          rows={2}
          placeholder={PLACEHOLDERS[ph]}
          aria-label="Message Jarvis"
          disabled={!rec.spec && !sp.busy && !rec.sources.length}
        />
        {sp.busy ? (
          <button type="button" className="spx-ghost" onClick={sp.stop}>
            Stop
          </button>
        ) : (
          <button type="submit" className="spx-send" disabled={!text.trim()}>
            Send
          </button>
        )}
      </form>
    </section>
  );
}

// ----- the Soundprint itself ----------------------------------------------------------

type Pane = "overview" | "prompt" | "versions";

function Side({
  sp,
  onUse,
}: {
  sp: SP;
  onUse: (p: { id: string; version: number; name: string }) => void;
}) {
  const rec = sp.rec as SoundprintRecord;
  const spec = rec.spec;
  const [pane, setPane] = useState<Pane>("overview");
  const [editing, setEditing] = useState<{
    id: PromptSectionId | "overview" | "name";
    text: string;
  } | null>(null);
  const [copied, setCopied] = useState(false);
  const [restoreAsk, setRestoreAsk] = useState<number | null>(null);
  const latest = rec.versions[rec.versions.length - 1];
  const prompt = useMemo(() => (spec ? fullPrompt(spec) : ""), [spec]);
  const hues = spec?.hues ?? [196, 300];

  const commit = () => {
    if (!editing) return;
    void sp.editSection(editing.id, editing.text);
    setEditing(null);
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(prompt);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setPane("prompt");
    }
  };

  return (
    <aside className="spx-glass spx-side" aria-label="The Soundprint">
      <div
        className="spx-cover spx-cover-big"
        style={{ "--a": hues[0], "--b": hues[1] } as React.CSSProperties}
        aria-hidden
      />
      {editing?.id === "name" ? (
        <form
          onSubmit={(e) => (e.preventDefault(), commit())}
          className="spx-bar"
        >
          <input
            autoFocus
            className="spx-input"
            value={editing.text}
            maxLength={60}
            onChange={(e) => setEditing({ ...editing, text: e.target.value })}
            aria-label="Soundprint name"
          />
          <button className="spx-ghost" type="submit">
            OK
          </button>
        </form>
      ) : (
        <h3 className="spx-name">
          {spec?.name || "Untitled Soundprint"}
          {spec && (
            <button
              type="button"
              className="spx-tiny"
              onClick={() => setEditing({ id: "name", text: spec.name })}
              aria-label="Rename"
            >
              Edit
            </button>
          )}
        </h3>
      )}
      {spec?.tags.length ? (
        <div className="spx-tg">
          {spec.tags.slice(0, 6).map((t) => (
            <span key={t} className="spx-pill">
              {t}
            </span>
          ))}
        </div>
      ) : null}

      <div
        className="spx-seg"
        role="tablist"
        aria-label="Soundprint view"
        data-component="animated-tabs"
      >
        {(
          [
            ["overview", "Overview"],
            ["prompt", "Full prompt"],
            [
              "versions",
              `Versions${rec.versions.length ? ` · ${rec.versions.length}` : ""}`,
            ],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={pane === id}
            onClick={() => setPane(id)}
          >
            {label}
          </button>
        ))}
      </div>

      {!spec ? (
        <p className="spx-dim">
          The overview and the full prompt appear here when the first read is
          done.
        </p>
      ) : pane === "overview" ? (
        editing?.id === "overview" ? (
          <EditBox
            text={editing.text}
            onText={(t) => setEditing({ ...editing, text: t })}
            onSave={commit}
            onCancel={() => setEditing(null)}
            rows={12}
          />
        ) : (
          <div className="spx-overview">
            {spec.overview.split(/\n{2,}/).map((p, i) => (
              <p key={i}>{p}</p>
            ))}
            {overviewParagraphs(spec) < 2 && (
              <p className="spx-dim">Jarvis is still filling this in.</p>
            )}
            <button
              type="button"
              className="spx-tiny"
              onClick={() =>
                setEditing({ id: "overview", text: spec.overview })
              }
            >
              Edit the overview
            </button>
          </div>
        )
      ) : pane === "prompt" ? (
        <div className="spx-prompt">
          <div className="spx-bar">
            <span className="spx-mono">
              {prompt.length.toLocaleString()} chars · what Create Music
              receives
            </span>
            <button
              type="button"
              className="spx-ghost spx-push"
              onClick={() => void copy()}
            >
              {copied ? "Copied ✓" : "Copy all"}
            </button>
          </div>
          {PROMPT_SECTIONS.map((s) => {
            const body = spec.prompt[s.id];
            const lastChange = rec.chat[rec.chat.length - 1]?.changed ?? [];
            const changed =
              lastChange.includes(s.id) || lastChange.includes("all");
            return (
              <div key={s.id} className={`spx-sec ${changed ? "is-chg" : ""}`}>
                <header>
                  <b>
                    {s.letter} · {s.label.toUpperCase()}
                  </b>
                  {editing?.id !== s.id && (
                    <button
                      type="button"
                      className="spx-tiny spx-push"
                      onClick={() => setEditing({ id: s.id, text: body })}
                    >
                      Edit
                    </button>
                  )}
                </header>
                {editing?.id === s.id ? (
                  <EditBox
                    text={editing.text}
                    onText={(t) => setEditing({ ...editing, text: t })}
                    onSave={commit}
                    onCancel={() => setEditing(null)}
                    rows={6}
                  />
                ) : (
                  <p>
                    {body || (
                      <span className="spx-dim">
                        Empty — ask Jarvis to write it.
                      </span>
                    )}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <div className="spx-versions">
          {!rec.versions.length && (
            <p className="spx-dim">
              No saved versions yet. Press Create Soundprint when it sounds
              right.
            </p>
          )}
          {[...rec.versions].reverse().map((v) => (
            <div
              key={v.version}
              className={`spx-note ${v === latest ? "is-ok" : ""}`}
            >
              <p>
                <b>v{v.version}</b> · {v.note} ·{" "}
                {new Date(v.savedAt).toLocaleString()}
              </p>
              {restoreAsk === v.version ? (
                <>
                  <button
                    type="button"
                    className="spx-ghost"
                    onClick={() => setRestoreAsk(null)}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    className="spx-big"
                    onClick={() => (
                      setRestoreAsk(null),
                      void sp.restore(v.version)
                    )}
                  >
                    Bring it back
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  className="spx-ghost"
                  onClick={() => setRestoreAsk(v.version)}
                >
                  Restore
                </button>
              )}
            </div>
          ))}
          {rec.versions.length > 0 && (
            <p className="spx-dim">
              Restoring puts that version back as the working copy. Saving then
              makes a new version — nothing is overwritten.
            </p>
          )}
        </div>
      )}

      <div className="spx-cta">
        {sp.dirty && (
          <p className="spx-note is-warn spx-unsaved">
            <span>
              <b>Unsaved changes</b> · version {latest?.version} is still safe.
            </span>
          </p>
        )}
        {!rec.versions.length ? (
          <button
            type="button"
            className="spx-big"
            disabled={!spec || !!sp.busy}
            onClick={() => void sp.create()}
            data-component="border-beam"
          >
            {sp.busy?.mode === "finalize"
              ? "Writing the final version…"
              : "Create Soundprint"}
          </button>
        ) : sp.dirty ? (
          <button
            type="button"
            className="spx-big"
            disabled={!!sp.busy}
            onClick={() => void sp.save("Edited")}
          >
            Save as version {(latest?.version ?? 0) + 1}
          </button>
        ) : null}
        <button
          type="button"
          className="spx-ghost"
          disabled={!latest}
          onClick={() =>
            latest &&
            onUse({
              id: rec.id,
              version: latest.version,
              name: latest.spec.name,
            })
          }
          title={
            latest
              ? `Uses saved version ${latest.version}`
              : "Create the Soundprint first"
          }
        >
          Use in Create Music →
        </button>
        {latest && sp.dirty && (
          <span className="spx-dim">
            Create Music uses saved version {latest.version} until you save.
          </span>
        )}
      </div>
    </aside>
  );
}

function EditBox({
  text,
  onText,
  onSave,
  onCancel,
  rows,
}: {
  text: string;
  onText: (t: string) => void;
  onSave: () => void;
  onCancel: () => void;
  rows: number;
}) {
  return (
    <div className="spx-edit">
      <textarea
        autoFocus
        rows={rows}
        value={text}
        onChange={(e) => onText(e.target.value)}
        aria-label="Edit text"
      />
      <div className="spx-bar">
        <button type="button" className="spx-ghost" onClick={onCancel}>
          Cancel
        </button>
        <button type="button" className="spx-big" onClick={onSave}>
          Keep this
        </button>
      </div>
    </div>
  );
}
