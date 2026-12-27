"use client";

// ---------------------------------------------------------------------------
// A style's swatch: the look drawn in CSS from its own light and palette.
//
// This is what a card shows when a style has no generated picture yet — the
// starter set, a style you just made, a mix you have not proofed. It is a
// swatch and the UI says so; it is never passed off as a generated example,
// because a picture nobody generated standing in for proof is exactly the fake
// functionality this app is not allowed to have.
//
// Ported from docs/mockups/styleprint/shell.js, where the sixteen looks were
// worked out against real photographic references.
// ---------------------------------------------------------------------------

/** Looks drawn as a room with a figure in it rather than as a cropped bust. */
const SCENE_LOOKS = new Set(["cinematic", "epic", "cyber", "fantasy", "surreal", "horror", "magazine", "street", "underground", "mix"]);

/** A stable number from a style's id, so a swatch never changes between loads. */
export function seedOf(id: string): number {
  let n = 0;
  for (let i = 0; i < id.length; i += 1) n = (n * 31 + id.charCodeAt(i)) % 9973;
  return n;
}

function Figure({ seed, kind }: { seed: number; kind: "bust" | "scene" }) {
  const lean = ((seed % 5) - 2) * 1.2;
  const off = 50 + ((seed % 7) - 3) * 2.4;

  if (kind === "scene") {
    const doorW = 16 + (seed % 4) * 3;
    return (
      <div className="fig">
        <svg viewBox="0 0 100 125" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <rect y="78" width="100" height="47" fill="rgba(0,0,0,0.3)" />
          <rect y="77.4" width="100" height="0.7" fill="rgba(255,255,255,0.13)" />
          <rect x={off - doorW / 2} y={34 - (seed % 3) * 4} width={doorW} height={44 + (seed % 3) * 4} fill="rgba(255,255,255,0.3)" />
          <g transform={`translate(${off} 0) rotate(${lean} 0 90)`} fill="rgba(0,0,0,0.55)">
            <ellipse cx="0" cy="56" rx="4.6" ry="5.4" />
            <path d="M-7.6 78C-7.6 66-4 60 0 60s7.6 6 7.6 18z" />
          </g>
          <ellipse cx={off} cy="79" rx="14" ry="2.6" fill="rgba(0,0,0,0.35)" />
        </svg>
      </div>
    );
  }

  return (
    <div className="fig">
      <svg viewBox="0 0 100 125" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <defs>
          <radialGradient id={`sp-k${seed}`} cx={`${off}%`} cy="30%" r="62%">
            <stop offset="0%" stopColor="rgba(255,255,255,0.34)" />
            <stop offset="100%" stopColor="rgba(255,255,255,0)" />
          </radialGradient>
        </defs>
        <rect width="100" height="125" fill={`url(#sp-k${seed})`} />
        <rect y="96" width="100" height="0.6" fill="rgba(255,255,255,0.08)" />
        <g transform={`translate(${off} 0) rotate(${lean} 0 90)`}>
          {/* Shoulders first, so the jaw sits over the neckline. */}
          <path d="M-42 125C-42 86-24 61 0 61s42 25 42 64z" fill="rgba(0,0,0,0.5)" />
          <ellipse cx="0" cy="42" rx="15.5" ry="19.5" fill="rgba(0,0,0,0.5)" />
          {/* A rim down the lit side, which is what makes it read as a head. */}
          <path d="M12.2 31a15.5 19.5 0 0 1 1.8 12" stroke="rgba(255,255,255,0.13)" strokeWidth="1.6" fill="none" strokeLinecap="round" />
        </g>
      </svg>
    </div>
  );
}

export function Swatch({ look = "mix", seed = 0, className = "" }: { look?: string; seed?: number | string; className?: string }) {
  const n = typeof seed === "string" ? seedOf(seed) : seed;
  return (
    <div className={`sw ${className}`.trim()} data-look={look} aria-hidden="true">
      <Figure seed={n} kind={SCENE_LOOKS.has(look) ? "scene" : "bust"} />
      <div className="grain" />
    </div>
  );
}

/**
 * Which swatch recipe to draw a style with when it has no pictures.
 *
 * The starter set names its own. Everything else is given one from its
 * category, so a brand-new style still looks like something rather than like a
 * grey box with a name on it.
 */
export function lookFor(style: { look?: string; category: string; id: string }): string {
  if (style.look) return style.look;
  const byCategory: Record<string, string> = {
    Photography: "street",
    Portrait: "editorial",
    Fashion: "luxury",
    Music: "underground",
    Film: "cinematic",
    Experimental: "experimental",
    Social: "paparazzi",
    Poster: "epic",
    Advertising: "campaign",
    Family: "dreamy",
    Retro: "disposable",
  };
  return byCategory[style.category] ?? "mix";
}
