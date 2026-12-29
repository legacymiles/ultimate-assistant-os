"use client";

// ---------------------------------------------------------------------------
// The story on the Director page (design 1): what was agreed and what is locked
// on the left, the film's scenes over the song on the right, and one dock that
// changes it or accepts it onto the timeline.
// ---------------------------------------------------------------------------

import { useEffect, useRef, useState } from "react";
import { shrinkImage } from "@/lib/seedance/create/bridge";
import { cutImage, LOOKS, lookImage } from "@/lib/seedance/create/styles";
import { pacing } from "@/lib/seedance/direction/vfxBlocks";
import type { DirectorPreset } from "@/lib/seedance/presets/types";
import { clock, moodPictures, TYPE_LINE } from "@/lib/seedance/treatment/story";
import type { UserClip } from "@/lib/seedance/types";
import { colourLine } from "@/lib/seedance/vfx/colour";
import { reportCaught } from "@/lib/site-errors/client";
import { TextGenerateEffect } from "@/components/aceternity/text-generate-effect";
import { isVideoFile } from "../YourVideos";
import { ClipPicture, PaceSheet, StoryLock, sceneClips } from "./StoryCard";
import type { StoryPicture, useDirectorStory } from "./useDirectorStory";

const CLASS = { performance: "is-sings", storyline: "is-story", broll: "is-world" } as const;

export function DirectorStory({ d, clips, preset, hasSong, making, onLook, onStyle, onSong, onVideos, onScrub, onShot, onMake }: {
  d: ReturnType<typeof useDirectorStory>;
  clips: UserClip[];
  preset: DirectorPreset;
  hasSong: boolean;
  making: boolean;
  onLook: () => void;
  onStyle: () => void;
  /** A song, or nothing to open the chooser. */
  onSong: (f?: File) => void;
  onVideos: (f: File[]) => void;
  onScrub: (sec: number) => void;
  /** Open the shot on the timeline at this second. */
  onShot: (sec: number) => void;
  onMake: () => void;
}) {
  const [at, setAt] = useState<string | null>(null);
  const [curve, setCurve] = useState<string | null>(null);
  const [open, setOpen] = useState<"pace" | "clip" | null>(null);
  const [draft, setDraft] = useState("");
  const [pending, setPending] = useState<StoryPicture[]>([]);
  const file = useRef<HTMLInputElement>(null);
  const tale = d.tale;
  const card = tale?.card;
  const top = useRef<HTMLElement>(null);
  const changed = d.saidLaid ? undefined : tale?.changed;
  useEffect(() => { if (changed) top.current?.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); }, [changed]);
  if (!tale || !card) return null;

  const i = Math.max(0, card.chapters.findIndex((c) => c.id === at));
  const c = card.chapters[i];
  const thumbs = sceneClips(card.chapters, clips);
  const mood = moodPictures(card.chapters);
  const still = (k: number) => (thumbs[k] ? <ClipPicture clip={thumbs[k]!} /> : <img src={mood[k]} alt="" />); // eslint-disable-line @next/next/no-img-element
  const busy = !!d.busy || !!d.laying;

  const take = async (files: File[]) => {
    const song = files.find((f) => f.type.startsWith("audio/") || /\.(mp3|wav|m4a|flac|ogg|aac)$/i.test(f.name));
    if (song) onSong(song);
    const vids = files.filter(isVideoFile);
    if (vids.length) onVideos(vids);
    for (const f of files.filter((x) => x.type.startsWith("image/")).slice(0, 4)) {
      try {
        const url = await shrinkImage(f);
        setPending((p) => [...p, { name: f.name, role: "place" as const, url }].slice(0, 4));
      } catch (e) {
        reportCaught(e, "seedance-studio/director/story-picture");
        d.setNote(`${f.name} couldn't be opened. Try a JPG or PNG.`);
      }
    }
  };
  const say = (text: string) => { const p = pending; setPending([]); setDraft(""); void d.send(text, p); };

  return (
    <section ref={top} className="dst" aria-label="Your story" data-standout="the story laid over the song, scene by scene">
      {(changed || d.note || d.putBack || d.saidLaid) && !busy && (
        <div className="sty-chg dst-wide" role="status">
          <p>{d.note || changed?.line || "The story is on your timeline, ready to make. Change anything first if you like."}</p>
          {d.waiting && <button type="button" className="sty-btn" onClick={() => onSong()}>Add my song</button>}
          {!d.note && changed && d.canUndo && <button type="button" className="sty-btn" onClick={() => d.undo()}>Put it back</button>}
          {!changed && !d.note && d.putBack && <button type="button" className="sty-btn" onClick={d.putBack}>Bring back my old shots</button>}
        </div>
      )}

      <article className="sty dst-desk" aria-busy={busy}>
        <div className="sty-in">
          {d.busy && <p className="sty-busy" role="status"><i aria-hidden="true" />{d.busy}…{tale.stage === "outline" ? " This is the first shape. The written story replaces it in about a minute." : ""}</p>}
          <h2 className="dst-title">{d.busy && tale.stage === "outline" ? "Finding your story" : card.title}</h2>
          <div className="sty-lead" data-component="@aceternity/text-generate-effect"><TextGenerateEffect key={card.idea} words={card.idea} stagger={0.03} duration={0.4} /></div>
          <p className="sty-heard"><b>What I heard.</b> {card.heard}</p>
          <StoryLock
            story={card} filmed={clips.length > 0} open={curve ?? undefined} onOpen={(id) => { setCurve(id); if (id) setAt(id); }}
            look={{ name: LOOKS.find((l) => l.id === d.look)?.name ?? d.look, image: lookImage(d.look), line: colourLine(d.look, clips.length > 0), palette: d.palette }}
            style={{ name: preset.name, image: cutImage(preset.id), line: preset.tagline }}
            onLook={onLook} onStyle={onStyle} onPace={d.onPace} onFollowSong={d.onFollowSong}
          />
          {card.notes.length > 0 && !d.busy && <details><summary>Before I make it</summary><ul className="sty-need">{card.notes.map((n) => <li key={n.text} className={n.ok ? "is-ok" : ""}>{n.text}</li>)}</ul></details>}
        </div>
      </article>

      <article className="sty dst-desk">
        <div className="sty-in">
          <div className="dst-mon">{thumbs[i] ? <ClipPicture key={thumbs[i]!.id} clip={thumbs[i]!} play /> : <img src={mood[i]} alt="" />}</div>{/* eslint-disable-line @next/next/no-img-element */}
          <h3>The story on your timeline</h3>
          <div className="dst-film">
            {card.chapters.map((x, k) => (
              <button key={x.id} type="button" className={`${CLASS[x.type]}${x.id === c.id ? " is-on" : ""}`} style={{ flexGrow: x.durSec }} aria-pressed={x.id === c.id} aria-label={`${x.title}, ${clock(x.startSec)}`} onClick={() => { setAt(x.id); setOpen(null); onScrub(x.startSec); }}>
                <span className="sty-th">{still(k)}</span>
                <b>{x.title}</b>
                <i className={x.type === "performance" ? "is-lips" : ""}>{x.type === "performance" && <span>Sings</span>}</i>
              </button>
            ))}
          </div>
          <div className={`dst-scene ${CLASS[c.type]}`}>
            <h4>{c.title}{changed?.ids.includes(c.id) && <span className="sty-new">Changed</span>}</h4>
            <p>{c.text}</p>
            <div className="sty-m"><b>{TYPE_LINE[c.type]}</b><span>{clock(c.startSec)} to {clock(c.startSec + c.durSec)}</span></div>
            <div className="sty-chips">
              {d.onPace && <button type="button" className="sty-btn" aria-expanded={open === "pace"} aria-label={`Pacing of ${c.title}: ${pacing(c.pacing).name}`} onClick={() => setOpen(open === "pace" ? null : "pace")}>{pacing(c.pacing).name} ▾</button>}
              {d.swap && clips.length > 1 && <button type="button" className="sty-btn" aria-expanded={open === "clip"} onClick={() => setOpen(open === "clip" ? null : "clip")}>Swap the clip</button>}
              {d.laid && <button type="button" className="sty-btn" onClick={() => onShot(c.startSec)}>Edit the shot</button>}
            </div>
            {open === "pace" && d.onPace && <PaceSheet chapter={c} onPick={(v) => d.onPace!(c.id, v)} onClose={() => setOpen(null)} />}
            {open === "clip" && d.swap && (
              <div className="dst-clips" role="group" aria-label="Your videos">
                {clips.map((v) => <button key={v.id} type="button" aria-pressed={c.clips.includes(v.id)} onClick={() => { d.swap!(c.id, v.id); setOpen(null); }}><span className="sty-th"><ClipPicture clip={v} /></span><span>{(v.about || v.name.replace(/\.[^.]+$/, "")).slice(0, 60)}</span></button>)}
              </div>
            )}
          </div>
          {!clips.length && <p className="sty-soft">Pictures here set the mood. The shots are made after you accept.</p>}
        </div>
      </article>

      {!busy && (
        <div className="sty-chips dst-wide" aria-label="Quick changes">
          {["Make it more magical", "Hit harder at the end", "More of the story"].map((x) => <button key={x} type="button" className="sty-btn" disabled={!hasSong} onClick={() => say(x)}>{x}</button>)}
          <button type="button" className="sty-btn" disabled={!hasSong} onClick={() => void d.another()}>Tell me another story</button>
          <button type="button" className="sty-btn" onClick={() => d.drop()}>Put the story away</button>
        </div>
      )}

      <div className="dst-dock">
        {pending.length > 0 && <div className="dst-pend">{pending.map((p) => <button key={p.url.slice(-40)} type="button" aria-label={`Remove ${p.name}`} onClick={() => setPending((l) => l.filter((x) => x !== p))}><img src={p.url} alt="" />×</button>)}<span>Say what this picture is for, or just send it.</span></div>}{/* eslint-disable-line @next/next/no-img-element */}
        <form onSubmit={(e) => { e.preventDefault(); say(draft); }}>
          <button type="button" className="sty-btn" onClick={() => file.current?.click()}>＋ Add<span className="mvc-sr"> a picture, a video or a song</span></button>
          <input ref={file} type="file" multiple hidden accept="image/*,video/*,audio/*" onChange={(e) => { void take(Array.from(e.target.files ?? [])); e.target.value = ""; }} />
          <input className="dst-say" value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Tell me what to change…" aria-label="Tell me what to change" />
          <button type="submit" className="sty-btn" disabled={busy || (!draft.trim() && !pending.length)}>Send</button>
          {!hasSong ? <button type="button" className="sty-btn sty-go" onClick={() => onSong()}>Add my song</button>
            : d.laid ? <button type="button" className="sty-btn sty-go" disabled={busy || making} onClick={onMake}>{making ? "Making it…" : "Make the video"}</button>
            : <button type="button" className="sty-btn sty-go" disabled={busy} onClick={() => void d.layOut()}>{d.laying ? `${d.laying}…` : "Accept and lay it out"}</button>}
        </form>
      </div>
    </section>
  );
}
