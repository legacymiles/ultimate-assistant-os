"use client";

// ---------------------------------------------------------------------------
// Song ▾ — everything the owner has made, and the way in.
//
// This was the left-hand pane, a tall dark wall beside the film. The owner
// called the page "a black basic boring app", so the wall became the Song
// menu in the top bar and the film got the whole screen. Nothing it held was
// dropped: the song on screen, New song, Rename, the scenes (each jumps the
// playhead), saved looks (each applies), renders (each downloads), and every
// film with its Remove — one tap, then Undo, never a browser dialog.
// ---------------------------------------------------------------------------

import { useState } from "react";
import { Clapperboard, Download, FileAudio, Palette, Pencil, Trash2, Upload } from "lucide-react";

import { AnimatedList } from "@/components/magicui/animated-list";
import { mmss } from "@/lib/motion-lab/film";
import { actAt } from "@/lib/motion-lab/worlds/film";
import { WORLDS } from "@/lib/motion-lab/worlds/grammar";
import { renderDownloadUrl } from "@/lib/motion-lab/client";
import { preset } from "@/lib/motion-lab/presets";
import type { MotionProject, ProjectSummary } from "@/lib/motion-lab/types";

import { MenuItem, MenuSection, useDropdown } from "./ui/Dropdown";

interface Props {
  projects: ProjectSummary[];
  project: MotionProject | null;
  listNote: string;
  busy: boolean;
  onNew: () => void;
  onOpen: (id: string) => void;
  onRemove: (id: string) => void;
  /** The film just removed, while its Undo is still open. */
  removing: { id: string; title: string } | null;
  onUndoRemove: () => void;
  onJumpTo: (sec: number) => void;
  onUseStyle: (styleId: string) => void;
  onRename: (title: string) => void;
}

/** What the Song button says: the song on screen, or the word. */
export function songLabel(project: MotionProject | null): string {
  const name = project?.track?.name?.replace(/\.[a-z0-9]{2,4}$/i, "");
  if (!name) return "Song";
  return name.length > 18 ? `${name.slice(0, 17)}…` : name;
}

export function SongMenu({
  projects,
  project,
  listNote,
  busy,
  onNew,
  onOpen,
  onRemove,
  removing,
  onUndoRemove,
  onJumpTo,
  onUseStyle,
  onRename,
}: Props) {
  const [editing, setEditing] = useState(false);
  const { close } = useDropdown();
  const a = project?.analysis;

  return (
    <>
      {/* --- what is on screen --- */}
      <div className="ml-dd__now">
        <span className="ml-dd__kicker">{project?.track ? "Playing" : "No song yet"}</span>
        <strong>{project?.track ? project.title : "Pick a song — or drop one anywhere"}</strong>
        <span>
          {project?.track
            ? [mmss(a?.durationSec ?? project.track.durationSec), a ? `${Math.round(a.bpm)} BPM` : "", a?.key ?? "", a?.genre ?? ""].filter(Boolean).join(" · ")
            : "MP3, WAV, M4A, OGG or FLAC. It is listened to here, in your browser, and gets a world of its own."}
        </span>
      </div>

      <MenuItem
        icon={<Upload size={20} />}
        label="New song"
        hint={busy ? "busy — wait for this one to finish" : "pick a file — it gets its own film, this one stays"}
        onSelect={onNew}
        disabled={busy}
      />

      {project ? (
        editing ? (
          <div className="ml-dd__rename">
            <label className="ml-sr" htmlFor="ml-rename">
              Film title
            </label>
            <input
              id="ml-rename"
              className="ml-input"
              defaultValue={project.title}
              autoFocus
              maxLength={120}
              onBlur={(e) => {
                onRename(e.target.value);
                setEditing(false);
              }}
              onKeyDown={(e) => {
                e.stopPropagation();
                if (e.key === "Enter") (e.target as HTMLInputElement).blur();
                if (e.key === "Escape") setEditing(false);
              }}
            />
            <button type="button" className="ml-btn" onClick={() => setEditing(false)}>
              Done
            </button>
          </div>
        ) : (
          <MenuItem icon={<Pencil size={20} />} label="Rename this film" hint={project.title} onSelect={() => setEditing(true)} keepOpen />
        )
      ) : null}

      {/* --- the scenes this film is made of --- */}
      {project?.film?.scenes.length ? (
        <MenuSection title="Scenes — jump to one" aside={project.film.scenes.length}>
          {project.film.scenes.map((s) => {
            // A world film names the world each section is in (the old
            // engine's place names would not match what is on screen).
            const wf = project.film?.world;
            const place = wf ? WORLDS.find((w) => w.kind === actAt(wf, s.startSec + 0.01).world)?.name ?? "" : s.world.replace(/-/g, " ");
            return (
              <MenuItem
                key={s.id}
                compact
                icon={<Clapperboard size={18} />}
                label={`${s.label} — ${place}`}
                trailing={mmss(s.startSec)}
                onSelect={() => onJumpTo(s.startSec)}
              />
            );
          })}
        </MenuSection>
      ) : null}

      {/* --- saved looks --- */}
      {project?.styles.length ? (
        <MenuSection title="Saved looks" aside={project.styles.length}>
          {project.styles.map((st) => (
            <MenuItem
              key={st.id}
              compact
              icon={<Palette size={18} />}
              label={st.name}
              hint={`${preset(st.style.a).name}${st.style.mix > 0.02 ? ` + ${Math.round(st.style.mix * 100)}% ${preset(st.style.b).name}` : ""}`}
              onSelect={() => onUseStyle(st.id)}
            />
          ))}
        </MenuSection>
      ) : null}

      {/* --- exports --- */}
      {project?.renders.length ? (
        <MenuSection title="Renders" aside={project.renders.length}>
          {project.renders.map((r) => {
            const name = `${project.title.replace(/[^\w -]/g, "").slice(0, 40) || "motion-lab"}-${r.short}p.${r.format}`;
            const label = `${r.short}p ${r.aspect} · ${r.format.toUpperCase()}`;
            return r.status === "done" && r.url ? (
              <a
                key={r.id}
                role="menuitem"
                className="ml-dd__item ml-dd__item--compact"
                href={renderDownloadUrl(project.id, r.id, name)}
                download={name}
                onClick={() => close(false)}
              >
                <span className="ml-dd__icon" aria-hidden>
                  <Download size={18} />
                </span>
                <span className="ml-dd__text">
                  <span className="ml-dd__label">{label}</span>
                  <span className="ml-dd__hint">{r.bytes ? `download · ${(r.bytes / 1e6).toFixed(1)} MB` : "download"}</span>
                </span>
              </a>
            ) : (
              <div key={r.id} className="ml-dd__info">
                <span className="ml-dd__label">{label}</span>
                <span className="ml-dd__hint">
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
        </MenuSection>
      ) : null}

      {/* --- every film --- */}
      <MenuSection title="Your films" aside={projects.length}>
        {removing ? (
          <div className="ml-undo" role="status">
            <span>Removed “{removing.title}”.</span>
            <button type="button" role="menuitem" className="ml-btn" onClick={onUndoRemove}>
              Undo
            </button>
          </div>
        ) : null}
        {listNote ? <p className="ml-dd__empty">{listNote}</p> : null}
        {projects.length === 0 && !listNote ? (
          <p className="ml-dd__empty">Nothing yet. Pick a song above and the first cut builds itself.</p>
        ) : null}
        {projects.length ? (
          // Magic UI Animated List shows newest first by reversing; the list
          // arrives newest first already, so it is handed over oldest first.
          <AnimatedList className="ml-dd__films gap-1.5 items-stretch" data-component="@magicui/animated-list">
            {projects
              .slice()
              .reverse()
              .map((p) => (
                <div key={p.id} className="ml-dd__film" aria-current={p.id === project?.id || undefined}>
                  <MenuItem
                    icon={<FileAudio size={20} />}
                    label={p.title}
                    hint={`${p.durationSec ? mmss(p.durationSec) : "no song"} · ${p.scenes} scenes${p.renders ? ` · ${p.renders} rendered` : ""}${p.status !== "ready" && p.status !== "new" ? ` · ${p.status}` : ""}`}
                    ariaLabel={`Open ${p.title}`}
                    onSelect={() => onOpen(p.id)}
                  />
                  <MenuItem
                    compact
                    danger
                    keepOpen
                    icon={<Trash2 size={18} />}
                    label="Remove"
                    ariaLabel={`Remove ${p.title}`}
                    // One tap, then Undo — never confirm(): the in-app
                    // browser answers every confirm() with Cancel.
                    onSelect={() => onRemove(p.id)}
                  />
                </div>
              ))}
          </AnimatedList>
        ) : null}
      </MenuSection>
    </>
  );
}
