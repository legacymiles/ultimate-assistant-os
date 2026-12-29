"use client";

// ---------------------------------------------------------------------------
// The fabric, drawn from what the vendor actually wrote.
//
// A buyer's first question is "what IS it" - 400gsm french terry and 280gsm poly
// fleece are different products at the same price, and a generic grey rectangle
// hides exactly that. So the swatch is generated from the composition and the
// GSM: more natural fibre gives a slubbier, warmer weave; a heavier GSM packs
// the threads tighter; mostly-synthetic gets the flat sheen that is the real
// tell. Nothing here is stock art and nothing is a placeholder.
//
// The loupe over it is Magic UI's Lens, which is the page's signature: the thing
// a real buyer does before committing money is hold the cloth up and look at it.
// ---------------------------------------------------------------------------

import { useId } from "react";
import { Lens } from "@/components/magicui/lens";
import { cottonShare } from "@/lib/vendor-sourcing/engine";

export interface WeaveProps {
  fabric?: string;
  gsm?: number;
  /** Threads are drawn at this pitch. The loupe passes a bigger number. */
  scale?: number;
  className?: string;
}

/** The two inks a weave is drawn in, taken from its own fibre content. */
function inks(share: number | null): { warp: string; weft: string; ground: string; sheen: number } {
  if (share === null) return { warp: "#b9bcc4", weft: "#a8acb6", ground: "#e9e7e2", sheen: 0 };
  // Natural reads warm and matt; synthetic reads cool and shiny.
  const warm = share;
  const h = 32 - (1 - warm) * 26;
  const s = 10 + warm * 16;
  return {
    warp: `hsl(${h} ${s}% ${58 - warm * 8}%)`,
    weft: `hsl(${h} ${s}% ${46 - warm * 6}%)`,
    ground: `hsl(${h} ${Math.max(6, s - 4)}% ${90 - warm * 4}%)`,
    sheen: 1 - warm,
  };
}

/**
 * One square of cloth. Deliberately plain SVG so it costs nothing to draw a
 * hundred of them in an index and it magnifies without going soft.
 */
export function Weave({ fabric, gsm, scale = 6, className = "" }: WeaveProps) {
  const id = useId().replace(/:/g, "");
  const share = cottonShare(fabric);
  const { warp, weft, ground, sheen } = inks(share);
  // Heavier cloth packs the threads tighter and makes them thicker.
  const weight = Math.min(1.6, Math.max(0.6, (gsm ?? 300) / 320));
  const pitch = scale * (2 - weight * 0.55);
  const thread = Math.max(1, pitch * 0.42 * weight);

  return (
    <svg
      className={className}
      viewBox="0 0 120 120"
      preserveAspectRatio="xMidYMid slice"
      role="img"
      aria-label={`${gsm ? `${gsm} GSM ` : ""}${fabric ?? "composition not stated"}`}
      style={{ display: "block", width: "100%", height: "100%" }}
    >
      <defs>
        <pattern id={`w${id}`} width={pitch * 2} height={pitch * 2} patternUnits="userSpaceOnUse">
          <rect width={pitch * 2} height={pitch * 2} fill={ground} />
          <rect x="0" y="0" width={pitch} height={thread} fill={warp} />
          <rect x={pitch} y={pitch} width={pitch} height={thread} fill={warp} />
          <rect x="0" y={pitch} width={thread} height={pitch} fill={weft} />
          <rect x={pitch} y="0" width={thread} height={pitch} fill={weft} />
        </pattern>
        {sheen > 0.25 && (
          <linearGradient id={`s${id}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#fff" stopOpacity={0} />
            <stop offset="48%" stopColor="#fff" stopOpacity={sheen * 0.5} />
            <stop offset="100%" stopColor="#fff" stopOpacity={0} />
          </linearGradient>
        )}
      </defs>
      <rect width="120" height="120" fill={`url(#w${id})`} />
      {sheen > 0.25 && <rect width="120" height="120" fill={`url(#s${id})`} />}
      {share === null && (
        <text x="60" y="64" textAnchor="middle" fontSize="11" fill="#5e6a80" fontFamily="system-ui">
          NOT STATED
        </text>
      )}
    </svg>
  );
}

export interface LoupeProps {
  fabric?: string;
  gsm?: number;
  /** What the owner said about it after holding it, when they have. */
  note?: string;
  /** Shown on an empty desk: the same glass, over a cloth nobody owns yet. */
  demo?: boolean;
}

/**
 * The loupe. Hover or drag across the cloth and it magnifies 8x.
 *
 * `@magicui/lens` does the magnifying; the spec beside it is what makes it
 * useful rather than a toy - GSM and composition are the two numbers you cannot
 * judge from a photo, so they sit under the glass.
 */
export function Loupe({ fabric, gsm, note, demo = false }: LoupeProps) {
  return (
    <div className="vs-pane" data-standout="buyer-loupe" data-component="@magicui/lens">
      <h4>{demo ? "This is the loupe" : "Under the loupe"}</h4>
      <div className="vs-loupe-glass">
        <Lens zoomFactor={8} lensSize={128} lensColor="#1b2434" ariaLabel="Magnify the fabric weave">
          <div style={{ aspectRatio: "1 / 1", width: "100%" }}>
            <Weave fabric={fabric} gsm={gsm} scale={9} />
          </div>
        </Lens>
      </div>
      <div className="vs-loupe-spec">
        <span className="vs-label">Weight</span>
        <span className="vs-loupe-gsm">{gsm ? `${gsm}` : "—"}<span style={{ fontSize: 15, marginLeft: 4 }}>GSM</span></span>
      </div>
      <p className="vs-note" style={{ margin: 0 }}>
        {fabric ?? "Composition not stated — ask them for the spec sheet before you order."}
      </p>
      {note ? (
        <p className="vs-note" style={{ margin: 0, color: "var(--vs-ink-2)" }}>
          <strong style={{ fontWeight: 650 }}>You said:</strong> {note}
        </p>
      ) : null}
      <p className="vs-note" style={{ margin: 0, color: "var(--vs-ink-4)" }}>
        {demo
          ? "Every product you save gets one. The cloth is drawn from the composition and weight the supplier gave — move your pointer across it to magnify the weave 8×."
          : "Move your pointer across the cloth to magnify the weave 8×."}
      </p>
    </div>
  );
}
