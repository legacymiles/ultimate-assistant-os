// ---------------------------------------------------------------------------
// Game Studio's workspace, the pure half: what the panel rail lists, how the
// pipeline strip reads, which assets lead the manifest table, what a playtest
// row says, and the request a "Regenerate this section" press files.
// Nothing here invents a score: every number comes from a recorded run.
// ---------------------------------------------------------------------------

import { STAGES, type AssetEntry, type AssetStatus, type GameProject, type PlaytestRun, type SectionId, type Stage } from "./types";

export const TABS = [
  { id: "pipeline", label: "Pipeline", hint: "where it stands, the six gates" },
  { id: "references", label: "References", hint: "videos, pictures, what was seen" },
  { id: "blueprint", label: "Blueprint", hint: "mechanics, controls, goals" },
  { id: "characters", label: "Characters", hint: "who is in it, how they look" },
  { id: "environment", label: "Environment", hint: "maps, light, materials" },
  { id: "animation", label: "Animation", hint: "rigs, moves, blends" },
  { id: "assets", label: "Assets", hint: "required, sourced, missing" },
  { id: "engine", label: "Engine", hint: "why this engine, the budget" },
  { id: "playtests", label: "Playtests", hint: "real runs: fps, checks, captures" },
  { id: "qa", label: "Visual QA", hint: "looked at beside the references" },
  { id: "issues", label: "Issues", hint: "what is still wrong" },
  { id: "versions", label: "Versions", hint: "every saved build" },
] as const;
export type TabId = (typeof TABS)[number]["id"];

export function isTab(x: unknown): x is TabId {
  return TABS.some((t) => t.id === x);
}

export const STAGE_LABEL: Record<Stage, string> = {
  reference: "Reference",
  analysis: "Analysis",
  blueprint: "Blueprint",
  assets: "Assets",
  construction: "Build",
  playtest: "Playtest",
  capture: "Capture",
  compare: "Compare",
  improve: "Improve",
  final: "Final",
};

export function stageStrip(current: Stage): { id: Stage; label: string; state: "done" | "current" | "todo" }[] {
  const at = STAGES.indexOf(current);
  return STAGES.map((id, i) => ({ id, label: STAGE_LABEL[id], state: i < at ? "done" : i === at ? "current" : "todo" }));
}

export function previewLinks(p: Pick<GameProject, "playUrl" | "previews">): { label: string; url: string; what: string }[] {
  if (p.previews?.length) return p.previews;
  return p.playUrl ? [{ label: "Play", url: p.playUrl, what: "The game as it plays now." }] : [];
}

const STATUS_ORDER: Record<AssetStatus, number> = { missing: 0, placeholder: 1, generated: 2, sourced: 3, approved: 4 };
export const STATUS_LABEL: Record<AssetStatus, string> = {
  missing: "Missing",
  placeholder: "Stand-in",
  generated: "Generated",
  sourced: "Sourced",
  approved: "Approved",
};

export type AssetFilter = "all" | AssetStatus;

/** What needs work first: missing, then stand-ins, then the rest; required before optional. */
export function manifestRows(entries: readonly AssetEntry[], filter: AssetFilter = "all"): AssetEntry[] {
  return entries
    .filter((e) => filter === "all" || e.status === filter)
    .slice()
    .sort((a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status] || Number(b.required) - Number(a.required) || a.name.localeCompare(b.name));
}

export function assetCounts(entries: readonly AssetEntry[]): Record<AssetStatus, number> {
  const out: Record<AssetStatus, number> = { missing: 0, placeholder: 0, generated: 0, sourced: 0, approved: 0 };
  for (const e of entries) out[e.status] += 1;
  return out;
}

export function runSummary(r: PlaytestRun): { passed: number; total: number; ok: boolean; fps: string } {
  const passed = r.checks.filter((c) => c.pass).length;
  return {
    passed,
    total: r.checks.length,
    ok: r.launched && passed === r.checks.length && r.consoleErrors.length === 0,
    fps: r.fps ? `${r.fps.avg} avg · ${r.fps.p5} p5 · ${r.fps.min} min` : "not measured",
  };
}

/** Newest first. */
export function runsNewestFirst(runs: readonly PlaytestRun[]): PlaytestRun[] {
  return runs.slice().sort((a, b) => b.at.localeCompare(a.at));
}

/** A capture this browser can show (uploaded), or null for a file left on the PC that played it. */
export function captureSrc(path: string): string | null {
  return /^(\/api\/|https?:\/\/|data:image\/)/.test(path) ? path : null;
}

export const SECTION_LABEL: Record<SectionId, string> = {
  design: "design",
  visual: "visual",
  animation: "animation",
  technical: "technical",
  assets: "asset manifest",
};

/**
 * The request a "Regenerate" press files. It goes through the same `request`
 * op as Jarvis and Claude Code, so it lands on this project's request list and
 * Claude Code redoes only that section (game_update set_section).
 */
export function regenerateRequest(title: string, section: SectionId, note = ""): string {
  const why = note.trim() ? ` What to change: ${note.trim()}` : "";
  return `Regenerate the ${SECTION_LABEL[section]} section of ${title}'s blueprint from its references, keeping the other sections as they are.${why}`;
}
