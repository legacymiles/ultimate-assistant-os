// ---------------------------------------------------------------------------
// Watching the build from the note it came from.
//
// A thread emits thousands of events; a card has room for one line and a few
// rows. This folds the thread into what a person would say if you asked "how's
// it going?" and, when it stops, into what the owner can press next.
//
// The reading itself is Client Review's (`finishForOwner`), so a note's build
// and a website's build can never disagree about what a thread is doing.
//
// Pure: the hook and the tests import it. The polling is useBuild.ts.
// ---------------------------------------------------------------------------

import { phaseLabel, type BuildPhase as ThreadPhase } from "@/lib/app-builder/build";
import { finishForOwner } from "@/lib/client-review/liveBuild";
import type { ThreadSummary, ThreadView } from "@/lib/new-jarvis/harness/types";

/**
 * `ready` is the one that waits on the owner: made, checked, nothing committed.
 * `stopped` and `lost` will not move again by themselves.
 */
export type BuildPhase = "starting" | "working" | "asking" | "ready" | "shipping" | "ended" | "stopped" | "lost";

export interface BuildProgress {
  phase: BuildPhase;
  /** One line for the card: what it is doing, in plain words. */
  line: string;
  /** The last few tool steps, newest last, for the small list. */
  steps: { tool: string; title: string; status: string }[];
  /** It stopped and wants an answer. */
  gate: string;
  /** What changed, in the builder's own line. Only while `ready`. */
  what: string;
  /** Ready, but the PC's own checks still fail on it. */
  failing: boolean;
  /** Ship it stopped to say something first; a second press goes ahead. */
  held: boolean;
  /** Ship it was pressed and did not go through. */
  tried: boolean;
  /** Where it landed, once it is live. */
  pr: string;
  preview: string;
  /** Something the owner has to know about. */
  error: string;
}

/** Steps worth showing. More than this and the card becomes a log viewer. */
const STEPS_SHOWN = 4;

export const NO_PROGRESS: BuildProgress = {
  phase: "starting", line: "Starting on your PC…", steps: [], gate: "", what: "",
  failing: false, held: false, tried: false, pr: "", preview: "", error: "",
};

export function readProgress(phase: ThreadPhase, view: ThreadView, summary: ThreadSummary | null): BuildProgress {
  const tools = view.turns.flatMap((t) => t.tools);
  const out: BuildProgress = {
    ...NO_PROGRESS,
    steps: tools.slice(-STEPS_SHOWN).map((s) => ({ tool: s.name, title: s.title, status: s.status })),
  };

  if (phase === "lost") {
    return { ...out, phase: "lost", line: "Your PC no longer has this build. It was probably restarted. Press Build it again." };
  }
  const shipped = summary?.publish ?? null;
  if (shipped?.state === "working") return { ...out, phase: "shipping", line: `${shipped.step || "Going live"}…` };
  if (view.liveGate) {
    return {
      ...out,
      phase: "asking",
      gate: view.liveGate.title || view.liveGate.name,
      line: "It stopped to ask you something. Open it to answer.",
    };
  }

  const finish = finishForOwner(phase, view, shipped);
  switch (finish.kind) {
    case "review":
      return {
        ...out,
        phase: "ready",
        what: finish.what,
        failing: Boolean(finish.failing),
        held: shipped?.state === "held",
        tried: Boolean(shipped),
        line: "Ready for you to look. Nothing is live yet.",
        error: shipped?.why || (finish.failing ? "Your PC's checks still fail on this. Change something opens the build and shows which." : ""),
      };
    case "publish":
      return { ...out, phase: "ended", pr: finish.pr ?? "", preview: finish.url, line: shipped?.state === "merged" ? "Merged. Your site is still updating." : "Done. It's live." };
    case "no-preview":
      return { ...out, phase: "stopped", pr: finish.pr ?? "", line: "It stopped without finishing.", error: finish.why };
    case "failed":
      return { ...out, phase: "stopped", line: "The build stopped.", error: finish.why };
    default:
      return {
        ...out,
        phase: phase === "starting" && !tools.length ? "starting" : "working",
        line:
          phase === "working"
            ? tools.length
              ? `Working · ${tools.length} ${tools.length === 1 ? "step" : "steps"} so far`
              : "Reading the code…"
            : phase === "starting"
              ? NO_PROGRESS.line
              : `${phaseLabel(phase, summary)}…`,
      };
  }
}

/** Will this never change again, whatever is pressed on the card? */
export const isOver = (p: BuildProgress): boolean => p.phase === "ended" || p.phase === "lost";
