// ---------------------------------------------------------------------------
// Shape Builder — the rules: pictures, which piece fits which outline, and
// how each level makes that harder. No canvas here.
//
// A picture is a list of outlined slots in "units" (a small grid), ordered by
// importance: the first two or three already read as a house / rocket / car,
// the rest are details. A level asks for k pieces, so the same rocket is a
// two-piece toy at level 1 and a six-piece build at level 8.
//
// "Does this piece fit?" is answered geometrically, not by name: both shapes
// are turned into point sets (sampled outlines, mirrored and rotated by whole
// quarter turns), and fit when the sets are the same. That gets every symmetry
// right for free — a square fits at any turn, a long rectangle only at 0° and
// 180°, a right triangle never fits its own mirror image — with no table of
// special cases to get wrong.
//
// The difficulty curve (age "kid" starts two levels in):
//   1    2 pieces, outlines tinted in the piece's colour, huge snap radius
//   2–3  3–4 pieces; a first distractor that does not look alike
//   4    4–5 pieces and LOOKALIKE distractors (circle vs oval, square vs
//        a not-quite-square), outlines now plain white
//   5+   some pieces start turned; a tap turns a piece a quarter turn
//   8+   mirror images matter: a flipped right triangle is a distractor
//   10   7 pieces, 3 distractors, 4 turned, tightest snap (still ≥ 0.6)
// ---------------------------------------------------------------------------

export type ShapeKind = "rect" | "ellipse" | "triangle" | "rtri" | "semi" | "trapezoid" | "star";

export type Rot = 0 | 90 | 180 | 270;

export interface ShapeGeom {
  kind: ShapeKind;
  /** Size in picture units, before rotation. */
  w: number;
  h: number;
  /** Flipped left-right, before rotation. */
  mirror: boolean;
  rot: Rot;
}

/** Decoration and animation hints for the finished picture. */
export type Role = "wheel" | "head" | "window" | "door" | "arm" | "leg" | "flame" | "chimney" | "sail" | "star" | "porthole" | "sun" | "hull" | "roof" | "body" | "fin" | "nose" | "flag";

export interface SlotDef extends ShapeGeom {
  /** Centre, in picture units. */
  x: number;
  y: number;
  /** Draw order: higher on top. */
  z: number;
  hue: number;
  role: Role;
}

export type Alive = "house" | "launch" | "drive" | "dance" | "sail" | "castle";

export interface Picture {
  id: string;
  /** Bounding box in units. */
  W: number;
  H: number;
  /** Fewest pieces that still read as this picture. */
  min: number;
  alive: Alive;
  slots: SlotDef[];
}

const S = (
  kind: ShapeKind,
  x: number,
  y: number,
  w: number,
  h: number,
  hue: number,
  role: Role,
  z = 1,
  rot: Rot = 0,
  mirror = false,
): SlotDef => ({ kind, x, y, w, h, hue, role, z, rot, mirror });

/** Every picture, slots in priority order. */
export const PICTURES: readonly Picture[] = [
  {
    id: "house",
    W: 6,
    H: 7,
    min: 2,
    alive: "house",
    slots: [
      S("rect", 3, 4.75, 4.8, 4.5, 30, "body", 1),
      S("triangle", 3, 1.25, 6, 2.5, 350, "roof", 2),
      S("rect", 3, 5.75, 1.6, 2.5, 265, "door", 3),
      S("ellipse", 1.55, 3.6, 1.4, 1.4, 200, "window", 3),
      S("ellipse", 4.45, 3.6, 1.4, 1.4, 200, "window", 3),
      S("rect", 4.6, 0.9, 1.2, 1.6, 15, "chimney", 0),
    ],
  },
  {
    id: "rocket",
    W: 5,
    H: 8,
    min: 2,
    alive: "launch",
    slots: [
      S("rect", 2.5, 3.9, 2.4, 3.8, 210, "body", 1),
      S("triangle", 2.5, 1.0, 2.4, 2.0, 350, "nose", 1),
      S("triangle", 2.5, 6.9, 1.8, 2.2, 38, "flame", 0, 180),
      S("ellipse", 2.5, 3.3, 1.5, 1.5, 190, "porthole", 2),
      S("rtri", 0.65, 5.0, 1.3, 2.0, 0, "fin", 2, 0, true),
      S("rtri", 4.35, 5.0, 1.3, 2.0, 0, "fin", 2, 0, false),
    ],
  },
  {
    id: "car",
    W: 8,
    H: 5,
    min: 3,
    alive: "drive",
    slots: [
      S("rect", 4, 2.9, 8, 1.8, 2, "body", 1),
      S("ellipse", 2, 4.0, 2, 2, 250, "wheel", 2),
      S("ellipse", 6, 4.0, 2, 2, 250, "wheel", 2),
      S("trapezoid", 4, 1.0, 4.6, 2.0, 195, "window", 0),
    ],
  },
  {
    id: "robot",
    W: 6,
    H: 8,
    min: 2,
    alive: "dance",
    slots: [
      S("rect", 3, 4.25, 3, 3, 200, "body", 1),
      S("rect", 3, 1.5, 2.4, 2.0, 170, "head", 1),
      S("rect", 2.2, 6.85, 1.2, 2.2, 260, "leg", 0),
      S("rect", 3.8, 6.85, 1.2, 2.2, 260, "leg", 0),
      S("rect", 0.9, 4.1, 1.2, 2.2, 300, "arm", 0),
      S("rect", 5.1, 4.1, 1.2, 2.2, 300, "arm", 0),
      S("ellipse", 3, 4.2, 1.4, 1.4, 48, "star", 2),
    ],
  },
  {
    id: "boat",
    W: 7,
    H: 7,
    min: 2,
    alive: "sail",
    slots: [
      S("trapezoid", 3.5, 6.0, 7, 2.0, 18, "hull", 1, 180),
      S("rtri", 4.55, 2.7, 2.5, 4.4, 0, "sail", 0),
      S("rtri", 2.05, 3.2, 2.3, 3.4, 330, "sail", 0, 0, true),
      S("ellipse", 1.9, 6.0, 1.3, 1.3, 195, "porthole", 2),
      S("ellipse", 0.9, 0.9, 1.6, 1.6, 48, "sun", 0),
      S("ellipse", 3.5, 6.0, 1.3, 1.3, 195, "porthole", 2),
      S("ellipse", 5.1, 6.0, 1.3, 1.3, 195, "porthole", 2),
    ],
  },
  {
    id: "castle",
    W: 8.4,
    H: 7,
    min: 3,
    alive: "castle",
    slots: [
      S("rect", 4.2, 5, 5, 4, 265, "body", 1),
      S("rect", 1.2, 4.5, 2, 5, 285, "body", 2),
      S("rect", 7.2, 4.5, 2, 5, 285, "body", 2),
      S("triangle", 1.2, 1.0, 2.4, 2, 330, "roof", 2),
      S("triangle", 7.2, 1.0, 2.4, 2, 330, "roof", 2),
      S("semi", 4.2, 6.45, 2.2, 1.1, 30, "door", 3),
      S("star", 4.2, 1.9, 1.6, 1.6, 48, "flag", 1),
    ],
  },
];

// --- geometry -------------------------------------------------------------------

export interface Pt {
  x: number;
  y: number;
}

/** The outline of a shape, centred on the origin, unrotated, unmirrored. y grows down. */
export function outline(kind: ShapeKind, w: number, h: number): Pt[] {
  const hw = w / 2;
  const hh = h / 2;
  switch (kind) {
    case "rect":
      return [
        { x: -hw, y: -hh },
        { x: hw, y: -hh },
        { x: hw, y: hh },
        { x: -hw, y: hh },
      ];
    case "ellipse": {
      const pts: Pt[] = [];
      for (let i = 0; i < 24; i++) {
        const a = (i / 24) * Math.PI * 2;
        pts.push({ x: Math.cos(a) * hw, y: Math.sin(a) * hh });
      }
      return pts;
    }
    case "triangle":
      return [
        { x: 0, y: -hh },
        { x: hw, y: hh },
        { x: -hw, y: hh },
      ];
    case "rtri":
      // The right angle sits bottom-left; the long side runs top-left to bottom-right.
      return [
        { x: -hw, y: -hh },
        { x: hw, y: hh },
        { x: -hw, y: hh },
      ];
    case "semi": {
      // Flat side down, the dome up.
      const pts: Pt[] = [];
      for (let i = 0; i <= 12; i++) {
        const a = Math.PI + (i / 12) * Math.PI;
        pts.push({ x: Math.cos(a) * hw, y: hh + Math.sin(a) * h });
      }
      return pts;
    }
    case "trapezoid":
      return [
        { x: -hw * 0.55, y: -hh },
        { x: hw * 0.55, y: -hh },
        { x: hw, y: hh },
        { x: -hw, y: hh },
      ];
    case "star": {
      const pts: Pt[] = [];
      for (let i = 0; i < 10; i++) {
        const r = i % 2 === 0 ? 1 : 0.45;
        const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
        pts.push({ x: Math.cos(a) * hw * r, y: Math.sin(a) * hh * r });
      }
      return pts;
    }
  }
}

/** Mirror (left-right), then turn clockwise by `rot` on screen. Exact for quarter turns. */
export function transform(pts: readonly Pt[], mirror: boolean, rot: Rot): Pt[] {
  return pts.map((p) => {
    const x = mirror ? -p.x : p.x;
    const y = p.y;
    switch (rot) {
      case 0:
        return { x, y };
      case 90:
        return { x: -y, y: x };
      case 180:
        return { x: -x, y: -y };
      case 270:
        return { x: y, y: -x };
    }
  });
}

export function shapePoints(g: ShapeGeom): Pt[] {
  return transform(outline(g.kind, g.w, g.h), g.mirror, g.rot);
}

const key = (pts: readonly Pt[]) =>
  pts
    .map((p) => `${(Math.round(p.x * 1000) / 1000 + 0).toFixed(3)},${(Math.round(p.y * 1000) / 1000 + 0).toFixed(3)}`)
    .sort()
    .join(" ");

/** Same kind and the same outline on screen. With `strictMirror` off, a mirror image counts too. */
export function fits(piece: ShapeGeom, slot: ShapeGeom, strictMirror: boolean): boolean {
  if (piece.kind !== slot.kind) return false;
  const want = key(shapePoints(slot));
  if (key(shapePoints(piece)) === want) return true;
  if (!strictMirror && key(shapePoints({ ...piece, mirror: !piece.mirror })) === want) return true;
  return false;
}

export const ROTS: readonly Rot[] = [0, 90, 180, 270];
export const turn = (r: Rot, by = 90): Rot => ((((r + by) % 360) + 360) % 360) as Rot;

/** Would this piece fit the slot at SOME turn? (A shape that is only turned wrong.) */
export function fitsTurned(piece: ShapeGeom, slot: ShapeGeom, strictMirror: boolean): boolean {
  return ROTS.some((rot) => fits({ ...piece, rot }, slot, strictMirror));
}

/** Axis-aligned size of a shape after its turn. */
export function extent(g: ShapeGeom): { w: number; h: number } {
  return g.rot === 90 || g.rot === 270 ? { w: g.h, h: g.w } : { w: g.w, h: g.h };
}

// --- levels -------------------------------------------------------------------------

export interface ShapeSpec {
  /** Effective level 1..10 after the age bonus. */
  level: number;
  pieces: [number, number];
  distractors: number;
  /** Distractors look like a real piece (from 4). */
  lookalike: boolean;
  /** How many pieces start turned. */
  turned: number;
  /** Taps turn pieces (from 5). */
  canTurn: boolean;
  /** Mirror images are different pieces (from 8). */
  strictMirror: boolean;
  /** Snap radius as a fraction of the slot's longest side. */
  snap: number;
  /** Outlines show the piece's colour (early levels). */
  tinted: boolean;
}

export function shapeSpec(levelIn: number, age: "baby" | "toddler" | "kid" = "toddler"): ShapeSpec {
  const raw = Math.round(Number.isFinite(levelIn) ? levelIn : 1) + (age === "kid" ? 2 : 0);
  const level = Math.max(1, Math.min(10, raw));
  const PIECES: [number, number][] = [[2, 2], [3, 3], [3, 4], [4, 5], [4, 5], [5, 6], [5, 6], [6, 7], [6, 7], [7, 7]];
  const DISTRACT = [0, 0, 1, 1, 1, 2, 2, 2, 3, 3];
  const TURNED = [0, 0, 0, 0, 1, 2, 2, 3, 3, 4];
  return {
    level,
    pieces: PIECES[level - 1],
    distractors: DISTRACT[level - 1],
    lookalike: level >= 4,
    turned: TURNED[level - 1],
    canTurn: level >= 5,
    strictMirror: level >= 8,
    snap: Math.max(0.62, 1.0 - (level - 1) * 0.042),
    tinted: level <= 3,
  };
}

export interface TrayPiece extends ShapeGeom {
  hue: number;
  /** The slot it was cut for, or null for a distractor. */
  slot: number | null;
}

export interface ShapeRound {
  spec: ShapeSpec;
  picture: Picture;
  slots: SlotDef[];
  pieces: TrayPiece[];
}

type Rng = () => number;

function shuffle<T>(xs: readonly T[], rng: Rng): T[] {
  const a = xs.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Shapes that look like `g` but are not it. Ordered most-alike first. */
export function lookalikes(g: ShapeGeom, strictMirror: boolean): ShapeGeom[] {
  const base = { mirror: g.mirror, rot: g.rot };
  const out: ShapeGeom[] = [];
  switch (g.kind) {
    case "rect":
      if (Math.abs(g.w - g.h) < 0.01) out.push({ ...base, kind: "rect", w: g.w * 1.35, h: g.h * 0.78 });
      else out.push({ ...base, kind: "rect", w: g.w * 0.72, h: g.h * 1.18 }, { ...base, kind: "rect", w: g.w * 1.3, h: g.h * 0.8 });
      out.push({ ...base, kind: "trapezoid", w: g.w, h: g.h });
      break;
    case "ellipse":
      if (Math.abs(g.w - g.h) < 0.01) out.push({ ...base, kind: "ellipse", w: g.w * 1.4, h: g.h * 0.8 });
      else out.push({ ...base, kind: "ellipse", w: (g.w + g.h) / 2, h: (g.w + g.h) / 2 });
      out.push({ ...base, kind: "semi", w: g.w, h: g.h / 2 });
      break;
    case "triangle":
      out.push({ ...base, kind: "rtri", w: g.w, h: g.h }, { ...base, kind: "triangle", w: g.w * 1.4, h: g.h * 0.8 });
      break;
    case "rtri":
      if (strictMirror) out.push({ ...g, mirror: !g.mirror });
      out.push({ ...base, kind: "triangle", w: g.w, h: g.h }, { ...base, kind: "rtri", w: g.w * 1.3, h: g.h * 0.8 });
      break;
    case "semi":
      out.push({ ...base, kind: "ellipse", w: g.w, h: g.h * 1.4 }, { ...base, kind: "triangle", w: g.w, h: g.h });
      break;
    case "trapezoid":
      out.push({ ...base, kind: "rect", w: g.w * 0.8, h: g.h }, { ...base, kind: "trapezoid", w: g.w * 0.75, h: g.h * 1.2 });
      break;
    case "star":
      out.push({ ...base, kind: "ellipse", w: g.w, h: g.h }, { ...base, kind: "triangle", w: g.w, h: g.h });
      break;
  }
  return out;
}

/** A distractor must not fit ANY slot — at its own turn, or at any turn when taps can turn it. */
function useless(d: ShapeGeom, slots: readonly ShapeGeom[], spec: ShapeSpec): boolean {
  return slots.every((s) => (spec.canTurn ? !fitsTurned(d, s, spec.strictMirror) : !fits(d, s, spec.strictMirror)));
}

/** Pictures that can supply a piece count for this level. */
export function picturesFor(spec: ShapeSpec): Picture[] {
  return PICTURES.filter((p) => p.min <= spec.pieces[1] && p.slots.length >= spec.pieces[0]);
}

export function planShapes(level: number, age: "baby" | "toddler" | "kid" = "toddler", rng: Rng = Math.random, avoid?: string): ShapeRound {
  const spec = shapeSpec(level, age);
  let options = picturesFor(spec);
  if (avoid && options.length > 1) options = options.filter((p) => p.id !== avoid);
  // At mirror levels, mostly pick a picture with a right triangle in it, so
  // the new idea (a flipped piece is a different piece) actually shows up.
  if (spec.strictMirror && rng() < 0.7) {
    const mirrored = options.filter((p) => p.slots.slice(0, spec.pieces[1]).some((s) => s.kind === "rtri"));
    if (mirrored.length) options = mirrored;
  }
  const picture = options[Math.floor(rng() * options.length)];
  const lo = Math.max(spec.pieces[0], picture.min);
  const hi = Math.min(spec.pieces[1], picture.slots.length);
  const k = lo + Math.floor(rng() * (hi - lo + 1));
  const slots = picture.slots.slice(0, k);

  const pieces: TrayPiece[] = slots.map((s, i) => ({ kind: s.kind, w: s.w, h: s.h, mirror: s.mirror, rot: s.rot, hue: s.hue, slot: i }));

  // Start some pieces turned — only ones where the turn actually matters.
  if (spec.turned > 0) {
    const candidates = shuffle(
      pieces.filter((p) => p.kind !== "star" && ROTS.some((r) => r !== p.rot && !fits({ ...p, rot: r }, p, spec.strictMirror))),
      rng,
    );
    for (const p of candidates.slice(0, spec.turned)) {
      const wrong = ROTS.filter((r) => !fits({ ...p, rot: r }, slots[p.slot ?? 0], spec.strictMirror));
      p.rot = wrong[Math.floor(rng() * wrong.length)];
    }
  }

  // Distractors: lookalikes from level 4, plainly different shapes before.
  const made: TrayPiece[] = [];
  const templates = shuffle(slots, rng);
  for (let i = 0; i < spec.distractors; i++) {
    let found: ShapeGeom | null = null;
    if (spec.lookalike) {
      // Mirror images first at mirror levels: that is the new idea there.
      const order = spec.strictMirror ? [...templates].sort((a, b) => (b.kind === "rtri" ? 1 : 0) - (a.kind === "rtri" ? 1 : 0)) : templates;
      for (const t of order) {
        for (const cand of lookalikes(t, spec.strictMirror)) {
          if (made.some((m) => fits(cand, m, true) && fits(m, cand, true))) continue;
          if (useless(cand, slots, spec)) {
            found = cand;
            break;
          }
        }
        if (found) {
          const hue = t.hue;
          made.push({ ...found, rot: spec.canTurn ? ROTS[Math.floor(rng() * 4)] : found.rot, hue, slot: null });
          templates.push(templates.shift() as SlotDef);
          break;
        }
      }
    }
    if (!found) {
      const plain: ShapeGeom[] = [
        { kind: "star", w: 1.8, h: 1.8, mirror: false, rot: 0 },
        { kind: "ellipse", w: 2.2, h: 1.2, mirror: false, rot: 0 },
        { kind: "triangle", w: 1.6, h: 2.6, mirror: false, rot: 0 },
        { kind: "semi", w: 2.0, h: 1.0, mirror: false, rot: 0 },
      ];
      for (const cand of shuffle(plain, rng)) {
        if (made.some((m) => fits(cand, m, true))) continue;
        if (useless(cand, slots, spec)) {
          made.push({ ...cand, hue: [320, 160, 45, 280][made.length % 4], slot: null });
          break;
        }
      }
    }
  }

  return { spec, picture, slots, pieces: shuffle([...pieces, ...made], rng) };
}

/** 3 stars with no wrong drops, 2 for a couple, 1 otherwise. */
export function shapeStars(mistakes: number): 1 | 2 | 3 {
  return mistakes <= 0 ? 3 : mistakes <= 2 ? 2 : 1;
}

export const STRUGGLE_AFTER = 4;

// --- tray layout -------------------------------------------------------------------

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Shelf-pack boxes (in px) into a rect, rows centred. Returns centres, or null
 * if they do not fit — the caller then shrinks the tray scale and tries again.
 */
export function packTray(sizes: readonly { w: number; h: number }[], rect: Rect, gap: number): Pt[] | null {
  const order = sizes.map((s, i) => ({ ...s, i })).sort((a, b) => b.h - a.h);
  const rows: { items: typeof order; w: number; h: number }[] = [];
  for (const it of order) {
    if (it.w > rect.w) return null;
    const row = rows[rows.length - 1];
    if (row && row.w + gap + it.w <= rect.w) {
      row.items.push(it);
      row.w += gap + it.w;
      row.h = Math.max(row.h, it.h);
    } else rows.push({ items: [it], w: it.w, h: it.h });
  }
  const total = rows.reduce((s, r) => s + r.h, 0) + gap * (rows.length - 1);
  if (total > rect.h) return null;
  const out: Pt[] = new Array(sizes.length);
  let y = rect.y + (rect.h - total) / 2;
  for (const row of rows) {
    let x = rect.x + (rect.w - row.w) / 2;
    for (const it of row.items) {
      out[it.i] = { x: x + it.w / 2, y: y + row.h / 2 };
      x += it.w + gap;
    }
    y += row.h + gap;
  }
  return out;
}
