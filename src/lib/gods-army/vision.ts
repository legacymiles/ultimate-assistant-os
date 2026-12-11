// ---------------------------------------------------------------------------
// God's Army — Faction Vision.
//
// The one rule the whole game is built on: a fighter is rendered from the
// VIEWER's side, never its own. Your team is angelic. Their team is demonic.
// Same model, same animation, same hitbox — two palettes and two sets of
// accessories, chosen at draw time.
//
// Pure on purpose: the sim never stores a skin, so there is nothing to get out
// of sync and nothing a client can lie about.
// ---------------------------------------------------------------------------

import { fighter, type Fighter, type Palette } from "./roster";

export type Skin = "holy" | "fallen";

/**
 * How `subjectTeam` looks to `viewerTeam`.
 *
 * Free for all has no allies, so everyone but you is fallen — and you are
 * still holy to yourself, which is the joke.
 */
export function skinFor(
  viewerTeam: number,
  subjectTeam: number,
  freeForAll = false,
): Skin {
  if (freeForAll) return viewerTeam === subjectTeam ? "holy" : "fallen";
  return viewerTeam === subjectTeam ? "holy" : "fallen";
}

/** The palette to draw a fighter in, from the viewer's side. */
export function paletteFor(fighterId: string, skin: Skin): Palette {
  const f = fighter(fighterId);
  return skin === "holy" ? f.holy : f.fallen;
}

/**
 * The name the viewer reads. Most fighters keep theirs; the Son of the Highest
 * does not — His own team sees Jesus, the other team sees Satan.
 */
export function nameFor(fighterId: string, skin: Skin): string {
  const f = fighter(fighterId);
  if (skin === "fallen" && f.fallenName) return f.fallenName;
  return f.name;
}

/** What hovers over the model: halo + wings, or horns + embers. */
export interface Adornment {
  halo: boolean;
  horns: boolean;
  /** Feathered wings on an angel, torn membrane on a demon. */
  wings: "none" | "feather" | "membrane" | "insect";
  /** Rising motes vs falling embers. */
  motes: "none" | "light" | "ember";
  /** Eye emissive strength. */
  eyeGlow: number;
}

export function adornmentFor(fighterId: string, skin: Skin): Adornment {
  const f: Fighter = fighter(fighterId);
  const holy = skin === "holy";
  const wings =
    f.build.wings === "none"
      ? holy
        ? "none"
        : "none"
      : holy
        ? f.build.wings === "membrane"
          ? "feather"
          : f.build.wings
        : f.build.wings === "feather"
          ? "membrane"
          : f.build.wings;
  return {
    halo: holy,
    horns: !holy,
    wings,
    motes: holy ? "light" : "ember",
    eyeGlow: holy ? 1.4 : 2.6,
  };
}

/**
 * One line of flavour under the nameplate, so a new player understands the
 * mechanic without being told it.
 */
export function visionHint(skin: Skin): string {
  return skin === "holy"
    ? "Your side. They see you the same way."
    : "Their side. To them, you are the demon.";
}
