"use client";

// ---------------------------------------------------------------------------
// The story, told back in the chat before anything is made: the title and the
// idea, what was asked for, the three things locked for the whole film (art
// style and colour, VFX editing style, VFX pacing), then every scene in order.
// Everything on it can be changed here or by saying so.
// ---------------------------------------------------------------------------

import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { TextGenerateEffect } from "@/components/aceternity/text-generate-effect";
import { BRIDGE } from "@/lib/seedance/create/bridge";
import { PACING, pacing } from "@/lib/seedance/direction/vfxBlocks";
import { TYPE_LINE, clock, moodPictures, type Chapter, type PacePick, type PictureUse, type Story } from "@/lib/seedance/treatment/story";
import type { UserClip } from "@/lib/seedance/types";
import "./story.css";

export interface EffectNote { atSec: number; name: string; why: string }

export interface StoryCardProps {
  story: Story;
  /** Said while it is being written; the card shows the outline underneath. */
  busy?: string;
  outline?: boolean;
  changed?: string[];
  clips?: UserClip[];
  look: { name: string; image: string; line: string; palette: string[] };
  style: { name: string; image: string; line: string };
  onLook: () => void;
  onStyle: () => void;
  /** Absent when the song is not here to lay it on. */
  onPace?: (id: string, pick: PacePick | null) => void;
  onFollowSong?: () => void;
  /** The set pieces, once the clips have been measured. */
  big?: EffectNote[];
  effects?: string;
  /** The pictures they gave, and what each one does in the film. */
  pictures?: PictureUse[];
  /** Extra things worth knowing before it is made. */
  notes?: string[];
  children?: ReactNode;
}

const TYPE_CLASS = { performance: "is-sings", storyline: "is-story", broll: "is-world" } as const;
const tone = (h: number) => `hsl(${h} 88% 78%)`;
/** How tall a part's bar stands: how fast its pace is, nudged by how strong it was set. */
export const paceHeight = (c: Pick<Chapter, "pacing" | "intensity">) => Math.round(Math.max(16, Math.min(100, 14 + pacing(c.pacing).n * 7.6 + (c.intensity - pacing(c.pacing).defaultIntensity) * 26)));

export function PaceCurve({ chapters, open, onOpen }: { chapters: Chapter[]; open?: string; onOpen?: (id: string) => void }) {
  return (
    <>
      <div className="sty-curve">
        {chapters.map((c) => {
          const p = pacing(c.pacing);
          const bar = (
            <>
              <i style={{ height: `${paceHeight(c)}%`, background: tone(p.hue) }} />
              {/* A low bar has no room for its own name, so the name stands on top of it. */}
              <span className={paceHeight(c) < 45 ? "is-over" : ""} style={paceHeight(c) < 45 ? { bottom: `${paceHeight(c)}%` } : { top: `${100 - paceHeight(c)}%` }}>{p.name}</span>
            </>
          );
          if (!onOpen) return <div key={c.id} className="sty-bar" style={{ flexGrow: c.durSec }}>{bar}</div>;
          return (
            <button key={c.id} type="button" aria-expanded={open === c.id} aria-label={`${c.title}, ${clock(c.startSec)}: ${p.name}`} style={{ flexGrow: c.durSec }} className={`sty-bar${open === c.id ? " is-on" : ""}`} onClick={() => onOpen(c.id)}>
              {bar}
            </button>
          );
        })}
      </div>
      <div className="sty-axis" aria-hidden="true">
        {chapters.map((c, i) => <span key={c.id} style={{ flexGrow: c.durSec }}>{i % 2 === 0 || chapters.length < 7 ? clock(c.startSec) : ""}</span>)}
      </div>
    </>
  );
}

export function PaceSheet({ chapter, onPick, onClose }: { chapter: Chapter; onPick: (p: PacePick | null) => void; onClose: () => void }) {
  const head = useRef<HTMLHeadingElement>(null);
  const [power, setPower] = useState(chapter.intensity);
  useEffect(() => setPower(chapter.intensity), [chapter.id, chapter.intensity]);
  useEffect(() => {
    head.current?.focus({ preventScroll: true });
    head.current?.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }, [chapter.id]);
  return (
    <div className="sty-sheet" onKeyDown={(e) => e.key === "Escape" && onClose()}>
      <div className="sty-hd">
        <div>
          <h3 ref={head} tabIndex={-1}>{chapter.title}, {clock(chapter.startSec)}</h3>
          <p className="sty-soft">How should this part move?</p>
        </div>
        <button type="button" className="sty-btn" onClick={onClose}>Done</button>
      </div>
      <div className="sty-opts" role="group" aria-label="VFX pacing">
        {PACING.map((p) => (
          <button key={p.id} type="button" aria-pressed={p.id === chapter.pacing} style={{ "--p": tone(p.hue) } as CSSProperties} onClick={() => onPick({ pacing: p.id, intensity: p.defaultIntensity })}>
            <i style={{ height: `${20 + p.n * 8}%` }} />
            <span><b>{p.name}</b>{p.short}</span>
          </button>
        ))}
      </div>
      <div className="sty-power">
        <label>
          <span>How strong <b>{Math.round(power * 100)}</b></span>
          <input type="range" min={10} max={100} step={5} value={Math.round(power * 100)} onChange={(e) => setPower(Number(e.target.value) / 100)} onPointerUp={() => onPick({ pacing: chapter.pacing, intensity: power })} onKeyUp={() => onPick({ pacing: chapter.pacing, intensity: power })} />
        </label>
        {chapter.picked && <button type="button" className="sty-btn" onClick={() => onPick(null)}>Use the song&apos;s own pace</button>}
      </div>
    </div>
  );
}

/** A camera's file name ("1417") tells nobody anything; the scene's own words already say what it shows. */
export const clipName = (c?: UserClip) => { const n = (c?.name ?? "").replace(/\.[^.]+$/, "").trim(); return /[a-z]{3}/i.test(n) && !/^(?:img|dsc|mov|vid|pxl|mvi|gopr|kling)[\W_\d]/i.test(n) ? n.slice(0, 28) : "1 of your videos"; };

/** Their own video, moving, if this computer has it; its small frame otherwise. */
export function ClipPicture({ clip, play }: { clip: UserClip; play?: boolean }) {
  const [on, setOn] = useState(false);
  useEffect(() => setOn(!!play && !matchMedia("(prefers-reduced-motion: reduce)").matches), [play]);
  return (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {clip.thumb && <img src={clip.thumb} alt="" />}
      {on && <video src={`${BRIDGE}/clip/${clip.id}/file`} muted loop autoPlay playsInline aria-hidden="true" onError={() => setOn(false)} />}
    </>
  );
}

/** The three things that hold for the whole film: its look and colour, how it is edited, how each part moves. Create and Director show the same one. */
export function StoryLock(p: Pick<StoryCardProps, "story" | "look" | "style" | "onLook" | "onStyle" | "onPace" | "onFollowSong"> & { filmed: boolean; open?: string; onOpen: (id: string | null) => void }) {
  const { story } = p;
  const at = p.open ? story.chapters.find((c) => c.id === p.open) : null;
  return (
    <>
        <h3>Locked for the whole film</h3>
        <p className="sty-soft">Every shot wears these{p.filmed ? ", your own videos included" : ""}.</p>
        <div className="sty-lock">
          <div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={p.look.image} alt="" />
            <div>
              <em>Art style and colour</em><b>{p.look.name}</b><small>{p.look.line}</small>
              <span className="sty-pal" role="img" aria-label={`Colours: ${p.look.palette.join(", ")}`}>{p.look.palette.map((c) => <i key={c} style={{ background: c }} />)}</span>
            </div>
            <button type="button" className="sty-btn" onClick={p.onLook} aria-label="Change the art style">Change</button>
          </div>
          <div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={p.style.image} alt="" onError={(e) => { e.currentTarget.style.visibility = "hidden"; }} />
            <div><em>VFX editing style</em><b>{p.style.name}</b><small>{p.style.line}</small></div>
            <button type="button" className="sty-btn" onClick={p.onStyle} aria-label="Change the VFX editing style">Change</button>
          </div>
          <div className="sty-pace">
            <div className="sty-hd">
              <div><em>VFX pacing</em><b>{story.pace.name}</b><small>{p.onPace ? story.pace.line : "Add the song again to change this."}</small></div>
              {p.onFollowSong && story.chapters.some((c) => c.picked) && <button type="button" className="sty-btn" onClick={p.onFollowSong}>Follow the song</button>}
            </div>
            <PaceCurve chapters={story.chapters} open={p.open} onOpen={p.onPace ? (id) => p.onOpen(p.open === id ? null : id) : undefined} />
            {at && p.onPace && <PaceSheet chapter={at} onPick={(v) => p.onPace!(at.id, v)} onClose={() => p.onOpen(null)} />}
          </div>
        </div>
    </>
  );
}

/** Each scene shows a clip no scene above it has shown, while there is one. */
export function sceneClips(chapters: Chapter[], clips: UserClip[]): (UserClip | undefined)[] {
  const by = new Map(clips.map((c) => [c.id, c]));
  const shown = new Set<string>();
  return chapters.map((c) => { const all = [c.clip, ...c.clips].filter((x): x is string => !!x && !!by.get(x)?.thumb); const id = all.find((x) => !shown.has(x)) ?? all[0]; if (id) shown.add(id); return id ? by.get(id) : undefined; });
}

export function StoryCard(p: StoryCardProps) {
  const { story, clips = [], changed = [] } = p;
  const [open, setOpen] = useState<{ id: string; at: "curve" | "row" } | null>(null);
  const uid = useId();
  const by = new Map(clips.map((c) => [c.id, c]));
  const mood = moodPictures(story.chapters);
  const thumbs = sceneClips(story.chapters, clips);
  const lead = [...story.chapters].sort((a, b) => b.durSec * (b.type === "storyline" ? 1.4 : 1) - a.durSec * (a.type === "storyline" ? 1.4 : 1))[0];
  const hero = (lead && by.get(lead.clip ?? "")) || clips[0];
  const picture = (i: number) => { const v = thumbs[i]; return v ? <ClipPicture clip={v} /> : clips.length ? <span className="sty-any" /> : <img src={mood[i]} alt="" loading="lazy" />; }; // eslint-disable-line @next/next/no-img-element
  const sheet = (id: string) => {
    const c = open?.at === "row" && open.id === id ? story.chapters.find((x) => x.id === open.id) : null;
    return c && p.onPace ? <PaceSheet chapter={c} onPick={(v) => p.onPace!(c.id, v)} onClose={() => setOpen(null)} /> : null;
  };

  return (
    <article className="sty" aria-labelledby={`${uid}t`} aria-busy={!!p.busy} data-standout="your story, told back in order, with how each part moves">
      <div className="sty-poster">
        {hero ? <ClipPicture clip={hero} play /> : (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={moodPictures([{ title: story.title, text: story.idea }])[0]} alt="" />
        )}
        <h2 id={`${uid}t`} className="sty-title">{p.busy && p.outline ? "Finding your story" : story.title}</h2>
      </div>
      <div className="sty-in">
        {p.busy && <p className="sty-busy" role="status"><i aria-hidden="true" />{p.busy}…{p.outline ? " This is the first shape. The written story replaces it in about a minute." : ""}</p>}
        <div className="sty-lead" data-component="@aceternity/text-generate-effect"><TextGenerateEffect key={story.idea} words={story.idea} stagger={0.03} duration={0.4} /></div>
        <p className="sty-heard"><b>What I heard.</b> {story.heard}</p>

        <StoryLock story={story} look={p.look} style={p.style} onLook={p.onLook} onStyle={p.onStyle} onPace={p.onPace} onFollowSong={p.onFollowSong} filmed={clips.length > 0} open={open?.at === "curve" ? open.id : undefined} onOpen={(id) => setOpen(id ? { id, at: "curve" } : null)} />

        {!!p.pictures?.length && (
          <>
            <h3>{p.pictures.length === 1 ? "Your picture" : "Your pictures"}</h3>
            <ul className="sty-refs">
              {p.pictures.map((x, i) => (
                <li key={`${x.name}${i}`}>
                  {x.image ? <img src={x.image} alt="" /> /* eslint-disable-line @next/next/no-img-element -- a picture still on this device */ : <span className="sty-any" />}
                  <span><b>{{ artist: "The artist", place: "A place", look: "A look" }[x.role]}</b>{x.use}</span>
                </li>
              ))}
            </ul>
          </>
        )}

        <h3>The story, in order</h3>
        <ol className="sty-rows">
          {story.chapters.map((c, i) => (
            <li key={c.id} className={TYPE_CLASS[c.type]}>
              <div className="sty-th">{picture(i)}</div>
              <div>
                <h4>{c.title}{changed.includes(c.id) && <span className="sty-new">Changed</span>}</h4>
                <p>{c.text}</p>
                <div className="sty-m"><b>{TYPE_LINE[c.type]}</b><span>{clock(c.startSec)}</span>{c.clips.length > 0 && <span>{c.clips.length === 1 ? clipName(by.get(c.clips[0])) : `${c.clips.length} of your videos`}</span>}</div>
              </div>
              {p.onPace ? <button type="button" className="sty-btn" aria-expanded={open?.id === c.id && open.at === "row"} aria-label={`Pacing of ${c.title}: ${pacing(c.pacing).name}`} onClick={() => setOpen((o) => (o?.id === c.id && o.at === "row" ? null : { id: c.id, at: "row" }))}>{pacing(c.pacing).name} ▾</button> : <span className="sty-soft">{pacing(c.pacing).name}</span>}
              {sheet(c.id)}
            </li>
          ))}
        </ol>
        {!clips.length && <p className="sty-soft">Pictures here set the mood. Your film is made after you accept.</p>}

        {(!!p.big?.length || p.effects) && (
          <>
            <h3>Where the effects land</h3>
            {!!p.big?.length && <ul className="sty-big">{p.big.map((b) => <li key={`${b.atSec}${b.name}`}><b>{clock(b.atSec)}</b><span><b>{b.name}</b>{b.why}</span></li>)}</ul>}
            {p.effects && <p className="sty-soft">{p.effects}</p>}
          </>
        )}

        {(story.notes.length > 0 || !!p.notes?.length) && !p.busy && (
          <>
            <h3>Before I make it</h3>
            <ul className="sty-need">
              {story.notes.map((n) => <li key={n.text} className={n.ok ? "is-ok" : ""}>{n.text}</li>)}
              {p.notes?.map((n) => <li key={n} className="is-ok">{n}</li>)}
            </ul>
          </>
        )}
        {p.children}
      </div>
    </article>
  );
}
