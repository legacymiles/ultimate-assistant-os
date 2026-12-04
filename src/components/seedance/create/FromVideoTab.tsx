"use client";

// ---------------------------------------------------------------------------
// "From a video" — drop a video in and it copies its style.
//
// The owner's ask: a tab where you upload a video, it works out what kind of
// video it is, and builds a look and an editing style like it.
//
// Everything happens on this machine: probeVideo.client.ts decodes the file
// and fromVideo.ts reads a style off the measurements. No upload, no key, no
// cost — so this works on a fresh install with nothing configured.
//
// The one thing it says out loud, every time, is that only the STYLE is
// copied. Never a frame of the footage.
// ---------------------------------------------------------------------------

import { useRef, useState } from "react";
import type { DirectorPreset } from "@/lib/seedance/presets/types";
import type { RenderingStyleId } from "@/lib/seedance/taxonomy";
import { readStyle, type StyleFromVideo } from "@/lib/seedance/create/fromVideo";
import { ProbeError, probeVideo } from "@/lib/seedance/create/probeVideo.client";
import { mixLabel, resolveMix } from "@/lib/seedance/create/mix";
import { LOOKS, cutImage, lookImage } from "@/lib/seedance/create/styles";
import type { MixSpec } from "@/lib/seedance/create/mix";

interface Props {
  presets: DirectorPreset[];
  bpm: number;
  songLabel?: string;
  /** Take both halves of what was read. */
  onUse: (spec: MixSpec, look: RenderingStyleId) => void;
  /** Take only the editing, and carry on sliding it. */
  onUseCut: (spec: MixSpec) => void;
}

const pctLabel = (c: number): string => (c >= 0.66 ? "Confident" : c >= 0.35 ? "Fairly sure" : "A close call");

export function FromVideoTab({ presets, bpm, songLabel, onUse, onUseCut }: Props) {
  const [busy, setBusy] = useState<{ done: number; note: string } | null>(null);
  const [error, setError] = useState("");
  const [read, setRead] = useState<(StyleFromVideo & { name: string }) | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);

  const take = async (file: File) => {
    setError("");
    setRead(null);
    setBusy({ done: 0, note: "Opening the video…" });
    try {
      const probe = await probeVideo(file, (p) => setBusy(p));
      const style = readStyle(probe, presets, bpm);
      setRead({ ...style, name: file.name });
    } catch (e) {
      setError(e instanceof ProbeError ? e.message : "That video could not be read on this machine. A different file, or a shorter clip, usually works.");
    } finally {
      setBusy(null);
    }
  };

  const onFile = (f: File | undefined) => {
    if (!f) return;
    if (!f.type.startsWith("video/") && !/\.(mp4|mov|webm|m4v|mkv)$/i.test(f.name)) {
      setError("That is not a video. MP4, MOV and WebM all work.");
      return;
    }
    void take(f);
  };

  const look = read ? LOOKS.find((l) => l.id === read.lookMatch.look) : null;
  const mixed = read ? resolveMix(read.cutMatch.spec, presets) : null;
  const a = read ? presets.find((p) => p.id === read.cutMatch.spec.a) : null;
  const b = read?.cutMatch.spec.b ? presets.find((p) => p.id === read.cutMatch.spec.b) ?? null : null;

  return (
    <div className="mvc-fv">
      {!read && (
        <>
          <div
            className={`mvc-drop${over ? " is-over" : ""}`}
            onDragOver={(e) => {
              e.preventDefault();
              setOver(true);
            }}
            onDragLeave={() => setOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setOver(false);
              onFile(e.dataTransfer.files?.[0]);
            }}
          >
            <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
              <rect x="2" y="5" width="14" height="14" rx="2.5" />
              <path d="m16 12 6-4v8l-6-4Z" />
            </svg>
            <b>Drop a video whose style you want</b>
            <s>It is measured here on your machine — never uploaded, no key needed, nothing to pay. Only the style is copied, never the footage.</s>
            <button type="button" className="mvc-dropb" onClick={() => input.current?.click()} disabled={!!busy}>
              {busy ? "Reading…" : "Choose a video"}
            </button>
            <input
              ref={input}
              type="file"
              accept="video/*,.mp4,.mov,.webm,.m4v,.mkv"
              hidden
              onChange={(e) => {
                onFile(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
          </div>

          {busy && (
            <div className="mvc-prog" role="status">
              <div className="mvc-progbar">
                <i style={{ width: `${Math.round(busy.done * 100)}%` }} />
              </div>
              <span>{busy.note}</span>
            </div>
          )}
          {error && <p className="mvc-bad">{error}</p>}
        </>
      )}

      {read && (
        <div className="mvc-readout">
          <div className="mvc-rohead">
            <b>Read off {read.name}</b>
            <button type="button" className="mvc-again" onClick={() => setRead(null)}>
              Try another video
            </button>
          </div>
          <p className="mvc-rosum">{read.summary}</p>

          <div className="mvc-rogrid">
            <div className="mvc-rocard">
              <span className="mvc-rolab">How it looks</span>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={lookImage(read.lookMatch.look)} alt={`A frame rendered as ${look?.name ?? read.lookMatch.look}`} />
              <h4>{look?.name ?? read.lookMatch.look}</h4>
              <s className="mvc-roconf" data-level={pctLabel(read.lookMatch.confidence)}>
                {pctLabel(read.lookMatch.confidence)}
              </s>
              <p>{read.lookMatch.why}</p>
            </div>

            <div className="mvc-rocard">
              <span className="mvc-rolab">How it&apos;s cut</span>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={cutImage(read.cutMatch.spec.a)} alt={`A frame cut in the ${a?.name ?? ""} style`} />
              <h4>{a ? mixLabel(a, b, read.cutMatch.spec.blend) : "—"}</h4>
              <s className="mvc-roconf">
                {read.cutMatch.cutsPerMinute} cuts a minute{songLabel ? `, against ${songLabel}` : ""}
              </s>
              <p>{read.cutMatch.why}</p>
            </div>
          </div>

          <div className="mvc-rofoot">
            <button type="button" className="mvc-pvb" onClick={() => onUseCut(read.cutMatch.spec)}>
              Just the editing — let me slide it
            </button>
            <button type="button" className="mvc-pvb is-go" onClick={() => onUse(read.cutMatch.spec, read.lookMatch.look)} disabled={!mixed}>
              Use this look and cut
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
