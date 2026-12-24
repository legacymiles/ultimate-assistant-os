"use client";

// ---------------------------------------------------------------------------
// The four sheets: Look, Export, Quality and Bench.
//
// Each is opened by a labelled row in the top bar's More ▾ (The look also from
// the empty screen and the player), opens over the film, and shows everything
// it has at once. Nothing in here is nested, and nothing in here is an icon
// the owner has to guess at. Esc or a press outside the panel closes it.
// ---------------------------------------------------------------------------

import { useEffect, useMemo, useState, type ReactNode } from "react";

import { AnimatedCircularProgressBar } from "@/components/magicui/animated-circular-progress-bar";
import { checkFilm, reportLines } from "@/lib/motion-lab/accuracy";
import { runBench, type BenchReport } from "@/lib/motion-lab/bench";
import { canEncodeFrames, supportedSizes } from "@/lib/motion-lab/codecs";
import { mmss, sizeFor, type FilmPatch } from "@/lib/motion-lab/film";
import { PRESETS, preset, resolveLook } from "@/lib/motion-lab/presets";
import { COLOURS } from "@/lib/motion-lab/direct";
import type { MadeVideo } from "@/lib/motion-lab/useMotionLab";
import type { Aspect, MotionFilm, MusicAnalysis, PresetId, StyleBlend } from "@/lib/motion-lab/types";

// --- the shell -------------------------------------------------------------

export function Sheet({ title, blurb, onClose, children }: { title: string; blurb?: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="ml-sheet" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="ml-sheet__panel">
        <div className="ml-sheet__head">
          <div>
            <h2>{title}</h2>
            {blurb ? <p>{blurb}</p> : null}
          </div>
          <button type="button" className="ml-btn" onClick={onClose}>
            Close
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

// --- the look --------------------------------------------------------------

export function LookSheet({
  film,
  onApply,
  onPick,
  onSaveStyle,
  onClose,
}: {
  /** Null before a song is in: the owner can still choose the look first. */
  film: MotionFilm | null;
  onApply: (patch: FilmPatch) => void;
  /** Where a look picked with no film yet goes, so the first cut wears it. */
  onPick: (style: StyleBlend) => void;
  onSaveStyle: (name: string) => void;
  onClose: () => void;
}) {
  const [a, setA] = useState<PresetId>(film?.style.a ?? "neon-geometry");
  const [b, setB] = useState<PresetId>(film?.style.b ?? "cosmic-journey");
  const [mix, setMix] = useState(film?.style.mix ?? 0.35);
  const [name, setName] = useState("");

  const look = useMemo(() => resolveLook({ a, b, mix }), [a, b, mix]);
  const swatch = (id: PresetId) => {
    const p = preset(id);
    return { background: `linear-gradient(120deg, ${p.palette.void}, ${p.palette.accent} 45%, ${p.palette.hero})` };
  };

  return (
    <Sheet
      title="The look"
      blurb={
        film
          ? "Pick one of the ten, or blend two of them. The slider is a real mix — colours, materials, shapes, worlds and how high the ball arcs all move together."
          : "Pick one of the ten, or blend two of them. There is no song in yet, so this is the look the first cut will be built in — drop a song in after and it arrives wearing it."
      }
      onClose={onClose}
    >
      <div className="ml-presets">
        {PRESETS.map((p) => (
          <button
            key={p.id}
            type="button"
            className="ml-preset"
            aria-pressed={p.id === a}
            onClick={() => setA(p.id)}
          >
            <span className="ml-preset__swatch" style={swatch(p.id)} />
            <span className="ml-preset__name">{p.name}</span>
            <span className="ml-preset__why">{p.blurb}</span>
          </button>
        ))}
      </div>

      <div className="ml-group">
        <div className="ml-group__head">
          <span>Blend it with</span>
          <span>{look.label}</span>
        </div>
        <div className="ml-transport" style={{ padding: 0 }}>
          <label className="ml-label">
            Second look
            <select className="ml-select" value={b} onChange={(e) => setB(e.target.value as PresetId)}>
              {PRESETS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="ml-slider" style={{ marginTop: 10 }}>
          <div className="ml-slider__row">
            <span className="ml-label" style={{ textTransform: "none", letterSpacing: 0 }}>
              How much of {preset(b).name}
            </span>
            <span className="ml-slider__value">{Math.round(mix * 100)}%</span>
          </div>
          <input type="range" min={0} max={100} value={Math.round(mix * 100)} onChange={(e) => setMix(Number(e.target.value) / 100)} aria-label={`How much of ${preset(b).name}`} />
        </div>
        <div className="ml-presets" style={{ marginTop: 12 }}>
          <div className="ml-preset" style={{ cursor: "default" }}>
            <span className="ml-preset__swatch" style={{ background: `linear-gradient(120deg, ${look.palette.void}, ${look.palette.accent} 40%, ${look.palette.accent2} 70%, ${look.palette.hero})` }} />
            <span className="ml-preset__name">The mix</span>
            <span className="ml-preset__why">{look.materials.slice(0, 3).join(", ")} · {look.worlds.slice(0, 2).join(", ").replace(/-/g, " ")}</span>
          </div>
        </div>
      </div>

      {film ? (
      <div className="ml-group">
        <div className="ml-group__head">
          <span>Colour by name</span>
        </div>
        <div className="ml-starters">
          {["gold", "purple", "cyan", "crimson", "emerald", "silver", "amber", "rose"].map((word) => (
            <button
              key={word}
              type="button"
              className="ml-starter"
              style={{ borderColor: COLOURS[word] ?? undefined }}
              onClick={() => onApply({ tint: { accent: COLOURS[word], hero: COLOURS[word] } })}
            >
              {word}
            </button>
          ))}
          {film.tint ? (
            <button type="button" className="ml-starter" onClick={() => onApply({ tint: {} })}>
              back to the preset&apos;s own colours
            </button>
          ) : null}
        </div>
      </div>
      ) : null}

      {film ? (
      <div className="ml-group">
        <div className="ml-group__head">
          <span>This cut</span>
          <span>seed {film.seed}</span>
        </div>
        <div className="ml-transport" style={{ padding: 0 }}>
          <button type="button" className="ml-btn" onClick={() => onApply({ seed: Math.floor(Math.random() * 1e6) })}>
            Reroll the cut
          </button>
          <button type="button" className="ml-btn" onClick={() => onApply({ loopPerfect: !film.loopPerfect })} aria-pressed={film.loopPerfect}>
            {film.loopPerfect ? "Looping: on" : "Looping: off"}
          </button>
          <label className="ml-label">
            Shape
            <select className="ml-select" value={film.aspect} onChange={(e) => onApply({ aspect: e.target.value as Aspect })}>
              <option value="16:9">16:9 — wide</option>
              <option value="9:16">9:16 — a reel</option>
              <option value="1:1">1:1 — square</option>
              <option value="4:5">4:5 — a feed post</option>
            </select>
          </label>
        </div>
      </div>
      ) : null}

      <div className="ml-transport" style={{ padding: "14px 0 0" }}>
        <button
          type="button"
          className="ml-btn ml-btn--primary ml-btn--big"
          onClick={() => {
            if (film) onApply({ style: { a, b, mix } });
            else onPick({ a, b, mix });
            onClose();
          }}
        >
          {film ? "Use this look" : "Start in this look"}
        </button>
        {film ? (
          <>
            <input className="ml-input" placeholder="Name it to save it" value={name} onChange={(e) => setName(e.target.value)} aria-label="Name for this look" />
            <button type="button" className="ml-btn" disabled={!name.trim()} onClick={() => { onApply({ style: { a, b, mix } }); onSaveStyle(name.trim()); setName(""); }}>
              Save the look
            </button>
          </>
        ) : null}
      </div>
    </Sheet>
  );
}

// --- export ----------------------------------------------------------------

export function ExportSheet({
  film,
  made,
  hasAudio,
  busy,
  progressDone,
  progressTotal,
  progressStage,
  onRender,
  onRenderOnPC,
  onCancel,
  onClose,
}: {
  film: MotionFilm;
  made: MadeVideo | null;
  hasAudio: boolean;
  busy: boolean;
  progressDone: number;
  progressTotal: number;
  progressStage: string;
  onRender: (o: { short: number; fps: number; format: "mp4" | "webm" }) => void;
  onRenderOnPC: (o: { short: number; fps: number }) => void;
  onCancel: () => void;
  onClose: () => void;
}) {
  const [short, setShort] = useState(1080);
  const [fps, setFps] = useState(30);
  const [format, setFormat] = useState<"mp4" | "webm">("mp4");
  const [sizes, setSizes] = useState<number[] | null>(null);
  const frames = canEncodeFrames();

  useEffect(() => {
    let live = true;
    void supportedSizes(film, fps).then((s) => live && setSizes(s));
    return () => {
      live = false;
    };
  }, [film, fps]);

  const { width, height } = sizeFor(film, short);
  const pct = progressTotal ? Math.round((progressDone / progressTotal) * 100) : 0;

  return (
    <Sheet
      title="Export the video"
      blurb={
        frames
          ? "Rendered frame by frame in this browser with your own audio muxed in, so the file is in sync by construction — not re-timed afterwards."
          : "This browser has no frame encoder, so the export is a real-time capture: it plays the film once and records it. It works, it just takes as long as the song."
      }
      onClose={onClose}
    >
      <div className="ml-readout">
        <div className="ml-stat">
          <div className="ml-stat__value">
            {width}×{height}
          </div>
          <div className="ml-stat__name">Size</div>
        </div>
        <div className="ml-stat">
          <div className="ml-stat__value">{mmss(film.durationSec)}</div>
          <div className="ml-stat__name">Length</div>
        </div>
        <div className="ml-stat">
          <div className="ml-stat__value">{Math.round(film.durationSec * fps)}</div>
          <div className="ml-stat__name">Frames</div>
        </div>
      </div>

      {!hasAudio ? (
        <div className="ml-note" style={{ margin: "14px 0" }}>
          <span>
            The song for this film is not loaded on this device, so the video would come out silent. Drop the same file
            into the left panel first — the animation is already here and will not change.
          </span>
        </div>
      ) : null}

      <div className="ml-transport" style={{ padding: "14px 0 0" }}>
        <label className="ml-label">
          Quality
          <select className="ml-select" value={short} onChange={(e) => setShort(Number(e.target.value))}>
            <option value={720}>720p</option>
            <option value={1080}>1080p</option>
            <option value={1440}>1440p</option>
            <option value={2160}>4K</option>
          </select>
        </label>
        <label className="ml-label">
          Frame rate
          <select className="ml-select" value={fps} onChange={(e) => setFps(Number(e.target.value))}>
            <option value={24}>24 — film</option>
            <option value={30}>30</option>
            <option value={60}>60 — smooth</option>
          </select>
        </label>
        <label className="ml-label">
          File
          <select className="ml-select" value={format} onChange={(e) => setFormat(e.target.value as "mp4" | "webm")}>
            <option value="mp4">MP4</option>
            <option value="webm">WebM (real-time capture)</option>
          </select>
        </label>
      </div>

      {sizes && !sizes.includes(short) && format === "mp4" ? (
        <p className="ml-check__found" style={{ marginTop: 10 }}>
          This browser would not accept {short}p at {fps} fps. The render steps down to {sizes[0] ?? 1080}p by itself and
          tells you which size it used — nothing fails silently.
        </p>
      ) : null}

      {busy ? (
        <div className="ml-progress" style={{ marginTop: 16 }}>
          <div className="ml-progress__stage">
            <span>{progressStage}</span>
            <span>
              {progressDone}
              {progressTotal ? ` / ${progressTotal}` : ""} frames
            </span>
          </div>
          <div className="ml-progress__bar">
            <div className="ml-progress__fill" style={{ width: `${pct}%` }} />
          </div>
        </div>
      ) : null}

      {made ? (
        <div className="ml-group" style={{ marginTop: 16 }}>
          <div className="ml-group__head">
            <span>What you just made</span>
            <span>
              {made.width}×{made.height} · {made.seconds.toFixed(1)}s · {(made.bytes / 1e6).toFixed(1)} MB
            </span>
          </div>
          {/* Watch it before you trust it. */}
          <video className="ml-made" src={made.href} controls playsInline preload="metadata" />
          <div className="ml-transport" style={{ padding: "10px 0 0" }}>
            <a className="ml-btn" href={made.href} download={made.name}>
              Download it again
            </a>
          </div>
        </div>
      ) : null}

      <div className="ml-transport" style={{ padding: "16px 0 0" }}>
        {busy ? (
          <button type="button" className="ml-btn ml-btn--big ml-btn--danger" onClick={onCancel}>
            Stop the render
          </button>
        ) : (
          <button type="button" className="ml-btn ml-btn--primary ml-btn--big" onClick={() => onRender({ short, fps, format })}>
            Render it here
          </button>
        )}
        <button type="button" className="ml-btn ml-btn--big" disabled={busy} onClick={() => onRenderOnPC({ short, fps })}>
          Render it on my PC
        </button>
      </div>
      <p className="ml-check__found" style={{ marginTop: 10 }}>
        Rendering on your PC files it in your In Queue with the whole film plan, so Claude Code can render it at full size
        on the machine with the GPU. It lands back in Renders when it is done.
      </p>
    </Sheet>
  );
}

// --- quality ---------------------------------------------------------------

export function QualitySheet({ film, analysis, onClose }: { film: MotionFilm; analysis: MusicAnalysis; onClose: () => void }) {
  const report = useMemo(() => checkFilm(film, analysis), [film, analysis]);
  const lines = useMemo(() => reportLines(report, film), [report, film]);

  return (
    <Sheet
      title="Is it actually in sync?"
      blurb="Measured, not claimed: every landing in the film is compared against the musical event it was planned for, and every rule from the brief is checked."
      onClose={onClose}
    >
      <div className="ml-transport" style={{ padding: 0, alignItems: "center" }}>
        <AnimatedCircularProgressBar
          data-component="@magicui/animated-circular-progress-bar"
          value={Math.round(report.score)}
          max={100}
          min={0}
          gaugePrimaryColor="#6ee7ff"
          gaugeSecondaryColor="rgba(255,255,255,0.09)"
          label={`${Math.round(report.score)}`}
          title={`Quality ${Math.round(report.score)} out of 100`}
          className="size-32"
        />
        <div className="ml-readout" style={{ flex: 1 }}>
          {/* Plain numbers, not counters. A measurement that reads 0 until an
              animation has run is a measurement that can lie — on a background
              tab, under reduced motion, or on a slow phone. */}
          <div className="ml-stat ml-stat--good">
            <div className="ml-stat__value">{Math.round(report.accuracy.withinFrame * 100)}%</div>
            <div className="ml-stat__name">Within one frame</div>
          </div>
          <div className="ml-stat">
            <div className="ml-stat__value">{report.accuracy.impacts}</div>
            <div className="ml-stat__name">Landings</div>
          </div>
          <div className="ml-stat">
            <div className="ml-stat__value">{report.accuracy.worstTimingErrorMs} ms</div>
            <div className="ml-stat__name">Worst miss</div>
          </div>
        </div>
      </div>

      <div className="ml-checks">
        {report.checks.map((c) => (
          <div key={c.id} className={`ml-check ml-check--${c.pass ? "pass" : "fail"}`}>
            <span className="ml-check__mark">{c.pass ? "✓" : c.soft ? "!" : "✗"}</span>
            <div>
              <div>{c.what}</div>
              <div className="ml-check__found">
                {c.found}
                {!c.pass && c.fix ? ` — ${c.fix}` : ""}
              </div>
            </div>
          </div>
        ))}
      </div>

      <details style={{ marginTop: 16 }}>
        <summary className="ml-item__meta" style={{ cursor: "pointer" }}>
          The whole report, as text
        </summary>
        <pre style={{ whiteSpace: "pre-wrap", fontSize: 12, color: "var(--ml-dim)", marginTop: 10 }}>{lines.join("\n")}</pre>
      </details>
    </Sheet>
  );
}

// --- the genre bench -------------------------------------------------------

export function BenchSheet({ onClose }: { onClose: () => void }) {
  const [report, setReport] = useState<BenchReport | null>(null);
  const [running, setRunning] = useState(false);
  const [why, setWhy] = useState("");

  const run = () => {
    setRunning(true);
    setWhy("");
    // A timer, not requestAnimationFrame: a tab in the background throttles
    // rAF to a crawl or stops it dead, and the bench then never starts at all
    // — seen live, stuck on "Running…" for a minute.
    setTimeout(() => {
      try {
        setReport(runBench());
      } catch (e) {
        setWhy(e instanceof Error ? e.message : "The bench stopped.");
      } finally {
        setRunning(false);
      }
    }, 0);
  };

  return (
    <Sheet
      title="The genre bench"
      blurb="Eight test songs — hip-hop, R&B, EDM, classical, rock, ambient, cinematic orchestral and slow instrumental — each choreographed and measured here, now. It is how this app proves a slow R&B song does not come out looking like an EDM track."
      onClose={onClose}
    >
      <div className="ml-transport" style={{ padding: 0 }}>
        <button type="button" className="ml-btn ml-btn--primary ml-btn--big" onClick={run} disabled={running}>
          {running ? "Running…" : report ? "Run it again" : "Run the bench"}
        </button>
      </div>

      {why ? <p className="ml-check__found" style={{ marginTop: 12 }}>{why}</p> : null}

      {report ? (
        <>
          <div className="ml-readout" style={{ marginTop: 16 }}>
            <div className={`ml-stat ${report.passed ? "ml-stat--good" : "ml-stat--bad"}`}>
              <div className="ml-stat__value">{report.score}</div>
              <div className="ml-stat__name">Mean quality / 100</div>
            </div>
            <div className="ml-stat ml-stat--good">
              <div className="ml-stat__value">{Math.round(report.withinFrame * 100)}%</div>
              <div className="ml-stat__name">Within one frame</div>
            </div>
            <div className="ml-stat">
              <div className="ml-stat__value">{Math.round(report.separation * 100)}%</div>
              <div className="ml-stat__name">How different they are</div>
            </div>
          </div>

          <div className="ml-checks">
            {report.rows.map((r) => (
              <div key={r.id} className={`ml-check ml-check--${r.genreChecks.every((c) => c.pass) ? "pass" : "fail"}`}>
                <span className="ml-check__mark">{r.genreChecks.every((c) => c.pass) ? "✓" : "✗"}</span>
                <div>
                  <div>{r.label}</div>
                  <div className="ml-check__found">
                    {r.impactsPerBar} landings a bar · {r.shotSec}s shots · {r.film.scenes.length} scenes ·{" "}
                    {Math.round(r.quality.accuracy.withinFrame * 100)}% of {r.quality.accuracy.impacts} on the note
                    {r.genreMatched ? "" : ` · the detector read it as ${r.read}`}
                  </div>
                  {r.genreChecks
                    .filter((c) => !c.pass)
                    .map((c) => (
                      <div className="ml-check__found" key={c.what}>
                        ✗ {c.what} — {c.found}
                      </div>
                    ))}
                </div>
              </div>
            ))}
          </div>
        </>
      ) : null}
    </Sheet>
  );
}
