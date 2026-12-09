// ---------------------------------------------------------------------------
// The object kit's contract. Every model in the agent's worlds is a Builder:
// plain three.js, made imperatively (no JSX), so a scene can be built, cross-
// faded and disposed without React re-rendering.
//
// Units: the agent's head is ~0.3 tall. A builder models its object at
// "unit size" — roughly inside a 1.2 cube, about 1 tall, base on y = 0,
// centred on x = z = 0, front facing +z. The runtime scales it 1.5–7× to make
// it giant, places it, and turns it to face the action.
// ---------------------------------------------------------------------------

import type * as THREE from "three";
import type { ActionKind, ActivityState, Behavior, CustomShape } from "@/lib/new-jarvis/world/types";

export type Quality = "mid" | "high";

export interface KitPalette {
  /** The object's main colour. */
  base: THREE.Color;
  /** A second colour for trims, buttons, highlights. */
  accent: THREE.Color;
  /** What glows (screens, LEDs, light cones). */
  glow: THREE.Color;
  /** Near-black for housings, rubber, shadows. */
  dark: THREE.Color;
}

export interface BuildOptions {
  palette: KitPalette;
  /** 0–1, for deterministic variation. Use `rng(seed)` from materials.ts. */
  seed: number;
  /** A word or two to draw on any surface that suits text. */
  label?: string;
  behavior?: Behavior;
  /** Only `custom` reads this. */
  shape?: CustomShape;
  quality: Quality;
}

export interface KitContext {
  /** Seconds since the stage started. */
  t: number;
  dt: number;
  activity: ActivityState;
  /** 0–1: how much the agent is engaging this object right now (eases in and out). */
  focus: number;
  /** 0–1: loudness of Jarvis's voice while it speaks — for sound-reactive bits. */
  audio: number;
  /** 0–1: something is broken (debugging, an error) — flicker, crack, spark. */
  fault: number;
  /** 0–1: how built/complete the work is — `assemble` objects grow with it. */
  progress: number;
  quality: Quality;
  reduced: boolean;
}

export type AnchorName = "top" | "front" | "handle" | "focus" | "seat";

export interface KitObject {
  root: THREE.Group;
  /** Radius of the base at scale 1, for spacing and where the agent stands. */
  footprint: number;
  /** Height at scale 1. */
  height: number;
  /** Points of interest in root-local space (scale 1). `front` is where the agent stands to work it. */
  anchors: Partial<Record<AnchorName, THREE.Vector3>>;
  /** Every frame while on stage. Must not allocate. */
  update(ctx: KitContext): void;
  /** A one-shot reaction when the agent acts on it. strength 0–1. */
  poke?(action: ActionKind, strength: number): void;
  /** Free every geometry, material and texture it made. */
  dispose(): void;
}

export type Builder = (o: BuildOptions) => KitObject;
