// ---------------------------------------------------------------------------
// Engine selection. Babylon.js is the default for a 3D game that plays in the
// browser; the others win only on a concrete requirement, and every pick says
// which requirement decided it. Pure, so the Studio, Jarvis and Claude Code
// all get the same answer for the same game.
// ---------------------------------------------------------------------------

import type { EngineChoice, EngineId } from "./types";

export interface EngineNeeds {
  /** Must run in a browser tab with no install (inside Jarvis). */
  browser: boolean;
  dimension: "2d" | "2.5d" | "3d";
  /** Rigged characters with blended skeletal animation. */
  skeletal: boolean;
  /** Characters on screen at once. */
  characters: number;
  /** Photoreal look: Lumen-class GI, Nanite-class geometry, film lighting. */
  photoreal: boolean;
  /** MetaHuman-grade faces. */
  metahuman: boolean;
  /** Rigid-body physics beyond character collision (stacks, ragdolls, vehicles). */
  physics: "none" | "character" | "rigid" | "advanced";
  /** Gaussian splat environments. */
  splats: boolean;
  /** Real-time multiplayer. */
  multiplayer: boolean;
  /** Ship to the App Store / Play Store / consoles as a native build. */
  nativeStores: boolean;
  /** VR/AR headset target. */
  xr: boolean;
  /** Custom shader art, scroll experience or an existing three.js/R3F codebase. */
  shaderArt: boolean;
  existing?: EngineId;
}

export const ENGINE_LABEL: Record<EngineId, string> = {
  babylon: "Babylon.js",
  three: "Three.js",
  unreal: "Unreal Engine 5",
  unity: "Unity",
};

/** What each engine is for, in one line — shown beside the pick. */
export const ENGINE_ROLE: Record<EngineId, string> = {
  babylon:
    "Default for browser 3D games: glTF characters, animation blending, PBR, shadows, Havok physics, WebGL and WebGPU, plays inside Jarvis with no install.",
  three:
    "Browser 3D when the job is custom shader art, a scroll or film piece, or an existing three.js / React Three Fiber codebase.",
  unreal:
    "Photoreal worlds, MetaHumans, Lumen lighting, cinematic quality and heavy physics. Plays as a desktop build, or in a browser only through Pixel Streaming on a GPU server.",
  unity:
    "Native mobile, console and XR builds, or a project that already lives in Unity's ecosystem.",
};

export function chooseEngine(n: EngineNeeds): EngineChoice {
  const why: string[] = [];
  const alt: EngineChoice["alternatives"] = [];

  // A finished codebase is a requirement too: porting has a real cost.
  if (n.existing && n.existing !== "babylon" && !n.photoreal && !n.metahuman) {
    if (n.existing === "three" && n.browser && !n.skeletal) {
      why.push("It already runs on three.js and needs nothing three.js lacks.");
      alt.push({ engine: "babylon", why: "Switch if it grows rigged characters or physics." });
      return { engine: "three", why, alternatives: alt };
    }
  }

  if (n.photoreal || n.metahuman) {
    if (n.photoreal) why.push("Photoreal lighting and geometry are Unreal's ground, not a browser engine's.");
    if (n.metahuman) why.push("MetaHuman faces only exist in Unreal.");
    if (n.browser) {
      why.push("To play it in a browser it needs Pixel Streaming: the game runs on a GPU machine and streams video to the tab.");
      alt.push({ engine: "babylon", why: "Plays natively in the browser with no GPU server, at a stylised rather than photoreal level." });
    }
    return { engine: "unreal", why, alternatives: alt };
  }

  if (n.nativeStores || n.xr) {
    if (n.nativeStores) why.push("A native store build is Unity's strongest path.");
    if (n.xr) why.push("Unity's XR toolkit covers the headsets.");
    if (n.browser) alt.push({ engine: "babylon", why: "Babylon also does WebXR in the browser with no store." });
    return { engine: "unity", why, alternatives: alt };
  }

  if (n.browser && n.dimension !== "3d" && !n.skeletal) {
    why.push("A flat game needs no 3D engine's weight; three.js with an orthographic camera stays smallest.");
    alt.push({ engine: "babylon", why: "Also handles 2.5D well if it grows characters." });
    return { engine: "three", why, alternatives: alt };
  }

  if (n.shaderArt && !n.skeletal && !n.multiplayer) {
    why.push("Custom shader art and its ecosystem (R3F, drei, postprocessing) are where three.js is strongest.");
    alt.push({ engine: "babylon", why: "Pick it once the piece needs characters, physics or game systems." });
    return { engine: "three", why, alternatives: alt };
  }

  // Default.
  why.push("Plays in the browser inside Jarvis with no install.");
  if (n.skeletal) why.push("Rigged glTF characters with animation blending are built in (AnimationGroup weights).");
  if (n.characters > 4) why.push(`Holds ${n.characters} animated characters with instancing and one shadow pass.`);
  if (n.physics === "rigid" || n.physics === "advanced") why.push("Havok physics runs in the page as WebAssembly.");
  if (n.splats) why.push("Loads Gaussian splats (.splat / .ply / .spz) as scene meshes.");
  if (n.multiplayer) why.push("The engine is only the renderer; the match stays deterministic and host-authoritative.");
  alt.push({ engine: "three", why: "Lighter for pure shader pieces, but animation blending and physics are add-ons." });
  alt.push({ engine: "unreal", why: "Only if it must look photoreal; then it needs Pixel Streaming to reach a browser." });
  return { engine: "babylon", why, alternatives: alt };
}

/** Pin a different engine by hand; keeps the reasons for the record. */
export function pinEngine(choice: EngineChoice, engine: EngineId, reason: string): EngineChoice {
  if (engine === choice.engine) return { ...choice, pinned: true };
  return {
    engine,
    why: [`Chosen by hand: ${reason}`],
    alternatives: [{ engine: choice.engine, why: `Recommended: ${choice.why[0] ?? ""}` }],
    pinned: true,
  };
}
