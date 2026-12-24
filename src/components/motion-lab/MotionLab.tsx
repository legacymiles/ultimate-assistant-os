"use client";

// ---------------------------------------------------------------------------
// MOTION LAB — the film IS the page.
//
// The owner, 2026-12-23: "it is still a black basic boring app … minimal
// buttons, it should have dropdown components". The three dark panes and the
// eleven-card rail are gone. The film fills the screen behind everything —
// before a song, the demo world plays there — and the interface floats over it
// as glass:
//
//   * a top bar of four words: Song ▾ · World ▾ · Surprise me · More ▾
//     (a phone keeps Song, Surprise and More; World moves into More);
//   * the world's name over the film, top left;
//   * the player docked at the bottom — Play, Sound and the waveform, with
//     every other control one press away (More ▾ › All player controls);
//   * Direct it — the chat — as a panel that opens from a pill, bottom right.
//
// Nothing that worked was dropped: every rail card is a row in More ▾, the
// films pane is Song ▾, the world bar is World ▾. The glass and accents take
// their colour from the world on screen, so the interface and the film read as
// one object.
//
// The shell holds no knowledge of its own: `useMotionLab` owns the project and
// every action, so what is on screen and what is saved cannot disagree.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import {
  Clapperboard,
  FlaskConical,
  Gauge,
  Globe2,
  LayoutGrid,
  Library,
  MessageSquareText,
  Music2,
  Palette,
  SlidersHorizontal,
  Sparkles,
  SplitSquareHorizontal,
  Target,
  Upload,
  X,
} from "lucide-react";

import { BorderBeam } from "@/components/magicui/border-beam";
import { NumberTicker } from "@/components/magicui/number-ticker";
import { ShineBorder } from "@/components/magicui/shine-border";
import { useMotionLab } from "@/lib/motion-lab/useMotionLab";
import { lastOpened } from "@/lib/motion-lab/client";
import { sizeFor, type FilmPatch } from "@/lib/motion-lab/film";
import type { AnalyzeProgress } from "@/lib/motion-lab/analyze.client";
import type { RenderProgress } from "@/lib/motion-lab/encode";
import { resolveLook } from "@/lib/motion-lab/presets";
import { usedSet } from "@/lib/motion-lab/worlds/bank";
import { PALETTES, SIGNATURES, drawConcept, type CastKind, type Concept, type WorldKind } from "@/lib/motion-lab/worlds/grammar";

import { CompareSheet } from "./Compare";
import { Director } from "./Director";
import { SongMenu, songLabel } from "./ProjectPanel";
import { Stage, type StageHandle } from "./Stage";
import { BenchSheet, ExportSheet, LookSheet, QualitySheet } from "./Sheets";
import { IdeaBankSheet, WorldCaption, WorldMenu } from "./Worlds";
import { Dropdown, MenuItem, MenuSection } from "./ui/Dropdown";
import { Spotlight } from "./ui/Spotlight";
import { useNarrow } from "./ui/useNarrow";
import { WorldDemo } from "./ui/WorldDemo";
import "./motion-lab.css";

type Open = "look" | "export" | "quality" | "bench" | "compare" | "bank" | null;
type Menu = "song" | "world" | "more" | null;

const SONG_FILES = ".mp3,.wav,.m4a,.aac,.ogg,.oga,.flac,.webm,audio/*";

const QUALITIES = [
  { id: "low", name: "Light", hint: "480p — smooth on any laptop" },
  { id: "medium", name: "Normal", hint: "720p — the default" },
  { id: "high", name: "Full", hint: "1080p — sharpest, needs a strong GPU" },
] as const;

/** Space and the arrows belong to the control that has focus, not the stage. */
const keepKeys = (e: KeyboardEvent) => {
  if (e.key === " " || e.key.startsWith("Arrow")) e.stopPropagation();
};

/**
 * How far the frame can be scaled before the title card's widest line runs off
 * the screen: the card is drawn at the sizes player.ts uses (name at short/12,
 * song at short/36), measured with the same fonts, with a 6% margin.
 */
function titleFit(frame: { width: number; height: number }, name: string, song: string): number {
  if (typeof document === "undefined") return 1;
  const ctx = document.createElement("canvas").getContext("2d");
  if (!ctx) return 1;
  const short = Math.min(frame.width, frame.height);
  ctx.font = `600 ${Math.round(short / 12)}px "Iowan Old Style", "Palatino Linotype", Georgia, serif`;
  let widest = ctx.measureText(name).width;
  ctx.font = `400 ${Math.round(short / 36)}px ui-sans-serif, system-ui, "Segoe UI", sans-serif`;
  widest = Math.max(widest, ctx.measureText(song).width);
  ctx.font = `500 ${Math.round(short / 42)}px ui-sans-serif, system-ui, "Segoe UI", sans-serif`;
  widest = Math.max(widest, ctx.measureText("a  m u s i c   e x p e r i m e n t").width);
  return widest > 0 ? (frame.width * 0.94) / widest : 1;
}

/** The opening demo's worlds, brightest first; the first is the one a first visit sees. */
const DEMO_WORLDS = ["Keyboard Fall", "Rain on Clouds", "Marble Machine"];
const DEMO_KEY = "motion-lab:demo-world:v1";
function demoAt(n: number) {
  const list = DEMO_WORLDS.map((name) => SIGNATURES.find((s) => s.name === name)).filter((s) => s !== undefined);
  return list.length ? list[n % list.length] : SIGNATURES[0];
}

export default function MotionLab() {
  const lab = useMotionLab();
  const narrow = useNarrow();
  const [open, setOpen] = useState<Open>(null);
  const [menu, setMenu] = useState<Menu>(null);
  const [chat, setChat] = useState(false);
  const [dock, setDock] = useState(false);
  const [at, setAt] = useState(0);
  // The world the opening screen plays before a song: the bright, busy
  // signatures (a night street reads as "black" behind the card), opening on
  // Keyboard Fall and taking the next one on each visit.
  const [demoWorld, setDemoWorld] = useState<Concept>(() => ({ ...demoAt(0), seed: 7 }));
  useEffect(() => {
    try {
      const n = Number(localStorage.getItem(DEMO_KEY) ?? "0") || 0;
      localStorage.setItem(DEMO_KEY, String(n + 1));
      if (n) setDemoWorld({ ...demoAt(n), seed: 7 });
    } catch {
      // Private mode: Keyboard Fall every time is fine.
    }
  }, []);
  // While the last film reopens, the demo would build a second world on the
  // same main thread and freeze the bar. Wait for it (3 s at most).
  const [reopening, setReopening] = useState(true);
  useEffect(() => {
    if (!lastOpened() || lab.film) {
      setReopening(false);
      return;
    }
    const t = window.setTimeout(() => setReopening(false), 3000);
    return () => window.clearTimeout(t);
  }, [lab.film]);
  // The window's shape, for the cover scale below.
  const [win, setWin] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const read = () => setWin({ w: window.innerWidth, h: window.innerHeight });
    read();
    window.addEventListener("resize", read);
    return () => window.removeEventListener("resize", read);
  }, []);
  const stage = useRef<StageHandle | null>(null);
  // One file picker for "New song" and drops anywhere on the page.
  const songPicker = useRef<HTMLInputElement>(null);
  const [dropping, setDropping] = useState(false);
  const takeSong = (list: FileList | null | undefined) => {
    const f = list?.[0];
    if (f) void lab.startSong(f);
  };
  const pickSong = () => songPicker.current?.click();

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

  /** A place or a cast picked from World ▾: drawn through the same grammar, never a repeat. */
  const pickWorld = useCallback(
    (want: { world?: WorldKind; cast?: CastKind }) => {
      const a = lab.analysis ?? { name: "next song", bpm: 110, energyCurve: [0.5], genre: "edm" as const };
      const current = lab.film?.world?.concept ?? lab.pendingWorld;
      const concept = drawConcept(a, {
        // A new cast keeps the place on screen; a new place takes any cast that suits it.
        want: want.cast ? { cast: want.cast, ...(current ? { world: current.world } : {}) } : want,
        used: usedSet({ version: 1, entries: lab.bank }),
        seed: Math.floor(Math.random() * 2 ** 31),
      });
      lab.applyWorld(concept);
    },
    [lab],
  );

  const ready = Boolean(film && analysis);
  // Two different progress shapes share one slot: the decoder reports a
  // fraction, the encoder reports frames. `total` is what tells them apart.
  const renderProgress = progress && "total" in progress ? (progress as RenderProgress) : null;
  const analyzeProgress = progress && !("total" in progress) ? (progress as AnalyzeProgress) : null;

  const world: Concept | null = film?.world?.concept ?? null;
  const shown = world ?? lab.pendingWorld;
  const pal = shown ? PALETTES[shown.palette] : null;
  // The glass takes its colour from the world on screen; the brand's cyan →
  // violet until there is one.
  const tint = (pal ? { "--ml-t1": pal.voices[0], "--ml-t2": pal.accent, "--ml-t3": pal.voices[1] } : {}) as CSSProperties;
  const hit = accuracy ? Math.round(accuracy.withinFrame * 100) : 0;

  // The film shows whole inside the window (contain), scaled up by `k` so it
  // covers it. A world film opens on a title card drawn INTO the frame
  // (0.25–3.6 s). On a tall phone a full cover would crop that title, so for
  // those seconds the scale is the largest that still fits the title across
  // the screen; then the camera "pushes in" to full bleed as the film starts.
  const frame = film ? sizeFor(film, 720) : { width: 16, height: 9 };
  const ratio = win.h ? win.w / win.h / (frame.width / frame.height) : 1;
  const k = Math.max(ratio, 1 / ratio);
  const fit = useMemo(
    () => (film?.world ? titleFit(frame, world?.name ?? "", film.title) : Infinity),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- measured once per film shape and title
    [frame.width, frame.height, world?.name, film?.title, Boolean(film?.world)],
  );
  const kTitle = Math.max(1, Math.min(k, fit));
  // The same window the player draws the card in (player.ts compositeWorld).
  const titleOn = Boolean(film?.world) && at > 0.2 && at < 3.7;

  // Esc closes the chat when nothing above it is open.
  useEffect(() => {
    if (!chat) return;
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape" && open === null && menu === null) setChat(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [chat, open, menu]);

  // Another control taking the screen closes the chat on a phone.
  useEffect(() => {
    if (narrow && (menu || open)) setChat(false);
  }, [narrow, menu, open]);

  const menuChange = (which: Exclude<Menu, null>) => (o: boolean) => setMenu((m) => (o ? which : m === which ? null : m));

  return (
    <main
      className="ml"
      style={{ ...tint, "--ml-k": k.toFixed(4), "--ml-k-title": kTitle.toFixed(4) } as CSSProperties}
      data-film={film ? "on" : "off"}
      data-title={titleOn || undefined}
      data-dock={dock ? "full" : "mini"}
      data-chat={chat || undefined}
      data-dropping={dropping || undefined}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        setDropping(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target || !e.relatedTarget) setDropping(false);
      }}
      onDrop={(e) => {
        if (!e.dataTransfer.files.length) return;
        e.preventDefault();
        setDropping(false);
        takeSong(e.dataTransfer.files);
      }}
    >
      {/* First tab stop. */}
      <a className="ml-skip" href="#ml-film">
        Skip to the film
      </a>
      {/* Colour under the film, for the instant before WebGL paints and for a browser with none. */}
      <div className="ml__field" aria-hidden />

      {/* --- the film, full screen, behind everything --- */}
      <section className="ml-film ml-pane--stage" id="ml-film" aria-label="The film" tabIndex={-1}>
        {/* Before a song: a real world film. A look picked first shows the look
            demo instead, so that pick still changes the picture. */}
        {film || lab.pendingStyle ? (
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
        ) : reopening ? null : (
          <WorldDemo concept={lab.pendingWorld ?? demoWorld} />
        )}
      </section>

      {/* --- the top bar: four words --- */}
      <header className="ml-top" onKeyDown={keepKeys}>
        <nav className="ml-bar" data-rail="motion-lab" aria-label="Motion Lab">
          <h1 className="ml-bar__mark">
            Motion <b>Lab</b>
          </h1>

          <Dropdown
            label={
              <>
                <span className="ml-wide">{songLabel(project)}</span>
                <span className="ml-narrow">Song</span>
              </>
            }
            ariaLabel={project?.track ? `Song: ${project.title}` : "Song"}
            icon={<Music2 size={19} />}
            title="Song"
            width={430}
            open={menu === "song"}
            onOpenChange={menuChange("song")}
            triggerClassName="ml-bar__btn"
          >
            <SongMenu
              projects={projects}
              project={project}
              listNote={listNote}
              busy={busy !== null}
              onNew={pickSong}
              onOpen={lab.open}
              onRemove={lab.removeSoon}
              removing={lab.removing}
              onUndoRemove={lab.undoRemove}
              onJumpTo={jump}
              onUseStyle={useStyle}
              onRename={lab.rename}
            />
          </Dropdown>

          <Dropdown
            label="World"
            icon={<Globe2 size={19} />}
            title="World"
            kind="dialog"
            width={460}
            open={menu === "world"}
            onOpenChange={menuChange("world")}
            triggerClassName="ml-bar__btn ml-bar__btn--world"
            triggerHidden={narrow}
          >
            <WorldMenu
              concept={world}
              pending={lab.pendingWorld}
              bankSize={lab.bank.length}
              onSurprise={lab.surprise}
              onType={lab.typeWorld}
              onOpenBank={() => setOpen("bank")}
              onPickWorld={(w) => pickWorld({ world: w })}
              onPickCast={(c) => pickWorld({ cast: c })}
            />
          </Dropdown>

          <button
            type="button"
            className="ml-bar__go"
            data-primary
            onClick={lab.surprise}
            disabled={busy !== null}
            title="A world this song has never had"
          >
            <BorderBeam size={64} duration={5} borderWidth={1.5} colorFrom="#ffffff" colorTo="var(--ml-t2, #a78bfa)" dataComponent="@magicui/border-beam" />
            <Sparkles size={19} aria-hidden />
            <span>
              Surprise<span className="ml-wide"> me</span>
            </span>
          </button>

          <Dropdown
            label="More"
            icon={<LayoutGrid size={19} />}
            title="Everything else"
            align="end"
            width={420}
            open={menu === "more"}
            onOpenChange={menuChange("more")}
            triggerClassName="ml-bar__btn"
          >
            {narrow ? (
              <MenuItem icon={<Globe2 size={20} />} label="World" hint={shown ? shown.name : "pick the place and what falls"} onSelect={() => setMenu("world")} />
            ) : null}
            <MenuItem
              icon={<Palette size={20} />}
              label="The look"
              hint={film ? "ten looks, blended — colours, materials, shapes" : lab.pendingStyle ? `${resolveLook(lab.pendingStyle).label} — for your next song` : "pick it now — the first cut wears it"}
              onSelect={() => setOpen("look")}
            />
            <MenuItem icon={<Library size={20} />} label="Idea Bank" hint={`${lab.bank.length} ${lab.bank.length === 1 ? "world" : "worlds"} made — use one again`} onSelect={() => setOpen("bank")} />
            <MenuItem
              icon={<Target size={20} />}
              label="In sync?"
              hint={
                ready ? (
                  <span data-component="@magicui/number-ticker">
                    <NumberTicker value={hit} />% of landings on the note — see the proof
                  </span>
                ) : (
                  "add a song first — then it measures every landing"
                )
              }
              disabled={!ready}
              onSelect={() => setOpen("quality")}
            />
            <MenuItem
              icon={<SplitSquareHorizontal size={20} />}
              label="Before / after"
              hint={previous ? "the film before your last change, side by side" : "ready after your first change"}
              disabled={!previous}
              onSelect={() => setOpen("compare")}
            />
            <MenuItem
              icon={<Clapperboard size={20} />}
              label="Export"
              hint={ready ? "MP4 up to 4K with your song, or render on your PC" : "add a song first"}
              disabled={!ready}
              onSelect={() => setOpen("export")}
            />
            {film ? (
              <MenuItem
                icon={<SlidersHorizontal size={20} />}
                label={dock ? "Fewer player controls" : "All player controls"}
                hint={dock ? "back to Play and the waveform" : "restart, speed, full screen, safe area, every lane"}
                onSelect={() => setDock((d) => !d)}
              />
            ) : null}
            {ready && narrow ? (
              <MenuItem icon={<MessageSquareText size={20} />} label="Direct it" hint="say what to change — only that changes" onSelect={() => setChat(true)} />
            ) : null}
            <MenuItem icon={<FlaskConical size={20} />} label="Genre bench" hint="eight test songs, built and measured" onSelect={() => setOpen("bench")} />
            <MenuSection title="Preview quality">
              {QUALITIES.map((q) => (
                <MenuItem
                  key={q.id}
                  compact
                  icon={<Gauge size={18} />}
                  label={q.name}
                  hint={q.hint}
                  checked={(project?.quality ?? "medium") === q.id}
                  keepOpen
                  onSelect={() => lab.setQuality(q.id)}
                />
              ))}
            </MenuSection>
          </Dropdown>
        </nav>
      </header>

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

      {/* --- the world's name, over the film --- */}
      {film || shown ? <WorldCaption concept={world} pending={lab.pendingWorld} /> : null}

      {/* --- what is happening, in words --- */}
      <div className="ml-toasts" onKeyDown={keepKeys}>
        {/* Once the reading is done the film is on screen; the song's quiet
            upload to the other devices that follows is not something to wait
            on (a failure still arrives as a note). */}
        {busy === "analyzing" && analyzeProgress && analyzeProgress.done < 1 ? (
          <div className="ml-toast" role="status">
            <span className="ml-toast__bar" style={{ "--ml-p": `${Math.round(analyzeProgress.done * 100)}%` } as CSSProperties} aria-hidden />
            <span>
              Listening to the song — {analyzeProgress.stage} ({Math.round(analyzeProgress.done * 100)}%)
            </span>
            <button type="button" className="ml-btn ml-btn--ghost" onClick={lab.cancel}>
              Stop
            </button>
          </div>
        ) : null}
        {lab.removing ? (
          <div className="ml-toast" role="status">
            <span>Removed “{lab.removing.title}”.</span>
            <button type="button" className="ml-btn" onClick={lab.undoRemove}>
              Undo
            </button>
          </div>
        ) : null}
        {note ? (
          <div className="ml-toast" role="status">
            <span>{note}</span>
            <button type="button" className="ml-btn ml-btn--ghost" onClick={() => lab.setNote("")}>
              Hide
            </button>
          </div>
        ) : null}
      </div>

      {/* --- no song yet: one card over the playing demo world --- */}
      {/* Not while the last film reopens (up to 3 s): "Drop a song in" over a
          film that is about to appear is the wrong thing to say. */}
      {!film && !reopening && busy !== "analyzing" ? (
        <div className="ml-hero-wrap" onKeyDown={keepKeys}>
          <Spotlight className="ml-hero" color={pal ? `${pal.voices[0]}55` : undefined}>
            <p className="ml-hero__kicker">
              {lab.pendingStyle
                ? `Playing now · ${resolveLook(lab.pendingStyle).label}`
                : `Playing now · ${(lab.pendingWorld ?? demoWorld).name}`}
            </p>
            <h2 className="ml-hero__title">Drop a song in.</h2>
            <p className="ml-hero__line">
              Every kick, snare and note lands on something, in a 3D world built new for your song.
            </p>
            <div className="ml-hero__acts">
              <button type="button" className="ml-hero__new" onClick={pickSong} disabled={busy !== null}>
                <ShineBorder borderWidth={2} duration={9} shineColor={["#ffffff", pal?.voices[0] ?? "#6ee7ff", pal?.accent ?? "#a78bfa"]} dataComponent="@magicui/shine-border" />
                <Upload size={22} aria-hidden />
                New song
              </button>
              <button type="button" className="ml-btn ml-btn--big ml-hero__surprise" onClick={lab.surprise}>
                <Sparkles size={19} aria-hidden /> Surprise me
              </button>
              <button type="button" className="ml-btn ml-btn--big" onClick={() => setOpen("look")}>
                <Palette size={19} aria-hidden /> {lab.pendingStyle ? "Change the look" : "Pick a look first"}
              </button>
            </div>
            <p className="ml-hero__drop">or drop a file anywhere on this page · MP3, WAV, M4A, OGG, FLAC</p>
          </Spotlight>
        </div>
      ) : null}

      {/* --- bottom right: the director --- */}
      {ready && !chat ? (
        <div className="ml-corner" onKeyDown={keepKeys}>
          <button type="button" className="ml-pill" aria-expanded={chat} aria-controls="ml-direct" onClick={() => setChat(true)}>
            <MessageSquareText size={18} aria-hidden /> {busy === "directing" ? "Working…" : "Direct it"}
          </button>
        </div>
      ) : null}

      {chat && narrow ? <div className="ml-direct__scrim" aria-hidden onClick={() => setChat(false)} /> : null}
      <div className="ml-direct" id="ml-direct" hidden={!chat} onKeyDown={keepKeys}>
        <button type="button" className="ml-direct__close" onClick={() => setChat(false)} aria-label="Close Direct it">
          <X size={18} aria-hidden /> Close
        </button>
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

      {dropping ? (
        <div className="ml-dropzone" aria-hidden>
          <Upload size={40} />
          <strong>Let go — it becomes a new film</strong>
          <span>your other films stay in Song ▾</span>
        </div>
      ) : null}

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
