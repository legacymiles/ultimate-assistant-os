"use client";

// ---------------------------------------------------------------------------
// Two pictures, one frame, a handle between them.
//
// It does two jobs. It is what the WebGL reveal falls back to when there is no
// WebGL or the reader asked for less motion — same comparison, made with a
// thumb you can drag or arrow along. And it is the Compare feature: the same
// subject in two different styles, which is the fastest way to decide between
// them without spending a generation on either.
//
// Keyboard first: the handle is a real slider, so left/right, Home and End all
// work, and a screen reader is told what the two sides are.
// ---------------------------------------------------------------------------

import { useRef, useState } from "react";

interface Side {
  src: string;
  /** What this side is — a style's name, or "the grade pulled out". */
  label: string;
  /**
   * Flatten this side's colour and contrast in the browser.
   *
   * The reveal's base layer is the same picture with its grade pulled out, done
   * in the shader. When there is no WebGL the slider stands in for it, and
   * showing the identical picture on both sides while the caption claims one is
   * flattened would be a lie told by the fallback. This is the CSS equivalent
   * of the shader's flat_(): 86% of the saturation gone, contrast eased, lifted
   * off black.
   */
  flat?: boolean;
}

export function CompareSlider({ left, right, caption }: { left: Side; right: Side; caption?: string }) {
  const [at, setAt] = useState(50);
  const box = useRef<HTMLDivElement>(null);

  const dragTo = (clientX: number) => {
    const r = box.current?.getBoundingClientRect();
    if (!r) return;
    setAt(Math.max(0, Math.min(100, ((clientX - r.left) / r.width) * 100)));
  };

  return (
    <figure className="cmp" data-standout="compare">
      <div
        className="cmp-box"
        ref={box}
        style={{ ["--at" as string]: `${at}%` }}
        onPointerDown={(e) => {
          (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
          dragTo(e.clientX);
        }}
        onPointerMove={(e) => {
          if (e.buttons === 1) dragTo(e.clientX);
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className={right.flat ? "cmp-img is-flat" : "cmp-img"} src={right.src} alt="" loading="lazy" />
        <div className="cmp-clip">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className={left.flat ? "cmp-img is-flat" : "cmp-img"} src={left.src} alt="" loading="lazy" />
        </div>
        <div className="cmp-line" aria-hidden="true" />
        <span className="cmp-tag cmp-tag-l">{left.label}</span>
        <span className="cmp-tag cmp-tag-r">{right.label}</span>
      </div>
      <label className="cmp-ctrl">
        <span>
          Slide between <b>{left.label}</b> and <b>{right.label}</b>
        </span>
        <input
          type="range"
          min={0}
          max={100}
          value={Math.round(at)}
          onChange={(e) => setAt(Number(e.target.value))}
          aria-label={`How much of ${left.label} to show against ${right.label}`}
        />
      </label>
      {caption ? <figcaption className="cmp-cap">{caption}</figcaption> : null}
    </figure>
  );
}
