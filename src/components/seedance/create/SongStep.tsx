"use client";

// ---------------------------------------------------------------------------
// Step 1 — the song, first. The owner: "the music can be uploaded before the
// styles for easier user page to page flows."
//
// The song is what every style is cut to, so it comes first: drop it here, the
// browser measures it (tempo, bars, sections, how intense each part feels — no
// upload, no key), and the next page already knows which styles suit it. It
// can be skipped; nothing here blocks the person who wants to browse first.
// ---------------------------------------------------------------------------

import { useRef, useState } from "react";
import type { MusicMap, StructureLabel } from "@/lib/seedance/audio/music-map";
import { BorderBeam } from "@/components/magicui/border-beam";
import { NumberTicker } from "@/components/magicui/number-ticker";

const LABEL_HUE: Partial<Record<StructureLabel, string>> = {
  intro: "#7a7298",
  verse: "#8b8fff",
  "pre-chorus": "#c99bff",
  chorus: "#ff4d9d",
  drop: "#ff4d9d",
  build: "#e8a33d",
  bridge: "#00cae0",
  breakdown: "#3fd6c1",
  instrumental: "#3fd6c1",
  outro: "#7a7298",
};

export interface SongReadout {
  name: string;
  durationSec: number;
  map: MusicMap;
  /** A steady beat was measured (styleWall.ts STEADY_BEAT). Speech, ambient and effects have none. */
  beat: boolean;
  words: "listening" | "heard" | "none";
}

interface Props {
  song: SongReadout | null;
  analysing: boolean;
  error: string;
  onFile: (f: File) => void;
  onNext: () => void;
  onSkip: () => void;
}

/**
 * Song words ("drop", "verse") mean nothing on a voice-over or wind, so audio
 * with no steady beat gets plain ones: where it peaks, where it opens and closes.
 */
const PLAIN_PART: Partial<Record<StructureLabel, string>> = { chorus: "peak", drop: "peak", build: "rise", intro: "open", outro: "close", breakdown: "quiet" };

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

export function SongStep({ song, analysing, error, onFile, onNext, onSkip }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const sections = song?.map.sections ?? [];
  const hooks = sections.filter((s) => s.label === "chorus" || s.label === "drop").length;

  return (
    <section className="mvw-step" aria-labelledby="mvw-song-h">
      <p className="mvw-kicker">Step 1 of 3</p>
      <h1 id="mvw-song-h" className="mvc-title mvw-h">
        Start with your <em>audio</em>
      </h1>
      <p className="mvw-lede">A song gets the most out of it, but any audio works — a voice-over, a podcast, a speech, ambient sound, a sound effect. Every style is cut to it: the beat and the drops if it has them, the energy and the pauses if it doesn't. Measured right here in your browser; nothing is uploaded.</p>

      <button
        type="button"
        className={`mvw-drop${over ? " is-over" : ""}${song ? " is-done" : ""}`}
        data-standout="the audio drop zone that turns into a measured map of the sound"
        onClick={() => input.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setOver(false);
          const f = Array.from(e.dataTransfer.files).find((x) => x.type.startsWith("audio/") || x.type.startsWith("video/") || /\.(mp3|wav|m4a|flac|ogg|oga|opus|aac|weba|webm|mp4|mov)$/i.test(x.name));
          if (f) onFile(f);
        }}
      >
        <BorderBeam size={260} duration={8} colorFrom="#e8a33d" colorTo="#00cae0" borderWidth={1.5} className="mvc-beam" data-component="@magicui/border-beam" />
        {!song && !analysing && (
          <>
            <span className="mvw-drop-ic" aria-hidden="true">
              <svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M9 18V5l11-2v13" /><circle cx="6" cy="18" r="3" /><circle cx="17" cy="16" r="3" /></svg>
            </span>
            <b>Drop a song — or any audio</b>
            <span>or click to choose · MP3, WAV, M4A, FLAC, OGG, AAC · a video's sound works too</span>
          </>
        )}
        {analysing && (
          <>
            <span className="mvw-eq" aria-hidden="true">{Array.from({ length: 18 }, (_, i) => <i key={i} style={{ animationDelay: `${(i % 6) * 0.11}s` }} />)}</span>
            <b>Listening…</b>
            <span>The beat, the sections and the big moments — a few seconds.</span>
          </>
        )}
        {song && !analysing && (
          <span className="mvw-read">
            <span className="mvw-name">{song.beat ? "♪" : "◉"} {song.name.replace(/\.[^.]+$/, "")}</span>
            <span className="mvw-stats">
              {song.beat ? (
                <span><b><NumberTicker value={Math.round(song.map.bpm)} /></b> BPM</span>
              ) : (
                <span title="No steady beat was found, so styles cut to its energy and pauses instead."><b>Free</b> timing</span>
              )}
              <span><b>{mmss(song.durationSec)}</b> long</span>
              <span><b>{sections.length}</b> {sections.length === 1 ? "section" : "sections"}</span>
              <span><b>{hooks}</b> {song.beat ? (hooks === 1 ? "hook" : "hooks") : (hooks === 1 ? "peak" : "peaks")}</span>
            </span>
            <span className="mvw-strip" role="img" aria-label={`${song.beat ? "Song" : "Audio"} map: ${sections.map((s) => `${s.label} at ${mmss(s.startSec)}`).join(", ")}`}>
              {sections.map((s) => (
                <i
                  key={s.id}
                  title={`${s.label} · ${mmss(s.startSec)} · intensity ${Math.round(s.arousal * 100)}%`}
                  style={{ flex: Math.max(0.5, s.endSec - s.startSec), height: `${28 + s.arousal * 72}%`, background: LABEL_HUE[s.label] ?? "#8b8fff" }}
                >
                  <s>{song.beat ? s.label : PLAIN_PART[s.label] ?? ""}</s>
                </i>
              ))}
            </span>
            <span className="mvw-small">
              {song.words === "listening" ? "Hearing the words in the background…" : song.words === "heard" ? "Words heard — the plan will follow them." : song.beat ? "No words heard — styles still cut to the music." : "No words heard — styles cut to the sound itself."}{song.beat ? "" : " No steady beat — styles cut to its energy and pauses instead."} Click to change it.
            </span>
          </span>
        )}
      </button>
      {error && (
        <p className="mvw-err" role="alert">
          {error} <button type="button" onClick={() => input.current?.click()}>Try another file</button>
        </p>
      )}

      <div className="mvw-next">
        <button type="button" className="mvc-go mvw-cta" onClick={onNext} disabled={analysing}>
          {song ? "Pick a VFX editing style →" : "Pick a VFX editing style first →"}
        </button>
        {!song && (
          <button type="button" className="mvc-ghost" onClick={onSkip}>
            Skip — just chat
          </button>
        )}
      </div>
      <input ref={input} type="file" accept="audio/*,video/*,.mp3,.wav,.m4a,.flac,.ogg,.opus,.aac,.webm,.mp4,.mov" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) onFile(f); e.target.value = ""; }} />
    </section>
  );
}
