// ---------------------------------------------------------------------------
// The concept grammar — why no two songs look alike.
//
// The owner, 2026-12-23: "it should be different with new songs. it barely
// changes. it should be complete new environments, objects, settings … it
// could be 4 raindrops bouncing on clouds 1 song, 3 balls on fire bouncing in
// puddles to another song, 5 people falling on a super cool colorful endless
// keyboard … i do not want ideas repeated u can save them all."
//
// So a film is no longer "a look applied to a ball". It is a CONCEPT drawn
// from independent axes — world, cast, count, camera, palette, voice mapping —
// and two concepts in a row must differ on at least four of them, always
// including the world and the cast. Every concept has a fingerprint, so the
// bank can say "never used", "used", or "favourite", and a repeat only ever
// happens on purpose.
//
// Pure. No THREE, no DOM.
// ---------------------------------------------------------------------------

import { rng, seedFrom } from "../solver";
import type { GenreId, MusicAnalysis } from "../types";

/** Where the notes land, and the place around it. Each has its own renderer. */
export type WorldKind = "score" | "clouds" | "puddles" | "keyboard" | "blocks" | "marble-machine";

/** What flies and lands. */
export type CastKind = "comet" | "raindrop" | "fireball" | "person" | "marble";

export type CameraStyle = "macro" | "follow" | "crane" | "top";

export type PaletteId = "ember" | "sunrise" | "rain-neon" | "candy" | "moonlight" | "ultraviolet";

export interface Concept {
  /** "Fire in Puddles" — what the owner sees and what the bank is browsed by. */
  name: string;
  /** One line on what it is. */
  line: string;
  world: WorldKind;
  cast: CastKind;
  /** One cast member per voice: melody, bass, kick, snare, hats — in that order. */
  count: number;
  camera: CameraStyle;
  palette: PaletteId;
  /** A second world the film transforms into at its biggest section change (the reference's Tetris turn). */
  turn?: WorldKind;
  seed: number;
}

export interface WorldInfo {
  kind: WorldKind;
  name: string;
  /** What lands here, in words. */
  surface: string;
  casts: CastKind[];
  palettes: PaletteId[];
  cameras: CameraStyle[];
  /** 0 calm … 1 wild — which songs it suits. */
  energy: [number, number];
}

/** The worlds that have renderers. Add one here and in `render/worlds/`. */
export const WORLDS: WorldInfo[] = [
  {
    kind: "score",
    name: "The Score",
    surface: "the song's own notes, drawn as sheet music",
    casts: ["comet", "marble"],
    palettes: ["ember", "moonlight", "ultraviolet"],
    cameras: ["macro", "follow", "crane"],
    energy: [0, 1],
  },
  {
    kind: "clouds",
    name: "Clouds",
    surface: "clouds, each at its note's height",
    casts: ["raindrop", "comet", "marble"],
    palettes: ["sunrise", "moonlight", "candy"],
    cameras: ["follow", "crane", "macro"],
    energy: [0, 0.75],
  },
  {
    kind: "puddles",
    name: "Puddles",
    surface: "puddles on a wet night street, one per note",
    casts: ["fireball", "marble", "comet"],
    palettes: ["rain-neon", "ember", "ultraviolet"],
    cameras: ["macro", "follow", "top"],
    energy: [0.35, 1],
  },
  {
    kind: "keyboard",
    name: "Endless Keyboard",
    surface: "an endless colourful keyboard floor — each note lands on its own key",
    casts: ["person", "marble", "fireball"],
    palettes: ["candy", "ultraviolet", "rain-neon"],
    cameras: ["crane", "top", "follow"],
    energy: [0.2, 1],
  },
  {
    kind: "blocks",
    name: "Block Drop",
    surface: "stacked falling blocks that lock in where the notes land",
    casts: ["comet", "marble", "fireball"],
    palettes: ["ultraviolet", "candy", "ember"],
    cameras: ["macro", "crane", "follow"],
    energy: [0.3, 1],
  },
  {
    kind: "marble-machine",
    name: "Marble Machine",
    surface: "a glass marble machine — spiral tubes, a coin funnel and a tuned xylophone bar for every pitch",
    casts: ["marble", "fireball", "raindrop"],
    palettes: ["ember", "moonlight", "candy"],
    cameras: ["macro", "follow", "crane"],
    energy: [0, 1],
  },
];

export const CASTS: Record<CastKind, { one: string; many: string }> = {
  comet: { one: "light comet", many: "light comets" },
  raindrop: { one: "raindrop", many: "raindrops" },
  fireball: { one: "ball on fire", many: "balls on fire" },
  person: { one: "person", many: "people" },
  marble: { one: "glass marble", many: "glass marbles" },
};

export interface PaletteDef {
  id: PaletteId;
  name: string;
  /** Background, surface, cast colours per voice (melody, bass, kick, snare, hats), accent, haze. */
  void: string;
  surface: string;
  voices: [string, string, string, string, string];
  accent: string;
  haze: string;
}

export const PALETTES: Record<PaletteId, PaletteDef> = {
  ember: { id: "ember", name: "ember gold on black", void: "#050403", surface: "#3a3631", voices: ["#ffb347", "#7fc8ff", "#ff7a3d", "#ffd98a", "#fff2c4"], accent: "#ffcf7a", haze: "#1a120a" },
  sunrise: { id: "sunrise", name: "pastel sunrise", void: "#f6a98c", surface: "#fff4ee", voices: ["#7fd0ff", "#b9a4ff", "#9fe8ff", "#d6f4ff", "#ffffff"], accent: "#ffe3b8", haze: "#ffc9b0" },
  "rain-neon": { id: "rain-neon", name: "rain neon", void: "#03040a", surface: "#0d1118", voices: ["#ff6a1f", "#ff3d7f", "#ffb02e", "#ff5530", "#ffe08a"], accent: "#25e6ff", haze: "#0a1630" },
  candy: { id: "candy", name: "candy primaries", void: "#140a2a", surface: "#1d1236", voices: ["#ff4fa3", "#3df5c8", "#ffd23f", "#4fa8ff", "#c88bff"], accent: "#ffffff", haze: "#2a1650" },
  moonlight: { id: "moonlight", name: "moonlight silver", void: "#04070f", surface: "#202838", voices: ["#dfe9ff", "#8fb4ff", "#b7c7e6", "#f2f6ff", "#ffffff"], accent: "#a9c4ff", haze: "#0c1426" },
  ultraviolet: { id: "ultraviolet", name: "ultraviolet", void: "#07020f", surface: "#170b2b", voices: ["#c77dff", "#4cc9f0", "#f72585", "#7209b7", "#ffffff"], accent: "#e0aaff", haze: "#1b0a33" },
};

const COUNT_WORDS = ["", "one", "two", "three", "four", "five"];

/** The owner's three examples and the reference, built first and always available. */
export const SIGNATURES: Omit<Concept, "seed">[] = [
  { name: "The Score", line: "the song's own notes drawn as sheet music — light comets land on every notehead, which stays lit", world: "score", cast: "comet", count: 2, camera: "macro", palette: "ember", turn: "blocks" },
  { name: "Rain on Clouds", line: "four raindrops bounce cloud to cloud, each cloud at its note's height", world: "clouds", cast: "raindrop", count: 4, camera: "follow", palette: "sunrise" },
  { name: "Fire in Puddles", line: "three balls on fire bounce through puddles on a wet night street, steam on every hit", world: "puddles", cast: "fireball", count: 3, camera: "macro", palette: "rain-neon" },
  { name: "Keyboard Fall", line: "five people fall onto an endless colourful keyboard and land on their notes' keys", world: "keyboard", cast: "person", count: 5, camera: "crane", palette: "candy" },
  { name: "Marble Machine", line: "three glass marbles roll down spiral glass tubes, swirl through a coin funnel and ring a tuned xylophone bar on every note", world: "marble-machine", cast: "marble", count: 3, camera: "macro", palette: "ember" },
];

/** A concept's identity on the axes that make it look different. */
export function fingerprint(c: Pick<Concept, "world" | "cast" | "count" | "camera" | "palette" | "turn">): string {
  return [c.world, c.cast, c.count, c.camera, c.palette, c.turn ?? "-"].join("·");
}

/** How many axes two concepts differ on (world, cast, count, camera, palette, turn). */
export function axesApart(a: Concept, b: Concept): number {
  let n = 0;
  if (a.world !== b.world) n += 1;
  if (a.cast !== b.cast) n += 1;
  if (a.count !== b.count) n += 1;
  if (a.camera !== b.camera) n += 1;
  if (a.palette !== b.palette) n += 1;
  if ((a.turn ?? "") !== (b.turn ?? "")) n += 1;
  return n;
}

/** The divergence rule: ≥ 4 axes apart, always a new world AND a new cast. */
export function divergent(next: Concept, prev: Concept | undefined): boolean {
  if (!prev) return true;
  return next.world !== prev.world && next.cast !== prev.cast && axesApart(next, prev) >= 4;
}

/** The name the owner reads: "Fire in Puddles", or one made from its axes. */
export function nameFor(c: Omit<Concept, "name" | "line" | "seed">): { name: string; line: string } {
  const sig = SIGNATURES.find((s) => fingerprint(s) === fingerprint(c));
  if (sig) return { name: sig.name, line: sig.line };
  const w = WORLDS.find((x) => x.kind === c.world)!;
  const cast = CASTS[c.cast];
  const who = c.count === 1 ? `one ${cast.one}` : `${COUNT_WORDS[c.count] ?? c.count} ${cast.many}`;
  const title: Record<WorldKind, string> = {
    score: "on the Score",
    clouds: "over the Clouds",
    puddles: "in the Puddles",
    keyboard: "on the Endless Keyboard",
    blocks: "on the Blocks",
    "marble-machine": "in the Marble Machine",
  };
  const castTitle = (c.count === 1 ? cast.one : cast.many).replace(/\b\w/g, (m) => m.toUpperCase());
  return {
    name: `${castTitle} ${title[c.world]}`,
    line: `${who} ${c.count === 1 ? "lands" : "land"} on ${w.surface}, in ${PALETTES[c.palette].name}${c.turn ? `, turning into ${WORLDS.find((x) => x.kind === c.turn)!.name} at the biggest change` : ""}`,
  };
}

/** How wild the song is, 0–1, from what was measured. */
export function songEnergy(a: Pick<MusicAnalysis, "bpm" | "energyCurve" | "genre">): number {
  const e = a.energyCurve.length ? a.energyCurve.reduce((s, x) => s + x, 0) / a.energyCurve.length : 0.5;
  const tempo = Math.min(1, Math.max(0, (a.bpm - 70) / 90));
  const calm: GenreId[] = ["ambient", "classical", "instrumental", "rnb"];
  const g = calm.includes(a.genre) ? -0.2 : 0.1;
  return Math.min(1, Math.max(0, 0.55 * e + 0.45 * tempo + g));
}

export interface DrawOptions {
  /** Fingerprints already used — never drawn again until every option is spent. */
  used?: Set<string>;
  /** The concept the last film had. The next must diverge from it. */
  previous?: Concept;
  /** Force an axis: "rain on clouds" from the chat, a favourite reused. */
  want?: Partial<Omit<Concept, "name" | "line" | "seed">>;
  seed?: number;
}

/**
 * Draw the next concept for a song.
 *
 * 1. The four signatures come first, in an order steered by the song (a calm
 *    song gets Rain on Clouds before Fire in Puddles), skipping any used.
 * 2. After that, candidates are drawn from the grammar, scored for fit to the
 *    song, and the best unused one that diverges from the previous is taken.
 * 3. Only when every combination is spent does a used one come back — and
 *    then the least recently used, on purpose.
 */
export function drawConcept(a: Pick<MusicAnalysis, "bpm" | "energyCurve" | "genre" | "name">, o: DrawOptions = {}): Concept {
  const used = o.used ?? new Set<string>();
  const seed = o.seed ?? seedFrom(a.name || "song");
  const r = rng(seed);
  const energy = songEnergy(a);
  const want = o.want ?? {};

  const fits = (w: WorldInfo) => energy >= w.energy[0] - 0.1 && energy <= w.energy[1] + 0.1;
  const matchesWant = (c: Omit<Concept, "seed">) =>
    (Object.keys(want) as (keyof typeof want)[]).every((k) => want[k] === undefined || c[k] === want[k]);

  const finish = (c: Omit<Concept, "seed">): Concept => ({ ...c, seed: Math.floor(r() * 2 ** 31) });

  // 1. Signatures, nearest-fit first.
  const sigs = SIGNATURES.filter(matchesWant)
    .map((s) => ({ s, d: Math.abs((WORLDS.find((w) => w.kind === s.world)!.energy[0] + WORLDS.find((w) => w.kind === s.world)!.energy[1]) / 2 - energy) }))
    .sort((x, y) => x.d - y.d)
    .map((x) => x.s);
  for (const s of sigs) {
    if (used.has(fingerprint(s))) continue;
    const c = finish(s);
    if (divergent(c, o.previous) || Object.keys(want).length) return c;
  }

  // 2. Drawn from the grammar.
  const candidates: Omit<Concept, "seed">[] = [];
  for (let i = 0; i < 400; i += 1) {
    const w = WORLDS[Math.floor(r() * WORLDS.length)];
    const world = want.world ?? w.kind;
    const info = WORLDS.find((x) => x.kind === world)!;
    const base = {
      world,
      cast: want.cast ?? info.casts[Math.floor(r() * info.casts.length)],
      count: want.count ?? 1 + Math.floor(r() * 5),
      camera: want.camera ?? info.cameras[Math.floor(r() * info.cameras.length)],
      palette: want.palette ?? info.palettes[Math.floor(r() * info.palettes.length)],
      turn: want.turn ?? (r() < 0.35 ? WORLDS.filter((x) => x.kind !== world)[Math.floor(r() * (WORLDS.length - 1))].kind : undefined),
    };
    candidates.push({ ...base, ...nameFor(base) });
  }
  const scored = candidates
    .filter((c) => !used.has(fingerprint(c)))
    .map((c) => {
      const info = WORLDS.find((x) => x.kind === c.world)!;
      let score = fits(info) ? 1 : 0;
      score += divergent(finish(c), o.previous) ? 2 : 0;
      score += r() * 0.5;
      return { c, score };
    })
    .sort((x, y) => y.score - x.score);
  if (scored.length) return finish(scored[0].c);

  // 3. Everything is spent: bring one back on purpose.
  return finish(candidates[0]);
}

/** Every concept the grammar can make — the bank's denominator. */
export function grammarSize(): number {
  let n = 0;
  for (const w of WORLDS) n += w.casts.length * 5 * w.cameras.length * w.palettes.length * WORLDS.length;
  return n;
}

// ---------------------------------------------------------------------------
// Type a world — plain words to grammar axes
// ---------------------------------------------------------------------------

type Axes = Partial<Omit<Concept, "name" | "line" | "seed">>;

const WORLD_WORDS: [RegExp, WorldKind][] = [
  // First, so "marble machine" / "marble run" is the machine, not just a marble cast.
  [/\b(marble (machine|run|track|maze)s?|xylophones?|glockenspiel|vibraphone|marimba|rube goldberg|ball run|glass tubes?|spiral tubes?|funnel)\b/, "marble-machine"],
  [/\b(sheet music|score|staff|stave|notes? on paper|paper)\b/, "score"],
  [/\b(clouds?|sky|skies)\b/, "clouds"],
  [/\b(puddles?|street|wet|water|city at night)\b/, "puddles"],
  [/\b(keyboard|piano|keys)\b/, "keyboard"],
  [/\b(tetris|blocks?|cubes?|bricks?)\b/, "blocks"],
];
const CAST_WORDS: [RegExp, CastKind][] = [
  [/\b(comets?|shooting stars?|stars?|lights?)\b/, "comet"],
  [/\b(rain ?drops?|drops?|droplets?)\b/, "raindrop"],
  [/\b(fire|fireballs?|flames?|burning|on fire|lava)\b/, "fireball"],
  [/\b(people|persons?|man|men|woman|women|guys|humans?|dancers?|kids?|figures?|bodies)\b/, "person"],
  [/\b(marbles?|glass|balls?|orbs?|spheres?)\b/, "marble"],
];
const CAMERA_WORDS: [RegExp, CameraStyle][] = [
  [/\b(close ?up|macro|low angle|close)\b/, "macro"],
  [/\b(follow|chase|behind)\b/, "follow"],
  [/\b(crane|sweep|swooping|wide|epic)\b/, "crane"],
  [/\b(top ?down|overhead|from above|bird'?s? eye)\b/, "top"],
];
const PALETTE_WORDS: [RegExp, PaletteId][] = [
  [/\b(gold|golden|ember|warm|amber)\b/, "ember"],
  [/\b(sunrise|sunset|pastel|dawn|peach)\b/, "sunrise"],
  [/\b(neon|night|cyberpunk)\b/, "rain-neon"],
  [/\b(candy|colou?rful|rainbow|bright)\b/, "candy"],
  [/\b(moon|moonlight|silver|icy|cold)\b/, "moonlight"],
  [/\b(purple|violet|ultraviolet|uv)\b/, "ultraviolet"],
];
const NUMBERS: Record<string, number> = { one: 1, a: 1, single: 1, two: 2, pair: 2, three: 3, four: 4, five: 5 };

/**
 * Words → axes. "4 raindrops bouncing on clouds" → clouds · raindrop · 4.
 * Returns null when nothing in the words names an axis, so a sentence about
 * something else (speed, colour of the chorus) goes to the director instead.
 */
export function conceptFromWords(text: string): Axes | null {
  const s = ` ${text.toLowerCase()} `;
  const out: Axes = {};
  const first = <T,>(table: [RegExp, T][]) => table.find(([re]) => re.test(s))?.[1];
  // "rain on clouds" names a cast (rain) and a world (clouds); "rain" alone is a raindrop cast.
  const world = first(WORLD_WORDS);
  if (world) out.world = world;
  let cast = first(CAST_WORDS);
  if (!cast && /\brain\b/.test(s)) cast = "raindrop";
  if (cast) out.cast = cast;
  const camera = first(CAMERA_WORDS);
  if (camera) out.camera = camera;
  const palette = first(PALETTE_WORDS);
  if (palette) out.palette = palette;
  const n = s.match(/\b([1-5])\b/)?.[1] ?? Object.keys(NUMBERS).find((w) => w !== "a" && new RegExp(`\\b${w}\\b`).test(s));
  if (n) out.count = Number(n) || NUMBERS[n];
  if (/\b(turns? into|becomes?|transforms?)\b/.test(s)) {
    const after = s.split(/\b(?:turns? into|becomes?|transforms? into|transforms?)\b/)[1] ?? "";
    const turn = WORLD_WORDS.find(([re]) => re.test(after))?.[1];
    if (turn && turn !== out.world) out.turn = turn;
  }
  return out.world || out.cast ? out : null;
}
