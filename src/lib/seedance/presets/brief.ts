// ---------------------------------------------------------------------------
// The preset, written for the language-model director.
//
// The engine (direction/director.ts) decides WHEN — the generation slots on the
// song's clock and the whole edit. The language model decides WHAT each slot
// shows: the people, the place, the action, the idea. This brief is the hand-
// off, and it draws the line explicitly: effects, transitions and grades are
// the editor's job after generation, so a shot action that says "glitch
// transition into a teal-and-orange grade" is a prompt the video model will
// mangle and a decision the editor has already made.
//
// Pure, server-safe: the chat route builds it from a preset id it looks up
// itself, never from text the browser wrote.
// ---------------------------------------------------------------------------

import { technique } from "../fx/catalog";
import { COMPOSITIONS, RENDERING_STYLES, type CompositionId, type RenderingStyleId } from "../taxonomy";
import { BUILT_IN_PRESETS } from "./library";
import { CANDIDATE_PRESETS } from "./candidates";
import type { DirectorPreset } from "./types";

export interface BriefSlot {
  atSec: number;
  durSec: number;
  section: string;
  composition: CompositionId;
  sings: boolean;
  because: string;
  shoot: string[];
  /** Coverage kind: lyrical | emotional | broll | performance | detail. */
  kind: string;
  /** The engine's planned picture for B-roll, detail and surprise slots — keep it. */
  planned: string;
  surprise: boolean;
}

export interface DirectionRequest {
  preset: DirectorPreset;
  renderingStyle: RenderingStyleId;
  performanceShare: number;
  slots: BriefSlot[];
  vision: string;
}

const fmt = (s: number) => `${Math.floor(s / 60)}:${(s % 60).toFixed(2).padStart(5, "0")}`;

/** The browser's direction request, made safe. Unknown preset → null. */
export function cleanDirection(raw: unknown): DirectionRequest | null {
  const o = (raw ?? {}) as Record<string, unknown>;
  const preset = [...BUILT_IN_PRESETS, ...CANDIDATE_PRESETS].find((p) => p.id === o.presetId);
  if (!preset) return null;
  const style = RENDERING_STYLES.find((s) => s.id === o.renderingStyle)?.id ?? preset.visual.renderingStyles[0];
  const share = Number(o.performanceShare);
  const slots = (Array.isArray(o.slots) ? o.slots : []).slice(0, 24).flatMap((x): BriefSlot[] => {
    const r = (x ?? {}) as Record<string, unknown>;
    const atSec = Number(r.atSec);
    const durSec = Number(r.durSec);
    const comp = COMPOSITIONS.find((c) => c.id === r.composition)?.id;
    if (!Number.isFinite(atSec) || !Number.isFinite(durSec) || !comp) return [];
    return [
      {
        atSec: Math.max(0, atSec),
        durSec: Math.max(0, durSec),
        section: typeof r.section === "string" ? r.section.slice(0, 20) : "",
        composition: comp,
        sings: r.sings === true,
        because: typeof r.because === "string" ? r.because.slice(0, 200) : "",
        shoot: (Array.isArray(r.shoot) ? r.shoot : []).filter((id): id is string => typeof id === "string" && technique(id)?.realisation === "shoot").slice(0, 3),
        kind: ["lyrical", "emotional", "broll", "performance", "detail"].includes(String(r.kind)) ? String(r.kind) : "",
        planned: typeof r.planned === "string" ? r.planned.slice(0, 300) : "",
        surprise: r.surprise === true,
      },
    ];
  });
  return {
    preset,
    renderingStyle: style,
    performanceShare: Number.isFinite(share) ? Math.max(0, Math.min(1, share)) : preset.composition.performanceShare,
    slots,
    vision: typeof o.vision === "string" ? o.vision.slice(0, 1200) : "",
  };
}

export function presetBrief(d: DirectionRequest): string {
  const { preset } = d;
  const style = RENDERING_STYLES.find((s) => s.id === d.renderingStyle);
  const out = [
    `DIRECTOR PRESET — ${preset.name}: ${preset.tagline}.`,
    preset.description,
    `Visual concept: ${preset.visual.concept}`,
    `Rendering style (what the image IS, in every shot): ${style?.name} — ${style?.prompt}.`,
    `Light: ${preset.visual.lighting}. Camera: ${preset.visual.camera}. Lens: ${preset.visual.lens}. Sets: ${preset.visual.setDesign}.`,
    `Palette: ${preset.visual.palette.join(", ")}.`,
    `Performance share: about ${Math.round(d.performanceShare * 100)}% of the runtime on the artist.`,
    `Reading the lyrics: ${preset.lyrics.approach} Show at most ${Math.round(preset.lyrics.literal * 100)}% of key lines literally${preset.lyrics.contrast ? "; contrast with the words where it lands harder" : ""}. Never put the nouns of a line on screen just because they were sung.`,
    `Use: ${preset.guidance.use.join("; ")}.`,
    `Avoid: ${preset.guidance.avoid.join("; ")}.`,
    preset.guidance.cliches.length ? `Do not default to these unless the song itself asks for them: ${preset.guidance.cliches.join(", ")}.` : "",
    d.vision ? `The artist's own vision, which outranks the preset: ${d.vision}` : "",
    "",
    "THE EDIT IS DONE AFTER GENERATION. Transitions, glitches, speed ramps, freezes, overlays, colour grades and",
    "typography are applied by the studio's editor on top of your footage. Do NOT write any of them into a shot's",
    "action — describe only what the camera sees: who, where, doing what, lit how, from where. A clean, well-staged",
    "shot gives the editor everything; a shot that tries to be its own edit gives it mush.",
  ];
  if (d.slots.length) {
    out.push(
      "",
      "THE SHOTS ARE ALREADY TIMED. Write exactly one shot per line below, using its at_sec verbatim. The kind of shot",
      "is decided; you decide what is in it. Performance shots name the artist from the cast and sing.",
      "The kinds: LYRICAL = a passage that genuinely deserves its own scene; EMOTIONAL = the feeling or the metaphor,",
      "never the sentence; B-ROLL = the song's world (places, weather, movement, light) with no link to the words at",
      "all; DETAIL = a close-up insert. Where a line says PLANNED, film exactly that picture — B-roll and the visual",
      "surprises are chosen on purpose. Consecutive lyrical or emotional shots in one passage are ONE continuous scene:",
      "same place, people and light.",
      ...d.slots.map((s, i) => {
        const comp = COMPOSITIONS.find((c) => c.id === s.composition);
        const shoot = s.shoot.map((id) => technique(id)?.name).filter(Boolean).join(", ");
        const kind = s.kind ? ` · ${s.surprise ? "VISUAL SURPRISE" : s.kind.toUpperCase()}` : "";
        return `${i + 1}. at_sec ${s.atSec.toFixed(3)} (${fmt(s.atSec)}, ${s.durSec.toFixed(1)}s) · ${s.section}${kind} · ${comp?.name}${s.sings ? " · SINGS" : ""}${shoot ? ` · shoot: ${shoot}` : ""} — ${s.because}${s.planned ? ` · PLANNED: ${s.planned}` : ""}`;
      }),
    );
  }
  return out.filter((l) => l !== "").join("\n");
}
