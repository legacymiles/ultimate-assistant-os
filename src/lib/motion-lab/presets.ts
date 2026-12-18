// ---------------------------------------------------------------------------
// The ten looks, and the slider between them.
//
// A preset is not a colour scheme. It is a complete visual grammar: the
// palette, the materials, the shapes the architecture is allowed to be made
// of, the worlds it can happen in, how the light behaves, and how the arcs
// should feel. Everything a scene needs to look like someone chose it.
//
// The slider is the part the owner asked for and the part that matters. Ten
// fixed looks is ten videos; the interesting ones live between them. So a
// style is always TWO presets and a mix, and blending is real:
//
//   - palettes interpolate in sRGB (close enough at these saturations, and
//     perceptually honest for the near-black backgrounds this app lives in)
//   - numbers interpolate
//   - materials, shapes and worlds are drawn from a WEIGHTED pool, so a 0.3
//     mix mostly builds the first look with the second one's furniture
//     turning up — which is what blending two looks actually means to a person
//
// Pure, no THREE, no React. `scenes.ts` reads a resolved Look and builds
// geometry from it; `player.ts` reads it and sets up the lights.
// ---------------------------------------------------------------------------

import type {
  AmbientPlan,
  MaterialId,
  Palette,
  PresetId,
  StructureKind,
  StyleBlend,
  WorldId,
} from "./types";
import { pick } from "./solver";

export interface Preset {
  id: PresetId;
  name: string;
  /** One line the owner reads on the card. */
  blurb: string;
  palette: Palette;
  ambient: AmbientPlan;
  /** The materials this look is made of, most typical first. */
  materials: MaterialId[];
  /** The shapes its architecture uses. */
  shapes: StructureKind[];
  /** Where it happens. */
  worlds: WorldId[];
  /** Arc width ÷ height. Overrides the genre's when the owner picks a look. */
  arcAspect: number;
  /** 0–1. How much the hero glows. */
  heroGlow: number;
  /** 0–1. How much debris and loose geometry this look wants. */
  debris: number;
  /** The effects this look reaches for first. */
  signature: string[];
}

export const PRESETS: Preset[] = [
  {
    id: "neon-geometry",
    name: "Neon Geometry",
    blurb: "Dark futuristic space, glowing wireframe structures, hard light.",
    palette: { void: "#05060e", ground: "#0d1030", hero: "#7cf6ff", accent: "#ff3ea5", accent2: "#7b5cff", haze: "#131a45" },
    ambient: { fog: 0.45, exposure: 1.05, bloom: 0.85, key: "#7cf6ff", rim: "#ff3ea5", reflect: 0.55, dust: 0.35 },
    materials: ["neon-wire", "glow", "chrome", "glass"],
    shapes: ["ring", "panel", "blade", "cube", "spiral-step", "pillar", "tube"],
    worlds: ["grid-plane", "spiral-tower", "tunnel", "city"],
    arcAspect: 2.8,
    heroGlow: 0.9,
    debris: 0.4,
    signature: ["flash", "ring", "bloom-pulse"],
  },
  {
    id: "cosmic-journey",
    name: "Cosmic Journey",
    blurb: "Floating spheres, stars, portals — surreal and weightless.",
    palette: { void: "#02030a", ground: "#121033", hero: "#ffe9b0", accent: "#9d7bff", accent2: "#48d0ff", haze: "#1a1550" },
    ambient: { fog: 0.3, exposure: 1.0, bloom: 0.95, key: "#ffe9b0", rim: "#9d7bff", reflect: 0.3, dust: 0.9 },
    materials: ["glow", "glass", "crystal", "matte"],
    shapes: ["sphere", "torus-knot", "ring", "arch", "shard", "platform"],
    worlds: ["orbital", "floating-islands", "void-stage", "cathedral"],
    arcAspect: 1.6,
    heroGlow: 1,
    debris: 0.25,
    signature: ["burst", "trail", "ripple"],
  },
  {
    id: "satisfying-physics",
    name: "Satisfying Physics",
    blurb: "Colourful balls, stairs, ramps, collisions and chain reactions.",
    palette: { void: "#0b0d12", ground: "#e8e4dc", hero: "#ff6b3d", accent: "#ffd23f", accent2: "#3ddc97", haze: "#20242e" },
    ambient: { fog: 0.12, exposure: 1.15, bloom: 0.35, key: "#ffffff", rim: "#ffd23f", reflect: 0.4, dust: 0.08 },
    materials: ["matte", "metal-brushed", "stone", "chrome"],
    shapes: ["step", "slab", "domino", "cube", "platform", "cone", "spiral-step"],
    worlds: ["spiral-tower", "canyon", "machine-room", "grid-plane"],
    arcAspect: 2.4,
    heroGlow: 0.15,
    debris: 1,
    signature: ["sparks", "shockwave", "smoke"],
  },
  {
    id: "chrome-world",
    name: "Chrome World",
    blurb: "Reflective metal and futuristic architecture. Cold and expensive.",
    palette: { void: "#07080b", ground: "#2a2e36", hero: "#eef2f7", accent: "#59c2ff", accent2: "#cfd6e0", haze: "#151922" },
    ambient: { fog: 0.3, exposure: 1.0, bloom: 0.5, key: "#dceaff", rim: "#59c2ff", reflect: 0.95, dust: 0.15 },
    materials: ["chrome", "metal-brushed", "glass", "stone"],
    shapes: ["slab", "pillar", "panel", "arch", "step", "blade", "tube"],
    worlds: ["cathedral", "machine-room", "city", "canyon"],
    arcAspect: 2.6,
    heroGlow: 0.2,
    debris: 0.5,
    signature: ["flash", "shockwave", "ring"],
  },
  {
    id: "liquid-dreams",
    name: "Liquid Dreams",
    blurb: "Fluid surfaces, ripples, flowing structures. Slow and soft.",
    palette: { void: "#060a12", ground: "#123044", hero: "#9ff2e3", accent: "#ff9ec7", accent2: "#5ad1ff", haze: "#0e2436" },
    ambient: { fog: 0.5, exposure: 0.95, bloom: 0.7, key: "#9ff2e3", rim: "#ff9ec7", reflect: 0.85, dust: 0.2 },
    materials: ["liquid", "glass", "glow", "crystal"],
    shapes: ["platform", "torus-knot", "petal", "sphere", "arch", "ring"],
    worlds: ["glass-sea", "garden", "floating-islands", "void-stage"],
    arcAspect: 1.4,
    heroGlow: 0.6,
    debris: 0.2,
    signature: ["ripple", "trail", "color-shift"],
  },
  {
    id: "glass-world",
    name: "Glass World",
    blurb: "Transparent objects, refraction, beautiful light.",
    palette: { void: "#080a10", ground: "#1b2a3a", hero: "#dff3ff", accent: "#ffd9a0", accent2: "#a6c8ff", haze: "#14202e" },
    ambient: { fog: 0.35, exposure: 1.1, bloom: 0.8, key: "#ffffff", rim: "#ffd9a0", reflect: 0.8, dust: 0.25 },
    materials: ["glass", "crystal", "chrome", "glow"],
    shapes: ["shard", "panel", "chime", "pillar", "step", "arch", "blade"],
    worlds: ["cathedral", "glass-sea", "void-stage", "grid-plane"],
    arcAspect: 1.9,
    heroGlow: 0.45,
    debris: 0.35,
    signature: ["flash", "ring", "sparks"],
  },
  {
    id: "abstract-motion",
    name: "Abstract Motion",
    blurb: "Impossible shapes, surreal movement, unusual angles.",
    palette: { void: "#0a0510", ground: "#2b1340", hero: "#ffffff", accent: "#ff5f6d", accent2: "#ffc371", haze: "#1d0d2c" },
    ambient: { fog: 0.4, exposure: 1.05, bloom: 0.65, key: "#ffc371", rim: "#ff5f6d", reflect: 0.45, dust: 0.3 },
    materials: ["matte", "glow", "neon-wire", "liquid"],
    shapes: ["torus-knot", "blade", "shard", "cone", "ring", "panel", "arch"],
    worlds: ["void-stage", "tunnel", "orbital", "grid-plane"],
    arcAspect: 2.2,
    heroGlow: 0.7,
    debris: 0.45,
    signature: ["color-shift", "burst", "slowmo"],
  },
  {
    id: "minimal-luxury",
    name: "Minimal Luxury",
    blurb: "Few objects, perfect composition, nothing wasted.",
    palette: { void: "#0c0c0d", ground: "#17181a", hero: "#e8c37a", accent: "#e8c37a", accent2: "#f4f1ea", haze: "#121314" },
    ambient: { fog: 0.25, exposure: 1.0, bloom: 0.4, key: "#f4f1ea", rim: "#e8c37a", reflect: 0.7, dust: 0.05 },
    materials: ["matte", "chrome", "stone", "glass"],
    shapes: ["slab", "step", "pillar", "platform", "panel"],
    worlds: ["void-stage", "cathedral", "grid-plane"],
    arcAspect: 1.3,
    heroGlow: 0.3,
    debris: 0.1,
    signature: ["flash", "ripple"],
  },
  {
    id: "explosive-energy",
    name: "Explosive Energy",
    blurb: "Hard impacts, debris, particle storms. Loud.",
    palette: { void: "#0a0604", ground: "#2b1a12", hero: "#ffd166", accent: "#ff4d1c", accent2: "#ffea00", haze: "#1c0f08" },
    ambient: { fog: 0.4, exposure: 1.2, bloom: 1, key: "#ffd166", rim: "#ff4d1c", reflect: 0.4, dust: 0.5 },
    materials: ["metal-brushed", "stone", "glow", "chrome"],
    shapes: ["slab", "cube", "domino", "blade", "shard", "pillar", "cone"],
    worlds: ["canyon", "machine-room", "city", "tunnel"],
    arcAspect: 3.2,
    heroGlow: 0.8,
    debris: 1,
    signature: ["burst", "shockwave", "smoke", "sparks"],
  },
  {
    id: "nature-reimagined",
    name: "Nature Reimagined",
    blurb: "Organic forms — petals, water, growth — rebuilt as surreal 3D.",
    palette: { void: "#050b08", ground: "#13301f", hero: "#f7e6a8", accent: "#7ce0a0", accent2: "#ffb3c7", haze: "#0d2316" },
    ambient: { fog: 0.45, exposure: 1.0, bloom: 0.6, key: "#f7e6a8", rim: "#7ce0a0", reflect: 0.5, dust: 0.55 },
    materials: ["liquid", "crystal", "matte", "glass"],
    shapes: ["petal", "sphere", "arch", "platform", "torus-knot", "cone"],
    worlds: ["garden", "glass-sea", "canyon", "floating-islands"],
    arcAspect: 1.7,
    heroGlow: 0.4,
    debris: 0.3,
    signature: ["ripple", "trail", "sparks"],
  },
];

const BY_ID = new Map(PRESETS.map((p) => [p.id, p]));

export function preset(id: PresetId): Preset {
  return BY_ID.get(id) ?? PRESETS[0];
}

export const PRESET_IDS: PresetId[] = PRESETS.map((p) => p.id);

// ---------------------------------------------------------------------------
// Blending
// ---------------------------------------------------------------------------

const hex = (s: string): [number, number, number] => {
  const h = s.replace("#", "");
  const n = h.length === 3 ? h.split("").map((c) => c + c).join("") : h;
  return [parseInt(n.slice(0, 2), 16), parseInt(n.slice(2, 4), 16), parseInt(n.slice(4, 6), 16)];
};

const toHex = (c: [number, number, number]): string =>
  `#${c.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("")}`;

/** Mix two hex colours. `t` 0 keeps `a`. */
export function mixHex(a: string, b: string, t: number): string {
  const [ar, ag, ab] = hex(a);
  const [br, bg, bb] = hex(b);
  return toHex([ar + (br - ar) * t, ag + (bg - ag) * t, ab + (bb - ab) * t]);
}

/** Shift a hex colour's brightness. 1.2 is brighter, 0.8 darker. */
export function shade(c: string, k: number): string {
  const [r, g, b] = hex(c);
  return toHex([r * k, g * k, b * k]);
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/**
 * A style resolved into everything a scene builder needs.
 *
 * `materials`, `shapes` and `worlds` come back as a weighted pool rather than
 * two lists, so a scene drawing from them with its own seed naturally gets the
 * right proportions.
 */
export interface Look {
  palette: Palette;
  ambient: AmbientPlan;
  materials: MaterialId[];
  shapes: StructureKind[];
  worlds: WorldId[];
  arcAspect: number;
  heroGlow: number;
  debris: number;
  signature: string[];
  /** The two presets and the mix, kept so the UI can show what it is. */
  style: StyleBlend;
  /** "Chrome World · 30% Liquid Dreams" — what the owner sees. */
  label: string;
}

/**
 * Build a weighted pool: `share` of `b` and the rest of `a`, de-duplicated but
 * keeping repeats so the earlier entries of each list stay more likely.
 */
function pool<T>(a: readonly T[], b: readonly T[], share: number, size = 12): T[] {
  const out: T[] = [];
  const fromB = Math.round(size * share);
  const fromA = size - fromB;
  for (let i = 0; i < fromA; i += 1) out.push(a[i % a.length]);
  for (let i = 0; i < fromB; i += 1) out.push(b[i % b.length]);
  return out;
}

export function resolveLook(style: StyleBlend): Look {
  const A = preset(style.a);
  const B = preset(style.b);
  const t = Math.max(0, Math.min(1, style.mix));
  const label =
    t < 0.02
      ? A.name
      : t > 0.98
        ? B.name
        : `${A.name} · ${Math.round(t * 100)}% ${B.name}`;

  return {
    style,
    label,
    palette: {
      void: mixHex(A.palette.void, B.palette.void, t),
      ground: mixHex(A.palette.ground, B.palette.ground, t),
      hero: mixHex(A.palette.hero, B.palette.hero, t),
      accent: mixHex(A.palette.accent, B.palette.accent, t),
      accent2: mixHex(A.palette.accent2, B.palette.accent2, t),
      haze: mixHex(A.palette.haze, B.palette.haze, t),
    },
    ambient: {
      fog: lerp(A.ambient.fog, B.ambient.fog, t),
      exposure: lerp(A.ambient.exposure, B.ambient.exposure, t),
      bloom: lerp(A.ambient.bloom, B.ambient.bloom, t),
      key: mixHex(A.ambient.key, B.ambient.key, t),
      rim: mixHex(A.ambient.rim, B.ambient.rim, t),
      reflect: lerp(A.ambient.reflect, B.ambient.reflect, t),
      dust: lerp(A.ambient.dust, B.ambient.dust, t),
    },
    materials: pool(A.materials, B.materials, t),
    shapes: pool(A.shapes, B.shapes, t, 14),
    worlds: pool(A.worlds, B.worlds, t, 8),
    arcAspect: lerp(A.arcAspect, B.arcAspect, t),
    heroGlow: lerp(A.heroGlow, B.heroGlow, t),
    debris: lerp(A.debris, B.debris, t),
    signature: t < 0.5 ? [...A.signature, ...B.signature.slice(0, 1)] : [...B.signature, ...A.signature.slice(0, 1)],
  };
}

/** A palette shifted for one scene, so eight scenes are not one colour. */
export function sceneTint(base: Palette, r: () => number, amount = 0.18): Palette {
  const k = 1 + (r() - 0.5) * amount;
  const swap = r() < 0.3;
  return {
    void: shade(base.void, 1 + (r() - 0.5) * amount * 0.5),
    ground: shade(base.ground, k),
    hero: base.hero,
    accent: swap ? base.accent2 : base.accent,
    accent2: swap ? base.accent : base.accent2,
    haze: shade(base.haze, k),
  };
}

/** A material from the look's pool, reproducibly. */
export function materialFor(look: Look, r: () => number): MaterialId {
  return pick(r, look.materials);
}

/** A shape from the look's pool, reproducibly. */
export function shapeFor(look: Look, r: () => number): StructureKind {
  return pick(r, look.shapes);
}
