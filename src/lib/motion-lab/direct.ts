// ---------------------------------------------------------------------------
// The director — words in, a patch out.
//
// Jarvis never writes geometry here, and that is the whole design. It answers
// in a CLOSED VOCABULARY — ten looks, twelve worlds, eight path shapes, a
// handful of numbered dials — which the engine already knows how to build. So
// whatever the model says, the film can be made, and a model that drifts
// produces a slightly different film rather than a broken one.
//
// It also never replaces the film. Its whole answer is a `FilmPatch`, so
// "make the flashes stronger" cannot come back as a new video; it comes back
// as `{"effects":{"power":0.9}}` and eight scenes stay byte-identical.
//
// And when no brain can be reached at all — the PC is off, no key is set, the
// cloud is down — `offlinePatch` reads the same sentence with rules. It is not
// a stub: it handles every phrasing in the owner's own example list, and it is
// the reason an upload always produces a real synced animation. Checklist rule
// A, and the owner's standing rule that a PC being off is never a dead end.
//
// Pure. No fetch, no React. The route and the pane both call into this.
// ---------------------------------------------------------------------------

import { PRESETS } from "./presets";
import { PATH_KINDS, PATH_WORDS, WORLD_WORDS, type PathKind } from "./scenes";
import { filmBrief, mmss, type FilmPatch } from "./film";
import { musicBrief } from "./music";
import type { GenreId, MotionFilm, MusicAnalysis, PresetId, StructureKind, WorldId } from "./types";

const WORLDS = Object.keys(WORLD_WORDS) as WorldId[];
const PRESET_IDS = PRESETS.map((p) => p.id);
const GENRES: GenreId[] = ["hip-hop", "rnb", "edm", "classical", "rock", "ambient", "orchestral", "instrumental"];

// ---------------------------------------------------------------------------
// What the model is told
// ---------------------------------------------------------------------------

export const SYSTEM = `You are the director of Motion Lab, a 3D music-animation studio. You turn what someone says into a PATCH for an existing film.

HOW THE ENGINE WORKS, so your patch makes sense:
The film is built from the song's own measured events. Impact times come from the music and are fixed; the engine solves each parabola backwards from them, so every bounce lands exactly on its note or beat. You never place objects or write coordinates — you choose a LOOK, a WORLD per scene, a PATH SHAPE per scene, and NUMBERS. The engine builds the architecture under wherever the ball is going to be.

ANSWER WITH ONLY A JSON OBJECT. No prose, no markdown fence. Shape:
{
  "reply": "one or two sentences to the person, plain English, saying what you changed and why",
  "patch": { ... }
}

"patch" may contain any of these and nothing else. LEAVE OUT anything you are not changing — what you omit is preserved exactly.
  "concept": one sentence describing the film's visual idea
  "style": {"a": <preset>, "b": <preset>, "mix": 0-1}   two looks blended; mix 0 is all of a
  "tint": {"void":"#rrggbb","ground":"#rrggbb","hero":"#rrggbb","accent":"#rrggbb","accent2":"#rrggbb","haze":"#rrggbb"}
          only when they name colours ("gold and purple"). Any subset.
  "genre": ${GENRES.join(" | ")}      only if the measured read is clearly wrong
  "aspect": "16:9" | "9:16" | "1:1"
  "loopPerfect": true|false            end exactly where it began, so it loops
  "seed": a different whole number     a completely different arrangement of the same idea
  "dials": {
     "impactsPerBar": 0.5-5     how often the ball lands. 4 is every beat, 1.5 is considered
     "arcAspect": 1.1-3.6       arc width over height. LOW = high floaty arcs, HIGH = flat skimming
     "gravity": 8-34            low is dreamy and slow, high is punchy
     "melodyShare": 0-1         share of landings given to melody notes rather than drums
     "extraActors": 0-60        satellite balls bouncing on their own instrument
     "effectPower": 0-1         how hard flashes, shockwaves and bursts hit
     "cameraTravel": 0-1        how far the camera moves inside a shot
     "shotSec": 1.2-8           how long a shot holds. Higher = smoother, calmer
     "worldChurn": 0-1          how often the environment changes between scenes
     "heroRadius": 0.25-1.4     the ball's size
  }
  "scenes": [ {"sectionId": "<id from the film>", "world": <world>, "path": <path>, "impactsPerBar": n, "intent": "one line"} ]
           use this when they talk about PART of the song ("during the chorus", "the drop")
  "camera": {"travel": 0-1, "shotSec": 1.2-8}
  "effects": {"power": 0-1, "maxAtOnce": 3-18}
  "ambient": {"sectionId": "<id>", "bloom": 0-1.6, "fog": 0-1, "exposure": 0.4-1.8}
           lighting only — the cheapest change, nothing is rebuilt

PRESETS: ${PRESET_IDS.join(" | ")}
WORLDS: ${WORLDS.join(" | ")}
PATHS: ${PATH_KINDS.join(" | ")}

RULES
- Change the LEAST that answers what they asked. "Stronger flashes" is {"effects":{"power":0.9}} and nothing else.
- Talking about one part of the song means "scenes" with that section's id — never a whole-film change.
- "A completely different visual concept" means a new "seed", a new "style" and a new "concept".
- Never invent a section id, preset, world or path. Use the ones listed above and in the film.
- Match the music you are given. A 72 BPM R&B track must not get EDM numbers.
- "reply" says what you did in the person's own terms. Never mention JSON, patches, dials or field names.`;

/** The whole user turn: what they said, what the song is, what the film is. */
export function directorPrompt(opts: { said: string; analysis: MusicAnalysis; film: MotionFilm | null; history?: { role: string; text: string }[] }): string {
  const { said, analysis, film, history } = opts;
  const parts = [musicBrief(analysis)];
  if (film) parts.push("", filmBrief(film));
  else parts.push("", "There is no film yet. Make the first one: give a concept, a style and any dials the music needs.");
  if (history?.length) {
    parts.push("", "EARLIER IN THIS CONVERSATION:");
    for (const h of history.slice(-6)) parts.push(`  ${h.role === "owner" ? "Them" : "You"}: ${h.text.slice(0, 300)}`);
  }
  parts.push("", `THEY SAID: ${said}`);
  return parts.join("\n");
}

// ---------------------------------------------------------------------------
// Reading the answer
// ---------------------------------------------------------------------------

export interface DirectorAnswer {
  reply: string;
  patch: FilmPatch;
  /** Fields the model sent that were thrown away, so a drift is visible. */
  ignored: string[];
}

/**
 * Parse and VALIDATE a director answer.
 *
 * Every value is coerced into range and every unknown name is dropped and
 * reported. A model that invents a world is not an error the owner should see
 * — it is a field that gets ignored, with a line in `ignored` so a real drift
 * shows up in the logs rather than in the video.
 */
export function parseAnswer(text: string, film: MotionFilm | null): DirectorAnswer | null {
  const raw = extractJson(text);
  if (!raw) return null;
  const ignored: string[] = [];
  const patch: FilmPatch = {};

  const o = raw as Record<string, unknown>;
  const p = (o.patch && typeof o.patch === "object" ? o.patch : o) as Record<string, unknown>;

  if (typeof p.concept === "string" && p.concept.trim()) patch.concept = p.concept.trim().slice(0, 400);
  if (typeof p.title === "string" && p.title.trim()) patch.title = p.title.trim().slice(0, 120);
  if (typeof p.loopPerfect === "boolean") patch.loopPerfect = p.loopPerfect;
  if (typeof p.seed === "number" && Number.isFinite(p.seed)) patch.seed = Math.abs(Math.round(p.seed)) % 1_000_000 || 1;
  if (typeof p.aspect === "string" && ["16:9", "9:16", "1:1"].includes(p.aspect)) patch.aspect = p.aspect as FilmPatch["aspect"];
  if (typeof p.genre === "string") {
    if (GENRES.includes(p.genre as GenreId)) patch.genre = p.genre as GenreId;
    else ignored.push(`genre "${p.genre}"`);
  }

  if (p.style && typeof p.style === "object") {
    const s = p.style as Record<string, unknown>;
    const out: NonNullable<FilmPatch["style"]> = {};
    if (typeof s.a === "string") {
      if (PRESET_IDS.includes(s.a as PresetId)) out.a = s.a as PresetId;
      else ignored.push(`preset "${s.a}"`);
    }
    if (typeof s.b === "string") {
      if (PRESET_IDS.includes(s.b as PresetId)) out.b = s.b as PresetId;
      else ignored.push(`preset "${s.b}"`);
    }
    if (typeof s.mix === "number") out.mix = clamp(s.mix, 0, 1);
    if (Object.keys(out).length) patch.style = out;
  }

  if (p.tint && typeof p.tint === "object") {
    const t = p.tint as Record<string, unknown>;
    const out: NonNullable<FilmPatch["tint"]> = {};
    for (const k of ["void", "ground", "hero", "accent", "accent2", "haze"] as const) {
      const v = t[k];
      if (typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v.trim())) out[k] = v.trim().toLowerCase();
    }
    if (Object.keys(out).length) patch.tint = out;
  }

  if (p.dials && typeof p.dials === "object") {
    const d = p.dials as Record<string, unknown>;
    const out: NonNullable<FilmPatch["dials"]> = {};
    const num = (key: keyof NonNullable<FilmPatch["dials"]>, lo: number, hi: number) => {
      const v = d[key as string];
      if (typeof v === "number" && Number.isFinite(v)) (out as Record<string, number>)[key as string] = clamp(v, lo, hi);
    };
    num("impactsPerBar", 0.3, 5);
    num("arcAspect", 1.05, 3.8);
    num("gravity", 6, 36);
    num("melodyShare", 0, 1);
    num("extraActors", 0, 60);
    num("effectPower", 0, 1);
    num("cameraTravel", 0, 1);
    num("shotSec", 1.1, 9);
    num("worldChurn", 0, 1);
    num("heroRadius", 0.2, 1.5);
    num("energyResponse", 0, 2);
    if (Object.keys(out).length) patch.dials = out;
  }

  if (Array.isArray(p.scenes)) {
    const ids = new Set((film?.scenes ?? []).map((s) => s.id));
    const out: NonNullable<FilmPatch["scenes"]> = [];
    for (const item of p.scenes.slice(0, 24)) {
      if (!item || typeof item !== "object") continue;
      const s = item as Record<string, unknown>;
      const id = typeof s.sectionId === "string" ? s.sectionId : undefined;
      const atSec = typeof s.atSec === "number" ? s.atSec : undefined;
      if (id && ids.size && !ids.has(id)) {
        ignored.push(`scene "${id}"`);
        continue;
      }
      const d: NonNullable<FilmPatch["scenes"]>[number] = {};
      if (id) d.sectionId = id;
      if (atSec !== undefined) d.atSec = Math.max(0, atSec);
      if (typeof s.world === "string") {
        if (WORLDS.includes(s.world as WorldId)) d.world = s.world as WorldId;
        else ignored.push(`world "${s.world}"`);
      }
      if (typeof s.path === "string") {
        if (PATH_KINDS.includes(s.path as (typeof PATH_KINDS)[number])) d.path = s.path as (typeof PATH_KINDS)[number];
        else ignored.push(`path "${s.path}"`);
      }
      if (typeof s.impactsPerBar === "number") d.impactsPerBar = clamp(s.impactsPerBar, 0.3, 5);
      if (typeof s.seed === "number") d.seed = Math.abs(Math.round(s.seed)) % 1_000_000;
      if (typeof s.intent === "string" && s.intent.trim()) d.intent = s.intent.trim().slice(0, 240);
      if (Object.keys(d).length > (id ? 1 : 0) + (atSec !== undefined ? 1 : 0)) out.push(d);
    }
    if (out.length) patch.scenes = out;
  }

  if (p.camera && typeof p.camera === "object") {
    const c = p.camera as Record<string, unknown>;
    const out: NonNullable<FilmPatch["camera"]> = {};
    if (typeof c.travel === "number") out.travel = clamp(c.travel, 0, 1);
    if (typeof c.shotSec === "number") out.shotSec = clamp(c.shotSec, 1.1, 9);
    if (Object.keys(out).length) patch.camera = out;
  }

  if (p.effects && typeof p.effects === "object") {
    const c = p.effects as Record<string, unknown>;
    const out: NonNullable<FilmPatch["effects"]> = {};
    if (typeof c.power === "number") out.power = clamp(c.power, 0, 1);
    if (typeof c.maxAtOnce === "number") out.maxAtOnce = Math.round(clamp(c.maxAtOnce, 2, 20));
    if (Object.keys(out).length) patch.effects = out;
  }

  if (p.ambient && typeof p.ambient === "object") {
    const c = p.ambient as Record<string, unknown>;
    const out: NonNullable<FilmPatch["ambient"]> = {};
    if (typeof c.sectionId === "string") out.sectionId = c.sectionId;
    if (typeof c.bloom === "number") out.bloom = clamp(c.bloom, 0, 1.6);
    if (typeof c.fog === "number") out.fog = clamp(c.fog, 0, 1);
    if (typeof c.exposure === "number") out.exposure = clamp(c.exposure, 0.3, 2);
    if (Object.keys(out).length) patch.ambient = out;
  }

  const reply = typeof o.reply === "string" && o.reply.trim() ? o.reply.trim().slice(0, 900) : "";
  return { reply, patch, ignored };
}

/** The first JSON object in a reply, fence or prose notwithstanding. */
export function extractJson(text: string): unknown {
  const t = String(text ?? "").trim();
  if (!t) return null;
  const fenced = t.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const body = fenced ? fenced[1] : t;
  const start = body.indexOf("{");
  if (start < 0) return null;
  let depth = 0;
  let inStr = false;
  let esc = false;
  for (let i = start; i < body.length; i += 1) {
    const c = body[i];
    if (inStr) {
      if (esc) esc = false;
      else if (c === "\\") esc = true;
      else if (c === '"') inStr = false;
      continue;
    }
    if (c === '"') inStr = true;
    else if (c === "{") depth += 1;
    else if (c === "}") {
      depth -= 1;
      if (depth === 0) {
        try {
          return JSON.parse(body.slice(start, i + 1));
        } catch {
          return null;
        }
      }
    }
  }
  return null;
}

const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));

// ---------------------------------------------------------------------------
// The offline director
// ---------------------------------------------------------------------------

/** Colour words the owner might actually use, and what they mean. */
export const COLOURS: Record<string, string> = {
  gold: "#e8c37a", golden: "#e8c37a", amber: "#ffb347", orange: "#ff6b2c",
  purple: "#9d7bff", violet: "#8a5cff", magenta: "#ff3ea5", pink: "#ff9ec7",
  red: "#ff3b30", crimson: "#d81b45", blue: "#4aa8ff", cyan: "#47e8ff",
  teal: "#2fd9c3", green: "#3ddc97", lime: "#b6ff3d", yellow: "#ffd23f",
  white: "#f4f1ea", silver: "#cfd6e0", chrome: "#eef2f7", black: "#07080b",
  copper: "#c97a3d", bronze: "#b08040", ice: "#dff3ff", emerald: "#1fbf74",
};

/** Phrases that name a look outright. */
const LOOK_WORDS: { re: RegExp; preset: PresetId }[] = [
  { re: /\bneon|cyber|wireframe|synthwave\b/i, preset: "neon-geometry" },
  { re: /\bcosmic|space|galaxy|star|portal|celestial|universe\b/i, preset: "cosmic-journey" },
  { re: /\bsatisfying|domino|marble run|chain reaction|physics\b/i, preset: "satisfying-physics" },
  { re: /\bchrome|metal|metallic|reflective|mirror\b/i, preset: "chrome-world" },
  { re: /\bliquid|fluid|water|ripple|flow(ing)?\b/i, preset: "liquid-dreams" },
  { re: /\bglass|crystal|refract|transparent\b/i, preset: "glass-world" },
  { re: /\babstract|surreal|impossible|weird\b/i, preset: "abstract-motion" },
  { re: /\bminimal|luxury|elegant|clean|simple|restrained\b/i, preset: "minimal-luxury" },
  { re: /\bexplosi|energy|violent|aggressive|intense|destruction\b/i, preset: "explosive-energy" },
  { re: /\bnature|organic|flower|petal|garden|forest\b/i, preset: "nature-reimagined" },
];

/** Phrases that name a world. */
const WORLD_WORDS_RE: { re: RegExp; world: WorldId }[] = [
  { re: /\bcit(y|ies)|skyline|skyscraper|downtown\b/i, world: "city" },
  { re: /\bspiral|staircase|stairs|tower\b/i, world: "spiral-tower" },
  { re: /\btunnel|corridor|pipe\b/i, world: "tunnel" },
  { re: /\bcathedral|hall|temple|church|pillars\b/i, world: "cathedral" },
  { re: /\bgrid|plane|floor\b/i, world: "grid-plane" },
  { re: /\bcanyon|rock|cliff|desert\b/i, world: "canyon" },
  { re: /\borbit|ring(s)? around|planet|core\b/i, world: "orbital" },
  { re: /\bgarden|flower|plants?\b/i, world: "garden" },
  { re: /\bmachine|factory|industrial|piston\b/i, world: "machine-room" },
  { re: /\bglass sea|ocean|mirror(ed)? (floor|surface|sea)\b/i, world: "glass-sea" },
  { re: /\bfloating|island|platforms? in (space|the air)\b/i, world: "floating-islands" },
  { re: /\bvoid|empty|nothing|black stage|dark stage\b/i, world: "void-stage" },
];

/** Which part of the song they are talking about. */
const SECTION_WORDS: { re: RegExp; label: string }[] = [
  { re: /\bchorus|hook\b/i, label: "chorus" },
  // "the bass drop" is a moment in the music; "the drop" is the section.
  { re: /(?<!bass )\bdrop\b/i, label: "drop" },
  { re: /\bverse\b/i, label: "verse" },
  { re: /\bintro|beginning|start\b/i, label: "intro" },
  { re: /\boutro|end(ing)?|finale\b/i, label: "outro" },
  { re: /\bbridge\b/i, label: "bridge" },
  { re: /\bbreakdown\b/i, label: "breakdown" },
  { re: /\bbuild( ?up)?\b/i, label: "build" },
];

/** Shapes the owner can name, and the path each one means. */
const PATH_WORDS_RE: { re: RegExp; path: PathKind }[] = [
  { re: /\bspiral|helix|corkscrew|winding\b/i, path: "descending-spiral" },
  { re: /\bstair(case|s|way)?|steps?\b/i, path: "staircase" },
  { re: /\bclimb|ascend|rising|upward|up the\b/i, path: "ascent" },
  { re: /\bzig ?zag|side to side|back and forth\b/i, path: "zigzag" },
  { re: /\b(tunnel|rings?|hoops?|portals?)\b/i, path: "ring-tunnel" },
  { re: /\bscatter(ed)?|platforms?|stepping stones?\b/i, path: "scatter" },
  { re: /\borbit|circl(e|ing)|around\b/i, path: "orbit" },
  { re: /\bcascade|waterfall|fall(ing)? in\b/i, path: "cascade" },
];

/**
 * Read a sentence with rules, when no brain could be reached.
 *
 * Covers every phrasing in the owner's own example list, plus the obvious
 * neighbours. It returns the same `DirectorAnswer` shape as the model, so the
 * rest of the app cannot tell which one answered — except that the reply says
 * so, because hiding it would be dishonest.
 */
export function offlinePatch(said: string, film: MotionFilm | null, analysis: MusicAnalysis): DirectorAnswer {
  const s = said.toLowerCase();
  const patch: FilmPatch = {};
  const did: string[] = [];
  const more = /\b(more|harder|stronger|bigger|faster|louder|higher|increase|add|extra|wilder|crazier)\b/.test(s);
  const less = /\b(less|softer|smaller|slower|calmer|gentler|reduce|fewer|quieter|subtler|smoother)\b/.test(s);
  const dir = less && !more ? -1 : 1;

  const now = film ? dialsNow(film) : null;
  /** Nudges a dial and says whether it actually moved. */
  const nudge = (key: keyof NonNullable<FilmPatch["dials"]>, base: number, step: number, lo: number, hi: number) => {
    const from = (now?.[key] as number | undefined) ?? base;
    const to = clamp(from + step * dir, lo, hi);
    patch.dials = { ...(patch.dials ?? {}), [key]: to };
    return Math.abs(to - from) > 1e-6;
  };

  // --- which scenes ---------------------------------------------------------
  const target = SECTION_WORDS.find((w) => w.re.test(s));
  const scenes = target && film ? film.scenes.filter((x) => x.label === target.label) : [];

  // --- the named asks -------------------------------------------------------
  if (/\bbounce|bouncy|jump/.test(s)) {
    // "Bounce harder" means higher arcs, which is a LOWER aspect ratio.
    const moved = nudge("arcAspect", 2.2, -0.55, 1.1, 3.6);
    nudge("effectPower", 0.7, 0.15, 0, 1);
    if (!moved) did.push(dir > 0 ? "the arcs are already as high as they go" : "the arcs are already as flat as they go");
    else did.push(dir > 0 ? "made the bounces bigger and the impacts heavier" : "settled the bounces down");
  }
  if (/\b(objects?|balls?|spheres?|things)\b/.test(s) && (more || less)) {
    const moved = nudge("extraActors", 12, 10, 0, 60);
    if (!moved) did.push(dir > 0 ? "there are already as many balls as this will carry" : "there are no extra balls left to remove");
    else did.push(dir > 0 ? "added more balls on their own instruments" : "thinned out the extra balls");
  }
  if (/\b(flash|light|lighting|glow|bloom|bright)\b/.test(s)) {
    if (/\bflash|burst|impact/.test(s)) {
      const from = (now?.effectPower as number) ?? 0.7;
      const to = clamp(from + 0.22 * dir, 0, 1);
      patch.effects = { power: to };
      if (Math.abs(to - from) < 1e-6) did.push(dir > 0 ? "left the flashes where they were — they are already at full" : "left the flashes where they were — they are already off");
      else did.push(dir > 0 ? "made the light flashes stronger" : "softened the flashes");
    } else {
      patch.ambient = { bloom: clamp((film?.scenes[0]?.ambient.bloom ?? 0.7) + 0.3 * dir, 0, 1.6), ...(scenes[0] ? { sectionId: scenes[0].id } : {}) };
      did.push(dir > 0 ? "lifted the glow" : "pulled the glow back");
    }
  }
  if (/\bcamera|cinematic|shot|angle/.test(s)) {
    const cinematic = /\bcinematic|dramatic|film|movie|epic\b/.test(s);
    const smoother = /\bsmooth|calm|steady|less (shaky|busy)|slow/.test(s);
    patch.camera = {
      travel: clamp(((now?.cameraTravel as number) ?? 0.6) + (smoother ? -0.2 : cinematic ? 0.25 : 0.2 * dir), 0, 1),
      shotSec: clamp(((now?.shotSec as number) ?? 3.6) + (smoother || cinematic ? 1.3 : -0.8 * dir), 1.2, 9),
    };
    did.push(smoother ? "steadied the camera and let each shot hold longer" : cinematic ? "made the camera more cinematic — longer, bigger moves" : "changed how much the camera travels");
  }
  if (/\btransition|smoother|flow\b/.test(s) && !patch.camera) {
    patch.camera = { shotSec: clamp(((now?.shotSec as number) ?? 3.6) + 1.4, 1.2, 9), travel: clamp(((now?.cameraTravel as number) ?? 0.6) - 0.12, 0, 1) };
    did.push("smoothed the transitions — longer shots, gentler moves");
  }
  if (/\bsatisfying|hypnotic|smooth(er)? animation|pleasing\b/.test(s)) {
    patch.style = { a: "satisfying-physics", b: film?.style.a ?? "chrome-world", mix: 0.3 };
    patch.dials = { ...(patch.dials ?? {}), arcAspect: 2.0, impactsPerBar: clamp(((now?.impactsPerBar as number) ?? 2.4) * 0.85, 0.5, 5) };
    did.push("leaned it towards the satisfying-physics look with cleaner, more regular landings");
  }
  if (/\bslow(er|ly)?|dreamy|floaty|weightless|moon\b/.test(s)) {
    patch.dials = { ...(patch.dials ?? {}), gravity: clamp(((now?.gravity as number) ?? 22) * 0.6, 6, 36), arcAspect: 1.4 };
    did.push("dropped the gravity so everything floats");
  }
  if (/\bfaster|punchy|snappy|tighter|aggressive\b/.test(s)) {
    patch.dials = { ...(patch.dials ?? {}), gravity: clamp(((now?.gravity as number) ?? 22) * 1.35, 6, 36), arcAspect: 3 };
    did.push("raised the gravity for flatter, punchier arcs");
  }
  if (/\bmelody|note|piano|chime|tune\b/.test(s)) {
    nudge("melodyShare", 0.45, 0.25, 0, 1);
    did.push(dir > 0 ? "put more of the landings on the melody notes" : "gave the drums more of the landings");
  }
  if (/\bloop|seamless\b/.test(s)) {
    patch.loopPerfect = !/\bno|off|stop|don'?t\b/.test(s);
    did.push(patch.loopPerfect ? "made it end exactly where it began so it loops" : "turned the loop ending off");
  }
  if (/\bvertical|9:16|tiktok|reel|shorts?|phone\b/.test(s)) {
    patch.aspect = "9:16";
    did.push("switched it to vertical");
  } else if (/\bsquare|1:1\b/.test(s)) {
    patch.aspect = "1:1";
    did.push("switched it to square");
  } else if (/\bwide|16:9|landscape|youtube\b/.test(s)) {
    patch.aspect = "16:9";
    did.push("switched it back to widescreen");
  }
  if (/\b(completely |totally )?different|another|new (idea|concept|look)|something else|reroll|surprise/.test(s)) {
    const next = PRESET_IDS.filter((p) => p !== film?.style.a);
    const seed = ((film?.seed ?? 1) * 7919 + 13) % 999983 || 7;
    patch.seed = seed;
    patch.style = { a: next[seed % next.length], b: next[(seed + 3) % next.length], mix: 0.35 };
    patch.concept = `A different direction: ${PRESETS.find((p) => p.id === patch.style!.a)?.blurb ?? ""}`;
    did.push("rerolled it into a different look and arrangement");
  }
  if (/\bchange col|colou?r/.test(s) || Object.keys(COLOURS).some((c) => new RegExp(`\\b${c}\\b`).test(s))) {
    const found = Object.keys(COLOURS).filter((c) => new RegExp(`\\b${c}\\b`).test(s));
    if (found.length) {
      const tint: NonNullable<FilmPatch["tint"]> = {};
      if (found[0]) tint.accent = COLOURS[found[0]];
      if (found[1]) tint.accent2 = COLOURS[found[1]];
      if (/\bdark\b/.test(s)) tint.void = "#05060b";
      if (/\bbright|light background|white\b/.test(s) && found.includes("white")) tint.void = "#141518";
      patch.tint = tint;
      did.push(`used ${found.slice(0, 2).join(" and ")}`);
    }
  }

  // --- a look or a world they named ----------------------------------------
  const look = LOOK_WORDS.find((w) => w.re.test(s));
  if (look && !patch.style) {
    patch.style = { a: look.preset, b: film?.style.a && film.style.a !== look.preset ? film.style.a : PRESET_IDS[(PRESET_IDS.indexOf(look.preset) + 4) % PRESET_IDS.length], mix: 0.25 };
    did.push(`switched the look to ${PRESETS.find((p) => p.id === look.preset)?.name}`);
  }
  const world = WORLD_WORDS_RE.find((w) => w.re.test(s));
  if (world) {
    const list = scenes.length ? scenes : film?.scenes ?? [];
    if (list.length) {
      patch.scenes = list.map((x) => ({ sectionId: x.id, world: world.world }));
      did.push(`moved ${scenes.length ? `the ${target?.label}` : "the whole film"} into ${WORLD_WORDS[world.world]}`);
    }
  }

  // --- a shape they named ---------------------------------------------------
  const shape = PATH_WORDS_RE.find((w) => w.re.test(s));
  if (shape && film) {
    // A shape named alongside a place is a statement about the whole film
    // ("a ball down a staircase in a city"), not about one section.
    const list = scenes.length && !world ? scenes : film.scenes;
    const by = new Map((patch.scenes ?? []).map((d) => [d.sectionId, d]));
    patch.scenes = list.map((x) => ({ ...(by.get(x.id) ?? { sectionId: x.id }), sectionId: x.id, path: shape.path }));
    did.push(`put it ${PATH_WORDS[shape.path]}`);
  }

  // --- "the environment explodes on the bass drop" --------------------------
  if (/\bexplod|explosion|blow (it |them )?up|shatter|destroy|obliterate|burst apart\b/.test(s)) {
    patch.effects = { power: clamp(((now?.effectPower as number) ?? 0.7) + 0.3, 0, 1) };
    patch.dials = { ...(patch.dials ?? {}), extraActors: clamp(((now?.extraActors as number) ?? 12) + 10, 0, 60) };
    did.push("turned the heavy hits into real blasts — a much bigger shockwave and more loose objects to throw around");
  }

  // --- "more interesting things during the chorus" --------------------------
  if (scenes.length && (more || less) && !patch.scenes) {
    patch.scenes = scenes.map((x) => ({
      sectionId: x.id,
      impactsPerBar: clamp(((now?.impactsPerBar as number) ?? 2.4) + 1.1 * dir, 0.4, 5),
    }));
    did.push(`${dir > 0 ? "gave the" : "calmed the"} ${target?.label} ${dir > 0 ? "more going on" : "down"}`);
  }

  // --- nothing matched -------------------------------------------------------
  if (!did.length) {
    if (!film) {
      // First film, no model: build something that fits the music, which is
      // better than asking them to rephrase.
      patch.concept = said.trim().slice(0, 300) || `A film built from the measured shape of ${analysis.name}.`;
      did.push("built a first film from the song's own measured structure");
    } else {
      return {
        reply:
          `I couldn't reach a brain just now, so I read that myself and didn't find a change I was sure about. Try naming one of these: a look (${PRESET_IDS.slice(0, 4).join(", ")}…), a place (a city, a cathedral, a tunnel), ` +
          `bigger or smaller bounces, more or fewer balls, stronger or softer flashes, a more cinematic camera, slower or faster, or "a completely different concept".`,
        patch: {},
        ignored: [],
      };
    }
  }

  const where = scenes.length ? ` (${target?.label} at ${scenes.map((x) => mmss(x.startSec)).join(", ")})` : "";
  return {
    reply: `No brain was reachable, so I worked this out here: ${joinWords(did)}${where}.`,
    patch,
    ignored: [],
  };
}

/** The dials a film is currently built with, recovered from its own numbers. */
function dialsNow(film: MotionFilm): Record<string, number> {
  const hero = film.scenes.flatMap((s) => s.flights.filter((f) => f.actorId.endsWith("-hero")).flatMap((f) => f.arcs.filter((x) => x.hit)));
  const bars = Math.max(1, film.scenes.reduce((n, s) => n + Math.max(1, Math.round((s.endSec - s.startSec) / 2)), 0));
  const shots = film.camera.length ? film.camera.reduce((n, c) => n + (c.endSec - c.atSec), 0) / film.camera.length : 3.6;
  const travel = film.camera.length ? film.camera.reduce((n, c) => n + Math.abs(c.dist[1] - c.dist[0]) / Math.max(1, c.dist[0]), 0) / film.camera.length : 0.6;
  // Measured off the geometry — only a fallback, for a film saved before the
  // dials were written onto the document.
  const measured: Record<string, number> = {
    impactsPerBar: hero.length / bars,
    gravity: film.gravity,
    arcAspect: 2.2,
    extraActors: Math.round(film.scenes.reduce((n, s) => Math.max(n, s.actors.length - 1), 0)),
    effectPower: film.effects.length ? film.effects.reduce((n, c) => n + c.power, 0) / film.effects.length : 0.7,
    cameraTravel: clamp(travel, 0, 1),
    shotSec: shots,
    melodyShare: hero.length ? hero.filter((x) => x.hit?.kind === "note").length / hero.length : 0.4,
    heroRadius: film.scenes[0]?.actors[0]?.radius ?? 0.55,
    worldChurn: 0.5,
  };
  // What it was actually built with wins: a cue's power is the dial times the
  // hit's own strength, so measuring the cues back reads low and "stronger"
  // would nudge downwards from a number the film never used.
  return { ...measured, ...(film.dials as unknown as Record<string, number>) };
}

function joinWords(xs: string[]): string {
  if (xs.length <= 1) return xs[0] ?? "";
  return `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`;
}

/** The chips a fresh Motion Lab chat offers. The owner's own example prompts. */
export const STARTERS: string[] = [
  "A golden ball bouncing down an impossible spiral staircase, bright flash on every step, dark with gold and purple lighting",
  "Make the whole environment look like a futuristic city",
  "50 balls bouncing to different instruments",
  "Make the environment explode during the bass drop",
  "Make this feel like a high-budget cinematic music video",
  "A glowing spiral that forms around the ball as it falls",
];

/** The vocabulary, for the panel's own pickers. */
export const VOCAB = { presets: PRESET_IDS, worlds: WORLDS, paths: PATH_KINDS, genres: GENRES };

export type { StructureKind };
