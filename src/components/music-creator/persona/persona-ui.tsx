"use client";

// ---------------------------------------------------------------------------
// Artist Persona Studio — shared pieces.
//
// A persona is a large object, and three different screens show parts of it:
// the stage (a selected artist), the library (many), and the editor (all of
// it). This module keeps the model rack, the trait vocabulary and the editor
// in one place so those three cannot drift apart.
// ---------------------------------------------------------------------------

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Icon } from "../../icons";
import { ensureAdlibs } from "@/lib/music-creator/adlibs";
import { cutToWavDataUrl, fileToClip } from "@/lib/music-creator/audio";
import { useStudio } from "../studio";
import {
  MODEL_SLOTS,
  type ArtistPersona,
  type ModelCaps,
  type PersonaModels,
  defaultModels,
  optionAvailable,
  resolveModels,
} from "@/lib/music-creator/persona";
import type { ServerState, VoiceProfile } from "@/lib/music-creator/types";

/**
 * Capabilities the page can trust after the studio's own GPU check.
 *
 * The `/models` probe can miss a pod that is merely stopped — RunPod's API is
 * a second network hop and sometimes says no. The studio already polls the pod
 * and knows it is managed, so a stopped pod is treated as "a render would wake
 * it" rather than "the model is gone". Without this, a transient probe failure
 * would silently switch YuE2 off in the UI.
 */
export function capsNow(caps: ModelCaps, server: ServerState | null): ModelCaps {
  if (caps.gpu) return caps;
  const pod = server?.pod;
  const wakeable = !!pod?.managed && !pod.error && pod.status !== "TERMINATED";
  return wakeable ? { ...caps, gpu: true, auk: true, yue2: true, wakeable: true } : caps;
}

// ----- model rack ----------------------------------------------------------

export function ModelRack({
  persona,
  caps,
  onChange,
  compact = false,
}: {
  persona: ArtistPersona;
  caps: ModelCaps;
  onChange: (models: PersonaModels) => void;
  compact?: boolean;
}) {
  const auto = defaultModels(caps);
  return (
    <div className={`aps-rack ${compact ? "is-compact" : ""}`}>
      {!compact && (
        <div className="aps-rack-h">
          <span>Model rack</span>
          <em>identity stays, models swap</em>
        </div>
      )}
      {MODEL_SLOTS.map((slot) => {
        const value = persona.models[slot.id] ?? auto[slot.id];
        const isAuto = value === auto[slot.id];
        const chosen = slot.options.find((o) => o.id === value);
        return (
          <label key={slot.id} className="aps-rack-row">
            <span className="aps-rack-slot">{slot.label}</span>
            <span className="aps-rack-value">
              {chosen?.label ?? value}
              <i>{isAuto ? "auto" : "override"}</i>
            </span>
            <select
              value={value}
              onChange={(e) => {
                const next = resolveModels({ ...persona.models, [slot.id]: e.target.value }, caps).models;
                onChange(next);
              }}
              aria-label={`${slot.label} model`}
            >
              {slot.options.map((option) => (
                <option key={option.id} value={option.id} disabled={!optionAvailable(slot.id, option.id, caps)}>
                  {option.label}
                  {optionAvailable(slot.id, option.id, caps) ? "" : " — unavailable"}
                </option>
              ))}
            </select>
            {!compact && <span className="aps-rack-note">{chosen?.note}</span>}
          </label>
        );
      })}
      <p className="aps-rack-foot">
        Auto picks the best available integration. A choice this deployment cannot run falls back rather than failing.
      </p>
    </div>
  );
}

// ----- voice preview -------------------------------------------------------

/**
 * A reference clip with a real play control, instead of a native audio bar.
 *
 * The native control is white in Chrome regardless of colour-scheme, which
 * looks like a hole punched in the dark card. This is one button and one
 * hidden element; it pauses on a second press and resets when the clip ends.
 */
export function VoicePreview({ src, className = "" }: { src: string; className?: string }) {
  const audio = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  return (
    <span className={`aps-voice ${className}`}>
      <audio
        ref={audio}
        src={src}
        preload="none"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => setPlaying(false)}
      />
      <button
        type="button"
        className="aps-voice-btn"
        onClick={() => {
          const el = audio.current;
          if (!el) return;
          if (el.paused) void el.play().catch(() => setPlaying(false));
          else el.pause();
        }}
      >
        {playing ? <Icon.Pause width={12} height={12} /> : <Icon.Play width={12} height={12} />}
        {playing ? "Pause" : "Preview voice"}
      </button>
      <span className="aps-voice-note">reference clip</span>
    </span>
  );
}

// ----- trait text ----------------------------------------------------------

export function traitRows(persona: ArtistPersona): { k: string; v: string }[] {
  const v = persona.voice;
  const w = persona.writing;
  const p = persona.production;
  return [
    { k: "Voice", v: v.tone || "Not researched yet" },
    { k: "Tone & accent", v: [v.timbre, v.accent].filter(Boolean).join(". ") || "Not researched yet" },
    { k: "Delivery & cadence", v: [v.delivery, v.cadence].filter(Boolean).join(". ") || "Not researched yet" },
    { k: "Flow", v: v.flow || "Not researched yet" },
    { k: "Writing", v: [w.themes.join(", "), w.structure].filter(Boolean).join(". ") || "Not researched yet" },
    { k: "Production", v: [p.genres.join(" / "), p.bpm && `${p.bpm} BPM`, p.mix].filter(Boolean).join(". ") || "Not researched yet" },
  ];
}

export function personaAudio(persona: ArtistPersona, voices: VoiceProfile[]): string | null {
  const voice = voices.find((v) => v.id === persona.voiceId);
  return voice?.clipDataUrl ?? null;
}

export function PersonaTags({ persona }: { persona: ArtistPersona }) {
  return (
    <div className="aps-tags">
      {persona.production.genres.slice(0, 4).map((g) => (
        <span key={g} className="aps-chip">
          {g}
        </span>
      ))}
      {persona.production.bpm && <span className="aps-chip is-dim">{persona.production.bpm} BPM</span>}
      {ensureAdlibs(persona)
        .map((a) => a.text)
        .slice(0, 2)
        .map((a) => (
        <span key={a} className="aps-chip is-quote">
          “{a}”
        </span>
      ))}
    </div>
  );
}

// ----- a library card ------------------------------------------------------

export function PersonaCard({
  persona,
  caps,
  voice,
  onOpen,
  onEdit,
  onDuplicate,
  onDelete,
}: {
  persona: ArtistPersona;
  caps: ModelCaps;
  voice?: VoiceProfile;
  onOpen: () => void;
  onEdit: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
}) {
  const [confirming, setConfirming] = useState(false);
  const audio = voice?.clipDataUrl;
  return (
    <article className="aps-card">
      <button type="button" className="aps-card-portrait" onClick={onOpen} aria-label={`Use ${persona.artist}`}>
        {persona.image ? <img src={persona.image} alt="" /> : <span className="aps-initial">{persona.artist.slice(0, 1)}</span>}
        <span className="aps-card-conf">{persona.confidence}%</span>
        <span className="aps-card-open">
          <Icon.ArrowRight width={14} height={14} /> Use persona
        </span>
      </button>
      <div className="aps-card-body">
        <div className="aps-card-name">
          <strong>{persona.artist}</strong>
          {persona.source === "offline" && <span className="aps-badge is-warn">catalogue only</span>}
        </div>
        <p className="aps-card-tag">{persona.tagline}</p>
        <PersonaTags persona={persona} />
        <div className="aps-card-traits">
          {[0, 2, 4, 5]
            .map((i) => traitRows(persona)[i])
            .filter(Boolean)
            .map((row) => (
              <div key={row.k}>
                <span>{row.k}</span>
                <p>{row.v}</p>
              </div>
            ))}
        </div>
        <div className="aps-card-models">
          <span>{modelLabel(caps, persona, "voice")}</span>
          <span>{modelLabel(caps, persona, "music")}</span>
          {persona.voiceModel?.state === "ready" && <span>{persona.voiceModel.provider === "fish" ? "trained voice" : "instant voice"}</span>}
          {persona.research && <span>{persona.research.findings.length} findings</span>}
          {persona.adlibs?.length ? <span>{persona.adlibs.length} ad-libs</span> : null}
        </div>
        {audio ? (
          <div className="aps-card-audio">
            <VoicePreview src={audio} />
          </div>
        ) : (
          <p className="aps-card-noaudio">No reference clip on this device.</p>
        )}
        <div className="aps-card-actions">
          <button type="button" className="mc-btn mc-btn-s" onClick={onEdit}>
            <Icon.Edit width={12} height={12} /> Edit
          </button>
          <button type="button" className="mc-btn mc-btn-s" onClick={onDuplicate} title="Duplicate this persona" aria-label={`Duplicate ${persona.artist}`}>
            <Icon.Copy width={12} height={12} />
          </button>
          {confirming ? (
            <>
              <button type="button" className="mc-btn mc-btn-s mc-btn-bad" onClick={onDelete}>
                Delete
              </button>
              <button type="button" className="mc-btn mc-btn-s" onClick={() => setConfirming(false)}>
                Keep
              </button>
            </>
          ) : (
            <button type="button" className="mc-btn mc-btn-s" onClick={() => setConfirming(true)} aria-label="Delete persona">
              <Icon.Trash width={12} height={12} />
            </button>
          )}
        </div>
      </div>
    </article>
  );
}

export function modelLabel(caps: ModelCaps, persona: ArtistPersona, slot: "voice" | "music" | "mastering" | "performance" | "research"): string {
  const def = MODEL_SLOTS.find((s) => s.id === slot);
  if (slot === "voice" && persona.voiceModel) {
    return `Voice: ${
      persona.voiceModel.provider === "fish"
        ? persona.voiceModel.state === "ready"
          ? "Fish trained model"
          : `Fish ${persona.voiceModel.state}`
        : persona.voiceModel.provider === "auk"
          ? "AuK instant reference"
          : "none"
    }`;
  }
  const id = persona.models[slot] ?? defaultModels(caps)[slot];
  const option = def?.options.find((o) => o.id === id);
  if (!option || id === "none") return `${def?.label ?? slot}: none`;
  // This is the persona's connection, not a live health check: a stopped pod
  // or a slow probe must not relabel YuE2 as "none". What can run right now is
  // the model rack's job, next to the option itself.
  return `${def?.label ?? slot}: ${option.label}`;
}

// ----- the editor ----------------------------------------------------------

type Draft = ArtistPersona;

function listToText(items: string[]): string {
  return items.join(", ");
}
function textToList(value: string): string[] {
  return value
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 7);
}

export function PersonaEditor({
  persona,
  caps,
  voices,
  onSave,
  onClose,
}: {
  persona: ArtistPersona;
  caps: ModelCaps;
  voices: VoiceProfile[];
  onSave: (persona: ArtistPersona) => void;
  onClose: () => void;
}) {
  const { saveVoice } = useStudio();
  const [draft, setDraft] = useState<Draft>(() => structuredClone(persona));
  const [tab, setTab] = useState<"voice" | "writing" | "production" | "models">("voice");
  const [refError, setRefError] = useState<string | null>(null);
  const refInput = useRef<HTMLInputElement>(null);

  /**
   * Attach a reference clip to an existing persona.
   *
   * This is how a persona built from an obscure artist — no catalogue preview,
   * or a preview that failed to download — gets a voice later. The clip is cut
   * to the same 12 seconds as the build path so the library's quota math holds.
   */
  async function addReference(file: File) {
    setRefError(null);
    try {
      const clip = await fileToClip(file);
      const seconds = Math.min(12, clip.durationS);
      const dataUrl = cutToWavDataUrl(clip.buffer, 0, seconds);
      const profile: VoiceProfile = {
        id: `v_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        name: draft.artist,
        artist: draft.artist,
        source: "upload",
        sourceNote: file.name,
        created: Date.now(),
        durationS: seconds,
        clipDataUrl: dataUrl,
      };
      saveVoice(profile);
      setDraft((d) => ({
        ...d,
        voiceId: profile.id,
        reference: { ...d.reference, note: file.name, durationS: seconds, source: "upload" },
      }));
    } catch {
      setRefError("That file could not be decoded as audio.");
    }
  }

  useEffect(() => {
    setDraft(structuredClone(persona));
  }, [persona]);

  function set<K extends keyof Draft>(key: K, value: Draft[K]) {
    setDraft((d) => ({ ...d, [key]: value }));
  }
  function voice<K extends keyof Draft["voice"]>(key: K, value: Draft["voice"][K]) {
    setDraft((d) => ({ ...d, voice: { ...d.voice, [key]: value } }));
  }
  function writing<K extends keyof Draft["writing"]>(key: K, value: Draft["writing"][K]) {
    setDraft((d) => ({ ...d, writing: { ...d.writing, [key]: value } }));
  }
  function production<K extends keyof Draft["production"]>(key: K, value: Draft["production"][K]) {
    setDraft((d) => ({ ...d, production: { ...d.production, [key]: value } }));
  }

  const voiceProfile = voices.find((v) => v.id === draft.voiceId);

  // The studio lives inside the audio shell's animated stage, which can become
  // the containing block for a fixed element. A portal puts the dialog on the
  // document, so it covers the whole viewport rather than just the tool.
  return createPortal(
    <div className="aps aps-modal" role="dialog" aria-modal="true" aria-label={`Edit ${draft.artist}`} onClick={onClose}>
      <div className="aps-editor" onClick={(e) => e.stopPropagation()}>
        <header className="aps-editor-h">
          <div>
            <div className="aps-eyebrow">Persona editor</div>
            <h2>{draft.artist}</h2>
          </div>
          <button type="button" className="aps-icon-btn" onClick={onClose} aria-label="Close">
            <Icon.Close width={16} height={16} />
          </button>
        </header>

        <div className="aps-editor-tabs">
          {(
            [
              ["voice", "Voice"],
              ["writing", "Writing"],
              ["production", "Production"],
              ["models", "Models"],
            ] as const
          ).map(([id, label]) => (
            <button key={id} type="button" className={tab === id ? "is-on" : ""} onClick={() => setTab(id)}>
              {label}
            </button>
          ))}
        </div>

        <div className="aps-editor-body">
          {tab !== "models" && (
            <div className="aps-editor-id">
              <label>
                <span>Artist</span>
                <input className="mc-input" value={draft.artist} onChange={(e) => set("artist", e.target.value)} />
              </label>
              <label>
                <span>Also known as</span>
                <input className="mc-input" value={draft.aka ?? ""} onChange={(e) => set("aka", e.target.value)} />
              </label>
              <label>
                <span>Confidence</span>
                <input
                  className="mc-input"
                  type="number"
                  min={0}
                  max={100}
                  value={draft.confidence}
                  onChange={(e) => set("confidence", Math.max(0, Math.min(100, Number(e.target.value) || 0)))}
                />
              </label>
              <label className="is-wide">
                <span>Tagline</span>
                <input className="mc-input" value={draft.tagline} onChange={(e) => set("tagline", e.target.value)} />
              </label>
              <label className="is-wide">
                <span>Summary</span>
                <textarea className="mc-input mc-area" rows={3} value={draft.summary} onChange={(e) => set("summary", e.target.value)} />
              </label>
            </div>
          )}

          {tab === "voice" && (
            <div className="aps-editor-grid">
              <Field label="Tone" long value={draft.voice.tone} onChange={(v) => voice("tone", v)} />
              <Field label="Timbre" long value={draft.voice.timbre} onChange={(v) => voice("timbre", v)} />
              <Field label="Range" long value={draft.voice.range} onChange={(v) => voice("range", v)} />
              <Field label="Accent" long value={draft.voice.accent} onChange={(v) => voice("accent", v)} />
              <Field label="Delivery" long value={draft.voice.delivery} onChange={(v) => voice("delivery", v)} />
              <Field label="Cadence" long value={draft.voice.cadence} onChange={(v) => voice("cadence", v)} />
              <Field label="Flow" long value={draft.voice.flow} onChange={(v) => voice("flow", v)} />
              <Field label="Ad-libs" hint="comma separated" value={listToText(draft.voice.adlibs)} onChange={(v) => voice("adlibs", textToList(v).slice(0, 6))} />
              <Field label="Vocal tics" hint="comma separated" value={listToText(draft.voice.quirks)} onChange={(v) => voice("quirks", textToList(v).slice(0, 4))} />
              <div className="aps-editor-ref">
                <span>Reference voice</span>
                {voiceProfile?.clipDataUrl ? (
                  <>
                    <VoicePreview src={voiceProfile.clipDataUrl} />
                    <em>{voiceProfile.sourceNote ?? "Stored on this device"}</em>
                  </>
                ) : (
                  <em>No reference clip linked to this persona yet. Add one to enable the cloned voice and ad-libs.</em>
                )}
                <button type="button" className="mc-btn mc-btn-s" onClick={() => refInput.current?.click()} style={{ marginTop: 7 }}>
                  <Icon.Upload width={12} height={12} /> {voiceProfile ? "Replace reference" : "Add reference audio"}
                </button>
                <input
                  ref={refInput}
                  type="file"
                  accept="audio/*"
                  hidden
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) void addReference(file);
                  }}
                />
                {refError && <p className="mc-note is-bad">{refError}</p>}
              </div>
            </div>
          )}

          {tab === "writing" && (
            <div className="aps-editor-grid">
              <Field label="Themes" hint="comma separated" value={listToText(draft.writing.themes)} onChange={(v) => writing("themes", textToList(v).slice(0, 5))} />
              <Field label="Structure" long value={draft.writing.structure} onChange={(v) => writing("structure", v)} />
              <Field label="Perspective" long value={draft.writing.perspective} onChange={(v) => writing("perspective", v)} />
              <Field label="Rhyme" long value={draft.writing.rhyme} onChange={(v) => writing("rhyme", v)} />
              <Field label="Vocabulary" long value={draft.writing.vocabulary} onChange={(v) => writing("vocabulary", v)} />
              <Field label="Hooks" long value={draft.writing.hooks} onChange={(v) => writing("hooks", v)} />
            </div>
          )}

          {tab === "production" && (
            <div className="aps-editor-grid">
              <Field label="Genres" hint="comma separated" value={listToText(draft.production.genres)} onChange={(v) => production("genres", textToList(v).slice(0, 5))} />
              <Field label="Era" value={draft.production.era} onChange={(v) => production("era", v)} />
              <Field label="Tempo" hint="e.g. 88–108" value={draft.production.bpm} onChange={(v) => production("bpm", v)} />
              <Field label="Keys" value={draft.production.keys} onChange={(v) => production("keys", v)} />
              <Field label="Instrumentation" hint="comma separated" value={listToText(draft.production.instrumentation)} onChange={(v) => production("instrumentation", textToList(v).slice(0, 7))} />
              <Field label="References" hint="comma separated" value={listToText(draft.production.references)} onChange={(v) => production("references", textToList(v).slice(0, 4))} />
              <Field label="Mix" long value={draft.production.mix} onChange={(v) => production("mix", v)} className="is-wide" />
            </div>
          )}

          {tab === "models" && <ModelRack persona={draft} caps={caps} onChange={(models) => set("models", models)} />}
        </div>

        <footer className="aps-editor-f">
          <span className="aps-faint">Edited personas keep the same id; sessions already using them see the change.</span>
          <button type="button" className="mc-btn" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="mc-btn mc-btn-go"
            onClick={() => {
              onSave({ ...draft, source: "edited", updatedAt: Date.now() });
              onClose();
            }}
          >
            <Icon.Check width={13} height={13} /> Save persona
          </button>
        </footer>
      </div>
    </div>,
    document.body,
  );
}

function Field({
  label,
  hint,
  value,
  onChange,
  className,
  long = false,
}: {
  label: string;
  hint?: string;
  value: string;
  onChange: (v: string) => void;
  className?: string;
  /** Long prose gets a textarea, so a full sentence is readable without focus. */
  long?: boolean;
}) {
  return (
    <label className={className}>
      <span>
        {label}
        {hint && <i> {hint}</i>}
      </span>
      {long ? (
        <textarea className="mc-input mc-area" rows={2} value={value} onChange={(e) => onChange(e.target.value)} />
      ) : (
        <input className="mc-input" value={value} onChange={(e) => onChange(e.target.value)} />
      )}
    </label>
  );
}
