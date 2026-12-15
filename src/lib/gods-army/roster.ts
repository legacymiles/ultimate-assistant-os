// ---------------------------------------------------------------------------
// God's Army — the roster.
//
// Every fighter is described, never drawn: a `build` is a handful of numbers
// the renderer turns into a low-poly animal, and two palettes decide whether
// that animal reads as angelic or demonic. One model, two skins — which is the
// whole point of the game (see vision.ts).
// ---------------------------------------------------------------------------

export type AbilityId =
  | "timeslow"
  | "charge"
  | "leap"
  | "cloak"
  | "bulwark"
  | "frenzy"
  | "flight"
  | "howl"
  | "snare"
  | "dive"
  | "quake"
  | "judgment";

export interface Ability {
  id: AbilityId;
  name: string;
  blurb: string;
  /** Seconds between uses. */
  cooldown: number;
  /** Seconds the effect lasts. 0 = instant. */
  duration: number;
}

export const ABILITIES: Record<AbilityId, Ability> = {
  timeslow: {
    id: "timeslow",
    name: "Concentration",
    blurb: "Everyone else slows to a crawl. You do not.",
    cooldown: 26,
    duration: 4,
  },
  charge: {
    id: "charge",
    name: "Freight Train",
    blurb: "Barrel forward. Anything you touch gets flattened.",
    cooldown: 14,
    duration: 1.6,
  },
  leap: {
    id: "leap",
    name: "Hop Of Faith",
    blurb: "Launch clean over cover and land swinging.",
    cooldown: 11,
    duration: 1.2,
  },
  cloak: {
    id: "cloak",
    name: "Scott Free",
    blurb: "Go see-through. Nameplate off, footsteps off.",
    cooldown: 22,
    duration: 5,
  },
  bulwark: {
    id: "bulwark",
    name: "Chill Pill",
    blurb: "A shell of light. Incoming damage cut to a quarter.",
    cooldown: 20,
    duration: 5,
  },
  frenzy: {
    id: "frenzy",
    name: "The Percolator",
    blurb: "Fire rate doubled for as long as it holds.",
    cooldown: 18,
    duration: 5,
  },
  flight: {
    id: "flight",
    name: "Ascend",
    blurb: "Leave the floor entirely. Shoot down on them.",
    cooldown: 16,
    duration: 6,
  },
  howl: {
    id: "howl",
    name: "Terrifying",
    blurb: "A howl that turns every enemy near you half-speed.",
    cooldown: 19,
    duration: 4,
  },
  snare: {
    id: "snare",
    name: "Waist Of Time",
    blurb: "Spit a web. Whoever walks into it stops walking.",
    cooldown: 15,
    duration: 4,
  },
  dive: {
    id: "dive",
    name: "Deep Water",
    blurb: "Submerge, cross the map, surface behind them.",
    cooldown: 17,
    duration: 3,
  },
  quake: {
    id: "quake",
    name: "Holy Macro",
    blurb: "Stamp. The floor hits everyone standing on it.",
    cooldown: 16,
    duration: 0,
  },
  judgment: {
    id: "judgment",
    name: "Judgment",
    blurb: "The two-edged sword. Everything in front of you burns.",
    cooldown: 21,
    duration: 1.4,
  },
};

/** What the renderer needs to assemble an animal out of primitives. */
export interface Build {
  /** Torso width, height, length. */
  body: [number, number, number];
  /** Head radius. */
  head: number;
  /** Snout length. 0 = flat face. */
  snout: number;
  ears: "none" | "point" | "round" | "long" | "horn" | "antenna";
  /** Leg length. 0 = it floats. */
  legs: number;
  /** Tail length. */
  tail: number;
  wings: "none" | "feather" | "membrane" | "insect";
  /** Overall scale. 1 = human-ish height. */
  bulk: number;
  /** Stance: four legs or two. */
  stance: "quad" | "biped";
}

export interface Palette {
  /** Main body colour. */
  coat: string;
  /** Horns, claws, trim. */
  trim: string;
  /** Emissive — halo, eyes, weapon glow. */
  glow: string;
}

export interface Fighter {
  id: string;
  name: string;
  /** The callsign shown under the name on the deploy card. */
  alias: string;
  hp: number;
  /** Units per second. */
  speed: number;
  damage: number;
  /** Shots per second. */
  fireRate: number;
  /** How far a shot travels before it dies. */
  range: number;
  /** Shots before a reload. */
  magazine: number;
  reload: number;
  ability: AbilityId;
  build: Build;
  /** How teammates see it. */
  holy: Palette;
  /** How the other team sees it. */
  fallen: Palette;
  /** The name the enemy team reads. Most keep their own. */
  fallenName?: string;
  /** Coins to unlock. 0 = yours from the start. */
  unlock: number;
  blurb: string;
}

export const ROSTER: Fighter[] = [
  {
    id: "werewolf",
    name: "Werewolf",
    alias: "Bad Dog",
    hp: 1150,
    speed: 7.6,
    damage: 61,
    fireRate: 4.2,
    range: 30,
    magazine: 24,
    reload: 1.6,
    ability: "howl",
    build: {
      body: [1.1, 1.3, 1.9],
      head: 0.52,
      snout: 0.62,
      ears: "point",
      legs: 1.0,
      tail: 1.2,
      wings: "none",
      bulk: 1.12,
      stance: "biped",
    },
    holy: { coat: "#e8eef6", trim: "#f7d98a", glow: "#ffe9b0" },
    fallen: { coat: "#2b1d22", trim: "#8e1f1f", glow: "#ff4d2e" },
    unlock: 0,
    blurb: "Fast, loud, and never alone for long. The howl is the whole plan.",
  },
  {
    id: "bigfoot",
    name: "Bigfoot",
    alias: "Boo Boo The Fool",
    hp: 1600,
    speed: 5.4,
    damage: 139,
    fireRate: 1.5,
    range: 24,
    magazine: 8,
    reload: 2.1,
    ability: "quake",
    build: {
      body: [1.5, 1.7, 1.5],
      head: 0.5,
      snout: 0.22,
      ears: "round",
      legs: 1.05,
      tail: 0,
      wings: "none",
      bulk: 1.3,
      stance: "biped",
    },
    holy: { coat: "#d9c9a8", trim: "#fff0c4", glow: "#ffdf96" },
    fallen: { coat: "#231a14", trim: "#6b2a12", glow: "#ff7a2e" },
    unlock: 0,
    blurb: "Slow and enormous. Hits like a dropped fridge, stamps like one too.",
  },
  {
    id: "shark",
    name: "Great White",
    alias: "Surgery",
    hp: 1250,
    speed: 6.9,
    damage: 84,
    fireRate: 2.8,
    range: 34,
    magazine: 14,
    reload: 1.7,
    ability: "dive",
    build: {
      body: [1.0, 1.1, 2.4],
      head: 0.46,
      snout: 0.85,
      ears: "none",
      legs: 0.9,
      tail: 1.5,
      wings: "none",
      bulk: 1.16,
      stance: "biped",
    },
    holy: { coat: "#cfe3f2", trim: "#ffffff", glow: "#a9e4ff" },
    fallen: { coat: "#141d26", trim: "#7d1230", glow: "#ff2b55" },
    unlock: 0,
    blurb: "Goes under the map and comes up behind you. Nothing personal.",
  },
  {
    id: "bear",
    name: "Bear",
    alias: "Love Bug",
    hp: 1750,
    speed: 5.2,
    damage: 102,
    fireRate: 2.0,
    range: 26,
    magazine: 12,
    reload: 2.0,
    ability: "bulwark",
    build: {
      body: [1.5, 1.5, 1.9],
      head: 0.55,
      snout: 0.45,
      ears: "round",
      legs: 0.85,
      tail: 0.3,
      wings: "none",
      bulk: 1.24,
      stance: "quad",
    },
    holy: { coat: "#f0e3cf", trim: "#ffd27a", glow: "#ffe6a8" },
    fallen: { coat: "#1f1511", trim: "#7a1b1b", glow: "#ff5a1f" },
    unlock: 0,
    blurb: "The wall your team hides behind. Takes a beating and keeps walking.",
  },
  {
    id: "mantis",
    name: "Praying Mantis",
    alias: "Holy Macro",
    hp: 880,
    speed: 8.4,
    damage: 49,
    fireRate: 6.0,
    range: 28,
    magazine: 36,
    reload: 1.4,
    ability: "leap",
    build: {
      body: [0.7, 1.0, 1.7],
      head: 0.38,
      snout: 0.3,
      ears: "antenna",
      legs: 1.35,
      tail: 0.8,
      wings: "insect",
      bulk: 1.05,
      stance: "biped",
    },
    holy: { coat: "#d8f3c8", trim: "#ffffff", glow: "#c9ff9a" },
    fallen: { coat: "#16210f", trim: "#4d7a16", glow: "#9bff1f" },
    unlock: 0,
    blurb: "Hands folded, blades out. Jumps cover like it is not there.",
  },
  {
    id: "rhino",
    name: "Rhino",
    alias: "Freight",
    hp: 1850,
    speed: 5.0,
    damage: 93,
    fireRate: 1.8,
    range: 22,
    magazine: 10,
    reload: 2.2,
    ability: "charge",
    build: {
      body: [1.6, 1.4, 2.2],
      head: 0.5,
      snout: 0.7,
      ears: "horn",
      legs: 0.8,
      tail: 0.5,
      wings: "none",
      bulk: 1.3,
      stance: "quad",
    },
    holy: { coat: "#dfe6ec", trim: "#ffdf96", glow: "#fff0bf" },
    fallen: { coat: "#1b1b20", trim: "#6e1f10", glow: "#ff6a1f" },
    unlock: 900,
    blurb: "Picks a direction and stops being a suggestion.",
  },
  {
    id: "tiger",
    name: "Tiger",
    alias: "Yellow Fellow",
    hp: 1200,
    speed: 7.9,
    damage: 70,
    fireRate: 3.4,
    range: 32,
    magazine: 20,
    reload: 1.5,
    ability: "frenzy",
    build: {
      body: [1.1, 1.1, 2.0],
      head: 0.48,
      snout: 0.42,
      ears: "round",
      legs: 0.95,
      tail: 1.4,
      wings: "none",
      bulk: 1.12,
      stance: "quad",
    },
    holy: { coat: "#ffd98a", trim: "#fff6dc", glow: "#ffc44d" },
    fallen: { coat: "#2a1608", trim: "#8a3b08", glow: "#ff9500" },
    unlock: 900,
    blurb: "Opens up and does not stop. The Percolator is not a joke.",
  },
  {
    id: "kangaroo",
    name: "Kangaroo",
    alias: "Justin Case",
    hp: 1080,
    speed: 8.0,
    damage: 75,
    fireRate: 2.6,
    range: 29,
    magazine: 16,
    reload: 1.5,
    ability: "leap",
    build: {
      body: [1.0, 1.4, 1.5],
      head: 0.42,
      snout: 0.5,
      ears: "long",
      legs: 1.25,
      tail: 1.8,
      wings: "none",
      bulk: 1.14,
      stance: "biped",
    },
    holy: { coat: "#f2ddc2", trim: "#ffeec2", glow: "#ffd98a" },
    fallen: { coat: "#241812", trim: "#7b2b12", glow: "#ff6b2e" },
    unlock: 1200,
    blurb: "Two legs, one tail, and a right hook that ends conversations.",
  },
  {
    id: "tarantula",
    name: "Tarantula",
    alias: "Waist Of Time",
    hp: 980,
    speed: 7.0,
    damage: 44,
    fireRate: 5.2,
    range: 26,
    magazine: 30,
    reload: 1.6,
    ability: "snare",
    build: {
      body: [1.5, 0.7, 1.5],
      head: 0.4,
      snout: 0.18,
      ears: "none",
      legs: 0.75,
      tail: 0,
      wings: "none",
      bulk: 1.0,
      stance: "quad",
    },
    holy: { coat: "#e6dcf2", trim: "#ffffff", glow: "#d7b4ff" },
    fallen: { coat: "#120d1a", trim: "#4a0f6b", glow: "#b026ff" },
    unlock: 1200,
    blurb: "Lays the web, waits, collects. Patience as a weapon.",
  },
  {
    id: "penguin",
    name: "Penguin",
    alias: "Chill Pill",
    hp: 1020,
    speed: 6.6,
    damage: 55,
    fireRate: 4.6,
    range: 31,
    magazine: 26,
    reload: 1.4,
    ability: "bulwark",
    build: {
      body: [0.9, 1.3, 1.0],
      head: 0.42,
      snout: 0.35,
      ears: "none",
      legs: 0.5,
      tail: 0.2,
      wings: "feather",
      bulk: 0.95,
      stance: "biped",
    },
    holy: { coat: "#ffffff", trim: "#ffd27a", glow: "#bfe9ff" },
    fallen: { coat: "#0f1218", trim: "#6b1230", glow: "#ff2b55" },
    unlock: 1500,
    blurb: "Short, round, unbothered, and somehow always still alive.",
  },
  {
    id: "demonbat",
    name: "Giant Demon Bat",
    alias: "The Purvinator",
    hp: 1140,
    speed: 7.4,
    damage: 64,
    fireRate: 3.6,
    range: 33,
    magazine: 22,
    reload: 1.6,
    ability: "flight",
    build: {
      body: [1.0, 1.2, 1.4],
      head: 0.46,
      snout: 0.4,
      ears: "long",
      legs: 0.8,
      tail: 0.6,
      wings: "membrane",
      bulk: 1.3,
      stance: "biped",
    },
    holy: { coat: "#e3e9f5", trim: "#ffe9b0", glow: "#ffffff" },
    fallen: { coat: "#0d0b12", trim: "#5a0d0d", glow: "#ff1f3d" },
    unlock: 1800,
    blurb: "The size of a buffalo and it does not need the floor.",
  },
  {
    id: "gnome",
    name: "Gnome",
    alias: "Mickey Deez",
    hp: 860,
    speed: 8.6,
    damage: 38,
    fireRate: 7.0,
    range: 24,
    magazine: 42,
    reload: 1.3,
    ability: "cloak",
    build: {
      body: [0.8, 0.8, 0.8],
      head: 0.44,
      snout: 0.3,
      ears: "point",
      legs: 0.45,
      tail: 0,
      wings: "none",
      bulk: 0.78,
      stance: "biped",
    },
    holy: { coat: "#ffe9c4", trim: "#ffffff", glow: "#ffd27a" },
    fallen: { coat: "#1a1016", trim: "#6b0f3a", glow: "#ff2b8a" },
    unlock: 2000,
    blurb: "Tiny, invisible, and extremely annoying. Hard to argue with.",
  },
  {
    id: "jesus",
    name: "Jesus",
    alias: "Son Of The Highest",
    hp: 1500,
    speed: 7.2,
    damage: 128,
    fireRate: 2.2,
    range: 36,
    magazine: 10,
    reload: 1.8,
    ability: "judgment",
    build: {
      body: [1.0, 1.5, 0.9],
      head: 0.44,
      snout: 0.1,
      ears: "none",
      legs: 0,
      tail: 0,
      wings: "feather",
      bulk: 1.18,
      stance: "biped",
    },
    holy: { coat: "#fff8e6", trim: "#ffd25e", glow: "#fff0b8" },
    fallen: { coat: "#120407", trim: "#3d0000", glow: "#ff1200" },
    fallenName: "Satan",
    unlock: 3500,
    blurb:
      "A two-edged sword out of the mouth, eyes as a flame of fire, feet off the floor. " +
      "Your team sees Him. The other team does not.",
  },
];

export const ROSTER_BY_ID: Record<string, Fighter> = Object.fromEntries(
  ROSTER.map((f) => [f.id, f]),
);

export function fighter(id: string): Fighter {
  return ROSTER_BY_ID[id] ?? ROSTER[0];
}

/**
 * How big a fighter stands, against the werewolf (1): the gnome is about 70%,
 * bigfoot, the rhino and the demon bat about 116%. The renderer draws them at
 * this size and the engine's body, head and muzzle heights follow it, so a
 * small fighter really is harder to hit and a big one's head is where it looks.
 */
/**
 * One colour per fighter, the same one everywhere: the head and armour the
 * renderer paints, the name plate over them, the kill feed. A player learns
 * "green is the mantis" once and then reads the whole screen with it.
 */
export const SIGNATURE: Record<string, string> = {
  werewolf: "#b9c4d6",
  bigfoot: "#9a6b45",
  shark: "#5f8fb8",
  bear: "#c98a3a",
  mantis: "#5fbf4a",
  rhino: "#8d97a3",
  tiger: "#ff8a1f",
  kangaroo: "#c8553a",
  tarantula: "#9b5cff",
  penguin: "#5ee0ff",
  demonbat: "#d8325a",
  gnome: "#2fd08a",
  jesus: "#fff1c2",
};

export function signatureOf(id: string): string {
  return SIGNATURE[id] ?? "#c8b48a";
}

export function sizeOf(id: string): number {
  const bulk = fighter(id).build.bulk;
  return Math.max(0.68, Math.min(1.2, 1 + (bulk - 1.12) * 0.9));
}

/**
 * What a fighter's size means when you are picking one: how tall it stands and
 * how big a target it is. Size decides your eye line, how far a bullet has to
 * travel to find your head, and whether you fit under a walkway — the pick
 * screen used to leave the player to guess it from the artwork.
 */
export function sizeBadge(id: string): { label: string; metres: number; hint: string } {
  const k = sizeOf(id);
  const metres = Math.round(2.8 * k * 10) / 10;
  if (k >= 1.1) return { label: "Heavy", metres, hint: "Tall and wide. Seen first, hit first — carry the health." };
  if (k >= 0.98) return { label: "Standard", metres, hint: "Built like the rest of the line. No surprises." };
  if (k >= 0.86) return { label: "Light", metres, hint: "Shorter than most. Low cover actually covers you." };
  return { label: "Tiny", metres, hint: "Hard to see and hard to hit. Crates and railings hide you whole." };
}

/** Free from the start. */
export const STARTER_IDS = ROSTER.filter((f) => f.unlock === 0).map((f) => f.id);

/**
 * The client's callsigns. Earned, equipped in the Gear Hub, shown under your
 * handle in the kill feed. Bots draw their names from here too, so a match
 * reads like his lobby.
 */
export const CALLSIGNS = [
  "Bad Dog",
  "ICU",
  "Mary Holiday",
  "Mary Christmas",
  "Surgery",
  "Chill Pill",
  "Boo Boo The Fool",
  "Homie The Clown",
  "Love Bug",
  "Butter Face",
  "Justin Case",
  "Scott Free",
  "Lala Land",
  "Mechdonalds",
  "Mickey Deez",
  "Waist Of Time",
  "Yellow Fellow",
  "Munny Hunny",
  "Plot Twist",
  "Holy Macro",
  "The Percolator",
  "The Purvinator",
  "Concentration",
] as const;

// ---------------------------------------------------------------------------
// Crests — what makes a fighter its own animal from thirty metres.
//
// The posters promise a praying mantis, a sasquatch, a great white. The bodies
// are Mixamo frames with a borrowed animal head grafted on, and two of those
// heads are honest stand-ins (no rigged CC0 mantis exists, so the mantis wears
// a raptor's). Up close that gap shows, and the owner saw it at once.
//
// A shooter is not read up close. It is read in silhouette, at range, in one
// glance — which is why Overwatch's heroes are readable as black shapes. So
// each fighter gets the few spikes, horns, ears or antennae that make its
// outline unmistakable, built in code on the head bone, painted in the
// fighter's own colour. Antennae and scythe-green say mantis long before a
// face would.
// ---------------------------------------------------------------------------

export type CrestKind =
  | "antennae"
  | "tusks"
  | "fin"
  | "earsRound"
  | "hornNose"
  | "earsCat"
  | "earsLong"
  | "fangs"
  | "beak"
  | "earsBat"
  | "hood"
  | "mane"
  | "none";

export const CREST: Record<string, CrestKind> = {
  werewolf: "mane",
  bigfoot: "tusks",
  shark: "fin",
  bear: "earsRound",
  mantis: "antennae",
  rhino: "hornNose",
  tiger: "earsCat",
  kangaroo: "earsLong",
  tarantula: "fangs",
  penguin: "beak",
  demonbat: "earsBat",
  gnome: "hood",
  jesus: "none",
};

export function crestOf(id: string): CrestKind {
  return CREST[id] ?? "none";
}
