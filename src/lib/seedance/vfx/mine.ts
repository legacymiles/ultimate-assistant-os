// ---------------------------------------------------------------------------
// My styles: VFX editing styles that belong to the person, not to the studio.
//
// Two ways one is born:
//   from a video   the PC keeps the original file untouched, a reader says what
//                  is REALLY in its frames, and the record names only techniques
//                  that were seen. What people assume is there and is not goes in
//                  `notSeen`, so nobody is sold an effect the reference never had.
//   from words     the techniques the sentence names become the recipe.
//
// A record is data (JSON). `styleOfRecord` turns it into the same preset shape
// the built-in styles have, with a full executable recipe, so the planner, the
// cards and the written specification treat both alike. Records live on the PC
// (<my styles>/<id>/style.json beside original.mp4) and in the synced preset
// state; never in the built-in collection.
//
// Pure.
// ---------------------------------------------------------------------------

import type { DirectorPreset, DropMove } from "../presets/types";
import { step, type RecipeStep, type VfxRecipe } from "./recipe";
import { styleFromRow, type Strength, type StyleRow } from "./styles";
import { canRender, techniqueById, type VfxTechnique } from "./techniques";

export interface MyStyleRecord {
  id: string;
  name: string;
  tagline: string;
  /** Exactly what the viewer sees. */
  description: string;
  /** Technique ids, the most typical first. Joins go here too. */
  techniques: string[];
  genres: string[];
  moods: string[];
  palette: string[];
  /** Measured from the video: cuts a second, middle shot length. Absent for a style made from words. */
  pace?: { cutsPerSec: number; shotSec: number };
  strength: Strength;
  bestFootage: string;
  editing: string;
  /** Lens, stock and stage finishing that suits it (taxonomy grade ids with strength). */
  grade?: [string, number][];
  /** Only for a style made from a video. */
  reference?: { file: string; title: string; seen: string[]; notSeen: string[] };
  /** Overrides for steps whose parameters the reference fixes (a gold serif title, a REC frame). */
  params?: Record<string, Record<string, string | number | boolean>>;
  words?: string;
  createdAt: string;
  previewKind?: "rendered" | "concept";
}

const clamp = (n: number, a: number, b: number) => Math.min(b, Math.max(a, n));
const slug = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 48) || "my-style";

/** A new id that cannot collide with a built-in or another of theirs. */
export function newStyleId(name: string, taken: Iterable<string>): string {
  const has = new Set(taken);
  const base = `my-${slug(name)}`;
  if (!has.has(base)) return base;
  for (let i = 2; ; i++) if (!has.has(`${base}-${i}`)) return `${base}-${i}`;
}

const STRENGTH: Record<Strength, [number, number]> = { subtle: [0.3, 0.5], medium: [0.45, 0.75], heavy: [0.6, 0.95], extreme: [0.75, 1] };

/** When a technique belongs in a song, from what it is. */
function whenFor(t: VfxTechnique): RecipeStep["when"] {
  if (t.span === "hit") return ["drop", "hit"];
  if (t.family === "graphics" || t.family === "3d") return ["section", "drop"];
  return t.force > 0.6 ? ["high"] : t.force < 0.35 ? ["any"] : ["high", "section"];
}

/** An executable recipe from a list of techniques and how strong the style is. */
export function recipeOf(r: Pick<MyStyleRecord, "techniques" | "strength" | "description" | "bestFootage" | "editing" | "pace" | "params">): VfxRecipe {
  const ts = [...new Set(r.techniques)].map(techniqueById).filter((t): t is VfxTechnique => !!t && canRender(t));
  const joins = ts.filter((t) => t.joins?.length);
  const laid = ts.filter((t) => t.effects.length && !t.joins?.length);
  const n = laid.length;
  const steps = laid.map((t, i): RecipeStep => {
    if (t.whole) return step(t.id, "finish", ["any"], 1, [1, 1], "any");
    const finish = t.layer === "film";
    const need = t.needs.includes("performer") ? "performer" : t.needs.includes("open-wall") ? "wide" : "any";
    return step(t.id, finish ? "finish" : i < 3 ? "signature" : "support", finish ? ["any"] : whenFor(t), finish ? 0.7 : clamp((i < 3 ? 0.55 : 0.35) * (4 / Math.max(4, n)) + 0.08, 0.15, 0.6), finish ? [0.3, 0.5] : STRENGTH[r.strength], need, r.params?.[t.id]);
  });
  const names = laid.slice(0, 3).map((t) => t.name.toLowerCase());
  return {
    objective: r.description, steps, joins: joins.map((t) => t.id),
    joinShare: joins.length ? (r.strength === "subtle" ? 0.15 : 0.25) : 0,
    maxPerShot: r.strength === "extreme" ? 3 : r.strength === "subtle" ? 1 : 2,
    clean: r.strength === "extreme" ? 0.22 : r.strength === "heavy" ? 0.3 : 0.4,
    footage: r.bestFootage,
    shotLogic: names.length ? `${names.join(", ")} go on the shots that can carry them; the rest stay clean.` : "The cut carries it.",
    subject: ts.some((t) => t.needs.includes("performer")) ? "The performer is outlined frame by frame so effects pass behind and in front of them." : "The performer is left alone.",
    environment: "Lit from the shot's own light and moved with its own camera.",
    motion: r.pace ? `Cut at about ${r.pace.cutsPerSec.toFixed(1)} cuts a second in the busiest stretch, shots around ${r.pace.shotSec.toFixed(1)} s.` : r.editing,
    audio: "The biggest effects wait for the biggest hits.", broll: r.bestFootage,
  };
}

export function styleOfRecord(r: MyStyleRecord): DirectorPreset {
  const fast = r.pace ? r.pace.shotSec < 0.8 : r.strength === "extreme";
  const slow = r.pace ? r.pace.shotSec > 2 : r.strength === "subtle";
  const drop: DropMove[] = fast ? ["rapid-montage", "slowmo-snap"] : slow ? ["scene-transform", "hard-hold"] : ["slowmo-snap", "hard-hold"];
  const energy: StyleRow["energy"] = fast ? 5 : slow ? 1 : r.strength === "heavy" || r.strength === "extreme" ? 4 : 3;
  const preset = styleFromRow({
    id: r.id, name: r.name, group: "mine", tagline: r.tagline, sees: r.description, genres: r.genres.length ? r.genres : ["any"], moods: r.moods, energy, strength: r.strength,
    editing: r.editing, footage: r.bestFootage, concept: r.tagline, palette: r.palette.length ? r.palette : ["#111318", "#e8a33d", "#f4efe6"],
    light: "the footage's own", camera: slow ? "slow and steady" : "handheld and moving", set: "wherever it was filmed",
    grade: r.grade ?? [["cinematic-contrast", 0.45]], accents: slow ? ["slow-push"] : ["punch-in"], post: slow ? ["slow-push"] : ["punch-in", "handheld-drift"],
    cuts: slow ? [0.4, "dissolve"] : [0.2, "whip-pan", "zoom-in"], drop, recipe: recipeOf(r), use: "Let clean shots pass between effects", avoid: "The same effect twice in a row",
  });
  return { ...preset, createdAt: r.createdAt, vfxStyle: { ...preset.vfxStyle!, ...(r.reference ? { reference: r.reference } : {}), previewKind: r.previewKind ?? "concept" } };
}

/** Is this one theirs? */
export const isMine = (p: DirectorPreset): boolean => p.vfxStyle?.group === "mine";

/**
 * What a reader (a vision model, or nobody) says about an upload, made safe:
 * only techniques this studio knows, only ones it says it SAW, and never an
 * empty identity.
 */
export function recordFromReading(raw: unknown, base: { id: string; file?: string; pace?: MyStyleRecord["pace"]; words?: string; at: string }): MyStyleRecord | null {
  const r = (raw ?? {}) as Record<string, unknown>;
  const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
  const list = (v: unknown, max = 8, len = 160) => (Array.isArray(v) ? v.map((x) => text(x, len)).filter(Boolean).slice(0, max) : []);
  const techniques = list(r.techniques, 12, 60).filter((id) => techniqueById(id));
  const name = text(r.name, 60);
  const description = text(r.description, 320);
  if (!name || !description || !techniques.length) return null;
  const strength = (["subtle", "medium", "heavy", "extreme"] as const).find((x) => x === r.strength) ?? "medium";
  return {
    id: base.id, name, tagline: text(r.tagline, 80) || description.split(/[.,]/)[0].slice(0, 80), description, techniques, genres: list(r.genres, 5, 30).map((g) => g.toLowerCase()), moods: list(r.moods, 5, 24).map((g) => g.toLowerCase()),
    palette: list(r.palette, 5, 7).filter((c) => /^#[0-9a-f]{6}$/i.test(c)), strength,
    bestFootage: text(r.bestFootage, 200) || "Whatever you upload.", editing: text(r.editing, 240) || (base.pace ? `Shots around ${base.pace.shotSec.toFixed(1)} s.` : "Cut to the song."),
    ...(base.pace ? { pace: base.pace } : {}), ...(base.words ? { words: base.words } : {}),
    ...(base.file ? { reference: { file: base.file, title: name, seen: list(r.seen), notSeen: list(r.notSeen) } } : {}),
    createdAt: base.at, previewKind: "concept",
  };
}

/** A style from a sentence, with no model at all: the techniques it names, named after them. */
export function recordFromWords(words: string, techniques: VfxTechnique[], base: { id: string; at: string }): MyStyleRecord | null {
  const ts = techniques.filter(canRender);
  if (!ts.length) return null;
  const top = ts.slice(0, 2).map((t) => t.name);
  return {
    id: base.id, name: top.join(" + ").slice(0, 60), tagline: words.trim().slice(0, 80), description: `${ts.slice(0, 4).map((t) => t.what).join(" ")}`.slice(0, 320), techniques: ts.map((t) => t.id), genres: [], moods: [], palette: [],
    strength: ts.reduce((a, t) => a + t.force, 0) / ts.length > 0.55 ? "heavy" : "medium", bestFootage: "Shots with a clear performer and room around them.", editing: "Cut to the song.", words: words.trim().slice(0, 400), createdAt: base.at, previewKind: "concept",
  };
}
