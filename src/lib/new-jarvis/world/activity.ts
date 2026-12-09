// ---------------------------------------------------------------------------
// What Jarvis is REALLY doing, from what it really did — never a show.
//
// A step's tool name says what kind of work is in flight (a browser click is
// browsing, a file write is editing). A block's status says where the turn
// stands. "completed" is only ever reported for a turn that finished, and
// "waiting" only while it is waiting on the owner's yes. Pure.
// ---------------------------------------------------------------------------

import type { ActivityState } from "./types";

const RULES: [RegExp, ActivityState][] = [
  [/(^|_)(test|debug|lint|typecheck|diagnos|fix|verify)/i, "debugging"],
  [/^browser_|browse|navigate|click|screenshot|page_|tab_/i, "browsing"],
  [/search|web_|fetch|research|lookup|news|read_url|crawl|scrape/i, "researching"],
  [/write|edit|patch|apply|save_file|create_file|replace|rename|move_file|append/i, "editing"],
  [/code|build|compile|app_builder|scaffold|deploy|commit|git_/i, "coding"],
  [/image|video|render|music|song|generate|draw|paint|studio|voice|tts|avatar/i, "creating"],
  [/plan|todo|outline|think|decide|route/i, "planning"],
  [/memory|remember|recall|note|vault|profile/i, "researching"],
  [/shell|run|exec|command|terminal|npm|python|script|process|launch/i, "running"],
  [/read|list|open|get_|find|grep|glob|query/i, "researching"],
];

/** The activity a tool call stands for. */
export function activityFromTool(tool: string): ActivityState {
  for (const [re, a] of RULES) if (re.test(tool)) return a;
  return "running";
}

/** Plain words for the stage caption. */
export const ACTIVITY_LABEL: Record<ActivityState, string> = {
  idle: "Exploring",
  listening: "Listening",
  thinking: "Thinking",
  planning: "Planning",
  researching: "Researching",
  browsing: "Browsing",
  coding: "Building",
  editing: "Editing files",
  creating: "Creating",
  debugging: "Debugging",
  running: "Running tools",
  waiting: "Waiting for you",
  speaking: "Speaking",
  completed: "Done",
  error: "Hit a problem",
};

/** The minimal shape of a Jarvis block this module needs (see new-jarvis/types.ts). */
export interface BlockLike {
  id: string;
  status: "running" | "waiting" | "done" | "failed" | "stopped";
  command: string;
  answer: string;
  steps: { tool: string; status: string; summary?: string }[];
  ms?: number;
  createdAt: number;
}

/**
 * Where the latest turn stands. `now` decides when a finished turn stops
 * counting as "just completed" (8 s) or a failure stops showing (10 s).
 */
export function activityFromBlock(b: BlockLike | undefined, now: number): { activity: ActivityState; detail: string } {
  if (!b) return { activity: "idle", detail: "" };
  if (b.status === "waiting") return { activity: "waiting", detail: "Needs your yes" };
  if (b.status === "running") {
    const live = [...b.steps].reverse().find((s) => s.status === "running") ?? b.steps[b.steps.length - 1];
    if (!live) return { activity: b.answer ? "thinking" : "thinking", detail: "" };
    if (live.status === "failed") return { activity: "debugging", detail: live.summary ?? live.tool };
    return { activity: activityFromTool(live.tool), detail: live.summary ?? live.tool };
  }
  const ended = b.createdAt + (b.ms ?? 0);
  if (b.status === "done") return now - ended < 8000 ? { activity: "completed", detail: "" } : { activity: "idle", detail: "" };
  if (b.status === "failed") return now - ended < 10000 ? { activity: "error", detail: "" } : { activity: "idle", detail: "" };
  return { activity: "idle", detail: "" };
}

/** How built the work looks, 0–1: grows with each step that came back ok; full once the turn is done. */
export function progressFromBlock(b: BlockLike | undefined): number {
  if (!b) return 0.35;
  if (b.status === "done") return 1;
  const ok = b.steps.filter((s) => s.status === "ok").length;
  return Math.min(0.92, 0.15 + ok * 0.09);
}
