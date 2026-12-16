// The room's colour.
//
// Every generated example carries a `tint` — the dominant colour measured off
// the picture when it was drawn. This turns that into one number, the hue the
// page's lights are set to, so opening a cold style makes the whole room cold
// and a warm one warms it. It is the honest version of "lift it off pure
// black": the colour comes from the actual picture, not from a random accent.
//
// Pure, and tested. A style with no picture gets a hue derived from its id, so
// the room still differs per style instead of snapping back to amber.

/** The house hue — amber. What the room is when nothing else is chosen. */
export const HOUSE_HUE = 75;

/** Hue in degrees (0-360) for a `#rrggbb` colour, or null if it isn't one. */
export function hueOfHex(hex: string): number | null {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  const n = parseInt(m[1], 16);
  const r = ((n >> 16) & 255) / 255;
  const g = ((n >> 8) & 255) / 255;
  const b = (n & 255) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  // A grey has no hue at all. Returning 0 (red) for one would paint the room
  // red every time a black-and-white style was opened.
  if (d < 0.02) return null;
  let h: number;
  if (max === r) h = ((g - b) / d) % 6;
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  h *= 60;
  return h < 0 ? h + 360 : h;
}

/** A stable hue for a string, so a style with no picture still has a colour. */
export function hueOfId(id: string): number {
  let n = 0;
  for (let i = 0; i < id.length; i += 1) n = (n * 31 + id.charCodeAt(i)) % 360;
  return n;
}

/**
 * The hue to light the room with for one style.
 *
 * Measured colour first, then the id. Very dark or very grey pictures fall
 * through to the id rather than reporting a hue nobody can see.
 */
export function roomHue(style: { id: string; examples?: { tint?: string | null }[]; previews?: { tint?: string | null }[] }): number {
  const shots = [...(style.examples ?? []), ...(style.previews ?? [])];
  for (const shot of shots) {
    const h = shot.tint ? hueOfHex(shot.tint) : null;
    if (h !== null) return Math.round(h);
  }
  return hueOfId(style.id);
}
