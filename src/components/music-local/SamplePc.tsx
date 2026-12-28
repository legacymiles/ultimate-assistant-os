"use client";

// Sample — upload a song (or paste a link), drag across its waveform to chop
// a few seconds, and a new beat is built around that loop: pitched, stretched
// to the genre's tempo, aligned on the beat. "Tell the AI to sample it" is the
// Producer chat underneath. Made on the owner's own card, free.

import { useEffect, useRef, useState } from "react";
import type { ToolProps } from "@/lib/music-creator/tools";
import type { Recipe } from "@/lib/music-local/change";
import { audioUrl, type Source } from "@/lib/music-local/client";
import { genreById, NEW_VOICES } from "@/lib/music-local/genres";
import { reportCaught } from "@/lib/site-errors/client";
import { Deck, Fader, fmt, GenrePicker, PcBadge, PcOff, Producer, Room, Segmented, Stage, usePc, useAutoTitle, useMaker, useSession, Vu } from "./parts";

const KEY = "local-sample";

export function SamplePc(props: ToolProps) {
  const g0 = genreById("boom-bap")!;
  const { s, set } = useSession(props, KEY, {
    mode: "sample",
    genre: g0.id,
    genreCaption: g0.caption,
    genreBpm: g0.bpm,
    sampleStart: 20,
    sampleSeconds: 4,
    samplePitch: 0,
    samplePart: "full",
    sampleTone: "clean",
    seconds: 40,
    newVoice: "rap",
    lyrics: "",
  });
  const { pc, recheck } = usePc();
  const m = useMaker(set);
  const [more, setMore] = useState(false);
  const r = s.recipe;
  const src = r.source ? s.sources[r.source] : null;
  const g = genreById(r.genre) ?? g0;
  const edit = (patch: Partial<Recipe>) => set((cur) => ({ recipe: { ...cur.recipe, ...patch } }));
  const busy = !!m.job;
  const ready = !!src && !!pc?.up && !busy;

  const stageTitle = src ? `${src.title} (flipped, ${g.label})` : "Your flip";
  useAutoTitle(props, s.takes.length > 0, stageTitle);
  return (
    <Room label="Sample">
      <div className="gr-top">
        <span className="gr-k">Jarvis Audio Studio · Sample</span>
        <PcBadge pc={pc} working={busy} />
      </div>
      <h1 className="gr-h1">
        Chop it. <em>Flip it.</em> Own it.
      </h1>
      <p className="gr-sub">Upload a song, drag across the part you want, and a brand-new beat is built around that loop. Then tell the Producer how to flip it.</p>
      <PcOff pc={pc} recheck={recheck} job={`Sample ${r.sampleSeconds}s of ${src?.title ?? "a song"} from ${r.sampleStart}s into a ${g.label} beat.`} />

      <div className="gr-two">
        <Deck
          title="THE RECORD TO SAMPLE"
          pc={pc}
          source={src}
          onSource={(x) => set((cur) => ({ sources: x ? { ...cur.sources, [x.id]: x } : cur.sources, recipe: { ...cur.recipe, source: x?.id, sampleStart: x ? Math.round(x.seconds / 3) : cur.recipe.sampleStart } }))}
        />
        <div className="gr-mixer" data-standout="chop-mixer">
          <Vu live={busy} />
          <span className="gr-k">Build the beat in</span>
          <GenrePicker value={g.id} onChange={(x) => edit({ genre: x.id, genreCaption: x.caption, genreBpm: x.bpm })} />
          <span className="gr-k">Chop</span>
          <Segmented
            label="What to chop"
            value={r.samplePart ?? "full"}
            onChange={(v) => edit({ samplePart: v })}
            options={[
              { id: "full", label: "Whole record" },
              { id: "vocals", label: "Just the vocal" },
            ]}
          />
          <Fader label="Pitch" left="−12" right="+12" min={-12} max={12} value={r.samplePitch ?? 0} onChange={(v) => edit({ samplePitch: v })} show={(v) => `${v > 0 ? "+" : ""}${v} st`} />
          <Segmented
            label="Tone"
            value={r.sampleTone ?? "clean"}
            onChange={(v) => edit({ sampleTone: v })}
            options={[
              { id: "clean", label: "Clean" },
              { id: "lofi", label: "Dusty" },
              { id: "bright", label: "Bright" },
            ]}
          />
          <button type="button" className="gr-press" disabled={!ready} onClick={() => void m.make({ ...r, seed: Math.floor(Math.random() * 2 ** 31) }, "Pressed it")}>
            {busy ? "Recording…" : "FLIP IT"}
          </button>
          <p className="gr-hint">{!src ? "Add a song first." : !pc?.up ? "Waiting for your PC studio." : `${r.sampleSeconds}s from ${fmt(r.sampleStart ?? 0)}, looped into ${r.seconds}s of ${g.label}.`}</p>
          <button type="button" className="gr-more" onClick={() => setMore((x) => !x)} aria-expanded={more}>
            {more ? "Fewer options" : "More: length, a verse on top, levels"}
          </button>
          {more && (
            <>
              <Fader label="Length" left="20s" right="2 min" min={20} max={120} step={5} value={r.seconds ?? 40} onChange={(v) => edit({ seconds: v })} show={(v) => `${v}s`} />
              <Fader label="Sample level" left="Under" right="Upfront" min={40} max={150} value={Math.round((r.sampleLevel ?? 1) * 100)} onChange={(v) => edit({ sampleLevel: v / 100 })} show={(v) => `${v}%`} />
              <textarea rows={3} value={r.lyrics ?? ""} onChange={(e) => edit({ lyrics: e.target.value })} placeholder="Optional: a verse to sing or rap over it (leave empty for a beat)" aria-label="Lyrics over the sample" />
              {r.lyrics?.trim() && (
                <select className="gr-select" value={r.newVoice} onChange={(e) => edit({ newVoice: e.target.value })} aria-label="Who performs it">
                  {NEW_VOICES.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.label}
                    </option>
                  ))}
                </select>
              )}
            </>
          )}
        </div>
      </div>

      {src && <Chopper src={src} start={r.sampleStart ?? 0} len={r.sampleSeconds ?? 4} onChange={(start, len) => edit({ sampleStart: start, sampleSeconds: len })} />}

      <Stage s={s} set={set} job={m.job} err={m.err} started={m.started} retry={m.retry} clear={m.clear} title={stageTitle} />
      <Producer s={s} set={set} onMake={(x, _p, say) => void m.make(x, say)} busy={busy} canMake={!!src && !!pc?.up} extraChips={["Chop it shorter", "Pitch it up", "Dustier"]} />
    </Room>
  );
}

/** The waveform: drag across it to choose the chop; the window plays on its own. */
function Chopper({ src, start, len, onChange }: { src: Source; start: number; len: number; onChange: (start: number, len: number) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const [peaks, setPeaks] = useState<number[] | null>(null);
  const [err, setErr] = useState("");
  const [tries, setTries] = useState(0);
  const drag = useRef<number | null>(null);
  const audio = useRef<HTMLAudioElement>(null);
  const stopAt = useRef(0);

  useEffect(() => {
    let dead = false;
    setErr("");
    (async () => {
      try {
        const buf = await (await fetch(audioUrl(src.audio))).arrayBuffer();
        const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        const ctx = new Ctx();
        const data = await ctx.decodeAudioData(buf);
        void ctx.close();
        const ch = data.getChannelData(0);
        const n = 600;
        const step = Math.floor(ch.length / n);
        const out: number[] = [];
        for (let i = 0; i < n; i++) {
          let mx = 0;
          for (let j = i * step; j < (i + 1) * step; j += 32) mx = Math.max(mx, Math.abs(ch[j] || 0));
          out.push(mx);
        }
        if (!dead) setPeaks(out);
      } catch (e) {
        reportCaught(e, "music-local/waveform");
        if (!dead) setErr("The waveform couldn't be drawn. You can still set the chop with the numbers below.");
      }
    })();
    return () => {
      dead = true;
    };
  }, [src.audio, tries]);

  useEffect(() => {
    const c = canvas.current;
    if (!c || !peaks) return;
    const w = (c.width = c.clientWidth * devicePixelRatio);
    const h = (c.height = c.clientHeight * devicePixelRatio);
    const x = c.getContext("2d")!;
    x.clearRect(0, 0, w, h);
    const bw = w / peaks.length;
    const top = Math.max(...peaks, 0.01);
    peaks.forEach((p, i) => {
      const t = (i / peaks.length) * src.seconds;
      x.fillStyle = t >= start && t <= start + len ? "#ff6a2b" : "#2a1d12";
      const bh = Math.max(2, (p / top) * h * 0.92);
      x.fillRect(i * bw, (h - bh) / 2, Math.max(1, bw - 1), bh);
    });
  }, [peaks, start, len, src.seconds]);

  const at = (clientX: number) => {
    const b = wrap.current!.getBoundingClientRect();
    return Math.max(0, Math.min(src.seconds, ((clientX - b.left) / b.width) * src.seconds));
  };
  const play = () => {
    const a = audio.current;
    if (!a) return;
    a.currentTime = start;
    stopAt.current = start + len;
    void a.play().catch((e) => reportCaught(e, "music-local/chop-play"));
  };

  return (
    <div className="gr-strip" data-component="magicui/waveform">
      <span className="gr-k">Drag across the part you want · {len.toFixed(1)}s from {fmt(start)}</span>
      <div
        ref={wrap}
        className="gr-wave"
        role="slider"
        aria-label="Sample start"
        aria-valuemin={0}
        aria-valuemax={Math.round(src.seconds)}
        aria-valuenow={Math.round(start)}
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === "ArrowRight") onChange(Math.min(src.seconds - len, start + 0.5), len);
          if (e.key === "ArrowLeft") onChange(Math.max(0, start - 0.5), len);
        }}
        onPointerDown={(e) => {
          (e.target as Element).setPointerCapture?.(e.pointerId);
          drag.current = at(e.clientX);
        }}
        onPointerMove={(e) => {
          if (drag.current === null) return;
          const a = drag.current;
          const b = at(e.clientX);
          const s0 = Math.min(a, b);
          const l = Math.max(1, Math.min(30, Math.abs(b - a)));
          onChange(Math.round(s0 * 10) / 10, Math.round(l * 10) / 10);
        }}
        onPointerUp={(e) => {
          const a = drag.current;
          drag.current = null;
          if (a !== null && Math.abs(at(e.clientX) - a) < 0.3) onChange(Math.round(Math.min(a, src.seconds - len) * 10) / 10, len);
        }}
      >
        <canvas ref={canvas} />
        {!peaks && !err && (
          <div style={{ position: "absolute", inset: "30px 16px auto", textAlign: "center", font: "600 13px var(--mono)" }} role="status">
            Drawing the waveform…
            <div className="gr-prog" style={{ marginTop: 8 }}>
              <i />
            </div>
          </div>
        )}
      </div>
      {err && (
        <div className="gr-err" role="alert">
          {err}
          <div className="gr-row">
            <button type="button" className="gr-btn" onClick={() => setTries((t) => t + 1)}>
              Try drawing it again
            </button>
          </div>
        </div>
      )}
      <div className="gr-row">
        <button type="button" className="gr-btn is-hot" onClick={play}>
          ▶ Hear the chop
        </button>
        <label className="gr-num">
          start
          <input type="number" min={0} max={Math.round(src.seconds)} step={0.5} value={start} onChange={(e) => onChange(Math.max(0, Number(e.target.value) || 0), len)} />
        </label>
        <label className="gr-num">
          seconds
          <input type="number" min={1} max={30} step={0.5} value={len} onChange={(e) => onChange(start, Math.max(1, Math.min(30, Number(e.target.value) || 4)))} />
        </label>
      </div>
      <audio
        ref={audio}
        src={audioUrl(src.audio)}
        preload="none"
        onTimeUpdate={(e) => {
          if (e.currentTarget.currentTime >= stopAt.current) e.currentTarget.pause();
        }}
      />
    </div>
  );
}
