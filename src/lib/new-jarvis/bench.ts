// ---------------------------------------------------------------------------
// What stands on the bench beside the chat: the build this conversation
// started, and what the owner can do about it right now.
//
// Pure, so the page and the tests share one answer. Watching the thread is
// useBuild's job and reading how it ended is finishOf's; this only turns the
// two into one state with one word on it.
// ---------------------------------------------------------------------------

import type { BuildPhase } from "@/lib/app-builder/build";
import { feedItems, type Finish } from "@/lib/client-review/liveBuild";
import type { ThreadView } from "./harness/types";
import type { Block } from "./types";

/** Their yes, said into the thread that made the change. brain/rules.ts tells the builder what it means. */
export const SHIP_SAY =
  "<ship>I looked at the change and I want it live. Commit, push, open the pull request and merge it, then end with the two lines `PR:` and `Preview:`.";

export interface BenchBuild {
  threadId: string;
  /** The app's slug or name as the brain passed it; empty for a website outside this repo. */
  app: string;
  /** The picture that came with the request: the mockup they picked. */
  picture: string;
}

/** The newest build this conversation started. Blocks are oldest first. */
export function benchBuild(blocks: Pick<Block, "steps" | "media">[]): BenchBuild | null {
  for (let i = blocks.length - 1; i >= 0; i--) {
    const { steps, media } = blocks[i];
    for (let j = steps.length - 1; j >= 0; j--) {
      const s = steps[j];
      const id = s.tool === "work_start" && s.status === "ok" ? (s.result as { threadId?: unknown } | undefined)?.threadId : "";
      if (typeof id !== "string" || !id) continue;
      return {
        threadId: id,
        app: typeof s.args.app === "string" ? s.args.app : "",
        picture: media?.find((m) => m.kind === "image")?.thumb ?? "",
      };
    }
  }
  return null;
}

export interface BenchStep {
  id: string;
  text: string;
  state: "done" | "now" | "next";
}

/**
 * What the bench lists: the builder's own plan when it wrote one, because
 * "Test on phone and laptop" means something and a file path does not. Without
 * a plan, the last things it did.
 */
export function benchSteps(view: ThreadView): BenchStep[] {
  const plan = [...view.turns].reverse().find((t) => t.plan.length)?.plan ?? [];
  if (plan.length) {
    return plan.map((p, i) => ({
      id: `plan-${i}`,
      text: p.text,
      state: p.status === "completed" ? "done" : p.status === "in_progress" ? "now" : "next",
    }));
  }
  const out: BenchStep[] = [];
  for (const s of feedItems(view, 400)) {
    if (s.kind === "tool") out.push({ id: s.id, text: `${s.verb} ${s.target}`.trim(), state: s.status === "running" ? "now" : "done" });
    else {
      // READY: is the build talking to this page; its sentence is the headline below.
      const text = s.text.split("\n").filter((l) => l.trim() && !/^\s*READY:/i.test(l)).at(-1);
      if (text) out.push({ id: s.id, text, state: "done" });
    }
  }
  return out.slice(-7);
}

export type BenchState =
  | { kind: "building"; word: string }
  | { kind: "asking"; word: string }
  /** Finished in its own folder. Nothing has left the PC. */
  | { kind: "ready"; word: string; what: string }
  /** It has an address other people can open. */
  | { kind: "live"; word: string; url: string }
  | { kind: "ended"; word: string; why: string };

export function benchState(phase: BuildPhase, finish: Finish, asking: boolean): BenchState {
  if (asking) return { kind: "asking", word: "Waiting on you" };
  if (phase === "reconnecting") return { kind: "building", word: "Reconnecting to your PC" };
  if (phase === "paused") return { kind: "building", word: "Paused, starts again by itself" };
  switch (finish.kind) {
    case "review":
      return { kind: "ready", word: "Ready for you", what: finish.what };
    case "publish":
      return { kind: "live", word: "Built", url: finish.url };
    case "failed":
      return { kind: "ended", word: "Stopped", why: finish.why };
    case "no-preview":
      return { kind: "ended", word: "Finished", why: finish.why };
    default:
      return { kind: "building", word: phase === "checking" ? "Checking it" : "Building" };
  }
}
