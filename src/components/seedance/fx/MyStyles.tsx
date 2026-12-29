"use client";

// My styles: a video whose editing they love, or a sentence, becomes a style
// with a name, a description, a recipe, a poster and a real preview. The
// original stays on their PC, untouched, and is never used as footage here.

import { useRef, useState } from "react";
import type { MusicMap } from "@/lib/seedance/audio/music-map";
import { drawStylePoster, makeStyle, MAKE_SAYS, removeStyle, renderStylePreview, styleMedia, type MakeStep, type MyStyle } from "@/lib/seedance/create/myStyles.client";
import type { DirectorPreset } from "@/lib/seedance/presets/types";
import type { UserClip } from "@/lib/seedance/types";
import { canRender, techniqueById } from "@/lib/seedance/vfx/techniques";
import { reportCaught } from "@/lib/site-errors/client";
import type { StyleLibrary } from "./useStyles";

export interface OwnFootage { clips: UserClip[]; map: MusicMap; song: Blob; title: string }

interface Props {
  library: StyleLibrary;
  selectedId: string;
  own?: () => Promise<OwnFootage | null>;
  onUse: (p: DirectorPreset) => void;
  onOpen: (id: string) => void;
}

export function MyStyles({ library, selectedId, own, onUse, onOpen }: Props) {
  const { mine, live, why, presets, put, reload } = library;
  const [words, setWords] = useState("");
  const [over, setOver] = useState(false);
  const [making, setMaking] = useState<{ step: MakeStep; at: number } | null>(null);
  const [error, setError] = useState<{ text: string; again: () => void } | null>(null);
  const [work, setWork] = useState<Record<string, { say: string; at: number }>>({});
  const [note, setNote] = useState<Record<string, string>>({});
  const [asking, setAsking] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const busy = !!making;

  const finish = async (s: MyStyle) => {
    const id = s.record.id;
    const tell = (say: string, at: number) => setWork((w) => ({ ...w, [id]: { say, at } }));
    setNote((n) => ({ ...n, [id]: "" }));
    let now = s;
    try {
      tell("Getting ready", 0);
      now = await renderStylePreview(now, (await own?.()) ?? null, tell);
      put(now);
    } catch (e) {
      reportCaught(e, "seedance-studio/my-styles/preview");
      setNote((n) => ({ ...n, [id]: `Its preview wasn't made: ${e instanceof Error ? e.message : "the renderer stopped."}` }));
    }
    try {
      if (!now.art) {
        tell("Drawing its poster", 0.97);
        const drawn = await drawStylePoster(now);
        if (drawn) put(drawn);
      }
    } catch (e) {
      // The still from its own preview stands in, so nothing is missing on screen.
      reportCaught(e, "seedance-studio/my-styles/poster");
    }
    setWork(({ [id]: _done, ...rest }) => rest);
  };

  const make = async (input: { file?: File; words?: string }) => {
    setError(null);
    setMaking({ step: input.file ? "copying" : "naming", at: 0 });
    try {
      const s = await makeStyle({ ...input, taken: presets.map((p) => p.id) }, (step, at) => setMaking({ step, at }));
      put(s);
      setWords("");
      setMaking(null);
      void finish(s);
    } catch (e) {
      reportCaught(e, "seedance-studio/my-styles/make");
      setMaking(null);
      setError({ text: e instanceof Error ? e.message : "That style couldn't be made.", again: () => void make(input) });
    }
  };
  const take = (f?: File | null) => {
    if (!f) return;
    if (!f.type.startsWith("video/")) return setError({ text: `${f.name} isn't a video. Choose an MP4 or MOV.`, again: () => file.current?.click() });
    void make({ file: f, words: words.trim() || undefined });
  };
  const remove = async (id: string) => {
    setAsking(null);
    try {
      await removeStyle(id);
      await reload();
    } catch (e) {
      reportCaught(e, "seedance-studio/my-styles/remove");
      setError({ text: e instanceof Error ? e.message : "It couldn't be removed.", again: () => void remove(id) });
    }
  };

  return (
    <div className="fxs-my">
      <h1>My styles</h1>
      <p className="fxs-lede">Made from your own videos or your own words. The original video stays on your PC, untouched.</p>
      {!live && <p className="fxs-note" role="status">{why || "Your PC isn't answering, so this is the last list it gave."} <button type="button" onClick={() => void reload()}>Try again</button></p>}

      <div className="fxs-make">
        <div className={`fxs-drop${over ? " is-over" : ""}`} onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); if (!busy) take(e.dataTransfer.files[0]); }}>
          <h2>Drop a video whose editing you love</h2>
          <p>It is watched, named and written up as a style you can use on your own footage.</p>
          <button type="button" className="fxs-go" disabled={busy} onClick={() => file.current?.click()}>Choose a video</button>
          <input ref={file} type="file" accept="video/*" hidden onChange={(e) => { take(e.target.files?.[0]); e.target.value = ""; }} />
        </div>
        <form className="fxs-drop" onSubmit={(e) => { e.preventDefault(); if (words.trim()) void make({ words: words.trim() }); }}>
          <h2><label htmlFor="fxs-words">Or say it</label></h2>
          <textarea id="fxs-words" rows={3} value={words} onChange={(e) => setWords(e.target.value)} placeholder="Fire circling me in the hook, glass breaking on the drop, everything else black and white" />
          <button type="submit" className="fxs-ghost" disabled={busy || !words.trim()}>Make this style</button>
        </form>
      </div>
      {making && <div className="fxs-work" role="status"><span>{MAKE_SAYS[making.step]}</span><progress value={making.at} max={1} /></div>}
      {error && <p className="fxs-err" role="alert">{error.text} <button type="button" onClick={() => { setError(null); error.again(); }}>Try again</button></p>}

      <ul className="fxs-rows">
        {mine.map((s) => {
          const p = presets.find((x) => x.id === s.record.id);
          if (!p) return null;
          const r = s.record;
          const on = work[r.id];
          const clip = styleMedia(s, "preview");
          const original = styleMedia(s, "original");
          const still = styleMedia(s, "art") ?? styleMedia(s, "poster");
          const does = r.techniques.map((id) => techniqueById(id)).filter((t) => t && canRender(t)).map((t) => t!.name);
          return (
            <li key={r.id}>
              <div className="fxs-pic">
                {clip ? <video src={clip} poster={still ?? undefined} muted loop playsInline autoPlay /> : original ? <video src={`${original}#t=1`} muted playsInline preload="metadata" /> : still ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={still} alt="" />
                ) : <span className="fxs-noart" style={{ background: `linear-gradient(140deg, ${r.palette[1] ?? "#2b2550"}, ${r.palette[0] ?? "#0d0b14"})` }} />}
                <em>{clip ? "Rendered by this style" : original ? "Your original. Not rendered by the style yet" : "Concept only, not rendered yet"}</em>
              </div>
              <div>
                <h2>{r.name}</h2>
                <p className="fxs-tag">{r.tagline}</p>
                <p>{r.description}</p>
                <p className="fxs-dim">Uses {does.join(", ")}.</p>
                {!!r.reference?.notSeen.length && <p className="fxs-dim">Not in your video: {r.reference.notSeen.map((x) => x.replace(/[.;]$/, "")).join("; ")}.</p>}
                {on ? <div className="fxs-work" role="status"><span>{on.say}</span><progress value={on.at} max={1} /></div> : (
                  <div className="fxs-acts">
                    <button type="button" className="fxs-go" onClick={() => onUse(p)}>{r.id === selectedId ? "Keep this style" : "Use this style"}</button>
                    <button type="button" className="fxs-ghost" onClick={() => onOpen(r.id)}>{original ? "Recipe and original" : "How it's made"}</button>
                    <button type="button" className="fxs-ghost" onClick={() => void finish(s)}>{s.preview ? "Remake its preview" : "Make its preview"}</button>
                    {asking === r.id ? (
                      <><button type="button" className="fxs-ghost is-warn" onClick={() => void remove(r.id)}>Yes, remove it</button><button type="button" className="fxs-ghost" onClick={() => setAsking(null)}>Keep it</button></>
                    ) : <button type="button" className="fxs-ghost" onClick={() => setAsking(r.id)}>Remove</button>}
                  </div>
                )}
                {asking === r.id && <p className="fxs-dim">It leaves this list. Its files move to the _removed folder on your PC, so nothing is erased.</p>}
                {note[r.id] && <p className="fxs-err" role="alert">{note[r.id]} <button type="button" onClick={() => void finish(s)}>Try again</button></p>}
              </div>
            </li>
          );
        })}
      </ul>
      {!mine.length && <p className="fxs-dim">Nothing here yet. Your first style appears under this line as soon as it is read.</p>}
    </div>
  );
}
