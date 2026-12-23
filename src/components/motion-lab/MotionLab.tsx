"use client";

// ---------------------------------------------------------------------------
// MOTION LAB — the workspace.
//
// Three panes, the way the brief asks: what you have made on the left, the film
// and its timeline in the middle, the director on the right. Above all three, a
// Feature Rail — every capability this app has, as a big labelled button that
// is always on screen. Nothing here is behind a menu and nothing is an icon
// without a word next to it.
//
// The shell holds no knowledge of its own: `useMotionLab` owns the project and
// every action, so what is on screen and what is saved cannot disagree.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useRef, useState } from "react";

import { useMotionLab } from "@/lib/motion-lab/useMotionLab";
import { mmss } from "@/lib/motion-lab/film";
import type { FilmPatch } from "@/lib/motion-lab/film";
import type { AnalyzeProgress } from "@/lib/motion-lab/analyze.client";
import type { RenderProgress } from "@/lib/motion-lab/encode";

import { CompareSheet } from "./Compare";
import { Director } from "./Director";
import { ProjectPanel } from "./ProjectPanel";
import { Stage, type StageHandle } from "./Stage";
import { BenchSheet, ExportSheet, LookSheet, QualitySheet } from "./Sheets";
import { IdeaBankSheet, WorldBar } from "./Worlds";
import "./motion-lab.css";

type Open = "look" | "export" | "quality" | "bench" | "compare" | "bank" | null;

const SONG_FILES = ".mp3,.wav,.m4a,.aac,.ogg,.oga,.flac,.webm,audio/*";

export default function MotionLab() {
  const lab = useMotionLab();
  const [open, setOpen] = useState<Open>(null);
  const [at, setAt] = useState(0);
  const stage = useRef<StageHandle | null>(null);
  // One file picker for "New song" and drops anywhere on the page.
  const songPicker = useRef<HTMLInputElement>(null);
  const [dropping, setDropping] = useState(false);
  const takeSong = (list: FileList | null | undefined) => {
    const f = list?.[0];
    if (f) void lab.startSong(f);
  };

  const {
    project,
    film,
    previous,
    analysis,
    audio,
    accuracy,
    busy,
    progress,
    note,
    brain,
    projects,
    listNote,
  } = lab;

  const apply = useCallback(
    (patch: FilmPatch) => {
      lab.apply(patch);
    },
    [lab],
  );

  const useStyle = useCallback(
    (styleId: string) => {
      const saved = project?.styles.find((s) => s.id === styleId);
      if (saved) apply({ style: saved.style });
    },
    [project, apply],
  );

  const jump = useCallback((sec: number) => {
    setAt(sec);
    stage.current?.seek(sec);
  }, []);

  // Development only: lets the test tools seek to an exact moment.
  useEffect(() => {
    if (process.env.NODE_ENV === "production") return;
    (window as unknown as { __mlSeek?: (s: number) => void }).__mlSeek = jump;
  }, [jump]);

  const ready = Boolean(film && analysis);
  // Two different progress shapes share one slot: the decoder reports a
  // fraction, the encoder reports frames. `total` is what tells them apart.
  const renderProgress = progress && "total" in progress ? (progress as RenderProgress) : null;
  const analyzeProgress = progress && !("total" in progress) ? (progress as AnalyzeProgress) : null;

  const world = film?.world?.concept ?? null;
  const features: { id: Open | "new" | "song"; name: string; hint: string; on?: boolean; off?: boolean }[] = [
    { id: "bank", name: "Idea Bank", hint: `${lab.bank.length} worlds made` },
    { id: "look", name: "The look", hint: "Ten presets, blended", off: !ready },
    { id: "quality", name: "In sync?", hint: accuracy ? `${Math.round(accuracy.withinFrame * 100)}% on the note` : "measure it", off: !ready },
    { id: "compare", name: "Before / after", hint: previous ? "see the last change" : "nothing to compare yet", off: !previous },
    { id: "export", name: "Export", hint: "MP4 up to 4K", off: !ready },
    { id: "bench", name: "Genre bench", hint: "eight songs, measured" },
  ];

  return (
    <main
      className="ml"
      data-dropping={dropping || undefined}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        setDropping(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setDropping(false);
      }}
      onDrop={(e) => {
        if (!e.dataTransfer.files.length) return;
        e.preventDefault();
        setDropping(false);
        takeSong(e.dataTransfer.files);
      }}
    >
      {/* First tab stop. Ten stops to reach the film otherwise. */}
      <a className="ml-skip" href="#ml-film">
        Skip to the film
      </a>
      <div className="ml__field" aria-hidden />
      <div className="ml__grain" aria-hidden />

      <div className="ml__shell">
        <header className="ml__top">
          <div className="ml__brand">
            <h1 className="ml__wordmark">
              Motion <b>Lab</b>
            </h1>
            <span className="ml__tagline">
              {project?.track
                ? `${project.track.name} · ${mmss(analysis?.durationSec ?? project.track.durationSec)}${analysis ? ` · ${Math.round(analysis.bpm)} BPM · ${analysis.key}` : ""}`
                : "a song becomes a world"}
            </span>
          </div>
        </header>

        <nav className="ml__rail" aria-label="Everything this app does">
          <button
            type="button"
            className="ml-feature ml-feature--go"
            onClick={() => songPicker.current?.click()}
            disabled={busy !== null}
          >
            <span className="ml-feature__name">New song</span>
            <span className="ml-feature__hint">pick a file — or drop it anywhere</span>
          </button>
          <input
            ref={songPicker}
            type="file"
            accept={SONG_FILES}
            hidden
            aria-label="Pick a song"
            onChange={(e) => {
              takeSong(e.target.files);
              e.target.value = "";
            }}
          />
          <button type="button" className="ml-feature" onClick={lab.surprise} disabled={busy !== null}>
            <span className="ml-feature__name">Surprise me</span>
            <span className="ml-feature__hint">a brand-new world</span>
          </button>
          {features.map((f) => (
            <button
              key={f.id}
              type="button"
              className="ml-feature"
              aria-pressed={open === f.id}
              disabled={Boolean(f.off)}
              onClick={() => setOpen(open === f.id ? null : (f.id as Open))}
            >
              <span className="ml-feature__name">{f.name}</span>
              <span className="ml-feature__hint">{f.hint}</span>
            </button>
          ))}
          <label className="ml-feature" style={{ cursor: "pointer" }}>
            <span className="ml-feature__name">Preview quality</span>
            <select
              className="ml-feature__hint"
              style={{ background: "transparent", border: 0, color: "inherit", font: "inherit", padding: 0 }}
              value={project?.quality ?? "medium"}
              onChange={(e) => lab.setQuality(e.target.value as "low" | "medium" | "high")}
              aria-label="Preview quality"
            >
              <option value="low">light — 480p</option>
              <option value="medium">normal — 720p</option>
              <option value="high">full — 1080p</option>
            </select>
          </label>
        </nav>

        {note ? (
          <div className="ml-note" role="status">
            <span>{note}</span>
            <button type="button" className="ml-btn ml-btn--ghost" onClick={() => lab.setNote("")}>
              Hide
            </button>
          </div>
        ) : null}

        {busy === "analyzing" && analyzeProgress ? (
          <div className="ml-note" role="status" style={{ borderColor: "var(--ml-edge)", background: "var(--ml-glass)" }}>
            <span>
              Listening to the song — {analyzeProgress.stage} ({Math.round(analyzeProgress.done * 100)}%)
            </span>
            <button type="button" className="ml-btn ml-btn--ghost" onClick={lab.cancel}>
              Stop
            </button>
          </div>
        ) : null}

        <div className="ml__panes">
          <ProjectPanel
            projects={projects}
            project={project}
            listNote={listNote}
            busy={busy !== null}
            onNew={() => songPicker.current?.click()}
            onOpen={lab.open}
            onRemove={lab.removeSoon}
            removing={lab.removing}
            onUndoRemove={lab.undoRemove}
            onUpload={(f) => void lab.startSong(f)}
            onJumpTo={jump}
            onUseStyle={useStyle}
            onRename={lab.rename}
          />

          <section className="ml-pane--stage" id="ml-film" aria-label="The film">
            <WorldBar
              concept={world}
              pending={lab.pendingWorld}
              bankSize={lab.bank.length}
              onSurprise={lab.surprise}
              onType={lab.typeWorld}
              onOpenBank={() => setOpen("bank")}
            />
            <Stage
              film={film}
              analysis={analysis}
              audio={audio}
              accuracy={accuracy}
              quality={project?.quality ?? "medium"}
              handle={stage}
              onThumb={lab.setThumb}
              onAt={setAt}
              onOpenLook={() => setOpen("look")}
            picked={lab.pendingStyle}
              onOpenExport={() => setOpen("export")}
            />
          </section>

          <Director
            turns={project?.turns ?? []}
            prompts={project?.prompts ?? []}
            busy={busy === "directing"}
            brain={brain}
            ready={ready}
            onSend={(said) => void lab.direct(said)}
            onSavePrompt={lab.savePrompt}
          />
        </div>
      </div>

      {open === "look" ? (
        <LookSheet
          film={film}
          onApply={apply}
          onPick={lab.setPendingStyle}
          onSaveStyle={lab.saveStyle}
          onClose={() => setOpen(null)}
        />
      ) : null}

      {open === "quality" && film && analysis ? (
        <QualitySheet film={film} analysis={analysis} onClose={() => setOpen(null)} />
      ) : null}

      {open === "compare" && film && previous ? (
        <CompareSheet
          film={film}
          previous={previous}
          at={at}
          onRestore={lab.restorePrevious}
          onForget={lab.clearCompare}
          onClose={() => setOpen(null)}
        />
      ) : null}

      {open === "export" && film ? (
        <ExportSheet
          film={film}
          made={lab.made}
          hasAudio={Boolean(audio)}
          busy={busy === "rendering"}
          progressDone={renderProgress?.done ?? 0}
          progressTotal={renderProgress?.total ?? 0}
          progressStage={renderProgress?.stage ?? ""}
          onRender={(o) => void lab.render(o)}
          onRenderOnPC={(o) => void lab.renderOnPC(o)}
          onCancel={lab.cancel}
          onClose={() => setOpen(null)}
        />
      ) : null}

      {open === "bench" ? <BenchSheet onClose={() => setOpen(null)} /> : null}

      {open === "bank" ? (
        <IdeaBankSheet
          entries={lab.bank}
          current={world}
          onUse={(c) => {
            lab.applyWorld(c);
            setOpen(null);
          }}
          onFavourite={lab.favourite}
          onClose={() => setOpen(null)}
        />
      ) : null}
    </main>
  );
}
