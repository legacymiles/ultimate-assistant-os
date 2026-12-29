// ---------------------------------------------------------------------------
// The last pass over a cut, shared by the Create chat and Director: B-roll with
// a reason, then the style's (or the person's own) VFX techniques. Both doors
// go through here, so "Detonation Theory" is the same thing in both.
//
//   cut (director) → cutaways (vfx/cutaways.ts) → techniques (vfx/plan.ts) → PC
//
// Pure. The render and the footage reading are bridge.ts.
// ---------------------------------------------------------------------------

import type { MusicMap } from "../audio/music-map";
import type { Edl, EdlEvent } from "../direction/edl";
import type { DirectionBlock } from "../direction/vfxBlocks";
import type { DirectorPreset } from "../presets/types";
import { planCutaways, type CutawayPlan, type SourceRef } from "../vfx/cutaways";
import { lookAt, type ClipLook } from "../vfx/look";
import type { Capability } from "../vfx/craft";
import { placeMoments, worldsFor, type Moment } from "../vfx/moments";
import { countTechniques, planVfx, recipeFromWords, type VfxPin, type VfxPlan } from "../vfx/plan";
import { techniqueById, techniquesFromWords } from "../vfx/techniques";

export interface VfxEditInput {
  edl: Edl;
  map: MusicMap;
  preset: DirectorPreset;
  sources: SourceRef[];
  /** What the PC saw in each clip; empty when it has not (or cannot) look. */
  looks: Map<string, ClipLook>;
  names?: Record<string, string>;
  /** Where each clip was filmed and whether it is already full, by clip id, for the ones that have been watched. */
  watched?: Record<string, { setting?: string; busy?: boolean }>;
  lines?: { startSec: number; endSec?: number; text: string }[] | null;
  /** Stretches where a performer is lip-synced to the song. */
  lips?: { startSec: number; durationSec: number }[];
  /** What the person typed: names techniques, refuses techniques. */
  words?: string;
  title?: string;
  strength?: number;
  /** False where the owner placed every shot by hand (Director): their shots stay put. */
  cutaways?: boolean;
  /** What the director's plan says about a moment (treatment/), when the cut follows one. */
  told?: (atSec: number) => { quiet: boolean; scene?: string | null };
  /** Custom VFX pacing: it decides which big moments land, where, and how long they hold. */
  blocks?: DirectionBlock[];
  /** The person's own picture of a place, by the name the PC knows it by. */
  place?: string;
  /** What this PC has no model for (bridge.ts vfxState): nothing that stands on it is planned. */
  cannot?: Capability[];
  /** Shots set by hand in Director: exactly these effects there (empty = keep it clean). */
  pins?: VfxPin[];
}

export interface VfxEdit {
  edl: Edl;
  sources: SourceRef[];
  broll: CutawayPlan | null;
  vfx: VfxPlan | null;
  /** The big moments and why each is where it is. */
  moments?: Moment[];
  /** Techniques in this edit, most used first. */
  techniques: { id: string; name: string; times: number }[];
}

/** A line short enough to stand in the street in three dimensions: the hook's own first words. */
export function hookWords(lines: VfxEditInput["lines"], map: MusicMap): string | undefined {
  const s = map.sections.find((x) => x.label === "chorus" || x.label === "drop");
  const l = s && lines?.find((x) => x.startSec >= s.startSec - 0.5 && x.startSec < s.endSec);
  const w = l?.text.replace(/[^\p{L}\p{N}' ]/gu, "").trim().split(/\s+/).slice(0, 3).join(" ");
  return w || undefined;
}

/** To the person watching, a split of colours, a torn frame and a stutter ARE glitches, whatever the technique is called. */
const LOOKS_LIKE: Record<string, string[]> = { "signal-corruption": ["rgb-separation", "frame-tear", "prism-transition", "time-rip-stutter", "ghostframe-stutter"] };

/** Techniques the person said no to: "no glitch", "without fire". */
export function refused(text: string): string[] {
  const no = [...text.matchAll(/\b(?:no|without|don'?t (?:use|add|want)|skip the|lose the)\s+([a-z0-9 -]{3,28})/gi)].flatMap((m) => techniquesFromWords(m[1]).map((t) => t.id));
  return [...new Set(no.flatMap((id) => [id, ...(LOOKS_LIKE[id] ?? [])]))];
}

/** No effects of its own: for a set piece or a hand-placed effect on a style that has none. */
const quietRecipe = () => ({ ...recipeFromWords("smoke")!, steps: [], joins: [], joinShare: 0 });

export function finishEdit(input: VfxEditInput): VfxEdit {
  const { map, preset, looks, lips = [], words = "" } = input;
  const broll = looks.size && input.cutaways !== false ? planCutaways({ edl: input.edl, map, sources: input.sources, looks, lines: input.lines, names: input.names }) : null;
  const edl = broll?.edl ?? input.edl;
  const sources = broll?.sources ?? input.sources;

  const named = techniquesFromWords(words);
  // Whole-world set pieces are placed by pacing (moments.ts); the rest lead the style's recipe.
  const wishes = named.filter((t) => t.setPiece).map((t) => t.id);
  const asked = named.filter((t) => !t.setPiece).map((t) => t.id);
  const pins = input.pins ?? [];
  // A style with no effects of its own (a music video director) still takes the ones put on shots by hand.
  const recipe = preset.vfxStyle?.recipe ?? (asked.length ? recipeFromWords(words) : wishes.length ? quietRecipe() : null) ?? (pins.some((p) => p.techniques.length) ? quietRecipe() : null);
  if (!recipe) return { edl, sources, broll, vfx: null, techniques: [] };

  const src = new Map(sources.map((s) => [s.slot, s]));
  const look = (e: EdlEvent) => {
    const s = src.get(e.slot);
    const c = s && looks.get(s.clipId);
    return s && c ? lookAt(c, s.fromSec + (e.inSec || 0), e.durSec) : null;
  };
  const where = (e: EdlEvent) => {
    const w = input.watched?.[src.get(e.slot)?.clipId ?? ""];
    const quiet = input.told?.(e.atSec + e.durSec / 2).quiet;
    return w || quiet ? { ...w, quiet } : null;
  };
  const sings = (e: EdlEvent) => lips.some((l) => l.startSec < e.atSec + e.durSec - 0.05 && l.startSec + l.durationSec > e.atSec + 0.05);
  const banned = refused(words);
  // The big moments first: they join shots so each can be held, and the smaller effects keep off them.
  const film = (e: EdlEvent) => {
    const s = src.get(e.slot);
    const c = s && looks.get(s.clipId);
    if (!s || !c) return { after: e.durSec, before: 0 };
    const at = s.fromSec + (e.inSec || 0);
    // A clip that cuts inside itself ends, for a held shot, at its next cut.
    const next = Math.min(c.durationSec, ...c.cuts.filter((x) => x > at + 0.05));
    return { after: next - at - 0.05, before: Math.min(e.inSec || 0, at - Math.max(0, ...c.cuts.filter((x) => x <= at))) };
  };
  const big = (preset.vfxStyle || wishes.length || input.place) && (input.strength ?? 1) >= 0.35 && !/\bno (?:big|crazy|surreal) |\bsubtle only\b/i.test(words)
    ? placeMoments({ edl, map, style: preset.id, blocks: input.blocks, look, where, sings, room: film, banned, asked: wishes, place: input.place, keep: pins, most: worldsFor({ style: preset.vfxStyle ? preset.id : undefined, words, asked: wishes, place: input.place, durationSec: edl.durationSec }), ...(input.told ? { scene: (t: number) => input.told!(t).scene ?? null } : {}) })
    : { edl, moments: [] };
  const vfx = planVfx({
    edl: big.edl, moments: big.moments, map, recipe, look, where, told: !!input.told, sings, strength: input.strength ?? 1, asked: preset.vfxStyle ? asked : [], banned, pins, cannot: input.cannot, craft: !!preset.vfxStyle,
    words: { title: input.title, hook: hookWords(input.lines, map) },
  });
  return { edl: vfx.edl, sources, broll, vfx, moments: big.moments, techniques: countTechniques(vfx.edl) };
}

/** What the PC said it really did (tools/studio-bridge/vfx.mjs › vfxOutcome). */
export interface VfxOutcome {
  ok: boolean;
  why?: string;
  uses?: { event: string; atSec: number; technique: string; effect: string; state: "done" | "swapped" | "skipped" | "failed"; used?: string; why?: string }[];
  done?: number;
  swapped?: number;
  skipped?: number;
  failed?: number;
}

export interface ReceiptRow {
  technique: string;
  name: string;
  done: number;
  swapped: number;
  left: number;
  /** The first few places it happens, for "watch it". */
  at: number[];
  /** The commonest reason it is not everywhere it was planned. */
  why?: string;
}

/** The receipt: per technique, where it is in the finished video and where it is not. */
export function receiptOf(o: VfxOutcome | null | undefined): ReceiptRow[] {
  type Row = ReceiptRow & { whys: Map<string, number> };
  const rows = new Map<string, Row>();
  for (const u of o?.uses ?? []) {
    const r: Row = rows.get(u.technique) ?? { technique: u.technique, name: techniqueById(u.technique)?.name ?? u.technique, done: 0, swapped: 0, left: 0, at: [], whys: new Map() };
    if (u.state === "done") r.done++;
    else if (u.state === "swapped") r.swapped++;
    else r.left++;
    if (u.state === "done" || u.state === "swapped") r.at.push(u.atSec);
    if (u.why && u.state !== "done") r.whys.set(plain(u.why), (r.whys.get(plain(u.why)) ?? 0) + 1);
    rows.set(u.technique, r);
  }
  return [...rows.values()]
    .map(({ whys, ...r }) => ({ ...r, at: r.at.sort((a, b) => a - b).slice(0, 6), ...(whys.size ? { why: [...whys].sort((a, b) => b[1] - a[1])[0][0] } : {}) }))
    .sort((a, b) => b.done + b.swapped - (a.done + a.swapped) || a.name.localeCompare(b.name));
}

/** An exception's name is not a reason a person can use. */
const plain = (why: string) => (/^[A-Za-z]*(Error|Exception)\b/.test(why) ? "it broke on this shot, so the shot was left as it was" : why);

/** One sentence for the chat, never better than the truth. */
export function outcomeLine(o: VfxOutcome | null | undefined, styleName: string): string {
  if (!o) return "";
  if (!o.ok) return `The cut is done, but ${styleName}'s effects are NOT in it. ${o.why ?? ""}`.trim();
  const inIt = (o.done ?? 0) + (o.swapped ?? 0);
  const out = (o.skipped ?? 0) + (o.failed ?? 0);
  return `${inIt} effect${inIt === 1 ? " is" : "s are"} in the picture${o.swapped ? `, ${o.swapped} swapped for one the shot could carry` : ""}${out ? `; ${out} left out` : ""}.`;
}
