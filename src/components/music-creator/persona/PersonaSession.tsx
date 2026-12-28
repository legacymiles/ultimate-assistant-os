"use client";

import { SongProducer } from "../../music-local/SongProducer";
// ---------------------------------------------------------------------------
// Artist Persona Studio — the song session.
//
// One screen, one job: turn the selected persona and a brief into a finished
// file. The pipeline is the real one the GPU server exposes, in order:
//
//   write plan  →  YuE2 song  →  AuK ad-libs  →  ffmpeg mix  →  master
//
// The important honesty is in the middle: YuE2 sings the record, the cloned
// voice speaks the ad-libs. The screen says that once, where the voice is
// chosen, rather than implying the clone is singing.
// ---------------------------------------------------------------------------

import { useMemo, useState } from "react";
import { Icon } from "../../icons";
import { ensureAdlibs } from "@/lib/music-creator/adlibs";
import {
  downloadUrl,
  masterTake,
  mix,
  planSong,
  playUrl,
} from "@/lib/music-creator/client";
import { planPerformance, performanceStyleLine } from "@/lib/music-creator/performance";
import {
  type ArtistPersona,
  type ModelCaps,
  type PersonaModels,
  type PerformancePlan,
  fitStyleLine,
  personaVocalInstruction,
  resolveModels,
} from "@/lib/music-creator/persona";
import type { SongMode, SongPlan } from "@/lib/music-creator/song";
import type { Project, Render, SongRequest, VoiceProfile } from "@/lib/music-creator/types";
import type { ToolProps } from "@/lib/music-creator/tools";
import { useStudio } from "../studio";
import { ModelRack, PersonaTags, VoicePreview, modelLabel } from "./persona-ui";

interface SessionData {
  mode?: SongMode;
  brief?: string;
  lyrics?: string;
  plan?: SongPlan | null;
  performance?: PerformancePlan | null;
  engine?: string;
  warning?: string;
  adlibs?: boolean;
  master?: boolean;
  language?: string;
}

type StepStatus = "wait" | "run" | "done" | "fail";
interface Step {
  id: string;
  label: string;
  status: StepStatus;
  detail?: string;
}

const STEPS: { id: string; label: string }[] = [
  { id: "plan", label: "Write the song" },
  { id: "song", label: "Render the record" },
  { id: "adlibs", label: "Perform the ad-libs" },
  { id: "mix", label: "Mix the vocal" },
  { id: "master", label: "Master" },
];

export function PersonaSession({
  persona,
  caps,
  voices,
  project,
  update,
  patch,
  setData,
  onBack,
  onEdit,
  onLab,
  onModels,
  onNewSong,
  seed,
}: {
  persona: ArtistPersona;
  caps: ModelCaps;
  voices: VoiceProfile[];
  project: Project;
  update: ToolProps["update"];
  patch: ToolProps["patch"];
  setData: ToolProps["setData"];
  onBack: () => void;
  onEdit: () => void;
  onLab: () => void;
  onModels: (models: PersonaModels) => void;
  /** Start a fresh project with the same artist. */
  onNewSong: () => void;
  /** A brief typed on the stage, carried into the session. */
  seed?: { mode: SongMode; brief: string } | null;
}) {
  const { render, speak, addRender, running } = useStudio();
  const data = (project.data ?? {}) as SessionData;
  const voice = voices.find((v) => v.id === persona.voiceId) ?? null;

  // A brief typed into the stage's Lyrics tab is lyrics, not an idea.
  const seededLyrics = seed?.mode === "lyrics" ? seed.brief : "";
  const [mode, setMode] = useState<SongMode>(seed?.mode ?? data.mode ?? "idea");
  const [brief, setBrief] = useState(seed?.mode === "lyrics" ? "" : seed?.brief ?? data.brief ?? "");
  const [lyrics, setLyrics] = useState(seededLyrics || data.lyrics || project.request.lyrics || "");
  const [plan, setPlan] = useState<SongPlan | null>(data.plan ?? null);
  const [performancePlan, setPerformancePlan] = useState<PerformancePlan | null>(data.performance ?? null);
  const [engine, setEngine] = useState<string>(data.engine ?? "");
  const [warning, setWarning] = useState<string>(data.warning ?? "");
  const [adlibsOn, setAdlibsOn] = useState(data.adlibs ?? true);
  const [masterOn, setMasterOn] = useState(data.master ?? true);
  const [language, setLanguage] = useState(data.language ?? "English");

  const [writing, setWriting] = useState(false);
  const [writeStage, setWriteStage] = useState("");
  const [steps, setSteps] = useState<Step[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<Render | null>(null);
  const [busy, setBusy] = useState(false);

  // The stored choice is a preference; this deployment may have changed since
  // it was made (a pod woke, a key was added). Resolve against what is
  // available now without rewriting the persona, and let an explicit override
  // in the rack persist instead.
  const models = resolveModels(persona.models, caps).models;
  const shown: ArtistPersona = { ...persona, models };
  const musicOff = models.music === "none";
  const canAdlib = !!voice && models.performance !== "none";
  const canMaster = models.mastering !== "none" && caps.ffmpeg;

  const takes = useMemo(
    () => project.renders.filter((r) => r.kind === "song" || r.kind === "vocal" || r.kind === "mix").slice(0, 12),
    [project.renders],
  );

  function mark(id: string, status: StepStatus, detail?: string) {
    setSteps((prev) => {
      const base = prev.length ? prev : STEPS.map((s) => ({ ...s, status: "wait" as StepStatus }));
      return base.map((s) => (s.id === id ? { ...s, status, detail } : s));
    });
  }

  async function writeSong(): Promise<SongPlan | null> {
    if (mode === "idea" && !brief.trim()) {
      setError("Type an idea for the song first — one line is enough.");
      return null;
    }
    if (mode === "lyrics" && !lyrics.trim()) {
      setError("Paste the lyrics the persona should perform.");
      return null;
    }
    setError(null);
    setWriting(true);
    setSteps(STEPS.map((s) => ({ ...s, status: s.id === "plan" ? "run" : "wait" })));
    setWriteStage("reading the persona");
    try {
      const result = await planSong(
        persona,
        { mode, brief, lyrics: mode === "lyrics" ? lyrics : "", language, length: "full" },
        {
          onEvent: (event) => {
            if (event.type === "stage" && event.label) setWriteStage(event.label);
          },
        },
      );
      const next = result.plan;
      const performance =
        mode === "instrumental" ? null : planPerformance(next.lyrics, persona, { adlibs: ensureAdlibs(persona) });
      setPlan(next);
      setPerformancePlan(performance);
      setLyrics(mode === "instrumental" ? "" : next.lyrics);
      setEngine(result.engine ?? "");
      setWarning(result.warning ?? "");
      setData({
        mode,
        brief,
        lyrics: mode === "instrumental" ? "" : next.lyrics,
        plan: next,
        performance,
        engine: result.engine ?? "",
        warning: result.warning ?? "",
        adlibs: adlibsOn,
        master: masterOn,
        language,
      });
      patch((current) => {
        // A project created by "Use this persona" is called "<artist>
        // session"; the first real song should give it its own name. A title
        // the user typed is never overwritten.
        const autoNamed =
          !current.title || current.title === "Untitled" || current.title === `${persona.artist} session`;
        return {
          title: autoNamed ? next.title : current.title,
          request: { ...current.request, style: next.style, lyrics: mode === "instrumental" ? "" : next.lyrics },
        };
      });
      setSteps((prev) =>
        prev.map((s) =>
          s.id === "plan" ? { ...s, status: "done", detail: result.engine === "ai" ? "written" : "local plan" } : s,
        ),
      );
      return next;
    } catch (err) {
      setError((err as Error).message);
      setSteps((prev) => prev.map((s) => (s.id === "plan" ? { ...s, status: "fail", detail: (err as Error).message } : s)));
      return null;
    } finally {
      setWriting(false);
      setWriteStage("");
    }
  }

  async function generate() {
    setError(null);
    setBusy(true);
    setDone(null);
    setSteps(STEPS.map((s) => ({ ...s, status: "wait" })));

    let currentPlan = plan;
    try {
      // A plan belongs to the mode it was written in. Switching from Idea to
      // Instrumental and pressing Generate must not render the old sung
      // lyrics over a new style (or the reverse).
      if (!currentPlan || (currentPlan.mode && currentPlan.mode !== mode)) {
        currentPlan = await writeSong();
        if (!currentPlan) return;
      }

      const performance =
        mode === "instrumental"
          ? null
          : performancePlan ?? planPerformance(currentPlan.lyrics, persona, { adlibs: ensureAdlibs(persona) });
      if (performance) {
        setPerformancePlan(performance);
        setData({ performance });
      }
      const request: SongRequest = {
        ...project.request,
        // The textarea is editable; YuE2's style budget is not. Fit on the way
        // out rather than sending a prompt the model will silently truncate.
        style: fitStyleLine([currentPlan.style, performance ? performanceStyleLine(performance) : ""].filter(Boolean).join(", ")),
        lyrics: mode === "instrumental" ? "" : currentPlan.lyrics,
      };
      update({ request });

      mark("song", "run", "waking the GPU if needed");
      const song = await render(project.id, request, `${persona.artist} · ${currentPlan.title}`);
      if (!song) throw new Error("The render was stopped.");
      if (song.error || !song.fileId) throw new Error(song.error || "The render finished without audio.");
      mark("song", "done", "48 kHz stereo");

      let final: Render = song;
      const cueList: { text: string; atS: number }[] = [];
      if (adlibsOn && canAdlib && mode !== "instrumental") {
        const cues = performance?.cues ?? [];
        if (cues.length) {
          const duration = songDuration(song);
          for (const cue of cues.slice(0, 3)) {
            cueList.push({ text: cue.text, atS: estimateCueSeconds(performance as PerformancePlan, cue, duration) });
          }
        } else {
          const script = currentPlan.adlibs.filter(Boolean).join(". ") || "Yeah. Uh. Let's go.";
          cueList.push({ text: script, atS: 0 });
        }
      }

      if (cueList.length) {
        mark("adlibs", "run", `${cueList.length} ad-lib cue${cueList.length === 1 ? "" : "s"} at planned section edges`);
        let placed = 0;
        mark("mix", "run", "placing the timed ad-lib layers");
        for (let i = 0; i < cueList.length; i++) {
          const cue = cueList[i];
          const vocal = await speak(
            project.id,
            {
              voice: voice as VoiceProfile,
              text: cue.text,
              instruction: personaVocalInstruction(persona),
              seconds: 5,
            },
            `${persona.artist} · ad-lib ${i + 1}`,
          );
          if (!vocal?.fileId) continue;
          try {
            const mixedId = await mix({
              musicFileId: final.fileId as string,
              vocalFileId: vocal.fileId,
              vocalGainDb: -7,
              musicGainDb: 0,
              offsetS: cue.atS,
            });
            if (!mixedId) throw new Error("The mix finished without a file.");
            final = {
              id: `r_${Date.now().toString(36)}_cue${i}`,
              kind: "mix",
              label: `Ad-lib layer ${i + 1}`,
              fileId: mixedId,
              jobId: null,
              created: Date.now(),
            };
            placed += 1;
          } catch {
            // One failed cue must not discard the song or the other cues.
          }
        }
        if (placed) {
          final = addRender(project.id, { ...final, label: "Record + ad-libs" });
          mark("adlibs", "done", `${placed} cue${placed === 1 ? "" : "s"} spoken into the clone`);
          mark("mix", "done", `${placed} timed layer${placed === 1 ? "" : "s"}`);
        } else {
          mark("adlibs", "fail", "the ad-lib cues could not be performed");
          mark("mix", "fail", "nothing to place");
        }
      } else {
        mark("adlibs", "done", canAdlib ? "off" : "no cloned voice");
        mark("mix", "done", "no ad-lib layer");
      }

      if (masterOn && canMaster) {
        mark("master", "run", "loudnorm −14 LUFS");
        try {
          const saved = await masterTake({ fileId: final.fileId ?? undefined, targetLufs: -14 });
          final = addRender(project.id, {
            id: `r_${Date.now().toString(36)}_master`,
            kind: "mix",
            label: "Master · −14 LUFS",
            fileId: null,
            saved,
            jobId: null,
            created: Date.now(),
          });
          mark("master", "done", "saved to your library");
        } catch (err) {
          mark("master", "fail", (err as Error).message);
        }
      } else {
        mark("master", "done", canMaster ? "off" : "ffmpeg unavailable");
      }

      setDone(final);
    } catch (err) {
      const message = (err as Error).message;
      setError(message);
      setSteps((prev) => {
        const at = prev.findIndex((s) => s.status === "run");
        return prev.map((s, i) => (i === at ? { ...s, status: "fail", detail: message } : s));
      });
    } finally {
      setBusy(false);
    }
  }

  function updatePlan(patchPlan: Partial<SongPlan>) {
    if (!plan) return;
    const next: SongPlan = { ...plan, ...patchPlan };
    setPlan(next);
    if (patchPlan.lyrics !== undefined) {
      setLyrics(patchPlan.lyrics);
      // The performance is derived from the words; editing them invalidates
      // the old emphasis/breath/ad-lib plan.
      setPerformancePlan(null);
      setData({ plan: next, performance: null });
    } else {
      setData({ plan: next });
    }
    patch((current) => ({
      request: {
        ...current.request,
        style: next.style,
        lyrics: mode === "instrumental" ? "" : next.lyrics,
      },
    }));
  }

  return (
    <div className="aps-session">
      <header className="aps-session-h">
        <button type="button" className="aps-back" onClick={onBack}>
          <Icon.ArrowLeft width={14} height={14} /> Change artist
        </button>
        <div className="aps-session-who">
          {persona.image ? <img src={persona.image} alt="" /> : <span className="aps-initial">{persona.artist.slice(0, 1)}</span>}
          <div>
            <strong>{persona.artist}</strong>
            <span>{persona.tagline}</span>
          </div>
          <span className="aps-conf">{persona.confidence}%</span>
        </div>
        <div className="aps-session-tools">
          {voice?.clipDataUrl && <VoicePreview src={voice.clipDataUrl} className="is-mini" />}
          <button type="button" className="mc-btn mc-btn-s" onClick={onNewSong}>
            <Icon.Plus width={12} height={12} /> New song
          </button>
          <button type="button" className="mc-btn mc-btn-s" onClick={onLab}>
            <Icon.Bot width={12} height={12} /> Persona Lab
          </button>
          <button type="button" className="mc-btn mc-btn-s" onClick={onEdit}>
            <Icon.Edit width={12} height={12} /> Edit
          </button>
        </div>
      </header>

      <div className="aps-session-grid">
        <aside className="aps-side">
          <section className="aps-panel">
            <div className="aps-panel-h">
              <span>Identity</span>
              <em>what steers the record</em>
            </div>
            <p className="aps-side-sum">{persona.summary || "No summary yet — edit the persona to add one."}</p>
            <PersonaTags persona={persona} />
            <div className="aps-side-rows">
              <Row k="Voice" v={persona.voice.tone} />
              <Row k="Delivery" v={persona.voice.delivery} />
              <Row k="Flow" v={persona.voice.flow} />
              <Row k="Writing" v={persona.writing.hooks} />
            </div>
          </section>

          <details className="aps-panel aps-rack-wrap" open>
            <summary>
              <span>Models</span>
              <em>{modelLabel(caps, shown, "music")}</em>
            </summary>
            <ModelRack persona={shown} caps={caps} onChange={onModels} compact />
          </details>

          <section className="aps-panel">
            <div className="aps-panel-h">
              <span>Ad-libs</span>
              <em>spoken, not sung</em>
            </div>
            <div className="aps-adlibs">
              {(ensureAdlibs(persona).map((a) => a.text).length
                ? ensureAdlibs(persona).map((a) => a.text)
                : ["Yeah", "Uh", "Let's go"]
              ).map((a) => (
                <span key={a} className="aps-chip is-quote">
                  “{a}”
                </span>
              ))}
            </div>
            <p className="aps-small">
              YuE2 performs the sung lead. {voice ? `AuK speaks these stamps in ${persona.artist}'s cloned voice and they are mixed low under the record.` : "Link a reference clip to perform these in the cloned voice; without one the record is purely YuE2."}
            </p>
          </section>
        </aside>

        <main className="aps-work">
          <section className="aps-compose">
            <div className="aps-compose-h">
              <div>
                <div className="aps-eyebrow">New song</div>
                <h2>{project.title === "Untitled" ? `${persona.artist} session` : project.title}</h2>
              </div>
              <div className="aps-modes" role="tablist" aria-label="Song input">
                {(
                  [
                    ["idea", "Idea"],
                    ["lyrics", "Lyrics"],
                    ["instrumental", "Instrumental"],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    aria-selected={mode === id}
                    className={mode === id ? "is-on" : ""}
                    onClick={() => setMode(id)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {mode === "idea" && (
              <textarea
                className="aps-brief"
                rows={3}
                value={brief}
                onChange={(e) => setBrief(e.target.value)}
                placeholder={`Akon making an emotional song about losing someone. 2000s R&B, piano, slow 808, big melodic chorus.`}
              />
            )}
            {mode === "lyrics" && (
              <textarea
                className="aps-brief is-lyrics"
                rows={7}
                value={lyrics}
                onChange={(e) => setLyrics(e.target.value)}
                placeholder={"[Verse]\nThe words the persona performs…\n\n[Chorus]\nThe hook repeats…"}
              />
            )}
            {mode === "instrumental" && (
              <p className="aps-note">An instrumental bed in the persona’s production style — no sung vocal, no ad-libs.</p>
            )}

            <div className="aps-options">
              <label className="aps-toggle">
                <input type="checkbox" checked={adlibsOn} disabled={!canAdlib || mode === "instrumental"} onChange={(e) => setAdlibsOn(e.target.checked)} />
                <span>Ad-libs in the cloned voice</span>
              </label>
              <label className="aps-toggle">
                <input type="checkbox" checked={masterOn} disabled={!canMaster} onChange={(e) => setMasterOn(e.target.checked)} />
                <span>Master to −14 LUFS</span>
              </label>
              <label className="aps-lang">
                <span>Language</span>
                <input className="mc-input" value={language} onChange={(e) => setLanguage(e.target.value)} />
              </label>
              <button type="button" className="mc-btn" onClick={() => void writeSong()} disabled={writing || busy}>
                <Icon.Sparkles width={13} height={13} /> {writing ? "Writing…" : plan ? "Rewrite the song" : "Write the song"}
              </button>
            </div>

            {writing && <p className="aps-note is-live">✎ {writeStage || "writing"}…</p>}
            {warning && <p className="aps-note is-warn">{warning}</p>}
          </section>

          {plan && (
            <section className="aps-plan">
              <div className="aps-plan-h">
                <div>
                  <span className="aps-eyebrow">The song</span>
                  <input
                    className="aps-title"
                    value={plan.title}
                    onChange={(e) => updatePlan({ title: e.target.value })}
                    aria-label="Song title"
                  />
                </div>
                <span className="aps-engine">{engine === "ai" ? "written by the model" : "local plan"}</span>
              </div>

              <label className="aps-line">
                <span>Style line — what YuE2 performs</span>
                <textarea className="mc-input mc-area" rows={2} value={plan.style} onChange={(e) => updatePlan({ style: e.target.value })} />
              </label>

              {mode !== "instrumental" && (
                <label className="aps-line">
                  <span>Lyrics — section tags on their own line</span>
                  <textarea
                    className="mc-input mc-area aps-lyrics"
                    rows={12}
                    value={mode === "lyrics" && !plan.lyrics ? lyrics : plan.lyrics}
                    onChange={(e) => updatePlan({ lyrics: e.target.value })}
                  />
                </label>
              )}

              <div className="aps-adlib-row">
                <span className="aps-eyebrow">Ad-libs</span>
                <div className="aps-adlibs">
                  {plan.adlibs.map((a) => (
                    <span key={a} className="aps-chip is-quote">
                      “{a}”
                    </span>
                  ))}
                </div>
              </div>

              {plan.notes && <p className="aps-note">{plan.notes}</p>}

              <div className="aps-generate-row">
                <button type="button" className="aps-generate" onClick={() => void generate()} disabled={busy || musicOff || !plan}>
                  {busy ? "Making the record…" : "Generate complete song"}
                  <small>
                    {mode === "instrumental" ? "record" : "song"} → {canAdlib && adlibsOn ? "ad-libs → mix → " : ""}
                    {canMaster && masterOn ? "master" : "download"}
                  </small>
                </button>
                <span className="aps-faint">
                  {musicOff ? "Music generation is set to None in the model rack." : "The GPU keeps working if you leave this page."}
                </span>
              </div>
            </section>
          )}

          {plan && mode !== "instrumental" && performancePlan && (
            <section className="aps-performance">
              <div className="aps-performance-h">
                <div>
                  <span className="aps-eyebrow">Performance plan</span>
                  <p>
                    {performancePlan.sections.length} sections · {performancePlan.cues.length} ad-lib cue
                    {performancePlan.cues.length === 1 ? "" : "s"} · delivery is planned before the render
                  </p>
                </div>
                <button
                  type="button"
                  className="mc-btn mc-btn-s"
                  onClick={() => {
                    const next = planPerformance(plan.lyrics, persona, { adlibs: ensureAdlibs(persona) });
                    setPerformancePlan(next);
                    setData({ performance: next });
                  }}
                >
                  <Icon.Refresh width={12} height={12} /> Re-plan
                </button>
              </div>
              <div className="aps-perf-sections">
                {performancePlan.sections.map((section) => (
                  <article key={`${section.label}-${section.lines[0]?.text ?? ""}`} className="aps-perf-section">
                    <header>
                      <strong>{section.label}</strong>
                      <span>{section.tone}</span>
                      <em>{Math.round(section.energy * 100)}%</em>
                    </header>
                    {section.lines.map((line, i) => (
                      <div key={`${line.text}-${i}`} className="aps-perf-line">
                        <span className={`aps-mode is-${line.mode}`}>{line.mode}</span>
                        <p>{line.text}</p>
                        <div className="aps-perf-marks">
                          {line.emphasis.length > 0 && <span>emphasis: {line.emphasis.join(", ")}</span>}
                          {line.stretch.length > 0 && <span>hold: {line.stretch.join(", ")}</span>}
                          {line.breathBefore && <span>breath</span>}
                          {line.adlib && <span className="is-adlib">ad-lib: {line.adlib}</span>}
                        </div>
                      </div>
                    ))}
                  </article>
                ))}
              </div>
              {performancePlan.cues.length > 0 && (
                <div className="aps-perf-cues">
                  {performancePlan.cues.map((cue) => (
                    <span key={`${cue.section}-${cue.text}`}>
                      <b>{cue.section} {cue.at}</b> “{cue.text}”
                    </span>
                  ))}
                </div>
              )}
            </section>
          )}

          {(steps.length > 0 || running) && (
            <section className="aps-pipeline" aria-live="polite">
              <div className="aps-pipeline-h">
                <span>Complete song</span>
                <em>{busy ? running?.stage ?? "running" : steps.every((s) => s.status === "done") ? "finished" : "ready"}</em>
              </div>
              <ol>
                {STEPS.map((def) => {
                  const step = steps.find((s) => s.id === def.id);
                  const status = step?.status ?? "wait";
                  return (
                    <li key={def.id} className={`is-${status}`}>
                      <span className="aps-step-dot">
                        {status === "done" ? <Icon.Check width={11} height={11} /> : status === "fail" ? "!" : ""}
                      </span>
                      <div>
                        <strong>{def.label}</strong>
                        <em>{step?.detail ?? (status === "run" ? running?.stage ?? "working" : "waiting")}</em>
                      </div>
                    </li>
                  );
                })}
              </ol>
              {running && (
                <div className="aps-progress">
                  <i style={{ width: `${Math.max(4, Math.round((running.progress ?? 0) * 100))}%` }} />
                </div>
              )}
            </section>
          )}

          {error && <p className="aps-error">{error}</p>}

          {done && (
            <section className="aps-done">
              <div className="aps-done-h">
                <Icon.Check2 width={16} height={16} />
                <strong>Your song is ready</strong>
                <span>saved to your music library</span>
              </div>
              {playUrl(done) && <audio controls preload="none" src={playUrl(done) as string} />}
              <div className="aps-done-a">
                {downloadUrl(done) && (
                  <a className="mc-btn mc-btn-go" href={downloadUrl(done) as string} download>
                    <Icon.Download width={13} height={13} /> Download the finished song
                  </a>
                )}
                <a className="mc-btn mc-btn-s" href={downloadUrl(done) as string} download>
                  MP3 · 320 kbps
                </a>
              </div>
            </section>
          )}

          <section className="aps-takes">
            <div className="aps-panel-h">
              <span>Takes</span>
              <em>{takes.length ? `${takes.length} in this session` : "nothing yet"}</em>
            </div>
            {takes.length === 0 ? (
              <p className="aps-note">Write the song, then generate. Every song, ad-lib and mix stays here and in Finished songs.</p>
            ) : (
              <ul>
                {takes.map((r) => (
                  <li key={r.id} className={r.error ? "is-bad" : ""}>
                    <div className="aps-take-m">
                      <strong>{r.label}</strong>
                      <span>
                        {r.kind} · {new Date(r.created).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                        {r.saved ? " · saved" : r.fileId ? " · on the GPU" : ""}
                      </span>
                      {r.error && <em>{r.error}</em>}
                    </div>
                    {playUrl(r) && <audio controls preload="none" src={playUrl(r) as string} />}
                    {downloadUrl(r) && (
                      <a className="mc-btn mc-btn-s" href={downloadUrl(r) as string} download aria-label={`Download ${r.label}`}>
                        <Icon.Download width={12} height={12} />
                      </a>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
          {/* After a song: tell the Producer what to change, get the next take. */}
          <SongProducer project={project} label={`Producer · ${persona.artist}`} />
        </main>
      </div>
    </div>
  );
}

/** YuE2 reports a duration in its result metadata when it has one. */
function songDuration(render: Render): number {
  const meta = (render.meta ?? {}) as Record<string, unknown>;
  const raw = Number(meta.duration_s ?? meta.duration ?? meta.seconds ?? 0);
  return Number.isFinite(raw) && raw > 20 ? raw : 210;
}

/**
 * Place a section-edge cue in time. The song's real length is used when the
 * render reported it; otherwise the sections are weighted by line count across
 * a three-and-a-half-minute default. This is an estimate, and the UI says the
 * cues are planned at section edges rather than claiming sample accuracy.
 */
function estimateCueSeconds(plan: PerformancePlan, cue: PerformancePlan["cues"][number], durationS: number): number {
  const totalLines = plan.sections.reduce((n, s) => Math.max(1, s.lines.length) + n, 0);
  if (!totalLines) return 0;
  let cursor = 0;
  for (const section of plan.sections) {
    const weight = Math.max(1, section.lines.length);
    const start = (cursor / totalLines) * durationS;
    if (section.label === cue.section) {
      const span = (weight / totalLines) * durationS;
      return Math.max(0, Math.min(durationS - 2, cue.at === "end" ? start + span - 3 : start + 1.5));
    }
    cursor += weight;
  }
  return 0;
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="aps-side-row">
      <span>{k}</span>
      <p>{v || "Not researched"}</p>
    </div>
  );
}
