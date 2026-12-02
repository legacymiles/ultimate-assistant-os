// ---------------------------------------------------------------------------
// Lyric intelligence — interpret, don't illustrate.
//
// The words are one creative input, not a shot list. This file defines what an
// interpretation IS (theme, tone, story, motifs, key moments and how each is
// treated) and provides two ways to get one:
//
//   - `interpretPrompt` / `cleanInterpretation`: the language-model reading,
//     done by /api/seedance/interpret. The model is told the rule — a song about
//     money is usually about ambition, pressure, power or regret, and it should
//     say which — and asked to choose, for each key moment, whether the picture
//     shows it literally, amplifies the feeling, contrasts with it, or simply
//     carries on under it.
//   - `offlineInterpretation`: what can be known with no model — the hook (lines
//     that repeat), recurring content words as candidate motifs. It says plainly
//     that it has not understood the song.
//
// `literalOverlap` is the QC side: it finds shot descriptions that just repeat
// the nouns of the line they sit under.
// ---------------------------------------------------------------------------

import type { Line } from "../audio/timeline";
import { hookLines } from "../audio/music-map";

export type MomentTreatment = "literal" | "amplify" | "contrast" | "carry";

export interface KeyMoment {
  atSec: number;
  line: string;
  treatment: MomentTreatment;
  /** The image or idea — a metaphor, a behaviour, a setting — never a restated noun. */
  idea: string;
}

/**
 * What a stretch of lyrics asks of the picture. Most of a song is NOT a
 * literal-scene opportunity, and `none` is a real answer: the words play under
 * whatever the film is already doing.
 */
export type PassageCategory = "literal" | "emotional" | "metaphorical" | "narrative" | "performance" | "none";

export const PASSAGE_CATEGORIES: { id: PassageCategory; name: string; note: string }[] = [
  { id: "literal", name: "Literal visual", note: "Only the rare line that genuinely deserves its own scene." },
  { id: "emotional", name: "Emotional meaning", note: "Show the feeling, not the sentence." },
  { id: "metaphorical", name: "Metaphor", note: "The image the words stand for." },
  { id: "narrative", name: "Narrative", note: "Moves the story forward." },
  { id: "performance", name: "Performance", note: "A line to sing to camera." },
  { id: "none", name: "No visual action", note: "Let it play over the scene already running." },
];

/**
 * Consecutive lines that belong together. One passage is one continuous scene
 * unless `newScene` says the picture should change inside the song's flow.
 */
export interface LyricPassage {
  startSec: number;
  endSec: number;
  lines: string[];
  category: PassageCategory;
  /** The idea for the picture — a feeling, image or beat, never the line's nouns. */
  idea: string;
  /** False = the visuals carry on from the passage before (one continuous scene). */
  newScene: boolean;
}

export interface LyricInterpretation {
  /** False when no model read the words. */
  understood: boolean;
  theme: string;
  tone: string;
  narrative: string;
  motifs: string[];
  metaphors: string[];
  keyMoments: KeyMoment[];
  /** Where the attitude turns: "defiant → vulnerable at 2:10". */
  shifts: { atSec: number; from: string; to: string }[];
  /** Words in this song that should NOT be shown literally (money, gun, car…). */
  avoidLiteral: string[];
  /** The lyrics grouped into passages, each with a category and a scene decision. */
  passages: LyricPassage[];
}

const STOP = new Set(
  "a an the and or but if then so to of in on at by for with from up down out over under is are was were be been am i im i'm you your yours me my mine we our us he she it its they them their this that these those what when where who why how all any some no not do does did done have has had just like got get gonna wanna yeah oh ooh uh la na hey baby cause cuz 'cause can can't cant won't wont don't dont ain't aint will would should could let lets let's know see go going come make made one two back now never ever always still too very really".split(
    " ",
  ),
);

export function contentWords(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z' ]+/g, " ")
    .split(/\s+/)
    .map((w) => w.replace(/^'+|'+$/g, ""))
    .filter((w) => w.length > 2 && !STOP.has(w));
}

/** No model: the hook, and the content words that keep coming back. */
export function offlineInterpretation(lines: Line[] | null): LyricInterpretation {
  const hooks = hookLines(lines);
  const counts = new Map<string, number>();
  for (const l of lines ?? []) for (const w of new Set(contentWords(l.text))) counts.set(w, (counts.get(w) ?? 0) + 1);
  const motifs = [...counts].filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([w]) => w);
  const seen = new Set<string>();
  const keyMoments: KeyMoment[] = [];
  for (const l of lines ?? []) {
    const k = l.text.toLowerCase().replace(/[^a-z0-9' ]+/g, " ").replace(/\s+/g, " ").trim();
    if (!hooks.has(k) || seen.has(k)) continue;
    seen.add(k);
    keyMoments.push({ atSec: l.startSec, line: l.text, treatment: "amplify", idea: "the hook — give it the strongest image of its section" });
  }
  return {
    understood: false,
    theme: "",
    tone: "",
    narrative: "",
    motifs,
    metaphors: [],
    keyMoments: keyMoments.slice(0, 6),
    shifts: [],
    avoidLiteral: [],
    passages: offlinePassages(lines),
  };
}

/** How long a gap in the singing ends a passage, in seconds. */
const PASSAGE_GAP = 3;
/** The longest a passage runs before it is split, so a verse is not one scene. */
const PASSAGE_MAX = 20;

/**
 * Group lines into passages without a model: lines close together are one
 * passage, a rest of a few seconds starts the next. Categories from what can be
 * read mechanically — the hook is performance, the first sung passage sets up
 * the story, everything else is emotional until a model reads it properly. Never
 * "literal": choosing which lines deserve a scene needs understanding.
 */
export function offlinePassages(lines: Line[] | null): LyricPassage[] {
  const sorted = [...(lines ?? [])].sort((a, b) => a.startSec - b.startSec);
  const hooks = hookLines(lines);
  const norm = (t: string) => t.toLowerCase().replace(/[^a-z0-9' ]+/g, " ").replace(/\s+/g, " ").trim();
  const groups: Line[][] = [];
  for (const l of sorted) {
    const g = groups[groups.length - 1];
    const last = g?.[g.length - 1];
    if (g && last && l.startSec - last.endSec < PASSAGE_GAP && l.endSec - g[0].startSec <= PASSAGE_MAX) g.push(l);
    else groups.push([l]);
  }
  let told = false;
  return groups.map((g, i) => {
    const hook = g.some((l) => hooks.has(norm(l.text)));
    const category: PassageCategory = hook ? "performance" : !told ? "narrative" : "emotional";
    if (!hook) told = true;
    const prev = groups[i - 1];
    return {
      startSec: g[0].startSec,
      endSec: g[g.length - 1].endSec,
      lines: g.map((l) => l.text),
      category,
      idea: hook ? "the hook — the artist owns it on camera" : category === "narrative" ? "set up who and where" : "carry the feeling of these lines",
      // A new scene after a real rest; otherwise the picture carries on.
      newScene: !prev || g[0].startSec - prev[prev.length - 1].endSec > 6,
    };
  });
}

/** What the interpreting model is asked. */
export function interpretPrompt(lines: Line[], opts: { title?: string; vision?: string; approach?: string } = {}): string {
  const sheet = lines.map((l) => `[${l.startSec.toFixed(1)}] ${l.text}`).join("\n");
  return [
    "You are a music-video director reading a lyric sheet to decide what the film is ABOUT.",
    "Interpret; do not illustrate. A song that mentions money is usually about ambition, pressure, power, luxury,",
    "conflict, regret or a relationship — say which, and find images for THAT. Never propose a shot that simply",
    "shows the nouns of the line.",
    opts.approach ? `This director's approach to lyrics: ${opts.approach}` : "",
    opts.vision ? `The artist's own vision for the video: ${opts.vision}` : "",
    "",
    "Return ONLY JSON:",
    '{"theme": "...", "tone": "...", "narrative": "2-3 sentences: who, where, what changes",',
    ' "motifs": ["recurring visual ideas, 2-5"], "metaphors": ["metaphors in the words and what they mean"],',
    ' "key_moments": [{"at_sec": 12.3, "line": "...", "treatment": "literal|amplify|contrast|carry", "idea": "the image or behaviour"}],',
    ' "shifts": [{"at_sec": 95.0, "from": "defiant", "to": "vulnerable"}],',
    ' "avoid_literal": ["words that must not be shown literally"],',
    ' "passages": [{"start_sec": 9.6, "end_sec": 21.0, "category": "emotional", "idea": "...", "new_scene": true}]}',
    "",
    "Choose 4-8 key moments. Use 'literal' for at most a quarter of them. 'contrast' means the picture deliberately",
    "goes against the words. 'carry' means the line plays under whatever scene is already running.",
    "",
    "Also return \"passages\": group CONSECUTIVE lines that belong together (a thought, a couplet, a hook) — usually",
    "2-6 lines each, covering every line in order. For each: {\"start_sec\", \"end_sec\", \"category\", \"idea\",",
    "\"new_scene\"}. category is one of literal | emotional | metaphorical | narrative | performance | none:",
    "  literal = this line genuinely deserves its own literal scene (rare — at most 1 in 6 passages);",
    "  emotional = show the feeling; metaphorical = show the image the words stand for; narrative = moves the story;",
    "  performance = a line to sing to camera; none = no visual action, let it play over what is already running.",
    "new_scene false means the picture carries on from the passage before — several passages can and should share",
    "one continuous scene. Sometimes ignore the literal meaning completely and serve the mood.",
    "",
    `Lyrics${opts.title ? ` of "${opts.title}"` : ""} (seconds in brackets):`,
    sheet,
  ]
    .filter((l) => l !== "")
    .join("\n");
}

const s = (v: unknown, max = 400) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const list = (v: unknown, n: number, max = 120) => (Array.isArray(v) ? v.map((x) => s(x, max)).filter(Boolean).slice(0, n) : []);
const TREATMENTS: MomentTreatment[] = ["literal", "amplify", "contrast", "carry"];

/** The model's JSON, made safe. Falls back to the offline reading on garbage. */
export function cleanInterpretation(raw: unknown, lines: Line[] | null): LyricInterpretation {
  const o = (raw ?? {}) as Record<string, unknown>;
  const theme = s(o.theme, 200);
  if (!theme) return offlineInterpretation(lines);
  const moments = (Array.isArray(o.key_moments) ? o.key_moments : []).slice(0, 10).flatMap((m): KeyMoment[] => {
    const r = (m ?? {}) as Record<string, unknown>;
    const at = Number(r.at_sec);
    const treatment = TREATMENTS.includes(r.treatment as MomentTreatment) ? (r.treatment as MomentTreatment) : "amplify";
    const idea = s(r.idea, 300);
    return Number.isFinite(at) && idea ? [{ atSec: Math.max(0, at), line: s(r.line, 200), treatment, idea }] : [];
  });
  return {
    understood: true,
    theme,
    tone: s(o.tone, 200),
    narrative: s(o.narrative, 800),
    motifs: list(o.motifs, 6),
    metaphors: list(o.metaphors, 6, 200),
    keyMoments: moments.sort((a, b) => a.atSec - b.atSec),
    shifts: (Array.isArray(o.shifts) ? o.shifts : []).slice(0, 6).flatMap((x) => {
      const r = (x ?? {}) as Record<string, unknown>;
      const at = Number(r.at_sec);
      return Number.isFinite(at) ? [{ atSec: at, from: s(r.from, 60), to: s(r.to, 60) }] : [];
    }),
    avoidLiteral: list(o.avoid_literal, 12, 40).map((w) => w.toLowerCase()),
    passages: cleanPassages(o.passages, lines),
  };
}

const CATS: PassageCategory[] = ["literal", "emotional", "metaphorical", "narrative", "performance", "none"];

/**
 * The model's passages, made safe: sorted, non-overlapping, lines attached
 * from the real transcript, and "literal" capped at one in five — a model that
 * calls everything literal is illustrating again.
 */
export function cleanPassages(raw: unknown, lines: Line[] | null): LyricPassage[] {
  if (!Array.isArray(raw) || !raw.length) return offlinePassages(lines);
  const out: LyricPassage[] = [];
  for (const x of raw.slice(0, 60)) {
    const r = (x ?? {}) as Record<string, unknown>;
    const a = Number(r.start_sec);
    const b = Number(r.end_sec);
    if (!Number.isFinite(a) || !Number.isFinite(b) || b <= a) continue;
    const category = CATS.includes(r.category as PassageCategory) ? (r.category as PassageCategory) : "emotional";
    out.push({
      startSec: Math.max(0, a),
      endSec: b,
      lines: (lines ?? []).filter((l) => l.startSec >= a - 0.3 && l.startSec < b).map((l) => l.text),
      category,
      idea: s(r.idea, 300),
      newScene: r.new_scene !== false,
    });
  }
  out.sort((p, q) => p.startSec - q.startSec);
  for (let i = 1; i < out.length; i++) if (out[i].startSec < out[i - 1].endSec) out[i].startSec = out[i - 1].endSec;
  const kept = out.filter((p) => p.endSec > p.startSec);
  if (!kept.length) return offlinePassages(lines);
  const cap = Math.max(1, Math.floor(kept.length / 5));
  let literal = 0;
  for (const p of kept) if (p.category === "literal" && ++literal > cap) p.category = "emotional";
  if (!kept[0].newScene) kept[0].newScene = true;
  return kept;
}

/**
 * How much a shot description just restates its lyric: the share of the line's
 * content words that reappear in the action. 0 = interpreted, 1 = illustrated.
 */
export function literalOverlap(line: string, action: string): number {
  const lw = new Set(contentWords(line));
  if (lw.size < 2) return 0;
  const aw = new Set(contentWords(action));
  let hit = 0;
  for (const w of lw) if (aw.has(w) || aw.has(w.replace(/s$/, "")) || aw.has(`${w}s`)) hit++;
  return hit / lw.size;
}
