"use client";

// ---------------------------------------------------------------------------
// Music Creator — the studio shell.
//
// The shell owns the chrome and nothing else: the header, the home grid, the
// project list, the Voice Library, and the frame a tool is mounted into. It
// knows which tools exist only through the registry in lib/music-creator/tools,
// so adding a music app to this studio never means editing this file beyond one
// lazy import.
// ---------------------------------------------------------------------------

import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { takeHandoff } from "@/lib/soundprint/handoff";
import { Icon } from "../icons";
import { AREAS, TOOLS, type ToolDef, type ToolProps, toolById } from "@/lib/music-creator/tools";
import { FinishedSongs, finishedSongs } from "./Library";
import { PersonaLibrary } from "./PersonaLibrary";
import { Projects } from "./Projects";
import { VoiceLibrary } from "./VoiceLibrary";
import { RunBar, TakePlayer, missingFor } from "./parts";
import { StudioProvider, useOpenProject, useStudio } from "./studio";
import "./music-creator.css";

// Each tool is its own bundle: the studio home should not carry the weight of
// every instrument in it, and a broken tool cannot take the shell down with it.
const LOADERS: Record<string, React.ComponentType<ToolProps>> = {
  "song-creator": dynamic(() => import("./tools/SongCreator").then((m) => m.SongCreator), { ssr: false }),
  "hook-creator": dynamic(() => import("./tools/HookCreator").then((m) => m.HookCreator), { ssr: false }),
  // Mashup, Remix and Sample are made on the owner's own PC (tools/music-local),
  // since the cloud music pod they used was deleted. The old catalogue-search
  // tools stay in ./tools for their parts, but these are what open.
  mashup: dynamic(() => import("../music-local/MashupPc").then((m) => m.MashupPc), { ssr: false }),
  "remix-stems": dynamic(() => import("../music-local/RemixPc").then((m) => m.RemixPc), { ssr: false }),
  sample: dynamic(() => import("../music-local/SamplePc").then((m) => m.SamplePc), { ssr: false }),
  "artist-voice": dynamic(() => import("./tools/ArtistVoice").then((m) => m.ArtistVoice), { ssr: false }),
};

export function MusicCreator({ embedded = false }: { embedded?: boolean } = {}) {
  return (
    <StudioProvider>
      <Shell embedded={embedded} />
    </StudioProvider>
  );
}

function Shell({ embedded }: { embedded: boolean }) {
  const { view, openTool } = useStudio();

  // Arriving from Classify › Soundprint › "Use in Create Music": open Song
  // Creator with that Soundprint (and saved version) already picked.
  useEffect(() => {
    const pick = takeHandoff();
    // `updated` past `created`: a project that arrives with a Soundprint picked has been
    // touched, so the studio's untouched-project cleanup must not sweep it away.
    if (pick)
      openTool("song-creator", {
        title: pick.name,
        data: { soundprints: [pick], useProducer: true },
        updated: Date.now() + 1000,
      });
  }, [openTool]);
  // The persona stage is a full-width room, not a form in the studio's
  // 1180px column. Everything else keeps the column it was designed for.
  const wide = view.kind === "personas" || (view.kind === "tool" && view.toolId === "artist-voice");
  return (
    <div className={`mc ${wide ? "mc-wide" : ""}`}>
      <Header embedded={embedded} />
      <main className={`mc-main ${wide ? "is-wide" : ""}`}>
        {view.kind === "home" && <Home />}
        {view.kind === "projects" && <Projects />}
        {view.kind === "voices" && <VoiceLibrary />}
        {view.kind === "personas" && <PersonaLibrary />}
        {view.kind === "tool" && <ToolFrame />}
      </main>
    </div>
  );
}

/**
 * Tools that run in the Golden Room on the owner's PC. Each draws its own
 * headline, subhead and PC pill, so the studio shell shows neither the blurb
 * nor a second status pill above it (a blind review counted three stacked
 * bars and the same sentence twice).
 */
const ROOM_TOOLS = new Set(["mashup", "remix-stems", "sample"]);

function Header({ embedded }: { embedded: boolean }) {
  const { view, go, server, checkingServer, refreshServer, projects, voices, personas, pcUp } = useStudio();
  const tool = view.kind === "tool" ? toolById(view.toolId) : null;

  // The music studio on the owner's PC (tools/music-local) makes songs for
  // free; when it answers, that is the engine, whatever the cloud pod says.
  const status = pcUp
    ? { cls: "is-on", text: "your PC · free" }
    : checkingServer
    ? { cls: "is-wait", text: "checking GPU" }
    : server?.reachable
      ? { cls: "is-on", text: server.health?.gpu?.name ? server.health.gpu.name.replace(/NVIDIA GeForce /, "") : "GPU ready" }
      : server?.pod?.managed && !server.pod.error
        ? server.pod.status === "EXITED"
          ? { cls: "is-idle", text: "GPU asleep · wakes on render" }
          : { cls: "is-wait", text: "GPU starting" }
        : { cls: "is-off", text: "PC studio off" };

  return (
    <header className="mc-head">
      <div className="mc-head-l">
        {view.kind === "home" ? (
          // Embedded, the way back out is the shell's own bar; a second link to
          // the hub here would be two answers to one question.
          embedded ? null : (
            <Link href="/" data-back className="mc-back" aria-label="Back">
              <Icon.ArrowLeft width={14} height={14} />
            </Link>
          )
        ) : (
          <button type="button" className="mc-back" onClick={() => go({ kind: "home" })} aria-label="Back to the studio">
            <Icon.ArrowLeft width={14} height={14} />
          </button>
        )}
        <div className="mc-brand-w">
          {!embedded && (
            <div className="mc-brand">
              MUSIC <span>CREATOR</span>
            </div>
          )}
          <div className="mc-tag">{tool ? tool.tagline : "a studio of music tools"}</div>
        </div>
      </div>

      <nav className="mc-nav">
        <button type="button" className={`mc-navb ${view.kind === "home" ? "is-on" : ""}`} onClick={() => go({ kind: "home" })}>
          Studio
        </button>
        <button type="button" className={`mc-navb ${view.kind === "projects" ? "is-on" : ""}`} onClick={() => go({ kind: "projects" })}>
          Projects <i>{projects.length}</i>
        </button>
        <button type="button" className={`mc-navb ${view.kind === "personas" ? "is-on" : ""}`} onClick={() => go({ kind: "personas" })}>
          Artists <i>{personas.length}</i>
        </button>
        <button type="button" className={`mc-navb ${view.kind === "voices" ? "is-on" : ""}`} onClick={() => go({ kind: "voices" })}>
          Voices <i>{voices.length}</i>
        </button>
      </nav>

      {!(tool && ROOM_TOOLS.has(tool.id)) && (
        <button type="button" className={`mc-status ${status.cls}`} onClick={refreshServer} title={server?.reason ?? "Check the GPU server again"}>
          <span className="mc-dot" />
          {status.text}
        </button>
      )}
    </header>
  );
}

function Home() {
  const { openTool, server, projects, openProject, pcUp } = useStudio();
  // Only projects that actually produced a song.
  const recent = useMemo(
    () => projects.filter((p) => finishedSongs([p]).length > 0).sort((a, b) => b.updated - a.updated).slice(0, 4),
    [projects],
  );

  return (
    <div className="mc-home">
      <section className="mc-hero">
        <h1>
          Everything that makes a record,
          <br />
          <em>one tool at a time.</em>
        </h1>
        <p>
          Write it, plan the melody as a score you can read, render it as a real 48 kHz song with YuE2, and put a voice
          you saved on top of it. Each tool below is its own instrument — the studio is what they share.
        </p>
      </section>

      {AREAS.map((area) => {
        const tools = TOOLS.filter((t) => t.area === area.id);
        if (!tools.length) return null;
        return (
          <section key={area.id} className="mc-area">
            <div className="mc-area-h">
              <h2>{area.title}</h2>
              <p>{area.note}</p>
            </div>
            <div className="mc-grid">
              {tools.map((tool) => (
                <Tile key={tool.id} tool={tool} onOpen={() => openTool(tool.id)} offline={missingFor(tool, server, pcUp).length > 0} />
              ))}
            </div>
          </section>
        );
      })}

      <FinishedSongs />

      {recent.length > 0 && (
        <section className="mc-area">
          <div className="mc-area-h">
            <h2>Pick up where you left off</h2>
            <p>Projects save themselves as you work.</p>
          </div>
          <div className="mc-recent">
            {recent.map((p) => (
              <button key={p.id} type="button" className="mc-recent-c" onClick={() => openProject(p)}>
                <strong>{p.title || "Untitled"}</strong>
                <span>{toolById(p.toolId)?.title ?? p.toolId}</span>
                <time>{new Date(p.updated).toLocaleDateString()}</time>
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

/**
 * One tool on the studio home.
 *
 * Tools that have a preview clip show it in place of the gradient glyph, and
 * only once the pointer is on the card: the poster is an ordinary <img>, so the
 * grid paints instantly, and the <video> is created on hover with preload
 * "none". Mounting a video per tile up front is what makes a wall of these
 * crawl on a phone. Reduced motion keeps the poster and never starts the clip.
 */
function Tile({ tool, onOpen, offline }: { tool: ToolDef; onOpen: () => void; offline: boolean }) {
  const Glyph = Icon[tool.icon];
  const [hot, setHot] = useState(false);
  const stillOnly =
    typeof window !== "undefined" && typeof window.matchMedia === "function"
      ? window.matchMedia("(prefers-reduced-motion: reduce)").matches
      : false;

  return (
    <button
      type="button"
      className="mc-tile"
      onClick={onOpen}
      onPointerEnter={() => setHot(true)}
      onPointerLeave={() => setHot(false)}
      onFocus={() => setHot(true)}
      onBlur={() => setHot(false)}
      style={{ ["--a" as string]: `${tool.hue[0]}`, ["--b" as string]: `${tool.hue[1]}` }}
    >
      <span className={`mc-tile-art ${tool.previewIcon ? "is-clip" : ""}`} aria-hidden>
        {tool.previewIcon ? (
          <>
            <img src={tool.previewIcon.poster} alt="" />
            {hot && !stillOnly && (
              <video src={tool.previewIcon.src} poster={tool.previewIcon.poster} muted loop playsInline autoPlay preload="none" />
            )}
          </>
        ) : (
          <Glyph width={24} height={24} />
        )}
      </span>
      <strong>{tool.title}</strong>
      <span className="mc-tile-tag">{tool.tagline}</span>
      <span className="mc-tile-blurb">{tool.blurb}</span>
      {offline && <span className="mc-tile-off">needs the GPU server to render</span>}
    </button>
  );
}

function ToolFrame() {
  const { view, updateProject, patchProject, openTool, running, personas } = useStudio();
  const project = useOpenProject();
  const tool = view.kind === "tool" ? toolById(view.toolId) : null;
  // The newest finished song on this project, for the "it's done" banner.
  const done = project && !(running?.projectId === project.id) ? finishedSongs([project])[0]?.render : undefined;
  const latestFailed = project?.renders[0]?.error;

  if (!project || !tool) {
    return <p className="mc-empty">That project is no longer here.</p>;
  }

  const Tool = LOADERS[tool.id];
  if (!Tool) {
    return <p className="mc-empty">{tool.title} is registered but not built yet.</p>;
  }

  return (
    <div className="mc-tool">
      <div className="mc-tool-h">
        <div className="mc-tool-h-row">
          <input
            className="mc-title"
            value={project.title}
            onChange={(e) => updateProject(project.id, { title: e.target.value })}
            placeholder="Untitled"
            aria-label="Project title"
          />
          {project.renders.length > 0 && (
            <button
              type="button"
              className="mc-btn mc-btn-s"
              onClick={() =>
                openTool(
                  tool.id,
                  // A new song in the persona studio keeps the artist. Without
                  // this, "New song" dropped the persona and reopened the
                  // search stage, which is not what a songwriter means.
                  tool.id === "artist-voice"
                    ? {
                        personaId: project.personaId,
                        voiceId: project.voiceId,
                        title: `${personas.find((p) => p.id === project.personaId)?.artist ?? project.title.replace(/ session.*$/, "")} session`,
                      }
                    : undefined,
                )
              }
            >
              <Icon.Plus width={12} height={12} /> New song
            </button>
          )}
        </div>
        {!ROOM_TOOLS.has(tool.id) && <p className="mc-tool-blurb">{tool.blurb}</p>}
      </div>
      <RunBar />
      {done && !latestFailed && (
        <div className="mc-done">
          <p>
            <strong>Your song is ready</strong> — it&apos;s saved in Finished songs below and in your account, so you
            can play it again any time without re-rendering.
          </p>
          <TakePlayer render={done} />
          <button type="button" className="mc-btn mc-btn-go" onClick={() => openTool(tool.id)}>
            <Icon.Plus width={13} height={13} /> Create another song
          </button>
        </div>
      )}
      <Tool
        // One mount per project: a tool's local state belongs to the song it
        // was opened for, and "New song" must not inherit the last one's
        // composer or plan.
        key={project.id}
        project={project}
        update={(patch) => updateProject(project.id, patch)}
        // Merged against the live project, not this render's copy: a tool can
        // write into `data` after a job that ran for minutes, and the fields
        // the user edited meanwhile must survive it.
        setData={(patch) => patchProject(project.id, (p) => ({ data: { ...(p.data ?? {}), ...patch } }))}
        patch={(fn) => patchProject(project.id, fn)}
      />
      <FinishedSongs toolId={tool.id} />
    </div>
  );
}
