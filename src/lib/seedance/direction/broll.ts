// ---------------------------------------------------------------------------
// B-roll — footage that belongs to the song's WORLD, not its sentences.
//
// B-roll is not filler for when the lyric ideas run out. It is its own system:
// a bank of footage opportunities built from the song's visual identity (the
// preset's sets, light and palette, the motifs the words keep returning to,
// the artist's vision) and placed through the whole video on purpose — the
// coverage planner (director.ts) spreads it so no long stretch goes without
// atmosphere and no section hogs it.
//
// Every shot is written as something a camera can film, with a slow-motion or
// movement note, and tied to the song's identity in one line (`tie`), so a
// reviewer can see WHY this rain or this street belongs in THIS video.
//
// Genre-cliché subjects (luxury cars, jewellery…) are in the bank, because
// they are real B-roll — but a preset that lists them as clichés only gets
// them when the lyrics or the artist's vision actually ask.
// ---------------------------------------------------------------------------

import type { DirectorPreset } from "../presets/types";
import type { LyricInterpretation } from "./lyrics";

export type BrollCategory =
  | "city"
  | "driving"
  | "weather"
  | "architecture"
  | "scenery"
  | "artist-walk"
  | "details"
  | "crowds"
  | "establishing"
  | "abstract"
  | "slow-motion";

export const BROLL_CATEGORIES: { id: BrollCategory; name: string }[] = [
  { id: "city", name: "Cinematic city" },
  { id: "driving", name: "Cars & driving" },
  { id: "weather", name: "Rain, reflections & weather" },
  { id: "architecture", name: "Architecture" },
  { id: "scenery", name: "Scenery & landscape" },
  { id: "artist-walk", name: "Artist in the world" },
  { id: "details", name: "Close-up details" },
  { id: "crowds", name: "Crowds & silhouettes" },
  { id: "establishing", name: "Establishing shots" },
  { id: "abstract", name: "Abstract compositions" },
  { id: "slow-motion", name: "Slow-motion atmosphere" },
];

interface Template {
  category: BrollCategory;
  /** {place} is filled from the preset's sets; {motif} from the lyrics. */
  shot: string;
  /** Words that make it a cliché for presets that say so. */
  cliche?: string[];
  /** True when the artist is in the frame (not lip-syncing). */
  artist?: boolean;
  /** Suits a calm (≤0.5) or an intense (>0.5) stretch better; absent = either. */
  energy?: "calm" | "intense";
}

const BANK: Template[] = [
  { category: "city", shot: "a rooftop at blue hour above {place}, the city lights coming on block by block, slow push forward" },
  { category: "city", shot: "an empty intersection at night, traffic lights cycling over wet tarmac, locked-off wide", energy: "calm" },
  { category: "city", shot: "an elevated train sliding through frame past lit windows, long lens compression", energy: "intense" },
  { category: "city", shot: "a narrow alley of signs and steam, the camera gliding through at walking pace" },
  { category: "driving", shot: "inside a car at night, streetlights sliding across the dashboard and a hand on the wheel", energy: "calm" },
  { category: "driving", shot: "a low tracking shot alongside a car on a wet road, the wheel spray catching the light", energy: "intense" },
  { category: "driving", shot: "a polished luxury car gliding past glass storefronts, reflections rolling over its paint", cliche: ["luxury", "car", "cars"] },
  { category: "driving", shot: "headlights cutting through fog on an empty road, seen from far above" },
  { category: "weather", shot: "rain on a window, the city behind it melted into bokeh, slow focus pull", energy: "calm" },
  { category: "weather", shot: "a neon reflection in a puddle broken by a single footstep, slow motion" },
  { category: "weather", shot: "wind moving through tall grass in long waves under a heavy sky" },
  { category: "architecture", shot: "a concrete stairwell with hard light raking across every step, slow tilt up" },
  { category: "architecture", shot: "glass towers reflecting moving clouds, the camera drifting upward" },
  { category: "architecture", shot: "a long corridor of repeating lights, the camera dollying toward its vanishing point", energy: "intense" },
  { category: "scenery", shot: "first light over the edge of the city, mist lifting off the streets, a single slow pan", energy: "calm" },
  { category: "scenery", shot: "a vast empty landscape at golden hour with one small figure far away" },
  { category: "artist-walk", shot: "the artist walks toward camera through {place}, the camera retreating at their pace", artist: true },
  { category: "artist-walk", shot: "the artist seen from behind crossing a bridge, the city spread out ahead", artist: true, energy: "calm" },
  { category: "artist-walk", shot: "the artist pausing in a doorway, light falling across half their face, they look out of frame", artist: true },
  { category: "details", shot: "extreme close-up of hands — fingers turning a ring, a lighter's spark, a pen on paper", energy: "calm" },
  { category: "details", shot: "the fabric of the outfit moving in the wind, shallow focus" },
  { category: "details", shot: "jewellery catching a single hard light against black", cliche: ["jewellery", "jewelry", "chain", "chains"] },
  { category: "details", shot: "shoes stepping through a puddle in slow motion, the water lifting in a crown" },
  { category: "details", shot: "{motif}, seen in extreme close-up, texture filling the frame" },
  { category: "crowds", shot: "a crowd silhouetted against a blazing backlight, moving as one", energy: "intense", cliche: ["crowd"] },
  { category: "crowds", shot: "people crossing a busy street in slow motion, one face turning to camera" },
  { category: "establishing", shot: "a wide aerial establishing shot of the neighbourhood at dusk, the camera slowly descending" },
  { category: "establishing", shot: "a locked-off wide of {place} at night, only the light moving", energy: "calm" },
  { category: "abstract", shot: "light refracting through glass, colours sliding across a dark wall" },
  { category: "abstract", shot: "ink blooming through water in slow motion, the song's palette in the swirl" },
  { category: "abstract", shot: "smoke curling through a single beam of light, nothing else in frame", energy: "calm" },
  { category: "slow-motion", shot: "dust drifting through a shaft of sunlight in extreme slow motion", energy: "calm" },
  { category: "slow-motion", shot: "water droplets falling past the lens in slow motion, each one catching light" },
  { category: "slow-motion", shot: "confetti or ash falling through a lit room in slow motion", energy: "intense" },
];

/** Which categories each preset leans on. Unlisted presets use them all evenly. */
const LEANS: Record<string, Partial<Record<BrollCategory, number>>> = {
  "larger-than-life": { city: 3, driving: 2, "artist-walk": 3, architecture: 2, establishing: 2, details: 1 },
  "raw-kinetic": { city: 3, "artist-walk": 3, details: 2, crowds: 2, weather: 1 },
  "velvet-noir": { weather: 3, details: 3, architecture: 2, "slow-motion": 2, driving: 1 },
  "afterhours-pulse": { city: 3, driving: 2, abstract: 3, crowds: 2, "slow-motion": 1 },
  "surreal-frequency": { abstract: 3, scenery: 2, "slow-motion": 2, architecture: 2 },
  "cinematic-story": { scenery: 3, establishing: 3, details: 2, "artist-walk": 1, weather: 1 },
  "live-wire": { crowds: 3, details: 2, architecture: 2, city: 1, "slow-motion": 1 },
  "art-directed-montage": { abstract: 2, details: 2, architecture: 2, city: 1, "artist-walk": 1 },
};

/** The VFX editing styles lean by family: what the street needs is not what a slow jam needs. */
const GROUP_LEANS: Record<string, Partial<Record<BrollCategory, number>>> = {
  hardcore: { city: 3, "artist-walk": 3, details: 2, crowds: 2, weather: 1 },
  trap: { driving: 3, city: 2, details: 3, "artist-walk": 2, architecture: 2 },
  drill: { city: 3, "artist-walk": 3, architecture: 2, weather: 2, details: 1 },
  rnb: { weather: 3, details: 3, "slow-motion": 3, architecture: 1, driving: 1 },
  compositing: { abstract: 3, architecture: 2, details: 2, city: 2, "slow-motion": 1 },
};
const GROUP_PLACES: Record<string, string[]> = {
  hardcore: ["a concrete stairwell", "a warehouse", "an underpass", "a rooftop car park"],
  trap: ["a glass-walled penthouse", "a private garage", "a night-lit swimming pool", "a wide empty boulevard"],
  drill: ["an underpass", "a corner shop at night", "a tower-block walkway", "a rooftop car park"],
  rnb: ["a hotel corridor", "a bedroom at dusk", "a mirrored hallway", "a window in the rain"],
  compositing: ["a gallery after hours", "a tunnel of light", "a graphic stairwell", "a mirrored room"],
};

export interface BrollShot {
  id: string;
  category: BrollCategory;
  /** What the camera films. */
  shot: string;
  /** Why it belongs in THIS video, in one line. */
  tie: string;
  artist: boolean;
}

/**
 * Real places for {place}, per preset. Cutting them out of the set-design
 * prose gave "first light over scale over clutter" — the prose describes a
 * quality, not a location, so the places are written out on purpose.
 */
const PLACES: Record<string, string[]> = {
  "larger-than-life": ["a wide empty boulevard", "a colour-blocked studio set", "a glass-walled penthouse", "a stadium tunnel"],
  "raw-kinetic": ["a concrete stairwell", "a rooftop car park", "a corner shop at night", "an underpass"],
  "velvet-noir": ["a hotel corridor", "a mirrored hallway", "a night-lit swimming pool", "a quiet hotel bar"],
  "afterhours-pulse": ["a tunnel of light", "an empty motorway at night", "a club before the doors open", "a neon-lit car park"],
  "surreal-frequency": ["a room that folds into itself", "a desert of mirrors", "a staircase to nowhere", "a lake reflecting a different sky"],
  "cinematic-story": ["a small-town main street", "a kitchen at dawn", "a field road", "a diner after closing"],
  "live-wire": ["a warehouse", "a rehearsal room", "an underpass", "a stage before the show"],
  "art-directed-montage": ["a single-colour room", "a graphic stairwell", "a tiled pool", "a gallery after hours"],
};

function placesOf(preset: DirectorPreset): string[] {
  return PLACES[preset.id] ?? GROUP_PLACES[preset.vfxStyle?.group ?? ""] ?? ["the city", "an empty street", "a rooftop"];
}

/**
 * The bank for one song: `count` shots, varied, weighted to the preset, never
 * three of a category in a row, and clichés only when the song asks. `rng` is
 * the director's seeded generator, so a song always gets the same bank.
 */
export function brollBank(
  preset: DirectorPreset,
  count: number,
  rng: () => number,
  opts: { interpretation?: LyricInterpretation | null; lyricText?: string; vision?: string; energy?: number[]; only?: BrollCategory[] } = {},
): BrollShot[] {
  const asked = `${opts.lyricText ?? ""} ${opts.vision ?? ""}`.toLowerCase();
  const presetCliches = preset.guidance.cliches.join(" ").toLowerCase();
  const allowed = BANK.filter((t) => {
    if (opts.only && !opts.only.includes(t.category)) return false;
    if (!t.cliche) return true;
    const isCliche = t.cliche.some((w) => presetCliches.includes(w));
    return !isCliche || t.cliche.some((w) => asked.includes(w));
  });
  const places = placesOf(preset);
  // Motifs only from a real reading of the lyrics — offline they are just the
  // nouns that repeat, and B-roll built on them would illustrate the words.
  const motifs = opts.interpretation?.understood && opts.interpretation.motifs.length ? opts.interpretation.motifs : [];
  const lean = LEANS[preset.id] ?? GROUP_LEANS[preset.vfxStyle?.group ?? ""] ?? {};
  const used = new Set<string>();
  const out: BrollShot[] = [];
  for (let i = 0; i < count; i++) {
    const energy = opts.energy?.[i];
    const recent = out.slice(-2).map((b) => b.category);
    const pool = allowed
      .filter((t) => !used.has(t.shot) || used.size >= allowed.length)
      .filter((t) => !t.shot.includes("{motif}") || motifs.length)
      .map((t) => {
        let w = lean[t.category] ?? (Object.keys(lean).length ? 0.4 : 1);
        if (recent.length === 2 && recent.every((c) => c === t.category)) w = 0;
        else if (recent[recent.length - 1] === t.category) w *= 0.35;
        if (energy !== undefined && t.energy) w *= (t.energy === "intense") === energy > 0.5 ? 1.6 : 0.5;
        return { t, w };
      })
      .filter((x) => x.w > 0);
    const total = pool.reduce((a, x) => a + x.w, 0);
    if (!total) break;
    let r = rng() * total;
    const pick = pool.find((x) => (r -= x.w) <= 0)?.t ?? pool[pool.length - 1].t;
    used.add(pick.shot);
    const place = places.length ? places[Math.floor(rng() * places.length)] : "the city";
    const motif = motifs.length ? motifs[Math.floor(rng() * motifs.length)] : "";
    const shot = pick.shot.replace("{place}", place).replace("{motif}", motif ? `a ${motif}` : "a textured surface");
    out.push({
      id: `br-${i + 1}`,
      category: pick.category,
      shot: shot[0].toUpperCase() + shot.slice(1),
      tie: [
        `${preset.name}'s world: ${preset.visual.lighting.split(",")[0]}`,
        motif ? `echoes the motif "${motif}"` : "",
        pick.shot.includes("{place}") ? `set in ${place}` : "",
      ]
        .filter(Boolean)
        .join(" · "),
      artist: !!pick.artist,
    });
  }
  return out;
}
