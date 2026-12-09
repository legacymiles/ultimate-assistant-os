// ---------------------------------------------------------------------------
// Light, as data: a default palette per lighting mood, and where the sun sits.
// The director may override any colour; these are what a scene falls back to
// so a reply that names only "moonlit" still looks deliberate. Pure.
// ---------------------------------------------------------------------------

import type { LightingKind, Palette } from "./types";

export const LIGHT_PALETTES: Record<LightingKind, Palette> = {
  "golden-hour": { skyTop: "#2b3a67", skyBottom: "#ffb36b", ground: "#6b4a34", fog: "#e8a070", key: "#ffd19a", accent: "#ff8a3d", glow: "#ffe3a8" },
  "noir-spot": { skyTop: "#05060a", skyBottom: "#1a1d26", ground: "#121318", fog: "#1b1e27", key: "#fff1d6", accent: "#c8a46a", glow: "#ffe9c2" },
  "neon-dusk": { skyTop: "#120a2e", skyBottom: "#ff4f8b", ground: "#1c1430", fog: "#5a2a6e", key: "#ff9ad5", accent: "#47e8ff", glow: "#ff6ad5" },
  moonlit: { skyTop: "#050a1a", skyBottom: "#1f3557", ground: "#1b2433", fog: "#26374f", key: "#b9d3ff", accent: "#7aa7ff", glow: "#d6e6ff" },
  studio: { skyTop: "#1b1d22", skyBottom: "#3a3e47", ground: "#2a2c31", fog: "#30333a", key: "#ffffff", accent: "#47e8ff", glow: "#bff8ff" },
  aurora: { skyTop: "#020814", skyBottom: "#0f3a46", ground: "#0c1a22", fog: "#10303a", key: "#9fffe0", accent: "#7c5cff", glow: "#5effc8" },
  volcanic: { skyTop: "#14070a", skyBottom: "#6e1d0f", ground: "#231210", fog: "#4a1a12", key: "#ff9a4d", accent: "#ff4a1c", glow: "#ffb347" },
  underwater: { skyTop: "#021a2b", skyBottom: "#0a5d73", ground: "#0b3440", fog: "#0d4d5e", key: "#8ff2ff", accent: "#2ec4b6", glow: "#a8fff4" },
  overcast: { skyTop: "#5d6670", skyBottom: "#b9c2c9", ground: "#6f7377", fog: "#a9b1b8", key: "#f2f5f7", accent: "#e0a63a", glow: "#fff4d0" },
  sunrise: { skyTop: "#3d5a9e", skyBottom: "#ffc9a8", ground: "#c9b8a6", fog: "#f2c7b0", key: "#fff0dc", accent: "#ff7e67", glow: "#fff2c2" },
};

/** The sun (key light): elevation and azimuth in degrees, intensity, and how much ambient fill. */
export const LIGHT_RIG: Record<LightingKind, { elev: number; azim: number; key: number; fill: number; rim: number }> = {
  "golden-hour": { elev: 12, azim: -55, key: 3.2, fill: 0.35, rim: 1.4 },
  "noir-spot": { elev: 62, azim: 20, key: 4.2, fill: 0.06, rim: 0.9 },
  "neon-dusk": { elev: 18, azim: 40, key: 2.2, fill: 0.35, rim: 2 },
  moonlit: { elev: 40, azim: -30, key: 1.6, fill: 0.22, rim: 1.2 },
  studio: { elev: 50, azim: -35, key: 2.8, fill: 0.55, rim: 1.4 },
  aurora: { elev: 30, azim: 60, key: 1.5, fill: 0.25, rim: 1.8 },
  volcanic: { elev: 8, azim: 70, key: 2.6, fill: 0.2, rim: 2.2 },
  underwater: { elev: 75, azim: 0, key: 2, fill: 0.45, rim: 0.8 },
  overcast: { elev: 55, azim: -20, key: 1.4, fill: 0.85, rim: 0.4 },
  sunrise: { elev: 9, azim: -70, key: 2.8, fill: 0.5, rim: 1.2 },
};

const HEX = /^#[0-9a-f]{6}$/i;

/** `#rrggbb` or null. Accepts `#rgb` and bare hex. */
export function cleanHex(v: unknown): string | null {
  if (typeof v !== "string") return null;
  let s = v.trim();
  if (!s.startsWith("#")) s = `#${s}`;
  if (/^#[0-9a-f]{3}$/i.test(s)) s = `#${s[1]}${s[1]}${s[2]}${s[2]}${s[3]}${s[3]}`;
  return HEX.test(s) ? s.toLowerCase() : null;
}

/** A palette whose every colour is valid, falling back per key to the lighting default. */
export function clampPalette(raw: unknown, lighting: LightingKind): Palette {
  const base = LIGHT_PALETTES[lighting];
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const out = { ...base };
  for (const k of Object.keys(base) as (keyof Palette)[]) out[k] = cleanHex(r[k]) ?? base[k];
  return out;
}
