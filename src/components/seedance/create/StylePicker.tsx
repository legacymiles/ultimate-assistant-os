"use client";

// ---------------------------------------------------------------------------
// "Pick your style" — the popup behind the Look and Cut tiles on the chat.
//
// Two tabs, because they are two different decisions and the page used to
// offer neither clearly: HOW IT LOOKS is what the picture is made of
// (photoreal, anime, claymation…), HOW IT'S CUT is the editing philosophy.
// Nothing may appear in both — that separation is taxonomy.ts's whole point.
//
// Every option carries a frame generated in that exact style and a line of
// plain English. For a cut, the line is measured against the song in the room
// (styles.ts), so it says "holds a shot about 7s, then the hook cuts every 3s"
// rather than a name the user has to guess at.
// ---------------------------------------------------------------------------

import { useEffect, useRef, useState } from "react";
import { BorderBeam } from "@/components/magicui/border-beam";
import type { DirectorPreset } from "@/lib/seedance/presets/types";
import type { RenderingStyleId } from "@/lib/seedance/taxonomy";
import { LOOKS, cutImage, cutLine, cutTicks, cutsPerMinute, lookFor } from "@/lib/seedance/create/styles";

export type StyleTab = "look" | "cut";

interface Props {
  tab: StyleTab;
  onTab: (t: StyleTab) => void;
  presets: DirectorPreset[];
  presetId: string;
  look: RenderingStyleId | "auto";
  bpm: number;
  /** Song name and length, so the numbers are visibly about this song. */
  songLabel?: string;
  onPickCut: (id: string) => void;
  onPickLook: (id: RenderingStyleId | "auto") => void;
  /** Both choices at once, neither the current one. */
  onSurprise: () => void;
  onClose: () => void;
}

export function StylePicker({ tab, onTab, presets, presetId, look, bpm, songLabel, onPickCut, onPickLook, onSurprise, onClose }: Props) {
  const preset = presets.find((p) => p.id === presetId) ?? presets[0];
  // What the big panel shows. Starts on the current choice; hovering a row
  // previews it without committing, which is the point of a picker this size.
  const [cutPeek, setCutPeek] = useState(presetId);
  const [lookPeek, setLookPeek] = useState<RenderingStyleId>(lookFor(look, preset));
  const card = useRef<HTMLDivElement>(null);

  useEffect(() => setCutPeek(presetId), [presetId]);
  useEffect(() => setLookPeek(lookFor(look, preset)), [look, preset]);

  // Esc closes, focus starts inside, and the page behind cannot be tabbed into.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    };
    document.addEventListener("keydown", onKey);
    card.current?.focus();
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  const big = presets.find((p) => p.id === cutPeek) ?? preset;
  const bigLook = LOOKS.find((l) => l.id === lookPeek) ?? LOOKS[0];
  const others = presets.filter((p) => p.id !== big.id);
  const ticks = cutTicks(big, bpm, "chorus", 12);

  return (
    <div className="mvc-scrim" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div
        ref={card}
        className="mvc-modal"
        role="dialog"
        aria-modal="true"
        aria-label="Pick your style"
        tabIndex={-1}
        data-component="@magicui/border-beam"
        data-standout
      >
        <BorderBeam size={220} duration={9} colorFrom="#f5a524" colorTo="rgba(245,165,36,0)" borderWidth={1.5} className="mvc-beam" />

        <div className="mvc-mh">
          <h2 className={`mvc-mt`}>Pick your style</h2>
          <div className="mvc-tabs" role="tablist" aria-label="What to pick">
            <button type="button" role="tab" aria-selected={tab === "look"} className={tab === "look" ? "is-on" : ""} onClick={() => onTab("look")}>
              How it looks · {LOOKS.length}
            </button>
            <button type="button" role="tab" aria-selected={tab === "cut"} className={tab === "cut" ? "is-on" : ""} onClick={() => onTab("cut")}>
              How it&apos;s cut · {presets.length}
            </button>
          </div>
          <span className="mvc-mmeta">{tab === "cut" && songLabel ? `times measured against ${songLabel}` : tab === "cut" ? "drop a song and these become its real times" : "the picture itself, never the editing"}</span>
          {/* Sits with the tabs because it answers both of them at once. */}
          <button type="button" className="mvc-surprise" onClick={onSurprise} title="Pick a look and a cut for me — never the ones already set">
            Surprise me
          </button>
          <button type="button" className="mvc-mx" aria-label="Close" onClick={onClose}>✕</button>
        </div>

        {tab === "cut" ? (
          <div className="mvc-mb">
            <div className="mvc-big">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <figure><img src={cutImage(big.id)} alt={`A frame cut in the ${big.name} style`} />{big.id === presetId && <span className="mvc-chz">Chosen</span>}</figure>
              <div className="mvc-gen">{big.genres.slice(0, 3).join(" · ")}</div>
              <h3>{big.name}</h3>
              <p>{big.tagline}. {cutLine(big, bpm)}</p>
              <div className="mvc-rhythm">
                <div className="mvc-rl"><span>About {cutsPerMinute(big, bpm)} cuts a minute</span><span>Hook</span></div>
                <div className="mvc-track" aria-hidden="true">
                  {ticks.map((on, i) => <i key={i} className={on ? "is-cut" : ""} style={{ animationDelay: `${i * 0.3}s` }} />)}
                </div>
              </div>
              <button type="button" className="mvc-use" onClick={() => onPickCut(big.id)}>
                {big.id === presetId ? "Keep this cut" : `Use ${big.name}`}
              </button>
            </div>
            <ul className="mvc-list">
              {others.map((p) => (
                <li key={p.id}>
                  <button type="button" onMouseEnter={() => setCutPeek(p.id)} onFocus={() => setCutPeek(p.id)} onClick={() => onPickCut(p.id)}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={cutImage(p.id)} alt="" />
                    <span>
                      <b>{p.name}</b>
                      <s>{cutLine(p, bpm)}</s>
                      <span className="mvc-mini" aria-hidden="true">
                        {cutTicks(p, bpm, "chorus", 8).map((on, i) => <i key={i} className={on ? "is-cut" : ""} />)}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <div className="mvc-mb">
            <div className="mvc-big">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <figure><img src={bigLook.image} alt={`A frame rendered as ${bigLook.name}`} />{lookFor(look, preset) === bigLook.id && <span className="mvc-chz">{look === "auto" ? "Chosen by the director" : "Chosen"}</span>}</figure>
              <div className="mvc-gen">rendering style</div>
              <h3>{bigLook.name}</h3>
              <p>{bigLook.plain}</p>
              <div className="mvc-use-row">
                <button type="button" className="mvc-use" onClick={() => onPickLook(bigLook.id)}>Use {bigLook.name}</button>
                <button type="button" className="mvc-auto" aria-pressed={look === "auto"} onClick={() => onPickLook("auto")}>
                  Let the director choose
                </button>
              </div>
            </div>
            <ul className="mvc-looks">
              {LOOKS.map((l) => (
                <li key={l.id}>
                  <button
                    type="button"
                    aria-pressed={lookFor(look, preset) === l.id}
                    className={lookFor(look, preset) === l.id ? "is-on" : ""}
                    onMouseEnter={() => setLookPeek(l.id)}
                    onFocus={() => setLookPeek(l.id)}
                    onClick={() => onPickLook(l.id)}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={l.image} alt="" />
                    <b>{l.name}</b>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}
