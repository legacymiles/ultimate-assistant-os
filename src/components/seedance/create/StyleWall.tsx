"use client";

// ---------------------------------------------------------------------------
// Step 2 — the director style wall. The owner's ask: music video styles "like a
// different video director style" each, "a place holder of a video so users
// can see the style playing when they hover over it", at least 25 of them.
//
// Forty tiles. Each one's preview is that style's REAL edit — the engine
// directed a real song with the style and the bridge's renderer cut its hook
// (tools/mv-style-previews) — so hovering a tile shows the pacing, transitions,
// VFX and grade the film will get. On a phone the tile in the middle of the
// screen plays by itself, because there is no hover.
//
// With a song measured, the wall is ordered by how well each style suits it
// (styleWall.ts fitFor) and every tile says why, in this song's numbers.
// ---------------------------------------------------------------------------

import { reportCaught } from "@/lib/site-errors/client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { MagicCard } from "@/components/magicui/magic-card";
import { NumberTicker } from "@/components/magicui/number-ticker";
import type { DirectorPreset } from "@/lib/seedance/presets/types";
import { LOOKS, cutLine, cutsPerMinute } from "@/lib/seedance/create/styles";
import {
  CAMERA_NAMES,
  ENERGY_NAMES,
  FLOW_NAMES,
  WORLD_NAMES,
  fitFor,
  matches,
  previewPoster,
  previewVideo,
  rankForSong,
  tagsOf,
  type CameraFeel,
  type FlowFeel,
  type SongFeel,
  type WallFilter,
  type WorldFeel,
} from "@/lib/seedance/create/styleWall";
import { MixPreview } from "./MixPreview";

interface Props {
  presets: DirectorPreset[];
  song: (SongFeel & { name: string }) | null;
  selectedId: string;
  photos: string[];
  onUse: (p: DirectorPreset) => void;
  onBack: () => void;
}

const CHIPS: { key: keyof WallFilter; label: string; options: { id: string; name: string }[] }[] = [
  { key: "energy", label: "Energy", options: [{ id: "calm", name: "Calm" }, { id: "mid", name: "Driving" }, { id: "wild", name: "Wild" }] },
  { key: "camera", label: "Camera", options: (Object.keys(CAMERA_NAMES) as CameraFeel[]).map((id) => ({ id, name: CAMERA_NAMES[id] })) },
  { key: "flow", label: "Transitions", options: (Object.keys(FLOW_NAMES) as FlowFeel[]).map((id) => ({ id, name: FLOW_NAMES[id] })) },
  { key: "world", label: "Look", options: (Object.keys(WORLD_NAMES) as WorldFeel[]).map((id) => ({ id, name: WORLD_NAMES[id] })) },
];

/** A poster that falls back to the style's older still, then to a painted gradient — never a broken image. */
function Poster({ id, alt }: { id: string; alt: string }) {
  const [src, setSrc] = useState(previewPoster(id));
  const [dead, setDead] = useState(false);
  if (dead) return <span className="mvw-poster mvw-poster-none" aria-hidden="true" />;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      className="mvw-poster"
      src={src}
      alt={alt}
      loading="lazy"
      onError={() => (src.includes("/styles/") ? setSrc(`/seedance/cuts/${id}.webp`) : setDead(true))}
    />
  );
}

function Tile({ p, song, selected, active, onHover, onOpen }: {
  p: DirectorPreset;
  song: SongFeel | null;
  selected: boolean;
  active: boolean;
  /** Who is asking matters: a tile leaving must not switch off the tile that just started. */
  onHover: (id: string | null, who: string) => void;
  onOpen: () => void;
}) {
  const t = useMemo(() => tagsOf(p), [p]);
  const fit = song ? fitFor(p, song) : null;
  const [noClip, setNoClip] = useState(false);
  const ref = useRef<HTMLLIElement>(null);

  // Phones have no hover: the tile in the middle of the screen plays.
  useEffect(() => {
    const el = ref.current;
    if (!el || !window.matchMedia?.("(hover: none)").matches) return;
    const io = new IntersectionObserver(([e]) => onHover(e.isIntersecting ? p.id : null, p.id), { rootMargin: "-45% 0px -45% 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, [p.id, onHover]);

  return (
    <li ref={ref} className={`mvw-tile${selected ? " is-picked" : ""}${active ? " is-live" : ""}`} onPointerEnter={(e) => e.pointerType === "mouse" && onHover(p.id, p.id)} onPointerLeave={(e) => e.pointerType === "mouse" && onHover(null, p.id)}>
      <MagicCard className="mvw-card" gradientColor="rgba(255,77,157,0.16)" gradientFrom="#e8a33d" gradientTo="#00cae0" data-component="@magicui/magic-card">
        <button type="button" className="mvw-hit" onClick={onOpen} onFocus={() => onHover(p.id, p.id)} onBlur={() => onHover(null, p.id)} aria-label={`${p.name} — ${p.tagline}. Open to see it and use it.`}>
          <span className="mvw-media">
            <Poster id={p.id} alt="" />
            {active && !noClip && (
              <video className="mvw-clip" src={previewVideo(p.id)} muted loop playsInline autoPlay preload="auto" onError={() => { setNoClip(true); reportCaught(new Error(`no preview clip for ${p.id}`), "seedance-studio/style-wall/preview"); }} />
            )}
            <span className="mvw-play" aria-hidden="true">{active && !noClip ? "● Playing" : <>▶ <span className="mvw-mouse">Hover to play</span><span className="mvw-touch">Scroll to play</span></>}</span>
            {fit && (
              <span className={`mvw-fit${fit.score >= 75 ? " is-high" : ""}`} title={fit.why}>
                {fit.score}% fit
              </span>
            )}
            {selected && <span className="mvw-picked">✓ On your film</span>}
          </span>
          <span className="mvw-body">
            <b className="mvw-name">{p.name}</b>
            <span className="mvw-tag">{p.tagline}</span>
            <span className="mvw-meta">
              <span className="mvw-energy" aria-label={`Energy ${t.energy} of 5 — ${ENERGY_NAMES[t.energy]}`}>
                {[1, 2, 3, 4, 5].map((n) => <i key={n} className={n <= t.energy ? "on" : ""} />)}
              </span>
              <span>{CAMERA_NAMES[t.camera]}</span>
              <span>{FLOW_NAMES[t.flow]}</span>
              <span>{WORLD_NAMES[t.world]}</span>
            </span>
            <span className="mvw-by">In the spirit of {t.inspiredBy.slice(0, 2).join(" · ")}</span>
          </span>
        </button>
      </MagicCard>
    </li>
  );
}

function Detail({ p, song, photos, picked, onUse, onClose }: { p: DirectorPreset; song: (SongFeel & { name: string }) | null; photos: string[]; picked: boolean; onUse: () => void; onClose: () => void }) {
  const t = tagsOf(p);
  const bpm = song?.bpm ?? 100;
  const fit = song ? fitFor(p, song) : null;
  const [sound, setSound] = useState(false);
  const [tab, setTab] = useState<"film" | "yours">("film");
  const [noClip, setNoClip] = useState(false);
  const look = LOOKS.find((l) => l.id === p.visual.renderingStyles[0]);
  const close = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    close.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="mvw-scrim" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="mvw-sheet" role="dialog" aria-modal="true" aria-labelledby="mvw-d-h">
        <button ref={close} type="button" className="mvw-x" onClick={onClose} aria-label="Close and go back to all styles">← All styles</button>
        <div className="mvw-seg" role="tablist" aria-label="Which preview">
          <button type="button" role="tab" aria-selected={tab === "film"} onClick={() => setTab("film")}>The style, cut to a song</button>
          <button type="button" role="tab" aria-selected={tab === "yours"} onClick={() => setTab("yours")}>{song ? `Its rhythm on ${song.name.replace(/\.[^.]+$/, "")}` : "Its rhythm at 100 BPM"}</button>
        </div>
        {tab === "film" ? (
          <div className="mvw-big">
            {!noClip ? (
              <video key={p.id} src={previewVideo(p.id)} poster={previewPoster(p.id)} autoPlay loop playsInline muted={!sound} onError={() => { setNoClip(true); reportCaught(new Error(`no preview clip for ${p.id}`), "seedance-studio/style-wall/detail"); }} />
            ) : (
              <Poster id={p.id} alt={`${p.name} preview frame`} />
            )}
            {!noClip && (
              <button type="button" className="mvw-sound" onClick={() => setSound((s) => !s)} aria-pressed={sound}>
                {sound ? "🔊 Sound on" : "🔇 Sound off — tap to hear it cut to the beat"}
              </button>
            )}
            <p className="mvw-note">Rendered by the real editor on a demo song. Yours is cut the same way to your own audio — its beats, or its energy and pauses if it has no beat.</p>
          </div>
        ) : (
          <div className="mvw-big mvw-yours">
            <MixPreview preset={p} bpm={bpm} frames={photos.length ? photos : [previewPoster(p.id)]} onUse={onUse} useLabel={picked ? "Keep this style →" : "Use this style →"} />
          </div>
        )}

        <div className="mvw-dhead">
          <div>
            <h2 id="mvw-d-h">{p.name}</h2>
            <p className="mvw-tag">{p.tagline}</p>
          </div>
          <button type="button" className="mvc-go mvw-big-btn" onClick={onUse}>
            {picked ? "Keep this style →" : "Use this style →"}
          </button>
        </div>
        <p className="mvw-desc">{p.description}</p>

        <dl className="mvw-facts">
          <div><dt>Cut</dt><dd>{cutLine(p, bpm)} <b className="mvw-cpm"><NumberTicker value={cutsPerMinute(p, bpm)} /> {cutsPerMinute(p, bpm) === 1 ? "cut" : "cuts"} a minute</b>{!song ? " at 100 BPM — drop your audio for its real numbers" : song.beat === false ? " — your audio has no steady beat, so the cuts follow its energy and pauses instead" : ""}.</dd></div>
          {fit && <div><dt>{song?.beat === false ? "Your audio" : "Your song"}</dt><dd><b>{fit.score}% fit.</b> {fit.why}</dd></div>}
          <div><dt>Known for</dt><dd className="mvw-sig">{t.signature.map((s) => <span key={s}>{s}</span>)}</dd></div>
          <div><dt>Camera</dt><dd>{p.visual.camera}.</dd></div>
          <div><dt>Picture</dt><dd>{look ? `${look.name} — ${look.plain}` : p.visual.renderingStyles[0]} Change it any time with Look.</dd></div>
          <div><dt>Light</dt><dd>{p.visual.lighting}.</dd></div>
          <div>
            <dt>Learned from</dt>
            <dd>
              <ul className="mvw-refs">
                {p.references.map((r) => <li key={r.who}><b>{r.who}</b> — {r.principle}</li>)}
              </ul>
            </dd>
          </div>
        </dl>
      </div>
    </div>
  );
}

export function StyleWall({ presets, song, selectedId, photos, onUse, onBack }: Props) {
  const [filter, setFilter] = useState<WallFilter>({});
  const [sort, setSort] = useState<"fit" | "library">(song ? "fit" : "library");
  const [hover, setHover] = useState<string | null>(null);
  const onHover = useCallback((id: string | null, who: string) => setHover((h) => (id ? id : h === who ? null : h)), []);
  const [open, setOpen] = useState<string | null>(null);

  useEffect(() => setSort(song ? "fit" : "library"), [song]);

  const shown = useMemo(() => {
    const list = presets.filter((p) => matches(p, filter));
    return sort === "fit" ? rankForSong(list, song) : list;
  }, [presets, filter, sort, song]);
  const opened = presets.find((p) => p.id === open) ?? null;
  const active = Object.values(filter).some(Boolean);

  return (
    <section className="mvw-step mvw-wall" aria-labelledby="mvw-wall-h">
      <p className="mvw-kicker">Step 2 of 3</p>
      <h1 id="mvw-wall-h" className="mvc-title mvw-h">
        Pick a <em>director</em>
      </h1>
      <p className="mvw-lede">
        {presets.length} VFX editing styles, each with its own camera, transitions and effects. <span className="mvw-mouse">Hover one to watch it.</span><span className="mvw-touch">The one in the middle of your screen plays.</span>
        {song ? ` Sorted by how well it suits ${song.name.replace(/\.[^.]+$/, "")} (${song.beat === false ? "no steady beat — matched on its energy" : `${Math.round(song.bpm)} BPM`}).` : " Drop your audio first and they're ranked for it."}
      </p>

      <div className="mvw-bar" role="toolbar" aria-label="Filter styles">
        <label className="mvw-search">
          <span className="mvc-sr">Search styles</span>
          <input type="search" placeholder="Search: painted, fisheye, Cole Bennett, dreamy…" value={filter.query ?? ""} onChange={(e) => setFilter((f) => ({ ...f, query: e.target.value }))} />
        </label>
        {CHIPS.map((c) => (
          <div key={c.key} className="mvw-chips" role="group" aria-label={c.label}>
            <span className="mvw-chips-l">{c.label}</span>
            {c.options.map((o) => {
              const on = filter[c.key] === o.id;
              return (
                <button key={o.id} type="button" aria-pressed={on} onClick={() => setFilter((f) => ({ ...f, [c.key]: on ? undefined : o.id }))}>
                  {o.name}
                </button>
              );
            })}
          </div>
        ))}
        <div className="mvw-chips" role="group" aria-label="Order">
          <span className="mvw-chips-l">Order</span>
          <button type="button" aria-pressed={sort === "fit"} disabled={!song} onClick={() => setSort("fit")} title={song ? "" : "Drop your audio first"}>Best for my audio</button>
          <button type="button" aria-pressed={sort === "library"} onClick={() => setSort("library")}>All styles</button>
        </div>
        {active && <button type="button" className="mvw-clear" onClick={() => setFilter({})}>Clear filters</button>}
      </div>

      <p className="mvw-count" aria-live="polite">{shown.length} of {presets.length} styles</p>
      {shown.length ? (
        <ul className="mvw-grid">
          {shown.map((p) => (
            <Tile key={p.id} p={p} song={song} selected={p.id === selectedId} active={hover === p.id} onHover={onHover} onOpen={() => setOpen(p.id)} />
          ))}
        </ul>
      ) : (
        <div className="mvw-empty">
          <p>No style has all of those at once.</p>
          <button type="button" className="mvc-go" onClick={() => setFilter({})}>Clear filters</button>
        </div>
      )}

      <div className="mvw-next">
        <button type="button" className="mvc-ghost" onClick={onBack}>← Back to the audio</button>
      </div>

      {opened && (
        <Detail
          p={opened}
          song={song}
          photos={photos}
          picked={opened.id === selectedId}
          onUse={() => {
            setOpen(null);
            onUse(opened);
          }}
          onClose={() => setOpen(null)}
        />
      )}
    </section>
  );
}
