"use client";

// ---------------------------------------------------------------------------
// Artist Persona Studio — the Persona Lab.
//
// The stage is where a persona is chosen; the Lab is where it is built. Five
// tabs, in the order the pipeline runs:
//
//   Research → Voice → Ad-libs → Delivery → Memory
//
// Everything shown here is real: the dossier cites the pages it read, the
// voice tab trains a persistent Fish model and keeps its tests, the ad-lib
// library stores generated audio, and the memory tab exposes the checkpoint,
// samples and quality report that future songs will use.
// ---------------------------------------------------------------------------

import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { Icon } from "../../icons";
import {
  generateAdlibAudio,
  getVoiceModel,
  rerunResearch,
  trainVoice,
} from "@/lib/music-creator/client";
import {
  ADLIB_CATEGORIES,
  ADLIB_PLACEMENTS,
  adlibId,
  ensureAdlibs,
  frequencyLabel,
  mergeAdlibs,
} from "@/lib/music-creator/adlibs";
import {
  type AdLib,
  type ArtistPersona,
  type ModelCaps,
  type PerformanceProfile,
  type VoiceModelRecord,
} from "@/lib/music-creator/persona";
import type { VoiceProfile } from "@/lib/music-creator/types";
import { useStudio } from "../studio";

type Tab = "research" | "voice" | "adlibs" | "delivery" | "memory";

interface TrainProgress {
  active: boolean;
  pct: number;
  label: string;
  stages: { stage: string; label: string; pct: number }[];
  error?: string;
  warnings: string[];
}

const EMPTY_TRAIN: TrainProgress = { active: false, pct: 0, label: "", stages: [], warnings: [] };

export function PersonaLab({
  persona,
  caps,
  voices,
  onClose,
  initialTab = "research",
}: {
  persona: ArtistPersona;
  caps: ModelCaps;
  voices: VoiceProfile[];
  onClose: () => void;
  initialTab?: Tab;
}) {
  const { savePersona } = useStudio();
  const [draft, setDraft] = useState<ArtistPersona>(() => structuredClone(persona));
  const [tab, setTab] = useState<Tab>(initialTab);
  const [train, setTrain] = useState<TrainProgress>(EMPTY_TRAIN);
  const [researchBusy, setResearchBusy] = useState(false);
  const [adlibBusy, setAdlibBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [newAdlib, setNewAdlib] = useState({ text: "", category: "signature", placement: "chorus-end", frequency: 0.5 });
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    setDraft(structuredClone(persona));
  }, [persona]);

  useEffect(() => {
    if (!draft.adlibs?.length) {
      setDraft((d) => ({ ...d, adlibs: ensureAdlibs(d) }));
    }
  }, [draft.adlibs]);

  const voice = voices.find((v) => v.id === draft.voiceId);
  const dossier = draft.research;
  const model = draft.voiceModel;
  const adlibs = ensureAdlibs(draft);
  const performance = draft.performance ?? {
    emotion: "",
    vibrato: "",
    breathiness: "",
    grit: "",
    adlibFrequency: 0.35,
    harmonyDensity: 0.3,
    doubles: "",
    runs: "",
    phrasing: "",
    notes: "",
  };

  const findingsBySection = useMemo(() => {
    const groups = new Map<string, NonNullable<typeof dossier>["findings"]>();
    for (const finding of dossier?.findings ?? []) {
      const list = groups.get(finding.section) ?? [];
      list.push(finding);
      groups.set(finding.section, list);
    }
    return [...groups.entries()];
  }, [dossier]);

  function change(patch: Partial<ArtistPersona>) {
    setDraft((d) => ({ ...d, ...patch, updatedAt: Date.now() }));
    setDirty(true);
  }

  function changePerformance(patch: Partial<PerformanceProfile>) {
    setDraft((d) => ({ ...d, performance: { ...(d.performance ?? performance), ...patch } }));
    setDirty(true);
  }

  function save() {
    const next = { ...draft, source: "edited" as const, updatedAt: Date.now() };
    savePersona(next);
    setDirty(false);
    onClose();
  }

  async function reResearch() {
    setResearchBusy(true);
    setError(null);
    try {
      const result = await rerunResearch(draft.artist);
      const next = {
        ...draft,
        research: result.research,
        adlibs: mergeAdlibs(ensureAdlibs(draft), result.research.adlibs),
        performance: { ...(draft.performance ?? performance), ...result.research.performance },
        updatedAt: Date.now(),
      };
      setDraft(next);
      savePersona(next);
      setDirty(false);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setResearchBusy(false);
    }
  }

  async function startTraining() {
    setTrain({ active: true, pct: 2, label: "Starting the voice pipeline", stages: [], warnings: [] });
    setError(null);
    if (typeof Notification !== "undefined" && Notification.permission === "default") {
      void Notification.requestPermission().catch(() => {});
    }
    try {
      const result = await trainVoice(
        { artist: draft.artist, personaId: draft.id, title: `${draft.artist} — Artist Persona` },
        {
          onEvent: (event) => {
            if (event.type !== "stage") return;
            setTrain((t) => ({
              ...t,
              pct: event.pct ?? t.pct,
              label: event.label ?? t.label,
              stages:
                event.stage && event.label && !t.stages.some((s) => s.stage === event.stage)
                  ? [...t.stages, { stage: event.stage, label: event.label, pct: event.pct ?? t.pct }]
                  : t.stages,
            }));
          },
        },
      );
      const next = {
        ...draft,
        voiceModel: result.voiceModel,
        // The rack should name the connection that now exists, without
        // pretending the provider hosts a singing model.
        models: { ...draft.models, voice: "fish-trained" },
        updatedAt: Date.now(),
      };
      setDraft(next);
      savePersona(next);
      setDirty(false);
      setTrain((t) => ({
        ...t,
        active: false,
        pct: 100,
        label: result.voiceModel.state === "ready" ? "Trained voice ready" : "Training continues on the provider",
        warnings: result.warnings,
      }));
      if (result.voiceModel.state === "ready") notifyReady(`${draft.artist} voice is ready`);
      if (result.voiceModel.modelId && result.voiceModel.state === "training") void pollModel(result.voiceModel.modelId);
    } catch (err) {
      setTrain((t) => ({ ...t, active: false, error: (err as Error).message }));
    }
  }

  async function pollModel(modelId: string) {
    for (let i = 0; i < 40; i++) {
      await new Promise((r) => setTimeout(r, 5_000));
      const current = await getVoiceModel(modelId);
      if (!current) continue;
      setTrain((t) => ({ ...t, label: `Provider state: ${current.state}`, pct: Math.min(99, 80 + i) }));
      if (current.state === "trained") {
        setDraft((d) => {
          if (!d.voiceModel) return d;
          const next: VoiceModelRecord = {
            ...d.voiceModel,
            state: "ready",
            trainedAt: Date.now(),
            checks: d.voiceModel.checks.map((c) =>
              c.id === "state" ? { ...c, passed: true, detail: "Provider reports trained." } : c,
            ),
          };
          const personaNext = { ...d, voiceModel: next, updatedAt: Date.now() };
          savePersona(personaNext);
          return personaNext;
        });
        setTrain((t) => ({ ...t, active: false, pct: 100, label: "Trained voice ready" }));
        return;
      }
      if (current.state === "failed") {
        setTrain((t) => ({ ...t, active: false, error: "The provider rejected the model." }));
        return;
      }
    }
  }

  async function buildAdlibAudio() {
    if (!model?.modelId) {
      setError("Train a Studio voice first; ad-lib audio is generated in the trained voice.");
      return;
    }
    const items = adlibs.filter((a) => !a.audioPath).map((a) => ({ id: a.id, text: a.text }));
    if (!items.length) {
      setError("Every ad-lib already has audio.");
      return;
    }
    setAdlibBusy(true);
    setError(null);
    try {
      const result = await generateAdlibAudio({ personaId: draft.id, modelId: model.modelId, items });
      const paths = new Map(result.adlibs.map((a) => [a.id, a]));
      const nextAdlibs = adlibs.map((a) => {
        const got = paths.get(a.id);
        return got?.audioPath ? { ...a, audioPath: got.audioPath, durationS: got.durationS } : a;
      });
      const next = { ...draft, adlibs: nextAdlibs, updatedAt: Date.now() };
      setDraft(next);
      savePersona(next);
      const failed = result.adlibs.filter((a) => a.error);
      if (failed.length) setError(`${failed.length} ad-lib${failed.length === 1 ? "" : "s"} could not be generated.`);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setAdlibBusy(false);
    }
  }

  function updateAdlib(id: string, patch: Partial<AdLib>) {
    change({ adlibs: adlibs.map((a) => (a.id === id ? { ...a, ...patch } : a)) });
  }

  function addAdlib() {
    const text = newAdlib.text.replace(/\s+/g, " ").trim().slice(0, 80);
    if (!text) return;
    change({
      adlibs: [
        ...adlibs,
        {
          id: adlibId(),
          text,
          category: newAdlib.category as AdLib["category"],
          description: "Added by hand",
          placement: newAdlib.placement as AdLib["placement"],
          frequency: newAdlib.frequency,
          tags: ["manual"],
        },
      ],
    });
    setNewAdlib({ text: "", category: "signature", placement: "chorus-end", frequency: 0.5 });
  }

  return createPortal(
    <div className="aps aps-modal" role="dialog" aria-modal="true" aria-label={`${draft.artist} persona lab`} onClick={onClose}>
      <div className="aps-lab" onClick={(e) => e.stopPropagation()}>
        <header className="aps-lab-h">
          <div>
            <div className="aps-eyebrow">Persona Lab</div>
            <h2>{draft.artist}</h2>
            <p>
              {dossier ? `${dossier.findings.length} findings · ${dossier.sources.length} sources · ` : "No dossier yet · "}
              {model ? `${model.provider === "fish" ? "trained" : "instant"} voice · ${model.state}` : "voice not trained"}
            </p>
          </div>
          <div className="aps-lab-actions">
            {dirty && <span className="aps-badge is-warn">unsaved</span>}
            <button type="button" className="mc-btn mc-btn-go" onClick={save}>
              <Icon.Check width={13} height={13} /> Save persona
            </button>
            <button type="button" className="aps-icon-btn" onClick={onClose} aria-label="Close">
              <Icon.Close width={16} height={16} />
            </button>
          </div>
        </header>

        <div className="aps-lab-tabs" role="tablist">
          {(
            [
              ["research", "Research"],
              ["voice", "Voice model"],
              ["adlibs", `Ad-libs ${adlibs.length}`],
              ["delivery", "Delivery"],
              ["memory", "Memory"],
            ] as const
          ).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} className={tab === id ? "is-on" : ""} onClick={() => setTab(id)}>
              {label}
            </button>
          ))}
        </div>

        <div className="aps-lab-body">
          {error && <p className="aps-error">{error}</p>}

          {tab === "research" && (
            <div className="aps-lab-pane">
              <div className="aps-lab-row">
                <div>
                  <h3>Deep research dossier</h3>
                  <p className="aps-small">
                    {dossier
                      ? `${dossier.searchProvider} · ${dossier.queries.length} queries · ${dossier.sources.filter((s) => s.read).length} pages read`
                      : "No web dossier yet. The persona was built without deep research."}
                  </p>
                </div>
                <button type="button" className="mc-btn" onClick={() => void reResearch()} disabled={researchBusy}>
                  <Icon.Sparkles width={13} height={13} /> {researchBusy ? "Researching…" : "Re-run deep research"}
                </button>
              </div>

              {dossier ? (
                <>
                  <div className="aps-research-sum">
                    <p>{dossier.summary}</p>
                    <span className="aps-conf">{dossier.confidence}% dossier confidence</span>
                  </div>
                  <div className="aps-findings">
                    {findingsBySection.map(([section, findings]) => (
                      <section key={section}>
                        <h4>{section}</h4>
                        {findings.map((f) => (
                          <article key={f.id} className="aps-finding">
                            <div>
                              <strong>{f.title}</strong>
                              <span>{f.confidence}%</span>
                            </div>
                            <p>{f.detail}</p>
                            {f.evidence.length > 0 && (
                              <div className="aps-evidence">
                                {f.evidence.map((url) => (
                                  <a key={url} href={url} target="_blank" rel="noreferrer">
                                    {hostOf(url)}
                                  </a>
                                ))}
                              </div>
                            )}
                          </article>
                        ))}
                      </section>
                    ))}
                  </div>
                  <div className="aps-sources">
                    <h4>Sources</h4>
                    <ul>
                      {dossier.sources.map((s) => (
                        <li key={s.id}>
                          <a href={s.url} target="_blank" rel="noreferrer">
                            {s.title}
                          </a>
                          <span>
                            {s.provider}
                            {s.read ? " · read" : " · snippet"}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </>
              ) : (
                <p className="aps-note">Re-run deep research to collect sources and build the dossier.</p>
              )}
            </div>
          )}

          {tab === "voice" && (
            <div className="aps-lab-pane">
              <div className="aps-lab-row">
                <div>
                  <h3>Voice model</h3>
                  <p className="aps-small">
                    {model
                      ? `${providerName(model)} · ${model.state} · ${model.samples.length} sample${model.samples.length === 1 ? "" : "s"}`
                      : `${voice ? "Instant reference only (AuK zero-shot)" : "No voice reference"}`}
                  </p>
                </div>
                <button type="button" className="mc-btn mc-btn-go" onClick={() => void startTraining()} disabled={train.active || !caps.fish}>
                  <Icon.Mic width={13} height={13} /> {train.active ? "Training…" : "Train Studio voice"}
                </button>
              </div>

              {!caps.fish && (
                <p className="aps-note is-warn">
                  Fish Audio is not configured on this deployment. Studio training needs `FISH_API_KEY`; Quick voice (AuK) still works.
                </p>
              )}
              {caps.fish && !caps.gpu && caps.wakeable && (
                <p className="aps-note is-warn">
                  The GPU is asleep. Training will still create a model, but it will use raw catalogue mixes instead of isolated
                  vocals. Wake the GPU from the studio header and retrain for a cleaner clone.
                </p>
              )}
              <p className="aps-small">
                Studio training collects up to two public recordings, isolates the vocal on the GPU when it is awake, creates a
                persistent provider model and runs three voice tests. It is minutes, not seconds.
              </p>

              {train.active || train.stages.length > 0 ? (
                <div className="aps-train">
                  <div className="aps-train-h">
                    <strong>{train.label}</strong>
                    <span>{train.pct}%</span>
                  </div>
                  <div className="aps-buildbar">
                    <i style={{ width: `${Math.max(3, train.pct)}%` }} />
                  </div>
                  <ol>
                    {train.stages.map((s, i) => (
                      <li key={`${s.stage}-${i}`}>
                        <span>{i < train.stages.length - 1 ? <Icon.Check width={10} height={10} /> : <i />}</span>
                        {s.label}
                      </li>
                    ))}
                  </ol>
                  {train.error && <p className="aps-note is-bad">{train.error}</p>}
                  {train.warnings.map((w, i) => (
                    <p key={`${i}-${w.slice(0, 24)}`} className="aps-note is-warn">
                      {w}
                    </p>
                  ))}
                </div>
              ) : null}

              {model && (
                <>
                  <div className="aps-lab-cols">
                    <div className="aps-lab-block">
                      <h4>Training samples</h4>
                      {model.samples.map((s) => (
                        <div key={s.id} className="aps-lab-item">
                          <div>
                            <strong>{s.title}</strong>
                            <span>
                              {s.durationS}s · {s.isolated ? "vocal isolated" : "raw mix"}
                              {s.lufs ? ` · ${s.lufs.toFixed(1)} LUFS` : ""}
                            </span>
                          </div>
                          {s.storagePath && <audio controls preload="none" src={assetUrl(s.storagePath)} />}
                        </div>
                      ))}
                    </div>
                    <div className="aps-lab-block">
                      <h4>Voice tests</h4>
                      {model.tests.length === 0 && <p className="aps-small">No tests yet.</p>}
                      {model.tests.map((t) => (
                        <div key={t.id} className="aps-lab-item">
                          <div>
                            <strong>
                              {t.passed ? "✓ " : "✕ "}
                              {t.label}
                            </strong>
                            <span>{t.notes}</span>
                            {t.transcript && <span>heard: “{t.transcript.slice(0, 90)}”</span>}
                          </div>
                          {t.storagePath && <audio controls preload="none" src={assetUrl(t.storagePath)} />}
                        </div>
                      ))}
                    </div>
                  </div>
                  <div className="aps-lab-block">
                    <h4>Quality checks</h4>
                    <div className="aps-checks">
                      {model.checks.map((c) => (
                        <div key={c.id} className={c.passed ? "is-pass" : "is-fail"}>
                          <span>{c.passed ? <Icon.Check width={11} height={11} /> : "!"}</span>
                          <div>
                            <strong>{c.label}</strong>
                            <p>{c.detail}</p>
                          </div>
                        </div>
                      ))}
                    </div>
                    <p className="aps-small">
                      These are technical consistency checks (state, sample quality, level, spectral brightness, pacing, usable
                      test audio), not a biometric identity verdict.{" "}
                      {model.checks.some((c) => c.id === "intelligibility")
                        ? "The pronunciation check used the provider's ASR."
                        : "Pronunciation ASR is off by default because it is a paid endpoint; the test clips above are there to audition."}
                    </p>
                  </div>
                </>
              )}
            </div>
          )}

          {tab === "adlibs" && (
            <div className="aps-lab-pane">
              <div className="aps-lab-row">
                <div>
                  <h3>Ad-lib library</h3>
                  <p className="aps-small">
                    {adlibs.length} entries · {adlibs.filter((a) => a.audioPath).length} with audio · audio is generated in the
                    trained voice
                  </p>
                </div>
                <button
                  type="button"
                  className="mc-btn mc-btn-go"
                  onClick={() => void buildAdlibAudio()}
                  disabled={adlibBusy || !model?.modelId || model.state !== "ready"}
                  title={
                    model?.state === "ready"
                      ? "Generate audio for every ad-lib without one"
                      : "Train a Studio voice first"
                  }
                >
                  <Icon.Mic width={13} height={13} /> {adlibBusy ? "Generating…" : "Generate ad-lib audio"}
                </button>
              </div>

              <div className="aps-adlib-table">
                {adlibs.map((a) => (
                  <div key={a.id} className="aps-adlib-row">
                    <input
                      className="mc-input"
                      value={a.text}
                      onChange={(e) => updateAdlib(a.id, { text: e.target.value.slice(0, 80) })}
                      aria-label="Ad-lib text"
                    />
                    <select className="mc-input" value={a.category} onChange={(e) => updateAdlib(a.id, { category: e.target.value as AdLib["category"] })} aria-label="Category">
                      {ADLIB_CATEGORIES.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                    <select className="mc-input" value={a.placement} onChange={(e) => updateAdlib(a.id, { placement: e.target.value as AdLib["placement"] })} aria-label="Placement">
                      {ADLIB_PLACEMENTS.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.label}
                        </option>
                      ))}
                    </select>
                    <label className="aps-adlib-freq">
                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.05}
                        value={a.frequency}
                        onChange={(e) => updateAdlib(a.id, { frequency: Number(e.target.value) })}
                      />
                      <span>{frequencyLabel(a.frequency)}</span>
                    </label>
                    {a.audioPath ? <audio controls preload="none" src={assetUrl(a.audioPath)} /> : <span className="aps-faint">no audio</span>}
                    <button
                      type="button"
                      className="mc-btn mc-btn-s mc-btn-bad"
                      onClick={() => change({ adlibs: adlibs.filter((x) => x.id !== a.id) })}
                      aria-label={`Remove ${a.text}`}
                    >
                      <Icon.Trash width={12} height={12} />
                    </button>
                  </div>
                ))}
              </div>

              <div className="aps-adlib-add">
                <input
                  className="mc-input"
                  value={newAdlib.text}
                  onChange={(e) => setNewAdlib((n) => ({ ...n, text: e.target.value }))}
                  placeholder="Add an ad-lib — “Konvict!”, “Oh-oh”, a breath…"
                />
                <select className="mc-input" value={newAdlib.category} onChange={(e) => setNewAdlib((n) => ({ ...n, category: e.target.value }))}>
                  {ADLIB_CATEGORIES.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))}
                </select>
                <select className="mc-input" value={newAdlib.placement} onChange={(e) => setNewAdlib((n) => ({ ...n, placement: e.target.value }))}>
                  {ADLIB_PLACEMENTS.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label}
                    </option>
                  ))}
                </select>
                <button type="button" className="mc-btn" onClick={addAdlib}>
                  <Icon.Plus width={12} height={12} /> Add
                </button>
              </div>
              <p className="aps-small">
                The song planner uses categories and placements as a budget. It places cues at section edges; it never sprinkles one
                after every line.
              </p>
            </div>
          )}

          {tab === "delivery" && (
            <div className="aps-lab-pane">
              <h3>Delivery profile</h3>
              <p className="aps-small">
                These defaults feed the performance planner: how lines are phrased, how much harmony and doubling belongs, and how
                often ad-libs appear.
              </p>
              <div className="aps-lab-grid">
                <LabField label="Default emotion" value={performance.emotion} onChange={(v) => changePerformance({ emotion: v })} />
                <LabField label="Vibrato" value={performance.vibrato} onChange={(v) => changePerformance({ vibrato: v })} />
                <LabField label="Breathiness" value={performance.breathiness} onChange={(v) => changePerformance({ breathiness: v })} />
                <LabField label="Grit" value={performance.grit} onChange={(v) => changePerformance({ grit: v })} />
                <LabField label="Doubles" value={performance.doubles} onChange={(v) => changePerformance({ doubles: v })} />
                <LabField label="Runs" value={performance.runs} onChange={(v) => changePerformance({ runs: v })} />
                <LabField label="Phrasing" value={performance.phrasing} onChange={(v) => changePerformance({ phrasing: v })} wide />
                <LabField label="Notes" value={performance.notes} onChange={(v) => changePerformance({ notes: v })} wide />
                <label>
                  <span>Ad-lib frequency · {frequencyLabel(performance.adlibFrequency)}</span>
                  <input type="range" min={0} max={1} step={0.05} value={performance.adlibFrequency} onChange={(e) => changePerformance({ adlibFrequency: Number(e.target.value) })} />
                </label>
                <label>
                  <span>Harmony density · {Math.round(performance.harmonyDensity * 100)}%</span>
                  <input type="range" min={0} max={1} step={0.05} value={performance.harmonyDensity} onChange={(e) => changePerformance({ harmonyDensity: Number(e.target.value) })} />
                </label>
              </div>
            </div>
          )}

          {tab === "memory" && (
            <div className="aps-lab-pane">
              <h3>What this persona remembers</h3>
              <div className="aps-memory">
                <MemoryRow k="Research" v={dossier ? `${dossier.findings.length} findings · ${dossier.sources.length} sources · ${dossier.confidence}%` : "none"} />
                <MemoryRow k="Search provider" v={dossier?.searchProvider ?? "—"} />
                <MemoryRow k="Voice provider" v={model ? providerName(model) : voice ? "AuK instant reference" : "none"} />
                <MemoryRow k="Checkpoint" v={model?.checkpoint ?? "—"} />
                <MemoryRow k="Model state" v={model?.state ?? "—"} />
                <MemoryRow k="Samples" v={model ? `${model.samples.length} kept · ${model.samples.filter((s) => s.isolated).length} isolated` : "—"} />
                <MemoryRow k="Quality" v={model?.checks.length ? `${model.checks.filter((c) => c.passed).length}/${model.checks.length} checks passed` : "—"} />
                <MemoryRow k="Ad-libs" v={`${adlibs.length} · ${adlibs.filter((a) => a.audioPath).length} with audio`} />
                <MemoryRow k="Ad-lib frequency" v={frequencyLabel(performance.adlibFrequency)} />
                <MemoryRow k="Last researched" v={dossier ? new Date(dossier.researchedAt).toLocaleString() : "—"} />
              </div>
              {model?.trainingLog?.length ? (
                <div className="aps-lab-block">
                  <h4>Training log</h4>
                  <ol className="aps-training-log">
                    {model.trainingLog.map((line, i) => (
                      <li key={`${line}-${i}`}>{line}</li>
                    ))}
                  </ol>
                </div>
              ) : null}
              <p className="aps-small">
                The provider hosts the trained weights; this persona stores the model id, checkpoint reference, samples, tests,
                settings and quality report. Future songs use these fields instead of re-researching.
              </p>
            </div>
          )}
        </div>

        <footer className="aps-lab-f">
          <span className="aps-faint">
            {dossier ? `Research ${dossier.searchProvider}` : "No research"} · {model ? providerName(model) : "instant voice"}
          </span>
          <button type="button" className="mc-btn" onClick={onClose}>
            Close
          </button>
          <button type="button" className="mc-btn mc-btn-go" onClick={save} disabled={!dirty}>
            <Icon.Check width={13} height={13} /> Save persona
          </button>
        </footer>
      </div>
    </div>,
    document.body,
  );
}

function notifyReady(message: string) {
  try {
    if (typeof Notification !== "undefined" && Notification.permission === "granted") {
      new Notification("Artist Persona Studio", { body: message, tag: "persona-voice" });
    }
  } catch {
    /* notifications are a convenience, never a requirement */
  }
}

function providerName(model: VoiceModelRecord): string {
  return model.provider === "fish"
    ? `Fish Audio · ${model.mode === "studio" ? "trained model" : "instant"}`
    : model.provider === "auk"
      ? "AuK · instant reference"
      : "No provider";
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

function assetUrl(path: string): string {
  return `/api/music-creator/persona-asset?path=${encodeURIComponent(path)}`;
}

function LabField({
  label,
  value,
  onChange,
  wide,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  wide?: boolean;
}) {
  return (
    <label className={wide ? "is-wide" : ""}>
      <span>{label}</span>
      <input className="mc-input" value={value} onChange={(e) => onChange(e.target.value)} />
    </label>
  );
}

function MemoryRow({ k, v }: { k: string; v: string }) {
  return (
    <div>
      <span>{k}</span>
      <b>{v}</b>
    </div>
  );
}
