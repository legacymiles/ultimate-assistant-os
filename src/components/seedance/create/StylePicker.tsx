"use client";

// ---------------------------------------------------------------------------
// "Pick your style" — the popup behind the Look and Cut tiles on the chat.
//
// Three tabs, because there are now three ways in and they must never be
// confused with each other:
//
//   ART STYLE   what the picture is made of (photoreal, anime, claymation…)
//   VFX EDITING STYLE   the editing philosophy — one style, or TWO blended
//   FROM A VIDEO   drop a video and copy both halves off it
//
// Nothing may appear in both of the first two — that separation is taxonomy.ts's
// whole point, and the third tab answers both at once by measuring, never by
// mixing the vocabularies.
//
// The Cut tab is a mixer (the owner's ask: "users can pick 1 or 2 and mix
// them... shows a 5 sec preview highlight video of the editing style mix. for
// confirmation or they can go back and keep trying"). So it holds a DRAFT:
// sliding, swapping and talking to the chat all change the draft and re-cut the
// preview, and nothing reaches the film until "Use this mix" is pressed. Every
// draft that gets watched is kept in the history, so backing out of an attempt
// never loses it.
//
// Every option still carries a frame generated in that exact style and a line
// of plain English measured against the song in the room (styles.ts, mix.ts).
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BorderBeam } from "@/components/magicui/border-beam";
import { MagicCard } from "@/components/magicui/magic-card";
import type { DirectorPreset } from "@/lib/seedance/presets/types";
import type { RenderingStyleId } from "@/lib/seedance/taxonomy";
import { LOOKS, cutImage, cutLine, cutTicks, cutsPerMinute, lookFor } from "@/lib/seedance/create/styles";
import { type MixSpec, describeMix, idOf, mixLabel, resolveMix, specOf } from "@/lib/seedance/create/mix";
import { MixPreview } from "./MixPreview";
import { FromVideoTab } from "./FromVideoTab";
import { TuneChat } from "./TuneChat";

export type StyleTab = "look" | "cut" | "video";

interface Props {
  tab: StyleTab;
  onTab: (t: StyleTab) => void;
  presets: DirectorPreset[];
  /** The cut currently on the film — a single style id or a mix id. */
  presetId: string;
  look: RenderingStyleId | "auto";
  bpm: number;
  /** Song name and length, so the numbers are visibly about this song. */
  songLabel?: string;
  /** Mixes tried before, newest first. Ids, so they survive a reload. */
  history: string[];
  /** The user's own photos, so the preview cuts between their pictures. */
  photos?: string[];
  /** A draft was watched — keep it in the history. */
  onTried: (id: string) => void;
  onPickCut: (id: string) => void;
  onPickLook: (id: RenderingStyleId | "auto") => void;
  /** Both choices at once, neither the current one. */
  onSurprise: () => void;
  onClose: () => void;
}

export function StylePicker({
  tab,
  onTab,
  presets,
  presetId,
  look,
  bpm,
  songLabel,
  history,
  photos = [],
  onTried,
  onPickCut,
  onPickLook,
  onSurprise,
  onClose,
}: Props) {
  const fallback = presets[0];
  /** The draft: what the slider and the chat are editing, before it is used. */
  const [spec, setSpec] = useState<MixSpec>(() => specOf(presetId));
  /** Which slot the style list is choosing for, or null when it is closed. */
  const [picking, setPicking] = useState<"a" | "b" | null>(null);
  const [peek, setPeek] = useState<string | null>(null);
  const [lookPeek, setLookPeek] = useState<RenderingStyleId>(lookFor(look, resolveMix(specOf(presetId), presets) ?? fallback));
  const card = useRef<HTMLDivElement>(null);

  // The film changed underneath us (Surprise me, an idea from the shelf): the
  // draft follows it rather than silently showing a stale mix.
  useEffect(() => setSpec(specOf(presetId)), [presetId]);

  const a = presets.find((p) => p.id === spec.a) ?? fallback;
  const b = spec.b ? presets.find((p) => p.id === spec.b) ?? null : null;
  const mixed = useMemo(() => resolveMix(spec, presets) ?? a, [spec, presets, a]);
  const draftId = idOf(spec);
  const onFilm = draftId === presetId;

  useEffect(() => setLookPeek(lookFor(look, mixed)), [look, mixed]);

  // Esc closes, focus starts inside, and the page behind cannot be tabbed into.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        if (picking) return setPicking(null);
        onClose();
      }
    };
    document.addEventListener("keydown", onKey);
    card.current?.focus();
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose, picking]);

  /** Every draft that has been looked at is remembered, so backing out is free. */
  const remember = useCallback((next: MixSpec) => onTried(idOf(next)), [onTried]);

  const setDraft = (next: MixSpec, keep = true) => {
    setSpec(next);
    if (keep) remember(next);
  };

  const bigLook = LOOKS.find((l) => l.id === lookPeek) ?? LOOKS[0];
  const peeked = peek ? presets.find((p) => p.id === peek) ?? mixed : mixed;
  const ticks = cutTicks(peeked, bpm, "chorus", 12);

  const slotFor = (slot: "a" | "b") => {
    const style = slot === "a" ? a : b;
    if (!style) {
      return (
        <button type="button" className="mvc-add" onClick={() => setPicking("b")}>
          <span aria-hidden="true">+</span>
          <b>Add a second VFX editing style</b>
          <s>and slide between them</s>
        </button>
      );
    }
    return (
      <MagicCard className="mvc-sc" gradientColor="rgba(255,77,157,0.14)" gradientFrom="#e8a33d" gradientTo="#00cae0" data-component="@magicui/magic-card">
        <button type="button" className="mvc-scbtn" onClick={() => setPicking(slot)} aria-label={`Change this style — currently ${style.name}`}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img onError={(e) => { e.currentTarget.style.visibility = "hidden"; }} src={cutImage(style.id)} alt={`A frame cut in the ${style.name} style`} />
          <span className="mvc-scn">
            <b>{style.name}</b>
            <s>{cutLine(style, bpm)}</s>
          </span>
          <span className="mvc-scswap">Change</span>
        </button>
      </MagicCard>
    );
  };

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
        <BorderBeam size={220} duration={9} colorFrom="#e8a33d" colorTo="#00cae0" borderWidth={1.5} className="mvc-beam" />

        <div className="mvc-mh">
          <h2 className="mvc-mt">Pick your style</h2>
          <div className="mvc-tabs" role="tablist" aria-label="What to pick">
            <button type="button" role="tab" aria-selected={tab === "look"} className={tab === "look" ? "is-on" : ""} onClick={() => onTab("look")}>
              Art style · {LOOKS.length}
            </button>
            <button type="button" role="tab" aria-selected={tab === "cut"} className={tab === "cut" ? "is-on" : ""} onClick={() => onTab("cut")}>
              VFX editing style · {presets.length}
            </button>
            <button type="button" role="tab" aria-selected={tab === "video"} className={`mvc-tnu${tab === "video" ? " is-on" : ""}`} onClick={() => onTab("video")}>
              From a video
            </button>
          </div>
          <span className="mvc-mmeta">
            {tab === "video"
              ? "measured here — never uploaded"
              : tab === "cut" && songLabel
                ? `times measured against ${songLabel}`
                : tab === "cut"
                  ? "drop a song and these become its real times"
                  : "what the picture is made of — never the editing"}
          </span>
          {tab !== "video" && (
            <button type="button" className="mvc-surprise" onClick={onSurprise} title="Pick an art style and a VFX editing style for me — never the ones already set">
              Surprise me
            </button>
          )}
          <button type="button" className="mvc-mx" aria-label="Close" onClick={onClose}>✕</button>
        </div>

        {/* ---------------------------- VFX EDITING STYLE ---------------------------- */}
        {tab === "cut" && (
          <div className="mvc-mb mvc-mix">
            {picking ? (
              <div className="mvc-choose">
                <div className="mvc-chh">
                  <p className="mvc-plab">{picking === "a" ? "The first VFX editing style" : "The second VFX editing style"}</p>
                  <button type="button" className="mvc-again" onClick={() => setPicking(null)}>Back to the mix</button>
                </div>
                <ul className="mvc-list mvc-grid">
                  {presets
                    .filter((p) => (picking === "a" ? p.id !== spec.b : p.id !== spec.a))
                    .map((p) => (
                      <li key={p.id}>
                        <button
                          type="button"
                          className={(picking === "a" ? spec.a : spec.b) === p.id ? "is-on" : ""}
                          onMouseEnter={() => setPeek(p.id)}
                          onFocus={() => setPeek(p.id)}
                          onMouseLeave={() => setPeek(null)}
                          onBlur={() => setPeek(null)}
                          onClick={() => {
                            const next: MixSpec =
                              picking === "a"
                                ? { ...spec, a: p.id, blend: spec.b ? spec.blend : 0 }
                                : { ...spec, b: p.id, blend: spec.b ? spec.blend : 0.5 };
                            setDraft(next);
                            setPicking(null);
                            setPeek(null);
                          }}
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img onError={(e) => { e.currentTarget.style.visibility = "hidden"; }} src={cutImage(p.id)} alt="" />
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
              <>
                <div className="mvc-mixhead">
                  <p className="mvc-plab">{b ? "Mixing two VFX editing styles" : "One VFX editing style"}</p>
                  <span className="mvc-rate">About {cutsPerMinute(mixed, bpm)} cuts a minute</span>
                </div>

                <div className={`mvc-pair${b ? "" : " is-single"}`}>
                  {slotFor("a")}
                  {b && (
                    <div className="mvc-slot">
                      <button
                        type="button"
                        className="mvc-xx"
                        aria-label={`Drop ${b.name} and keep ${a.name} on its own`}
                        title={`Drop ${b.name}`}
                        onClick={() => setDraft({ a: spec.a, b: null, blend: 0 })}
                      >
                        ✕
                      </button>
                    </div>
                  )}
                  {slotFor("b")}
                </div>

                {b && (
                  <div className="mvc-blend">
                    <div className="mvc-pctr">
                      <span>{Math.round((1 - spec.blend) * 100)}% {a.name}</span>
                      <span>{Math.round(spec.blend * 100)}% {b.name}</span>
                    </div>
                    <input
                      className="mvc-range"
                      type="range"
                      min={0}
                      max={100}
                      step={1}
                      value={Math.round(spec.blend * 100)}
                      aria-label={`How far between ${a.name} and ${b.name}`}
                      onChange={(e) => setSpec({ ...spec, blend: Number(e.target.value) / 100 })}
                      onPointerUp={() => remember(spec)}
                      onKeyUp={() => remember(spec)}
                    />
                    <p className="mvc-mixline">{describeMix(a, b, spec.blend, bpm)}</p>
                  </div>
                )}
                {!b && <p className="mvc-mixline">{cutLine(a, bpm)} Add a second style to slide between the two.</p>}

                <div className="mvc-cols">
                  <div>
                    <MixPreview
                      preset={mixed}
                      bpm={bpm}
                      frames={photos}
                      useLabel={onFilm ? "Already on the film" : b ? "Use this mix" : `Use ${a.name}`}
                      onUse={() => {
                        remember(spec);
                        onPickCut(draftId);
                      }}
                      onBack={onFilm ? undefined : () => setSpec(specOf(presetId))}
                      busy={false}
                    />
                    <TuneChat spec={spec} presets={presets} bpm={bpm} onSpec={(next) => setDraft(next)} />
                  </div>

                  <div className="mvc-hist">
                    <p className="mvc-plab">Every mix you&apos;ve tried</p>
                    {history.length === 0 && <p className="mvc-thint">Nothing yet. Slide, or say what to change, and each version you watch is kept here.</p>}
                    <ul>
                      {history.map((id) => {
                        const s = specOf(id);
                        const sa = presets.find((p) => p.id === s.a);
                        const sb = s.b ? presets.find((p) => p.id === s.b) ?? null : null;
                        const r = resolveMix(s, presets);
                        if (!sa || !r) return null;
                        const current = id === draftId;
                        return (
                          <li key={id} className={current ? "is-on" : ""}>
                            <button type="button" onClick={() => setSpec(s)} disabled={current}>
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img onError={(e) => { e.currentTarget.style.visibility = "hidden"; }} src={cutImage(s.a)} alt="" />
                              <span>
                                <b>{mixLabel(sa, sb, s.blend)}</b>
                                <s>{sb ? `${Math.round((1 - s.blend) * 100)}/${Math.round(s.blend * 100)} · ` : "on its own · "}{cutsPerMinute(r, bpm)} cuts a min</s>
                              </span>
                              <em>{current ? "on screen" : id === presetId ? "on the film" : "Back to it"}</em>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                </div>

                <p className="mvc-foot">Pick one VFX editing style, or two and slide between them. Nothing is used until you press {b ? "Use this mix" : `Use ${a.name}`}.</p>
              </>
            )}
          </div>
        )}

        {/* ---------------------------- ART STYLE ---------------------------- */}
        {tab === "look" && (
          <div className="mvc-mb">
            <div className="mvc-big">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <figure><img onError={(e) => { e.currentTarget.style.visibility = "hidden"; }} src={bigLook.image} alt={`A frame rendered as ${bigLook.name}`} />{lookFor(look, mixed) === bigLook.id && <span className="mvc-chz">{look === "auto" ? "Chosen by the director" : "Chosen"}</span>}</figure>
              <div className="mvc-gen">art style</div>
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
                    aria-pressed={lookFor(look, mixed) === l.id}
                    className={lookFor(look, mixed) === l.id ? "is-on" : ""}
                    onMouseEnter={() => setLookPeek(l.id)}
                    onFocus={() => setLookPeek(l.id)}
                    onClick={() => onPickLook(l.id)}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img onError={(e) => { e.currentTarget.style.visibility = "hidden"; }} src={l.image} alt="" />
                    <b>{l.name}</b>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* ---------------------------- FROM A VIDEO ---------------------------- */}
        {tab === "video" && (
          <div className="mvc-mb">
            <FromVideoTab
              presets={presets}
              bpm={bpm}
              songLabel={songLabel}
              onUse={(s, l) => {
                remember(s);
                onPickLook(l);
                onPickCut(idOf(s));
              }}
              onUseCut={(s) => {
                setDraft(s);
                onTab("cut");
              }}
            />
          </div>
        )}

        {/* The rhythm strip of whatever is under the cursor, so hovering a style
            in the chooser still shows its pace without committing to it. */}
        {tab === "cut" && picking && (
          <div className="mvc-peek" aria-hidden="true">
            <span>{peeked.name} · about {cutsPerMinute(peeked, bpm)} cuts a minute</span>
            <div className="mvc-track">
              {ticks.map((on, i) => <i key={i} className={on ? "is-cut" : ""} style={{ animationDelay: `${i * 0.3}s` }} />)}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
