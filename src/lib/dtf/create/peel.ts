// ---------------------------------------------------------------------------
// The peel — the owner's picked signature moment (direction 1): drag the
// film's bottom-right corner and the transparent DTF film lifts off, showing
// the same artwork pressed on the shirt underneath.
//
// Pure geometry in a unit square. The fold line is x + y = c, with c going from
// 2 (nothing peeled) to 0 (all peeled). The film still on the carrier is the
// part where x + y <= c; the lifted flap is the peeled part reflected across
// the fold line, so it sits on top of the film like a real folded-back corner.
// ---------------------------------------------------------------------------

export type Pt = [number, number];

const CORNERS: Pt[] = [
  [0, 0],
  [1, 0],
  [1, 1],
  [0, 1],
];

/** Clip a convex polygon to one side of x + y = c (keep "below" or "above"). */
function clip(poly: Pt[], c: number, keepBelow: boolean): Pt[] {
  const inside = (p: Pt) => (keepBelow ? p[0] + p[1] <= c + 1e-9 : p[0] + p[1] >= c - 1e-9);
  const out: Pt[] = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const ia = inside(a);
    const ib = inside(b);
    if (ia) out.push(a);
    if (ia !== ib) {
      const sa = a[0] + a[1] - c;
      const sb = b[0] + b[1] - c;
      const t = sa / (sa - sb);
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
    }
  }
  return out;
}

/** Peel amount 0..1 → the film still down, the lifted flap, and the corner handle's spot. */
export function peel(amount: number): { film: Pt[]; flap: Pt[]; handle: Pt } {
  const p = Math.max(0, Math.min(1, amount));
  const c = 2 - 2 * p;
  const film = clip(CORNERS, c, true);
  const lifted = p > 0 ? clip(CORNERS, c, false) : [];
  // Reflect across x + y = c: (x, y) → (c − y, c − x).
  const flap = lifted.map(([x, y]) => [c - y, c - x] as Pt);
  const h = Math.max(0, Math.min(1, c / 2));
  return { film, flap, handle: [h, h] };
}

/** A polygon as a CSS clip-path. */
export function clipPath(poly: Pt[]): string {
  if (!poly.length) return "polygon(0 0, 0 0, 0 0)";
  return `polygon(${poly.map(([x, y]) => `${(x * 100).toFixed(2)}% ${(y * 100).toFixed(2)}%`).join(", ")})`;
}
