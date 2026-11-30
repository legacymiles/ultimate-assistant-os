// ---------------------------------------------------------------------------
// The three selection systems, over the catalogs that already exist.
//
//   Workflows  WHAT to create   WORKFLOWS (video), less the ones that are skills
//   Styles     HOW it looks     the camera deck's style rail
//   Skills     special craft    camera + performance workflows, # moves, / effects
//
// This file owns no entries. It only says which system each existing entry
// belongs to, so a workflow added to workflows.ts is in the dropdown, the
// registry and Jarvis's knowledge without anyone editing anything here.
// ---------------------------------------------------------------------------

import { MOVES, STYLE_OPTIONS } from "@/lib/studio/cinema";
import { EFFECTS, type ResolvedEffect } from "@/lib/studio/effects";
import { PC_SKILLS } from "@/lib/studio/queueText";
import { WORKFLOWS, cardStill, categoryOf, type Workflow } from "@/lib/studio/workflows";
import type { ImportedItem, ItemId } from "./types";

export type System = "workflow" | "style" | "skill";

/** How much of a film one of these takes up: what decides whether two can share a clip. */
export type Shape = "piece" | "one-shot" | "run" | "layer" | "join" | "look";

/** What makes it. */
export type Engine = "h3" | "pc-code" | "pc-swap" | "any";

export interface HubItem {
  id: ItemId;
  system: System;
  name: string;
  note: string;
  group: string;
  prompt: string;
  shape: Shape;
  engine: Engine;
  /** Words people say for it that aren't in its name. */
  aliases: string[];
  hue: number;
  still: string | null;
  /** What picking it types into the prompt ("@short-drama", "#crane-up", "/embers"); styles type nothing. */
  token: string | null;
  source: "studio" | "imported";
}

/** Workflow categories whose entries are a capability added to a piece, not a piece. */
const SKILL_CATEGORIES = new Set<string>(["camera", "performance"]);
const SKILL_IDS = new Set(["slow-motion-technique", "impossible-trick"]);
/** Craft that owns a stretch of consecutive cuts rather than one. */
const RUNS = new Set(["crisis-evasion", "fight-choreography"]);

const ALIASES: Record<string, string[]> = {
  "fpv-thread-the-needle": ["fpv drone", "drone", "fly through"],
  "crisis-evasion": ["chase", "crisis evasion chase", "escape"],
  snorricam: ["body rig", "chest cam"],
  "fight-choreography": ["action", "fight"],
  "outfit-try-on": ["virtual try-on", "try on", "clothes"],
  "sitcom-scene": ["sitcom", "comedy", "funny"],
  "short-drama": ["drama", "vertical drama"],
  explainer: ["voiceover"],
};

const PC_FLOW = new Set(Object.keys(PC_SKILLS).map((k) => k.replace(/^flow:/, "")));

function isSkillWorkflow(w: Workflow): boolean {
  return SKILL_CATEGORIES.has(w.category) || SKILL_IDS.has(w.id);
}

function fromWorkflow(w: Workflow): HubItem {
  const skill = isSkillWorkflow(w);
  const pc = PC_FLOW.has(w.id);
  return {
    id: `wf:${w.id}`,
    system: skill ? "skill" : "workflow",
    name: w.name,
    note: w.blurb,
    group: skill ? (w.category === "camera" ? "Camera" : "Action & performance") : categoryOf(w).label,
    prompt: w.brief,
    shape: !skill ? "piece" : RUNS.has(w.id) ? "run" : "one-shot",
    engine: pc ? (w.id === "custom-video-swap" ? "pc-swap" : "pc-code") : "h3",
    aliases: ALIASES[w.id] ?? [],
    hue: w.hue,
    still: cardStill(w.id),
    token: `@${w.id}`,
    source: "studio",
  };
}

const FAMILY_HUE: Record<string, number> = { Rig: 168, Transition: 280, Environment: 205, Finish: 40 };

/** Styles with a rendered frame; the rest draw a tint instead of a broken picture. */
const NO_STILL = new Set(["style-photoreal", "style-stick-figure"]);

/** Every built-in entry, all three systems. Built once: the catalogs are constants. */
export const ITEMS: HubItem[] = (() => {
  const workflows = WORKFLOWS.filter((w) => w.medium === "video").map(fromWorkflow);
  const taken = new Set(workflows.map((i) => i.id.slice(3)));
  return [
    ...workflows,
    ...STYLE_OPTIONS.filter((o) => o.prompt).map<HubItem>((o, i) => ({
      id: `st:${o.id}`,
      system: "style",
      name: o.name,
      note: o.note ?? "",
      group: o.family ?? "Style",
      prompt: o.prompt,
      shape: "look",
      engine: "any",
      aliases: o.id === "style-cgi-family" ? ["3d", "3d animated"] : o.id === "style-photoreal" ? ["photoreal", "real"] : [],
      hue: (i * 41) % 360,
      still: NO_STILL.has(o.id) ? null : `/studio/cinema/${o.id}.webp`,
      token: null,
      source: "studio",
    })),
    // A move that is also a full workflow (bullet time, dolly zoom, Snorricam)
    // is listed once, as the workflow: that is the one with the craft in it.
    ...MOVES.filter((m) => !taken.has(m.id)).map<HubItem>((m) => ({
      id: `mv:${m.id}`,
      system: "skill",
      name: m.name,
      note: m.note,
      group: m.family,
      prompt: m.prompt,
      shape: "layer",
      engine: "h3",
      aliases: ["camera move"],
      hue: 190,
      still: null,
      token: `#${m.id}`,
      source: "studio",
    })),
    ...EFFECTS.map<HubItem>((e) => ({
      id: `fx:${e.id}`,
      system: "skill",
      name: e.name,
      note: e.note,
      group: e.family,
      prompt: e.prompt,
      shape: e.scope === "join" ? "join" : "layer",
      engine: "h3",
      aliases: [],
      hue: FAMILY_HUE[e.family],
      still: null,
      token: `/${e.id}`,
      source: "studio",
    })),
  ];
})();

const BY_ID = new Map(ITEMS.map((i) => [i.id, i]));

export function importedToItem(x: ImportedItem): HubItem {
  return {
    id: x.id,
    system: x.system,
    name: x.name,
    note: x.note,
    group: "Imported",
    prompt: x.prompt,
    shape: x.system === "workflow" ? "piece" : x.system === "style" ? "look" : "layer",
    engine: "h3",
    aliases: [],
    hue: 258,
    still: null,
    token: `/${x.id.slice(3)}`,
    source: "imported",
  };
}

export function allItems(imported: ImportedItem[] = []): HubItem[] {
  return imported.length ? [...ITEMS, ...imported.map(importedToItem)] : ITEMS;
}

export function itemById(id: ItemId, imported: ImportedItem[] = []): HubItem | undefined {
  const hit = BY_ID.get(id);
  if (hit) return hit;
  const x = imported.find((i) => i.id === id);
  return x ? importedToItem(x) : undefined;
}

/** The camera deck's style option a style item stands for, and back again. */
export const styleItemId = (optionId: string): ItemId => `st:${optionId}`;
export const styleOptionId = (id: ItemId | undefined): string | null => (id?.startsWith("st:") ? id.slice(3) : null);

export function searchItems(list: HubItem[], query: string, limit = 60): HubItem[] {
  const q = query.toLowerCase().replace(/[-/]/g, " ").trim();
  if (!q) return list.slice(0, limit);
  const words = q.split(/\s+/);
  return list
    .map((i) => {
      const name = i.name.toLowerCase();
      const hay = `${name} ${i.aliases.join(" ")} ${i.group} ${i.note} ${i.id.replace(/[-:]/g, " ")}`.toLowerCase();
      const score = name.startsWith(q) ? 0 : name.includes(q) ? 1 : i.aliases.some((a) => a.includes(q)) ? 2 : words.every((w) => hay.includes(w)) ? 3 : 9;
      return { i, score };
    })
    .filter((x) => x.score < 9)
    .sort((a, b) => a.score - b.score)
    .slice(0, limit)
    .map((x) => x.i);
}

/** /tokens resolved to directions: effects from the catalog, imported items from the account's registry. */
export function resolveSlash(tokens: string[], imported: ImportedItem[] = []): ResolvedEffect[] {
  const out: ResolvedEffect[] = [];
  for (const t of tokens.slice(0, 12)) {
    const item = BY_ID.get(`fx:${t}`) ?? itemById(`im:${t}`, imported);
    if (item) out.push({ id: item.id, name: item.name, prompt: item.prompt, scope: item.shape === "join" ? "join" : "shot" });
  }
  return out;
}

/** A label ("Short drama", "E-commerce › Flat lay") back to its item, for gallery records. */
export function itemByLabel(label: string): HubItem | undefined {
  const head = label.split("›")[0].trim().toLowerCase();
  return ITEMS.find((i) => i.name.toLowerCase() === head && i.id.startsWith("wf:"));
}
