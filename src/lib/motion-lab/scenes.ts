// ---------------------------------------------------------------------------
// The scene kit — paths first, architecture second.
//
// The inversion that makes this app work, restated here because this is where
// it becomes geometry: nothing is placed and then struck. The impact times come
// from the music, the PATH decides which direction the ball travels between
// them, `solver.ts` turns that into exact parabolas, and only then is a step
// built under each landing point. The architecture is a consequence of the
// choreography, which is why the ball never misses and why the staircase
// always happens to be exactly where it needs to be.
//
// Two halves:
//
//   PATHS — eight ways of getting from one impact to the next. A spiral turns
//   a constant amount each step; a staircase holds one heading and descends;
//   a cascade drops hard on the strong beats. The path is chosen from the
//   section's musical shape, so a rising melody really does climb.
//
//   WORLDS — twelve environments. Each one is a function from (the path's
//   bounding box, the look, a seed) to background geometry. They are built
//   AROUND the path, so the ball is always inside its world rather than
//   passing by it.
//
// Pure. No THREE: everything here is plain data the player reads.
// ---------------------------------------------------------------------------

import type { Look } from "./presets";
import { between, pick, reachFor, v3 } from "./solver";
import type { MaterialId, Structure, StructureKind, Vec3, WorldId } from "./types";

// ---------------------------------------------------------------------------
// Paths
// ---------------------------------------------------------------------------

export type PathKind =
  | "descending-spiral"
  | "staircase"
  | "ascent"
  | "zigzag"
  | "ring-tunnel"
  | "scatter"
  | "orbit"
  | "cascade";

export const PATH_KINDS: PathKind[] = [
  "descending-spiral",
  "staircase",
  "ascent",
  "zigzag",
  "ring-tunnel",
  "scatter",
  "orbit",
  "cascade",
];

export interface PathState {
  /** Where the ball is now. */
  p: Vec3;
  /** Current heading in radians. */
  yaw: number;
  /** How many steps have been taken. */
  i: number;
  /** The centre a spiral or orbit turns around. */
  centre: Vec3;
}

export interface StepInput {
  state: PathState;
  /** Seconds until the next impact. Sets how far it can travel. */
  dt: number;
  /** The distance a natural arc of this duration covers. From `naturalGap`. */
  gap: number;
  /** 0–1 energy of the music here. */
  energy: number;
  /** 0–1. Negative means the melody is falling, positive rising. */
  melody: number;
  r: () => number;
}

/**
 * Where the next impact point sits.
 *
 * `rise` is the only thing that varies much between the kinds, and it is what
 * a viewer reads as the shape of the journey: a spiral staircase is a constant
 * small drop with a constant turn, and that is all it needs to be.
 */
export function pathStep(kind: PathKind, input: StepInput): PathState {
  const { state, gap, energy, melody, r } = input;
  const i = state.i + 1;
  const drop = gap * 0.42;

  switch (kind) {
    case "descending-spiral": {
      // The turn per step is what makes it read as a tower rather than a ramp.
      const turn = 0.52 + energy * 0.22;
      const yaw = state.yaw + turn;
      return { p: reachFor(state.p, yaw, gap * 0.78, -drop), yaw, i, centre: state.centre };
    }
    case "staircase": {
      const wobble = (r() - 0.5) * 0.12;
      const yaw = state.yaw + wobble;
      return { p: reachFor(state.p, yaw, gap, -drop * (0.8 + energy * 0.5)), yaw, i, centre: state.centre };
    }
    case "ascent": {
      const yaw = state.yaw + (r() - 0.5) * 0.5;
      return { p: reachFor(state.p, yaw, gap * 0.8, drop * (0.5 + Math.max(0, melody) * 0.9)), yaw, i, centre: state.centre };
    }
    case "zigzag": {
      // Alternating heading, so the ball crosses the frame rather than
      // walking out of it — this is the one that films best in 9:16.
      const yaw = state.yaw + (i % 2 ? 1 : -1) * (1.1 + energy * 0.5);
      return { p: reachFor(state.p, yaw, gap, melody * drop * 0.6 - drop * 0.3), yaw, i, centre: state.centre };
    }
    case "ring-tunnel": {
      // Travels down a single axis with the ball weaving across it.
      const yaw = state.yaw;
      const sway = Math.sin(i * 0.9) * gap * 0.45;
      const p = v3(state.p.x + Math.cos(yaw) * gap, state.centre.y + sway * 0.6, state.p.z + Math.sin(yaw) * gap + sway * 0.3);
      return { p, yaw, i, centre: state.centre };
    }
    case "scatter": {
      const yaw = state.yaw + between(r, -1.5, 1.5);
      const rise = between(r, -1, 0.7) * drop;
      return { p: reachFor(state.p, yaw, gap * between(r, 0.7, 1.25), rise), yaw, i, centre: state.centre };
    }
    case "orbit": {
      // A true circle: the radius is held and the angle advances, so the
      // camera can sit in the middle and simply turn.
      const radius = Math.max(gap * 1.6, Math.hypot(state.p.x - state.centre.x, state.p.z - state.centre.z));
      const yaw = state.yaw + gap / Math.max(1, radius);
      const p = v3(
        state.centre.x + Math.cos(yaw) * radius,
        state.p.y + (melody > 0.2 ? drop * 0.3 : melody < -0.2 ? -drop * 0.3 : 0),
        state.centre.z + Math.sin(yaw) * radius,
      );
      return { p, yaw, i, centre: state.centre };
    }
    case "cascade": {
      const yaw = state.yaw + between(r, -0.35, 0.35);
      const big = energy > 0.6 || r() < 0.3;
      return { p: reachFor(state.p, yaw, gap * (big ? 1.25 : 0.75), -drop * (big ? 2.1 : 0.7)), yaw, i, centre: state.centre };
    }
  }
}

/**
 * The path a section's music asks for.
 *
 * Not a random pick: a rising section climbs, a drop cascades, a quiet bridge
 * orbits. The seed only decides between the equally-good options, so the same
 * song always gets a coherent journey and a reroll changes the arrangement
 * without changing the logic.
 */
export function pathFor(opts: {
  label: string;
  energy: number;
  rising: boolean;
  melodyTrend: number;
  r: () => number;
}): PathKind {
  const { label, energy, rising, melodyTrend, r } = opts;
  if (rising) return r() < 0.7 ? "ascent" : "descending-spiral";
  if (label === "drop" || (label === "chorus" && energy > 0.75)) return pick(r, ["cascade", "ring-tunnel", "zigzag"] as PathKind[]);
  if (label === "intro" || label === "outro") return pick(r, ["orbit", "staircase"] as PathKind[]);
  if (label === "breakdown" || label === "bridge") return pick(r, ["orbit", "scatter"] as PathKind[]);
  if (melodyTrend > 0.25) return "ascent";
  if (melodyTrend < -0.25) return "descending-spiral";
  if (energy > 0.65) return pick(r, ["zigzag", "cascade", "staircase"] as PathKind[]);
  return pick(r, ["descending-spiral", "staircase", "scatter"] as PathKind[]);
}

/** Plain words for the owner: what this scene is doing. */
export const PATH_WORDS: Record<PathKind, string> = {
  "descending-spiral": "spiralling down an impossible staircase",
  staircase: "bouncing down an enormous staircase",
  ascent: "climbing upward, step by step",
  zigzag: "cutting side to side across the frame",
  "ring-tunnel": "flying through a tunnel of rings",
  scatter: "leaping between scattered platforms",
  orbit: "circling in open space",
  cascade: "falling in big drops",
};

// ---------------------------------------------------------------------------
// Impact targets
// ---------------------------------------------------------------------------

/** The size a struck object should be, from the hit's weight. */
function targetSize(kind: string, strength: number, radius: number): Vec3 {
  const w = radius * (2.6 + strength * 2.2);
  switch (kind) {
    case "kick":
      return v3(w * 1.25, radius * 0.5, w * 1.25);
    case "snare":
      return v3(w, radius * 0.22, w * 0.72);
    case "bass":
      return v3(w * 1.5, radius * 0.75, w * 1.5);
    case "note":
      return v3(radius * 1.5, radius * (1.6 + strength * 2), radius * 1.5);
    default:
      return v3(w * 0.8, radius * 0.3, w * 0.8);
  }
}

/**
 * The thing the ball lands on for one impact.
 *
 * A note gets a CHIME, and its height encodes the pitch: that is the whole
 * "note-mapped instrument objects" feature. Twelve semitones map to a visible
 * height range and the pitch class picks the colour, so a returning melody
 * really does ring the same object again — which is the detail that makes
 * these videos feel composed rather than generated.
 */
export function targetFor(opts: {
  id: string;
  p: Vec3;
  kind: string;
  strength: number;
  midi?: number;
  radius: number;
  look: Look;
  r: () => number;
  yaw: number;
}): Structure {
  const { id, p, kind, strength, midi, radius, look, r, yaw } = opts;
  const material: MaterialId = kind === "note" || kind === "chord" ? pick(r, ["glass", "crystal", "glow", "chrome"] as MaterialId[]) : pick(r, look.materials);

  if (kind === "note" && typeof midi === "number") {
    // Low notes are wide and short, high notes are narrow and tall — the shape
    // itself tells you the pitch before the colour does.
    const octave = Math.max(0, Math.min(1, (midi - 36) / 48));
    const h = radius * (1.2 + (1 - octave) * 0.6 + octave * 3.2);
    return {
      id,
      kind: "chime",
      p: v3(p.x, p.y - h / 2, p.z),
      s: v3(radius * (1.4 - octave * 0.5), h, radius * (1.4 - octave * 0.5)),
      material,
      color: pitchColor(midi, look),
      glow: 0.35 + strength * 0.5,
      hitAt: undefined,
      midi,
      role: "chime",
    };
  }

  const shape: StructureKind =
    kind === "kick" ? pick(r, ["slab", "step", "platform"] as StructureKind[])
    : kind === "snare" ? pick(r, ["panel", "step", "blade"] as StructureKind[])
    : kind === "bass" ? pick(r, ["slab", "platform", "cube"] as StructureKind[])
    : pick(r, look.shapes.filter((s) => s !== "chime").length ? look.shapes.filter((s) => s !== "chime") : (["step"] as StructureKind[]));

  const s = targetSize(kind, strength, radius);
  return {
    id,
    p: v3(p.x, p.y - s.y / 2, p.z),
    kind: shape,
    s,
    r: v3(0, yaw + between(r, -0.2, 0.2), 0),
    material,
    glow: kind === "kick" ? 0.1 + strength * 0.3 : 0.05 + strength * 0.2,
    role: "step",
  };
}

/**
 * The colour of a pitch.
 *
 * The twelve pitch classes walk the hue wheel from the look's accent, so the
 * palette stays the owner's and a tonic returning is visibly the same colour.
 * Octave rides on brightness.
 */
export function pitchColor(midi: number, look: Look): string {
  const pc = ((Math.round(midi) % 12) + 12) % 12;
  const base = pc < 6 ? look.palette.accent : look.palette.accent2;
  const t = (pc % 6) / 6;
  const other = pc < 6 ? look.palette.accent2 : look.palette.accent;
  return mix(base, other, t * 0.55);
}

function mix(a: string, b: string, t: number): string {
  const p = (s: string): [number, number, number] => {
    const h = s.replace("#", "");
    const n = h.length === 3 ? h.split("").map((c) => c + c).join("") : h;
    return [parseInt(n.slice(0, 2), 16), parseInt(n.slice(2, 4), 16), parseInt(n.slice(4, 6), 16)];
  };
  const [ar, ag, ab] = p(a);
  const [br, bg, bb] = p(b);
  const h = (v: number) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0");
  return `#${h(ar + (br - ar) * t)}${h(ag + (bg - ag) * t)}${h(ab + (bb - ab) * t)}`;
}

// ---------------------------------------------------------------------------
// Worlds
// ---------------------------------------------------------------------------

export interface Bounds {
  min: Vec3;
  max: Vec3;
  centre: Vec3;
  /** Longest horizontal extent. */
  span: number;
}

export function boundsOf(points: Vec3[], pad = 2): Bounds {
  if (!points.length) {
    return { min: v3(-8, -4, -8), max: v3(8, 8, 8), centre: v3(), span: 16 };
  }
  const min = v3(Infinity, Infinity, Infinity);
  const max = v3(-Infinity, -Infinity, -Infinity);
  for (const p of points) {
    min.x = Math.min(min.x, p.x);
    min.y = Math.min(min.y, p.y);
    min.z = Math.min(min.z, p.z);
    max.x = Math.max(max.x, p.x);
    max.y = Math.max(max.y, p.y);
    max.z = Math.max(max.z, p.z);
  }
  min.x -= pad; min.y -= pad; min.z -= pad;
  max.x += pad; max.y += pad; max.z += pad;
  return {
    min,
    max,
    centre: v3((min.x + max.x) / 2, (min.y + max.y) / 2, (min.z + max.z) / 2),
    span: Math.max(max.x - min.x, max.z - min.z),
  };
}

export const WORLD_WORDS: Record<WorldId, string> = {
  "void-stage": "an empty dark stage with one pool of light",
  "spiral-tower": "a tower of spiralling steps falling away below",
  "floating-islands": "slabs hanging in open space",
  tunnel: "a long tunnel of rings",
  cathedral: "a vast hall of pillars and arches",
  "grid-plane": "an infinite glowing grid",
  canyon: "walls of rock either side",
  orbital: "rings turning around a bright core",
  garden: "organic petals and growth",
  "machine-room": "working machinery, pistons and plates",
  "glass-sea": "a mirrored surface stretching away",
  city: "towers rising out of the dark",
};

/**
 * The world around a path.
 *
 * Every builder gets the path's own bounding box, so the environment always
 * fits the choreography rather than the other way round. Counts are scaled by
 * `density` (the preset's debris dial) so Minimal Luxury really does get a
 * nearly empty room and Explosive Energy gets a quarry.
 */
export function buildWorld(opts: {
  world: WorldId;
  bounds: Bounds;
  look: Look;
  r: () => number;
  prefix: string;
  /** 0–1. Scales how much scenery is built. */
  density: number;
}): Structure[] {
  const { world, bounds, look, r, prefix, density } = opts;
  const out: Structure[] = [];
  const n = (base: number) => Math.max(1, Math.round(base * (0.45 + density * 0.9)));
  let k = 0;
  const id = () => `${prefix}-w${(k += 1)}`;
  const mat = () => pick(r, look.materials);
  const { centre, span, min, max } = bounds;
  const height = max.y - min.y;

  /** The floor almost every world wants, placed under the lowest impact. */
  const floor = (inset = 0, colorKey: "ground" | "void" = "ground"): Structure => ({
    id: id(),
    kind: "panel",
    p: v3(centre.x, min.y - 0.4 - inset, centre.z),
    s: v3(span * 3.2, 0.2, span * 3.2),
    material: look.ambient.reflect > 0.6 ? "chrome" : "matte",
    color: look.palette[colorKey],
    glow: 0,
    role: "scenery",
  });

  switch (world) {
    case "void-stage": {
      out.push(floor(0.6, "void"));
      for (let i = 0; i < n(3); i += 1) {
        const a = between(r, 0, Math.PI * 2);
        const d = span * between(r, 0.8, 1.4);
        out.push({ id: id(), kind: "pillar", p: v3(centre.x + Math.cos(a) * d, centre.y, centre.z + Math.sin(a) * d), s: v3(0.6, height * 2.2, 0.6), material: "matte", color: look.palette.haze, glow: 0.05, role: "scenery" });
      }
      break;
    }
    case "spiral-tower": {
      // A continuation of the staircase below the ball, so the drop reads as
      // bottomless instead of ending at a floor.
      const steps = n(28);
      for (let i = 0; i < steps; i += 1) {
        const a = i * 0.52;
        const d = span * 0.42;
        out.push({
          id: id(),
          kind: "spiral-step",
          p: v3(centre.x + Math.cos(a) * d, min.y - 1.2 - i * (height / steps) * 1.1, centre.z + Math.sin(a) * d),
          s: v3(span * 0.2, 0.28, span * 0.1),
          r: v3(0, -a, 0),
          material: mat(),
          color: look.palette.ground,
          glow: 0.06,
          role: "scenery",
        });
      }
      out.push({ id: id(), kind: "pillar", p: v3(centre.x, centre.y - height, centre.z), s: v3(span * 0.1, height * 4, span * 0.1), material: mat(), color: look.palette.haze, glow: 0.1, role: "scenery" });
      break;
    }
    case "floating-islands": {
      for (let i = 0; i < n(14); i += 1) {
        const a = between(r, 0, Math.PI * 2);
        const d = span * between(r, 0.5, 1.6);
        out.push({
          id: id(),
          kind: "slab",
          p: v3(centre.x + Math.cos(a) * d, between(r, min.y - height * 0.6, max.y), centre.z + Math.sin(a) * d),
          s: v3(between(r, span * 0.1, span * 0.3), between(r, 0.3, 1.1), between(r, span * 0.1, span * 0.3)),
          r: v3(between(r, -0.1, 0.1), between(r, 0, 6.28), between(r, -0.1, 0.1)),
          material: mat(),
          color: look.palette.ground,
          glow: 0.04,
          role: "scenery",
        });
      }
      break;
    }
    case "tunnel": {
      const rings = n(26);
      const dir = Math.hypot(max.x - min.x, max.z - min.z) > 0 ? Math.atan2(max.z - min.z, max.x - min.x) : 0;
      for (let i = 0; i < rings; i += 1) {
        const t = i / Math.max(1, rings - 1);
        out.push({
          id: id(),
          kind: "ring",
          p: v3(min.x + (max.x - min.x) * t, centre.y, min.z + (max.z - min.z) * t),
          s: v3(span * 0.38, span * 0.38, 0.35),
          r: v3(0, dir + Math.PI / 2, i * 0.08),
          material: i % 3 === 0 ? "neon-wire" : mat(),
          color: i % 3 === 0 ? look.palette.accent : look.palette.ground,
          glow: i % 3 === 0 ? 0.7 : 0.1,
          role: "scenery",
        });
      }
      break;
    }
    case "cathedral": {
      out.push(floor());
      const cols = n(10);
      for (let i = 0; i < cols; i += 1) {
        const side = i % 2 ? 1 : -1;
        const t = Math.floor(i / 2) / Math.max(1, cols / 2);
        out.push({ id: id(), kind: "pillar", p: v3(centre.x + side * span * 0.62, centre.y, min.z + (max.z - min.z) * t), s: v3(span * 0.055, height * 1.8, span * 0.055), material: mat(), color: look.palette.ground, glow: 0.03, role: "scenery" });
        if (i % 2) {
          out.push({ id: id(), kind: "arch", p: v3(centre.x, centre.y + height * 0.8, min.z + (max.z - min.z) * t), s: v3(span * 0.62, span * 0.3, span * 0.05), material: mat(), color: look.palette.ground, glow: 0.03, role: "scenery" });
        }
      }
      break;
    }
    case "grid-plane": {
      out.push({ id: id(), kind: "panel", p: v3(centre.x, min.y - 0.5, centre.z), s: v3(span * 6, 0.1, span * 6), material: "neon-wire", color: look.palette.accent, glow: 0.45, role: "scenery" });
      for (let i = 0; i < n(6); i += 1) {
        out.push({ id: id(), kind: "panel", p: v3(centre.x + between(r, -span, span), centre.y + between(r, 0, height), centre.z + between(r, -span, span)), s: v3(between(r, 2, 7), between(r, 2, 9), 0.1), r: v3(0, between(r, 0, 6.28), 0), material: "neon-wire", color: look.palette.accent2, glow: 0.5, role: "scenery" });
      }
      break;
    }
    case "canyon": {
      out.push(floor());
      for (const side of [-1, 1]) {
        for (let i = 0; i < n(9); i += 1) {
          const t = i / n(9);
          out.push({
            id: id(),
            kind: "shard",
            p: v3(centre.x + side * span * between(r, 0.6, 0.95), min.y + height * between(r, 0, 0.5), min.z + (max.z - min.z) * t),
            s: v3(between(r, span * 0.1, span * 0.3), between(r, height * 0.8, height * 2.2), between(r, span * 0.1, span * 0.3)),
            r: v3(between(r, -0.2, 0.2), between(r, 0, 6.28), between(r, -0.15, 0.15)),
            material: "stone",
            color: look.palette.ground,
            glow: 0,
            role: "scenery",
          });
        }
      }
      break;
    }
    case "orbital": {
      out.push({ id: id(), kind: "sphere", p: centre, s: v3(span * 0.16, span * 0.16, span * 0.16), material: "glow", color: look.palette.accent, glow: 1, role: "scenery" });
      for (let i = 0; i < n(7); i += 1) {
        const rad = span * (0.4 + i * 0.16);
        out.push({ id: id(), kind: "torus-knot", p: centre, s: v3(rad, rad * 0.04, rad), r: v3(between(r, 0, 3), between(r, 0, 6.28), between(r, 0, 3)), material: i % 2 ? "glass" : "neon-wire", color: i % 2 ? look.palette.accent2 : look.palette.accent, glow: 0.4, role: "scenery" });
      }
      break;
    }
    case "garden": {
      out.push(floor());
      for (let i = 0; i < n(18); i += 1) {
        const a = between(r, 0, 6.28);
        const d = span * between(r, 0.3, 1.3);
        const h = between(r, 1, height * 0.7);
        out.push({ id: id(), kind: "petal", p: v3(centre.x + Math.cos(a) * d, min.y + h * 0.5, centre.z + Math.sin(a) * d), s: v3(between(r, 0.6, 2.4), h, between(r, 0.6, 2.4)), r: v3(between(r, -0.3, 0.3), a, between(r, -0.3, 0.3)), material: pick(r, ["liquid", "crystal", "glass"] as MaterialId[]), color: i % 3 ? look.palette.accent2 : look.palette.accent, glow: 0.22, role: "scenery" });
      }
      break;
    }
    case "machine-room": {
      out.push(floor());
      for (let i = 0; i < n(12); i += 1) {
        out.push({ id: id(), kind: "cube", p: v3(centre.x + between(r, -span, span), min.y + between(r, 0, height * 0.5), centre.z + between(r, -span, span)), s: v3(between(r, 1, 3.4), between(r, 1, 3.4), between(r, 1, 3.4)), r: v3(0, between(r, 0, 6.28), 0), material: "metal-brushed", color: look.palette.ground, glow: 0.02, role: "scenery" });
      }
      for (let i = 0; i < n(5); i += 1) {
        out.push({ id: id(), kind: "tube", p: v3(centre.x + between(r, -span, span), centre.y + height * 0.6, centre.z + between(r, -span, span)), s: v3(0.35, height * 1.4, 0.35), material: "chrome", color: look.palette.accent2, glow: 0.15, role: "scenery" });
      }
      break;
    }
    case "glass-sea": {
      out.push({ id: id(), kind: "panel", p: v3(centre.x, min.y - 0.2, centre.z), s: v3(span * 8, 0.1, span * 8), material: "chrome", color: look.palette.ground, glow: 0, role: "scenery" });
      for (let i = 0; i < n(10); i += 1) {
        out.push({ id: id(), kind: "shard", p: v3(centre.x + between(r, -span * 1.6, span * 1.6), min.y + between(r, 0, height * 0.4), centre.z + between(r, -span * 1.6, span * 1.6)), s: v3(between(r, 0.5, 1.6), between(r, 2, height * 1.4), between(r, 0.5, 1.6)), r: v3(between(r, -0.12, 0.12), between(r, 0, 6.28), between(r, -0.12, 0.12)), material: "glass", color: look.palette.accent2, glow: 0.3, role: "scenery" });
      }
      break;
    }
    case "city": {
      out.push(floor(0.3, "void"));
      for (let i = 0; i < n(22); i += 1) {
        const a = between(r, 0, 6.28);
        const d = span * between(r, 0.7, 2.4);
        const h = between(r, height * 0.8, height * 3);
        out.push({ id: id(), kind: "pillar", p: v3(centre.x + Math.cos(a) * d, min.y + h * 0.5, centre.z + Math.sin(a) * d), s: v3(between(r, 1.2, 3.6), h, between(r, 1.2, 3.6)), material: "matte", color: look.palette.haze, glow: r() < 0.35 ? 0.3 : 0.02, role: "scenery" });
      }
      break;
    }
  }
  return out;
}

/**
 * Loose objects for the physics to knock about.
 *
 * These are the only things in the film that are genuinely simulated. They
 * never carry a planned impact, which is the rule that keeps real physics and
 * exact synchronisation from fighting: the ball's timing is solved, and the
 * dominos just fall over.
 */
export function debrisAround(opts: {
  points: Vec3[];
  look: Look;
  r: () => number;
  prefix: string;
  /** How many pieces, before the look's own debris dial scales it. */
  count: number;
  radius: number;
}): Structure[] {
  const { points, look, r, prefix, radius } = opts;
  const count = Math.round(opts.count * look.debris);
  if (!count || !points.length) return [];
  const out: Structure[] = [];
  for (let i = 0; i < count; i += 1) {
    const near = points[Math.floor(r() * points.length)];
    const a = between(r, 0, 6.28);
    const d = radius * between(r, 2.5, 7);
    const size = radius * between(r, 0.5, 1.4);
    const domino = r() < 0.45;
    out.push({
      id: `${prefix}-d${i + 1}`,
      kind: domino ? "domino" : "cube",
      p: v3(near.x + Math.cos(a) * d, near.y + size * (domino ? 1.6 : 0.6), near.z + Math.sin(a) * d),
      s: domino ? v3(size * 0.35, size * 3.2, size * 1.4) : v3(size, size, size),
      r: v3(0, a, 0),
      material: pick(r, look.materials),
      color: r() < 0.3 ? look.palette.accent2 : look.palette.ground,
      glow: 0.03,
      role: "debris",
    });
  }
  return out;
}
