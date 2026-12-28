// ---------------------------------------------------------------------------
// "Change it" — what the person said, turned into the next take's recipe.
//
// After a song is made, the person types what they want different ("make the
// 808s hit harder, add a choir in the chorus, a bit slower"). Jarvis's one
// brain (askJarvisText, the shared harness) reads that against the take's
// recipe and answers with a small JSON patch; `applyChange` turns the patch
// into the next recipe and the studio renders it as a new version.
//
// When no brain answers, `offlineChange` reads the common asks by keyword, so
// the box never does nothing. Everything here is pure and tested.
// ---------------------------------------------------------------------------

import { GENRES, genreById, NEW_VOICES } from "./genres";

export type Mode = "song" | "remix" | "mashup" | "sample";

/** Everything a take was made from. The PC server reads the same fields. */
export interface Recipe {
  mode: Mode;
  /** Remix / sample: the source id on the PC. */
  source?: string;
  /** Mashup: the two source ids. */
  a?: string;
  b?: string;
  genre?: string;
  genreCaption?: string;
  genreBpm?: number;
  /** Extra direction added on top of the genre. */
  caption?: string;
  lyrics?: string;
  voice?: "same" | "new";
  newVoice?: string;
  /** 0-1: how closely the new take follows the source. */
  strength?: number;
  seconds?: number;
  start?: number;
  seed?: number;
  vocalLevel?: number;
  beatLevel?: number;
  sampleLevel?: number;
  /** Mashup crossfader, 0 = vocal side, 100 = beat side. */
  dominance?: number;
  vocalFrom?: "a" | "b";
  vocalStart?: number;
  /** Mashup: the beat side as its backing stem only, or the full record. */
  beatPart?: "backing" | "full";
  beatStart?: number;
  keyMatch?: boolean;
  produce?: boolean;
  sampleStart?: number;
  sampleSeconds?: number;
  samplePitch?: number;
  samplePart?: "full" | "vocals";
  sampleTone?: "clean" | "lofi" | "bright";
  bpm?: number;
  key?: string;
}

/** What the brain may change. Anything else it answers is ignored. */
export interface ChangePatch {
  genre?: string;
  /** Replaces the extra direction. */
  caption?: string;
  /** Added to the extra direction. */
  captionAdd?: string;
  lyrics?: string;
  voice?: "same" | "new";
  newVoice?: string;
  strength?: number;
  seconds?: number;
  /** Multiplier on the genre tempo, 0.7-1.3. */
  tempo?: number;
  vocalLevel?: number;
  beatLevel?: number;
  sampleLevel?: number;
  dominance?: number;
  samplePitch?: number;
  produce?: boolean;
  /** True = same settings, a fresh roll. */
  reroll?: boolean;
}

export interface Change {
  /** One line back to the person: what the next take changes. */
  say: string;
  patch: ChangePatch;
}

export const CHANGE_SYSTEM = [
  "You are the producer in the booth of a music studio. The person just heard a take and says what to change.",
  "Answer with ONE JSON object and nothing else: {\"say\": \"…\", \"patch\": {…}}.",
  "`say` is one short, warm sentence telling them what the next take changes.",
  "`patch` may contain only these keys:",
  `- genre: one of ${GENRES.map((g) => g.id).join(", ")}`,
  "- caption: a full replacement of the extra sound direction (instruments, mood, production), under 300 characters",
  "- captionAdd: words to ADD to the current direction (prefer this for 'more X', 'add Y')",
  "- lyrics: complete new lyrics with [Verse]/[Chorus] tags (only if they asked for words to change)",
  "- voice: \"same\" (keep the original singer) or \"new\"",
  `- newVoice: one of ${NEW_VOICES.map((v) => v.id).join(", ")}`,
  "- strength: 0.1-0.95, how closely to follow the original (higher = closer to the original song)",
  "- seconds: 15-180",
  "- tempo: 0.7-1.3, multiplier (0.9 = a bit slower)",
  "- vocalLevel, beatLevel, sampleLevel: 0.3-1.8 (1 = unchanged)",
  "- dominance: 0-100 for a mashup (0 = favour the vocal song, 100 = favour the beat song)",
  "- samplePitch: -12..12 semitones",
  "- produce: true to re-record a mashup as one produced record",
  "- reroll: true when they just want another try with the same settings",
  "Change only what they asked for. Never refuse; if it is unclear, make the most musical guess and say so.",
].join("\n");

/** The request the brain reads: the take's recipe, then what they said. */
export function changePrompt(recipe: Recipe, ask: string): string {
  const now = {
    mode: recipe.mode,
    genre: recipe.genre,
    caption: recipe.caption,
    voice: recipe.voice,
    newVoice: recipe.newVoice,
    strength: recipe.strength,
    seconds: recipe.seconds,
    dominance: recipe.dominance,
    produce: recipe.produce,
    lyrics: recipe.lyrics ? recipe.lyrics.slice(0, 600) : undefined,
  };
  return `The take was made with:\n${JSON.stringify(now, null, 1)}\n\nThey say: ${ask.trim()}`;
}

const clamp = (n: unknown, lo: number, hi: number): number | undefined => {
  const v = Number(n);
  return Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : undefined;
};

/** Read the brain's answer. Anything unusable is dropped; null when nothing is left. */
export function parseChange(text: string): Change | null {
  const m = /\{[\s\S]*\}/.exec(String(text || ""));
  if (!m) return null;
  let raw: { say?: unknown; patch?: Record<string, unknown> };
  try {
    raw = JSON.parse(m[0]);
  } catch {
    return null;
  }
  const p = raw.patch ?? {};
  const patch: ChangePatch = {};
  if (typeof p.genre === "string" && genreById(p.genre)) patch.genre = p.genre;
  if (typeof p.caption === "string" && p.caption.trim()) patch.caption = p.caption.trim().slice(0, 400);
  if (typeof p.captionAdd === "string" && p.captionAdd.trim()) patch.captionAdd = p.captionAdd.trim().slice(0, 200);
  if (typeof p.lyrics === "string" && p.lyrics.trim()) patch.lyrics = p.lyrics.trim().slice(0, 3000);
  if (p.voice === "same" || p.voice === "new") patch.voice = p.voice;
  if (typeof p.newVoice === "string" && NEW_VOICES.some((v) => v.id === p.newVoice)) patch.newVoice = p.newVoice;
  const num: [keyof ChangePatch, number, number][] = [
    ["strength", 0.1, 0.95],
    ["seconds", 15, 180],
    ["tempo", 0.7, 1.3],
    ["vocalLevel", 0.3, 1.8],
    ["beatLevel", 0.3, 1.8],
    ["sampleLevel", 0.3, 1.8],
    ["dominance", 0, 100],
    ["samplePitch", -12, 12],
  ];
  for (const [k, lo, hi] of num) {
    const v = clamp(p[k], lo, hi);
    if (v !== undefined) (patch as Record<string, unknown>)[k] = v;
  }
  if (p.produce === true || p.produce === false) patch.produce = p.produce;
  if (p.reroll === true) patch.reroll = true;
  const say = typeof raw.say === "string" && raw.say.trim() ? raw.say.trim().slice(0, 240) : "";
  if (!Object.keys(patch).length && !say) return null;
  return { say: say || "Another take with that in mind.", patch: Object.keys(patch).length ? patch : { reroll: true } };
}

/** The common asks, by keyword, for when no brain answers. */
export function offlineChange(ask: string): Change {
  const t = ask.toLowerCase();
  const patch: ChangePatch = {};
  const said: string[] = [];
  const add: string[] = [];
  for (const g of GENRES) {
    if (t.includes(g.label.toLowerCase()) || t.includes(g.id.replace(/-/g, " "))) {
      patch.genre = g.id;
      said.push(`as ${g.label}`);
      break;
    }
  }
  if (/\bslower|slow it down|half.?time\b/.test(t)) (patch.tempo = 0.88), said.push("slower");
  else if (/\bfaster|speed it up|more energy\b/.test(t)) (patch.tempo = 1.12), said.push("faster");
  if (/\b(more|heavier|harder|bigger|louder) (bass|808s?)\b/.test(t)) add.push("heavier hard-hitting bass and 808s"), said.push("heavier bass");
  if (/\b(harder|punchier|hit harder) drums|drums? (hit )?harder\b/.test(t)) add.push("punchier, harder drums");
  if (/\bchoir\b/.test(t)) add.push("a choir in the chorus");
  if (/\bpiano\b/.test(t)) add.push("piano");
  if (/\bguitar\b/.test(t)) add.push("guitar");
  if (/\bstrings?\b/.test(t)) add.push("strings");
  if (/\b(louder|more) (vocals?|voice)\b|vocals? louder/.test(t)) (patch.vocalLevel = 1.3), said.push("louder vocal");
  if (/\b(quieter|less) (vocals?|voice)\b|vocals? quieter/.test(t)) (patch.vocalLevel = 0.75), said.push("softer vocal");
  if (/\bfemale|woman|girl\b/.test(t)) (patch.voice = "new"), (patch.newVoice = /rap/.test(t) ? "female-rap" : "female"), said.push("a female voice");
  else if (/\bmale|man|guy\b/.test(t)) (patch.voice = "new"), (patch.newVoice = /rap/.test(t) ? "rap" : "male"), said.push("a male voice");
  if (/\bsame voice|original (voice|singer)|keep (the|his|her) voice\b/.test(t)) (patch.voice = "same"), said.push("the original singer");
  if (/\bcloser to the original|more like the original|less different\b/.test(t)) (patch.strength = 0.75), said.push("closer to the original");
  if (/\bwilder|more different|less like the original|go crazy\b/.test(t)) (patch.strength = 0.3), said.push("further from the original");
  if (/\bmore (of )?the (beat|band|instrumental)\b|\bbeat (louder|up)\b/.test(t)) (patch.dominance = 75), (patch.beatLevel = 1.2), said.push("more of the beat");
  else if (/\bmore (of )?the (vocal|voice|singer)\b/.test(t)) (patch.dominance = 25), said.push("more of the voice");
  if (/\bshorter\b/.test(t)) (patch.seconds = 40), said.push("shorter");
  if (/\blonger|full song\b/.test(t)) (patch.seconds = 120), said.push("longer");
  if (add.length) patch.captionAdd = add.join(", ");
  if (!Object.keys(patch).length) {
    patch.captionAdd = ask.trim().slice(0, 200);
  }
  const all = [...said, ...add.filter((a) => !said.some((s) => a.includes(s.replace(/^heavier /, ""))))];
  const words = all.length ? all.join(", ") : `"${ask.trim().slice(0, 60)}"`;
  return { say: `Next take: ${words}.`, patch };
}

/** The next take's recipe. Always a fresh seed, so a rerun never repeats itself. */
export function applyChange(recipe: Recipe, patch: ChangePatch, seed = Math.floor(Math.random() * 2 ** 31)): Recipe {
  const next: Recipe = { ...recipe, seed };
  if (patch.genre) {
    const g = genreById(patch.genre);
    if (g) Object.assign(next, { genre: g.id, genreCaption: g.caption, genreBpm: g.bpm });
  }
  if (patch.tempo && next.genreBpm) next.genreBpm = Math.round(next.genreBpm * patch.tempo);
  if (patch.tempo && next.bpm) next.bpm = Math.round(next.bpm * patch.tempo);
  if (patch.caption !== undefined) next.caption = patch.caption;
  if (patch.captionAdd) next.caption = [next.caption, patch.captionAdd].filter(Boolean).join(", ").slice(0, 500);
  for (const k of ["lyrics", "voice", "newVoice", "strength", "seconds", "vocalLevel", "beatLevel", "sampleLevel", "dominance", "samplePitch", "produce"] as const) {
    if (patch[k] !== undefined) (next as unknown as Record<string, unknown>)[k] = patch[k];
  }
  // A voice swap on a mashup means re-producing it; the layered route keeps the real vocal.
  if (next.mode === "mashup" && patch.voice === "new") next.produce = true;
  return next;
}
