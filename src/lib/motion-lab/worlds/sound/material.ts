// ---------------------------------------------------------------------------
// What a landing SOUNDS like — the material of the contact.
//
// ASMR music-ball videos are carried by sound: a glass marble on a glass bar
// rings, a raindrop plips, a fireball sizzles into a puddle, a person lands on
// a felt piano key. The material is decided by WHAT lands (the cast) and WHERE
// it lands (the world at that moment — a `turn` act changes the sound with the
// picture). The world lane stamps `material` on each landing from this same
// table; until it does, the sound lane derives it here.
//
// Pure. No DOM, no WebAudio.
// ---------------------------------------------------------------------------

export type ContactMaterial = "glass" | "metal" | "water" | "fire" | "felt" | "bell" | "wood" | "jelly";

export const MATERIALS: ContactMaterial[] = ["glass", "metal", "water", "fire", "felt", "bell", "wood", "jelly"];

/** The casts and worlds this table knows. Strings, so a new one compiles and falls back to glass. */
export const CASTS = ["comet", "raindrop", "fireball", "person", "marble"] as const;
export const SOUND_WORLDS = ["score", "clouds", "puddles", "keyboard", "blocks", "marble-machine"] as const;

type Row = Record<(typeof SOUND_WORLDS)[number], ContactMaterial>;

/**
 * cast × world → material. Read a row as "a <cast> landing on <world> sounds like …".
 *
 * - The keyboard is a piano: anything soft lands on a felt hammer, so the note is a piano note.
 * - Puddles are water, except fire, which sizzles.
 * - The marble machine is glass tubes and xylophone bars: marbles ring glass,
 *   comets ring the brass/metal bars, people land on wooden bars.
 */
const TABLE: Record<(typeof CASTS)[number], Row> = {
  comet: { score: "bell", clouds: "bell", puddles: "water", keyboard: "felt", blocks: "metal", "marble-machine": "metal" },
  raindrop: { score: "water", clouds: "water", puddles: "water", keyboard: "felt", blocks: "water", "marble-machine": "glass" },
  fireball: { score: "fire", clouds: "fire", puddles: "fire", keyboard: "fire", blocks: "fire", "marble-machine": "fire" },
  person: { score: "felt", clouds: "jelly", puddles: "water", keyboard: "felt", blocks: "wood", "marble-machine": "wood" },
  marble: { score: "glass", clouds: "glass", puddles: "water", keyboard: "felt", blocks: "wood", "marble-machine": "glass" },
};

export function isMaterial(x: unknown): x is ContactMaterial {
  return typeof x === "string" && (MATERIALS as string[]).includes(x);
}

/** The sound of a `cast` landing on `world`. Unknown pairs ring glass — the genre's signature sound. */
export function materialFor(cast: string, world: string): ContactMaterial {
  const row = (TABLE as Record<string, Record<string, ContactMaterial> | undefined>)[cast];
  return row?.[world] ?? "glass";
}

/** A landing's own `material` (set by the world lane) wins; otherwise the table. */
export function landingMaterial(l: { world: string; material?: unknown }, cast: string): ContactMaterial {
  return isMaterial(l.material) ? l.material : materialFor(cast, l.world);
}

/** Plain-words name, for the UI and notes. */
export const MATERIAL_LABEL: Record<ContactMaterial, string> = {
  glass: "glass tink",
  metal: "metal bar",
  water: "water plip",
  fire: "sizzle",
  felt: "felt piano key",
  bell: "celesta bell",
  wood: "marimba wood",
  jelly: "jelly squish",
};
