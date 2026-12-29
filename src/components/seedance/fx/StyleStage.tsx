"use client";

// ---------------------------------------------------------------------------
// Pick a VFX editing style. One big screen plays the style you point at, made
// by that style's own recipe on real footage; its posters sit under it by kind
// of music. My styles are the person's own. The music video directors keep
// their own wall, unchanged, behind the last tab.
// ---------------------------------------------------------------------------

import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { reportCaught } from "@/lib/site-errors/client";
import { styleMedia, type MyStyle } from "@/lib/seedance/create/myStyles.client";
import { fitFor, previewPoster, previewVideo, rankForSong, type SongFeel } from "@/lib/seedance/create/styleWall";
import { cutImage } from "@/lib/seedance/create/styles";
import type { DirectorPreset } from "@/lib/seedance/presets/types";
import { GROUP_NAME, type StyleGroup } from "@/lib/seedance/vfx/styles";
import { StyleWall } from "../create/StyleWall";
import { MyStyles, type OwnFootage } from "./MyStyles";
import { StyleDetail } from "./StyleDetail";
import type { StyleLibrary } from "./useStyles";
import "../create/create.css";
import "../create/wall.css";
import "./fx.css";

type Tab = "best" | "mine" | Exclude<StyleGroup, "mine"> | "directors";
const GROUPS: Exclude<StyleGroup, "mine">[] = ["hardcore", "trap", "drill", "rnb", "compositing"];

/** The card's picture: its promo poster, else the still from its own preview, else a painted field. Never a broken image. */
function Poster({ p, mine }: { p: DirectorPreset; mine?: MyStyle }) {
  const [step, setStep] = useState(0);
  const from = [mine ? styleMedia(mine, "art") ?? styleMedia(mine, "poster") : cutImage(p.id), mine ? null : previewPoster(p.id)].filter((x): x is string => !!x);
  if (step >= from.length) return <span className="fxs-noart" style={{ background: `linear-gradient(160deg, ${p.visual.palette[1] ?? "#2b2550"}, ${p.visual.palette[0] ?? "#0d0b14"})` }} />;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={from[step]} alt="" loading="lazy" onError={() => setStep((s) => s + 1)} />;
}

/** The big screen. It says whether what plays was rendered by the style or is still only its poster. */
function Screen({ p, mine, children }: { p: DirectorPreset; mine?: MyStyle; children: ReactNode }) {
  const still = useReducedMotion();
  const clip = mine ? styleMedia(mine, "preview") : previewVideo(p.id);
  const [state, setState] = useState<"wait" | "on" | "none">(clip ? "wait" : "none");
  const [sound, setSound] = useState(false);
  const [play, setPlay] = useState(!still);
  const v = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const el = v.current;
    if (!el) return;
    if (play) void el.play().catch(() => setPlay(false)); // autoplay refused: the button below starts it
    else el.pause();
  }, [play, state]);
  const uses = (p.vfxStyle?.signature ?? []).slice(0, 4);
  return (
    <div className="fxs-screen" data-standout="the big screen plays each style's own render">
      <div className="fxs-glow" aria-hidden="true" style={{ background: p.visual.palette[1] ?? "#c8863c" }} />
      <div className="fxs-frame">
        <span className="fxs-still"><Poster p={p} mine={mine} /></span>
        {clip && state !== "none" && (
          <video ref={v} src={clip} className={state === "on" ? "is-on" : ""} muted={!sound} loop playsInline preload="auto" onPlaying={() => setState("on")} onLoadedData={() => setState("on")}
            onError={() => { setState("none"); reportCaught(new Error(`no preview clip for ${p.id}`), "seedance-studio/style-stage/preview"); }} />
        )}
        <div className="fxs-shade" />
        <ul className="fxs-uses" aria-label="Effects it is known for">{uses.map((u, i) => <motion.li key={u} initial={still ? false : { opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.15 + i * 0.09, duration: 0.5, ease: [0.22, 1, 0.36, 1] }}>{u}</motion.li>)}</ul>
        <div className="fxs-words">{children}</div>
        <div className="fxs-ctl">
          {state === "none" ? <span>Poster only: no preview rendered yet</span> : (
            <>
              <button type="button" onClick={() => setPlay((x) => !x)}>{play ? "Pause" : "Play"}</button>
              {/* The built-in previews are silent; one made on this PC plays the song it was cut to. */}
              {mine && <button type="button" aria-pressed={sound} onClick={() => setSound((x) => !x)}>{sound ? "Sound on" : "Sound off"}</button>}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

interface Props {
  library: StyleLibrary;
  song: (SongFeel & { name: string }) | null;
  selectedId: string;
  /** The style to open on, when a poster was pressed on step 1. */
  startAt?: string;
  photos?: string[];
  /** Their clips and song, so a style of their own is previewed on them. */
  own?: () => Promise<OwnFootage | null>;
  onUse: (p: DirectorPreset) => void;
  onBack?: () => void;
  backLabel?: string;
}

export function StyleStage({ library, song, selectedId, startAt = "", photos = [], own, onUse, onBack, backLabel = "← Back to the audio" }: Props) {
  const { presets, mine } = library;
  const styles = useMemo(() => presets.filter((p) => p.vfxStyle && p.vfxStyle.group !== "mine"), [presets]);
  const directors = useMemo(() => presets.filter((p) => !p.vfxStyle), [presets]);
  const chosen = presets.find((p) => p.id === selectedId);
  const [tab, setTab] = useState<Tab>(startAt ? "best" : chosen?.vfxStyle?.group === "mine" ? "mine" : chosen && !chosen.vfxStyle ? "directors" : "best");
  const [focus, setFocus] = useState<string>(startAt || (chosen?.vfxStyle ? chosen.id : ""));
  const [open, setOpen] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const top = useRef<HTMLDivElement>(null);
  const wait = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(wait.current), []);

  const list = useMemo(() => {
    const all = tab === "best" || query.trim() ? rankForSong(styles, song) : styles.filter((p) => p.vfxStyle!.group === tab);
    const q = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return q.length ? all.filter((p) => q.every((w) => [p.name, p.tagline, p.vfxStyle!.sees, ...p.vfxStyle!.signature, ...p.genres, ...p.moods].join(" ").toLowerCase().includes(w))) : all;
  }, [styles, tab, song, query]);
  const lit = styles.find((p) => p.id === focus && (tab === "best" || list.includes(p))) ?? list[0] ?? styles[0];
  const opened = presets.find((p) => p.id === open) ?? null;
  const mineOf = (p: DirectorPreset) => mine.find((m) => m.record.id === p.id);

  const tabs: { id: Tab; name: string }[] = [
    { id: "best", name: song ? "Best for my audio" : `All ${styles.length}` },
    { id: "mine", name: mine.length ? `My styles · ${mine.length}` : "Make my own" },
    ...GROUPS.map((id) => ({ id, name: GROUP_NAME[id] })),
    { id: "directors", name: `Music video directors · ${directors.length}` },
  ];

  return (
    <section className="fxs" aria-label="VFX editing styles">
      <div ref={top} className="fxs-anchor" />
      {tab !== "directors" && tab !== "mine" && lit && (
        <Screen key={lit.id} p={lit}>
          <h1>{lit.name}</h1>
          <p>{lit.vfxStyle!.sees}</p>
          <div className="fxs-acts">
            <button type="button" className="fxs-go" onClick={() => onUse(lit)}>{lit.id === selectedId ? "Keep this style" : "Use this style"}</button>
            <button type="button" className="fxs-ghost" onClick={() => setOpen(lit.id)}>How it&apos;s made</button>
          </div>
        </Screen>
      )}

      <div className="fxs-bar">
        <div className="fxs-tabs" role="tablist" aria-label="Kinds of style" data-component="@motion-primitives/animated-background">
          {tabs.map((t) => (
            <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} onClick={() => { setTab(t.id); setQuery(""); }}>
              {tab === t.id && <motion.i layoutId="fxs-thumb" transition={{ type: "spring", stiffness: 420, damping: 36 }} />}
              <span>{t.name}</span>
            </button>
          ))}
        </div>
        {tab !== "directors" && tab !== "mine" && (
          <label className="fxs-find"><span className="mvc-sr">Search styles</span><input type="search" value={query} placeholder="Search: smoke, chrome, slow…" onChange={(e) => setQuery(e.target.value)} /></label>
        )}
      </div>

      {tab === "mine" ? (
        <MyStyles library={library} selectedId={selectedId} own={own} onUse={onUse} onOpen={setOpen} />
      ) : tab === "directors" ? (
        <StyleWall presets={directors} song={song} selectedId={selectedId} photos={photos} onUse={onUse} onBack={() => setTab("best")} backLabel="← VFX editing styles" />
      ) : list.length ? (
        <ul className="fxs-rail" data-component="21st.dev/expanding-poster-rail">
          <AnimatePresence initial={false} mode="popLayout">
            {list.map((p) => {
              const fit = song && tab === "best" ? fitFor(p, song) : null;
              return (
                <motion.li key={p.id} layout initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }} className={p.id === lit?.id ? "is-lit" : ""}>
                  <button
                    type="button"
                    aria-pressed={p.id === lit?.id}
                    aria-label={`${p.name}: ${p.tagline}`}
                    onPointerEnter={(e) => {
                      if (e.pointerType !== "mouse") return;
                      window.clearTimeout(wait.current);
                      wait.current = window.setTimeout(() => setFocus(p.id), 140);
                    }}
                    onPointerLeave={() => window.clearTimeout(wait.current)}
                    onClick={() => {
                      setFocus(p.id);
                      top.current?.scrollIntoView({ behavior: "smooth", block: "start" });
                    }}
                  >
                    <Poster p={p} />
                    <span className="fxs-cap">
                      {p.id === selectedId ? <em>On your video</em> : fit ? <em title={fit.why}>{fit.score}% fit</em> : null}
                      <b>{p.name}</b>
                      <s>{p.tagline}</s>
                    </span>
                  </button>
                </motion.li>
              );
            })}
          </AnimatePresence>
        </ul>
      ) : (
        <div className="fxs-none">
          <p>No style matches “{query}”. Describe it instead and it becomes a style of your own.</p>
          <button type="button" className="fxs-go" onClick={() => setTab("mine")}>Make my own</button>
          <button type="button" className="fxs-ghost" onClick={() => setQuery("")}>Show them all</button>
        </div>
      )}

      {onBack && <div className="fxs-back"><button type="button" className="fxs-ghost" onClick={onBack}>{backLabel}</button></div>}
      {opened && (
        <StyleDetail p={opened} mine={mineOf(opened)} song={song} photos={photos} picked={opened.id === selectedId} onUse={() => { setOpen(null); onUse(opened); }} onClose={() => setOpen(null)} />
      )}
    </section>
  );
}
