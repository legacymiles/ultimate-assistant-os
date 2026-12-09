// ---------------------------------------------------------------------------
// Shared helpers for kit builders: materials that look good under the stage's
// image-based lighting (the runtime sets scene.environment), rounded shapes,
// canvas textures for labels and screens, a seeded random, and one disposer.
// ---------------------------------------------------------------------------

import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import type { KitObject } from "./types";

/** Deterministic random in [0, 1) from a seed in [0, 1). */
export function rng(seed: number): () => number {
  let s = Math.floor((seed % 1) * 2 ** 31) || 1;
  return () => {
    s = (s * 1103515245 + 12345) & 0x7fffffff;
    return s / 0x7fffffff;
  };
}

interface Std {
  rough?: number;
  metal?: number;
  emissive?: THREE.ColorRepresentation;
  emissiveIntensity?: number;
  opacity?: number;
  side?: THREE.Side;
  map?: THREE.Texture | null;
  flat?: boolean;
}

/** The default surface: PBR, lit by the stage's environment. */
export function std(color: THREE.ColorRepresentation, o: Std = {}): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: o.rough ?? 0.45,
    metalness: o.metal ?? 0.1,
    emissive: o.emissive ?? 0x000000,
    emissiveIntensity: o.emissiveIntensity ?? 1,
    transparent: o.opacity !== undefined && o.opacity < 1,
    opacity: o.opacity ?? 1,
    side: o.side ?? THREE.FrontSide,
    map: o.map ?? null,
    flatShading: o.flat ?? false,
  });
}

/** Brushed or polished metal. */
export function metal(color: THREE.ColorRepresentation, rough = 0.28): THREE.MeshStandardMaterial {
  return std(color, { rough, metal: 1 });
}

/** Car-paint / lacquer: a clear coat over colour. */
export function lacquer(color: THREE.ColorRepresentation, rough = 0.35): THREE.MeshPhysicalMaterial {
  return new THREE.MeshPhysicalMaterial({ color, roughness: rough, metalness: 0.2, clearcoat: 1, clearcoatRoughness: 0.08 });
}

/** Glass without transmission (cheap): see-through, reflective, faintly tinted. */
export function glass(color: THREE.ColorRepresentation = 0xffffff, opacity = 0.28): THREE.MeshPhysicalMaterial {
  return new THREE.MeshPhysicalMaterial({
    color,
    roughness: 0.05,
    metalness: 0,
    transparent: true,
    opacity,
    clearcoat: 1,
    clearcoatRoughness: 0.02,
    depthWrite: false,
  });
}

/** Something that emits light. `intensity` above 1 blooms on the high tier. */
export function glow(color: THREE.ColorRepresentation, intensity = 2): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color: 0x000000, emissive: color, emissiveIntensity: intensity, roughness: 1, metalness: 0 });
}

/** Additive light (beams, halos, sparks). Not lit, never writes depth. */
export function beam(color: THREE.ColorRepresentation, opacity = 0.25): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
}

/** A box with rounded edges. */
export function rounded(w: number, h: number, d: number, r = 0.04, seg = 3): THREE.BufferGeometry {
  return new RoundedBoxGeometry(w, h, d, seg, Math.min(r, w / 2, h / 2, d / 2));
}

/** A mesh, in one line. */
export function mesh(geo: THREE.BufferGeometry, mat: THREE.Material | THREE.Material[], opts: { cast?: boolean; receive?: boolean } = {}): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = opts.cast ?? true;
  m.receiveShadow = opts.receive ?? true;
  return m;
}

/** Draw a texture with a 2D canvas. */
export function canvasTexture(w: number, h: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d")!;
  draw(g, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** A word or two, centred, on a transparent or coloured background. */
export function labelTexture(
  text: string,
  o: { fg?: string; bg?: string | null; w?: number; h?: number; weight?: number; font?: string } = {},
): THREE.CanvasTexture {
  const w = o.w ?? 512;
  const h = o.h ?? 128;
  return canvasTexture(w, h, (g) => {
    if (o.bg) {
      g.fillStyle = o.bg;
      g.fillRect(0, 0, w, h);
    }
    g.fillStyle = o.fg ?? "#ffffff";
    g.textAlign = "center";
    g.textBaseline = "middle";
    let size = Math.floor(h * 0.56);
    const family = o.font ?? "600 {s}px Inter, system-ui, sans-serif";
    g.font = family.replace("{s}", String(size));
    while (g.measureText(text).width > w * 0.9 && size > 10) {
      size -= 2;
      g.font = family.replace("{s}", String(size));
    }
    g.fillText(text, w / 2, h / 2 + 2);
  });
}

/** Colour helpers that never mutate their input. */
export const shade = (c: THREE.Color, k: number) => c.clone().multiplyScalar(k);
export const mixc = (a: THREE.Color, b: THREE.Color, t: number) => a.clone().lerp(b, t);
export const css = (c: THREE.Color) => `#${c.getHexString()}`;

/** Free everything under `root`: geometries, materials and their textures. */
export function disposeTree(root: THREE.Object3D): void {
  const seen = new Set<unknown>();
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.geometry && !seen.has(m.geometry)) {
      seen.add(m.geometry);
      m.geometry.dispose();
    }
    const mats = (Array.isArray(m.material) ? m.material : m.material ? [m.material] : []) as THREE.Material[];
    for (const mat of mats) {
      if (seen.has(mat)) continue;
      seen.add(mat);
      for (const v of Object.values(mat)) {
        if (v instanceof THREE.Texture && !seen.has(v)) {
          seen.add(v);
          v.dispose();
        }
      }
      mat.dispose();
    }
  });
}

/** A KitObject skeleton with a default dispose — builders fill in the rest. */
export function kitObject(root: THREE.Group, rest: Omit<KitObject, "root" | "dispose"> & { dispose?: () => void }): KitObject {
  return {
    root,
    ...rest,
    dispose: () => {
      rest.dispose?.();
      disposeTree(root);
    },
  };
}

/** Ease toward a target, frame-rate independent. */
export const damp = (cur: number, target: number, rate: number, dt: number) => cur + (target - cur) * (1 - Math.exp(-rate * dt));
