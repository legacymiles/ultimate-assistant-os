"use client";

// ---------------------------------------------------------------------------
// The left pane: everything the owner has made, and the way in.
//
// One rule here — no dead ends. Every row goes somewhere: a project opens, a
// scene jumps the playhead to it, a saved look is applied on click, a render
// plays or downloads, a saved prompt fills the chat box. Nothing is a label.
// ---------------------------------------------------------------------------

import { useRef, useState } from "react";

import { mmss } from "@/lib/motion-lab/film";
import { actAt } from "@/lib/motion-lab/worlds/film";
import { WORLDS } from "@/lib/motion-lab/worlds/grammar";
import { renderDownloadUrl } from "@/lib/motion-lab/client";
import { preset } from "@/lib/motion-lab/presets";
import type { MotionProject, ProjectSummary } from "@/lib/motion-lab/types";

interface Props {
  projects: ProjectSummary[];
  project: MotionProject | null;
  listNote: string;
  busy: boolean;
  onNew: () => void;
  onOpen: (id: string) => void;
  onRemove: (id: string) => void;
  onUpload: (file: File) => void;
  onJumpTo: (sec: number) => void;
  onUseStyle: (styleId: string) => void;
  onRename: (title: string) => void;
}

const SONG = ".mp3,.wav,.m4a,.aac,.ogg,.oga,.flac,.webm,audio/*";

export function ProjectPanel({
  projects,
  project,
  listNote,
  busy,
  onNew,
  onOpen,
  onRemove,
  onUpload,
  onJumpTo,
  onUseStyle,
  onRename,
}: Props) {
  const file = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [editing, setEditing] = useState(false);

  const take = (list: FileList | null) => {
    const f = list?.[0];
    if (f) onUpload(f);
  };

  return (
    <section className="ml-pane ml-pane--files ml-reveal" aria-label="Your projects and assets">
      <div className="ml-pane__head">
        <h2 className="ml-pane__title">Your films</h2>
        <button type="button" className="ml-btn ml-btn--ghost" onClick={onNew} disabled={busy}>
          New
        </button>
      </div>

      <div className="ml-pane__body">
        <div
          className="ml-drop"
          data-over={over}
          role="button"
          tabIndex={0}
          onClick={() => file.current?.click()}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              file.current?.click();
            }
          }}
          onDragOver={(e) => {
            e.preventDefault();
            setOver(true);
          }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setOver(false);
            take(e.dataTransfer.files);
          }}
        >
          <strong>{project?.track ? "Use a different song" : "Drop a song in"}</strong>
          <span>MP3, WAV, M4A, OGG or FLAC — it is listened to here, in your browser</span>
        </div>
        <input
          ref={file}
          type="file"
          accept={SONG}
          hidden
          onChange={(e) => {
            take(e.target.files);
            e.target.value = "";
          }}
        />

        {project ? (
          <div className="ml-group">
            <div className="ml-group__head">
              <span>This film</span>
              <button type="button" className="ml-starter" onClick={() => setEditing((v) => !v)}>
                {editing ? "Done" : "Rename"}
              </button>
            </div>
            {editing ? (
              <input
                className="ml-input"
                style={{ width: "100%" }}
                defaultValue={project.title}
                aria-label="Film title"
                onBlur={(e) => {
                  onRename(e.target.value);
                  setEditing(false);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") (e.target as HTMLInputElement).blur();
                }}
              />
            ) : (
              <div className="ml-item" aria-current="true" style={{ cursor: "default" }}>
                <span className="ml-item__name">{project.title}</span>
                <span className="ml-item__meta">
                  {project.analysis ? `${Math.round(project.analysis.bpm)} BPM · ${project.analysis.genre}` : project.status}
                </span>
              </div>
            )}
          </div>
        ) : null}

        {/* --- the scenes this film is made of --- */}
        {project?.film?.scenes.length ? (
          <div className="ml-group">
            <div className="ml-group__head">
              <span>Scenes</span>
              <span>{project.film.scenes.length}</span>
            </div>
            <div className="ml-list">
              {project.film.scenes.map((s) => {
                // A world film names the world each section is in (the old
                // engine's place names would not match what is on screen).
                const wf = project.film?.world;
                const place = wf ? WORLDS.find((w) => w.kind === actAt(wf, s.startSec + 0.01).world)?.name ?? "" : s.world.replace(/-/g, " ");
                return (
                <button key={s.id} type="button" className="ml-item" onClick={() => onJumpTo(s.startSec)} title={wf ? `${s.label} in ${place}` : s.intent}>
                  <span className="ml-item__name">{s.label} — {place}</span>
                  <span className="ml-item__meta">{mmss(s.startSec)}</span>
                </button>
                );
              })}
            </div>
          </div>
        ) : null}

        {/* --- saved looks --- */}
        {project?.styles.length ? (
          <div className="ml-group">
            <div className="ml-group__head">
              <span>Saved looks</span>
              <span>{project.styles.length}</span>
            </div>
            <div className="ml-list">
              {project.styles.map((st) => (
                <button key={st.id} type="button" className="ml-item" onClick={() => onUseStyle(st.id)}>
                  <span className="ml-item__name">{st.name}</span>
                  <span className="ml-item__meta">
                    {preset(st.style.a).name}
                    {st.style.mix > 0.02 ? ` + ${Math.round(st.style.mix * 100)}% ${preset(st.style.b).name}` : ""}
                  </span>
                </button>
              ))}
            </div>
          </div>
        ) : null}

        {/* --- exports --- */}
        {project?.renders.length ? (
          <div className="ml-group">
            <div className="ml-group__head">
              <span>Renders</span>
              <span>{project.renders.length}</span>
            </div>
            <div className="ml-list">
              {project.renders.map((r) => {
                const name = `${project.title.replace(/[^\w -]/g, "").slice(0, 40) || "motion-lab"}-${r.short}p.${r.format}`;
                const done = r.status === "done";
                return done && r.url ? (
                  <a key={r.id} className="ml-item" href={renderDownloadUrl(project.id, r.id, name)} download={name}>
                    <span className="ml-item__name">
                      {r.short}p {r.aspect} · {r.format.toUpperCase()}
                    </span>
                    <span className="ml-item__meta">{r.bytes ? `${(r.bytes / 1e6).toFixed(1)} MB` : "download"}</span>
                  </a>
                ) : (
                  <div key={r.id} className="ml-item" style={{ cursor: "default" }}>
                    <span className="ml-item__name">
                      {r.short}p {r.aspect} · {r.format.toUpperCase()}
                    </span>
                    <span className="ml-item__meta">
                      {r.status === "failed"
                        ? r.stage
                        : r.status === "done"
                          ? "on this device only"
                          : r.where === "pc"
                            ? "waiting for your PC"
                            : `${Math.round(r.progress * 100)}% · ${r.stage}`}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        ) : null}

        {/* --- everything else --- */}
        <div className="ml-group">
          <div className="ml-group__head">
            <span>All films</span>
            <span>{projects.length}</span>
          </div>
          {listNote ? <p className="ml-empty">{listNote}</p> : null}
          {projects.length === 0 && !listNote ? (
            <p className="ml-empty">Nothing yet. Drop a song in above and the first cut builds itself.</p>
          ) : null}
          <div className="ml-list">
            {projects.map((p) => (
              <div key={p.id} className="ml-item" aria-current={p.id === project?.id}>
                <button
                  type="button"
                  onClick={() => onOpen(p.id)}
                  // Not `all: unset`: that strips the focus ring too, and the
                  // keyboard pass caught this row taking focus with nothing
                  // drawn around it.
                  className="ml-open"
                >
                  <span className="ml-item__name">{p.title}</span>
                  <span className="ml-item__meta">
                    {p.durationSec ? mmss(p.durationSec) : "no song"} · {p.scenes} scenes
                    {p.renders ? ` · ${p.renders} rendered` : ""}
                    {p.status !== "ready" && p.status !== "new" ? ` · ${p.status}` : ""}
                  </span>
                </button>
                <button
                  type="button"
                  className="ml-btn ml-btn--ghost ml-btn--danger"
                  style={{ padding: "0 12px", fontSize: 12 }}
                  onClick={() => {
                    if (window.confirm(`Remove "${p.title}"? The song and any renders stored with it go too. This cannot be undone.`)) onRemove(p.id);
                  }}
                >
                  Remove
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
