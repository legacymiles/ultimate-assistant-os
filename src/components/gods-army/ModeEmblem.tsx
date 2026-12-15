// ---------------------------------------------------------------------------
// God's Army: one drawn emblem per mode, for the Battle screen's mode cards.
// Line art in currentColor so each card tints it; the card sets the colour.
// ---------------------------------------------------------------------------

import type { ModeId } from "@/lib/gods-army/modes";

const S = { fill: "none", stroke: "currentColor", strokeWidth: 3, strokeLinecap: "round", strokeLinejoin: "round" } as const;

function Shield({ x, y, s = 1, fill = false }: { x: number; y: number; s?: number; fill?: boolean }) {
  return (
    <path
      transform={`translate(${x} ${y}) scale(${s})`}
      d="M0 -14 L12 -9 V2 C12 10 6 15 0 18 C-6 15 -12 10 -12 2 V-9 Z"
      {...S}
      fill={fill ? "currentColor" : "none"}
      fillOpacity={fill ? 0.22 : 0}
    />
  );
}

export function ModeEmblem({ id }: { id: ModeId | string }) {
  switch (id) {
    case "ffa":
      // A crosshair with targets on every side: everyone is the enemy.
      return (
        <svg viewBox="0 0 120 80" aria-hidden>
          <circle cx="60" cy="40" r="22" {...S} />
          <circle cx="60" cy="40" r="4" fill="currentColor" />
          <path d="M60 8 V24 M60 56 V72 M28 40 H44 M76 40 H92" {...S} />
          {[14, 106].map((x) => (
            <circle key={x} cx={x} cy="40" r="6" {...S} strokeOpacity={0.6} />
          ))}
        </svg>
      );
    case "t3v3":
    case "t4v4": {
      const n = id === "t3v3" ? 3 : 4;
      const gap = 15;
      return (
        <svg viewBox="0 0 120 80" aria-hidden>
          {Array.from({ length: n }, (_, i) => (
            <Shield key={`a${i}`} x={18 + (i % 2) * 10} y={18 + i * (44 / (n - 1)) - (n === 4 ? 3 : 0)} s={0.7} fill />
          ))}
          {Array.from({ length: n }, (_, i) => (
            <Shield key={`b${i}`} x={102 - (i % 2) * 10} y={18 + i * (44 / (n - 1)) - (n === 4 ? 3 : 0)} s={0.7} />
          ))}
          <path d={`M${60 - gap / 2} 28 L${60 + gap / 2} 52 M${60 + gap / 2} 28 L${60 - gap / 2} 52`} {...S} strokeWidth={4} />
        </svg>
      );
    }
    case "adventure":
      // A small squad behind a line, and a wave coming at it.
      return (
        <svg viewBox="0 0 120 80" aria-hidden>
          <Shield x={22} y={40} s={0.9} fill />
          <Shield x={40} y={26} s={0.6} fill />
          <Shield x={40} y={54} s={0.6} fill />
          <path d="M54 14 V66" {...S} strokeDasharray="4 6" />
          {[0, 1, 2].map((r) => (
            <path key={r} d={`M${72 + r * 14} ${16 + r * 2} q 8 24 0 48`} {...S} strokeOpacity={1 - r * 0.28} />
          ))}
        </svg>
      );
    case "offer":
      // One life: a single heart with a line through what would come after.
      return (
        <svg viewBox="0 0 120 80" aria-hidden>
          <path d="M60 64 C30 46 28 24 44 20 C53 18 58 24 60 30 C62 24 67 18 76 20 C92 24 90 46 60 64 Z" {...S} fill="currentColor" fillOpacity={0.22} />
          <text x="60" y="47" textAnchor="middle" fontSize="20" fontWeight="900" fill="currentColor">1</text>
          <path d="M96 22 L110 36 M110 22 L96 36" {...S} strokeOpacity={0.6} />
          <path d="M10 44 L24 58 M24 44 L10 58" {...S} strokeOpacity={0.6} />
        </svg>
      );
    case "squad":
      // Five lives in a row, best of three rounds.
      return (
        <svg viewBox="0 0 120 80" aria-hidden>
          {[0, 1, 2, 3, 4].map((i) => (
            <Shield key={i} x={20 + i * 20} y={30} s={0.62} fill={i < 3} />
          ))}
          {[0, 1, 2].map((i) => (
            <circle key={i} cx={44 + i * 16} cy={64} r="5" {...S} fill={i < 2 ? "currentColor" : "none"} />
          ))}
        </svg>
      );
    case "dom":
      // Three zones in a line, one of them being taken.
      return (
        <svg viewBox="0 0 120 80" aria-hidden>
          {["A", "B", "C"].map((l, i) => (
            <g key={l}>
              <ellipse cx={22 + i * 38} cy={52} rx="16" ry="7" {...S} fill="currentColor" fillOpacity={i === 1 ? 0.35 : 0.08} />
              <path d={`M${22 + i * 38} 46 V18`} {...S} strokeOpacity={0.35} />
              <text x={22 + i * 38} y="34" textAnchor="middle" fontSize="16" fontWeight="900" fill="currentColor">
                {l}
              </text>
            </g>
          ))}
        </svg>
      );
    case "ctf":
      // Two flags, home and away, and the run between them.
      return (
        <svg viewBox="0 0 120 80" aria-hidden>
          <path d="M20 66 V14 M20 16 H46 L40 25 L46 34 H20" {...S} fill="currentColor" fillOpacity={0.3} />
          <path d="M100 66 V14 M100 16 H74 L80 25 L74 34 H100" {...S} />
          <path d="M30 58 C50 44 70 72 90 58" {...S} strokeDasharray="3 6" />
          <path d="M84 53 L91 58 L84 63" {...S} />
        </svg>
      );
    default:
      return (
        <svg viewBox="0 0 120 80" aria-hidden>
          <Shield x={60} y={40} s={1.3} fill />
        </svg>
      );
  }
}

/** Each mode's own colour on the Battle screen. */
export const MODE_HUE: Record<string, string> = {
  ffa: "#ff6b5e",
  t3v3: "#ffd25e",
  t4v4: "#ffb347",
  adventure: "#7fe0a0",
  offer: "#ff4d6d",
  squad: "#9fb7ff",
  dom: "#62d6ff",
  ctf: "#c79bff",
};

/** Modes new in this build, tagged on the card. */
export const NEW_MODES = new Set(["dom", "ctf"]);
