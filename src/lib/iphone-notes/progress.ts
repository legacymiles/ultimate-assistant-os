// ---------------------------------------------------------------------------
// Watching the build from the note it came from.
//
// A thread emits thousands of events; a card has room for one line and a few
// rows. This folds the bridge's digest into what a person would say if you
// asked "how's it going?" — and, when it ends, into the two links the brief
// told it to finish on, so the card stops saying "building" forever.
//
// Pure: the hook and the tests import it. The polling itself is useBuild.ts.
// ---------------------------------------------------------------------------

import { buildLinks } from "@/lib/client-review/autoBuild";
import type { WorkDigest } from "@/lib/new-jarvis/workbench";

export type BuildPhase = "starting" | "working" | "asking" | "ended" | "lost";

export interface BuildProgress {
  phase: BuildPhase;
  /** One line for the card: what it is doing, in plain words. */
  line: string;
  /** The last few tool steps, newest last, for the small list. */
  steps: { tool: string; title: string; status: string }[];
  /** It stopped and wants an answer — the one thing the owner must act on. */
  gate: string;
  /** Links it ended on, when it ended on them. */
  pr: string;
  preview: string;
  /** Something went wrong that the owner has to know about. */
  error: string;
}

/** Steps worth showing. More than this and the card becomes a log viewer. */
const STEPS_SHOWN = 4;

function countWord(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

/**
 * What the thread is doing, for the card.
 *
 * "lost" is its own phase on purpose. A thread the bridge no longer has (the
 * PC was restarted, the helper was reinstalled) used to read exactly like one
 * still thinking, so the card sat on "building" for days. Saying it is gone is
 * the only honest answer, and it is what lets the owner press build again.
 */
export function readProgress(d: WorkDigest | null): BuildProgress {
  const out: BuildProgress = { phase: "starting", line: "Starting on your PC…", steps: [], gate: "", pr: "", preview: "", error: "" };
  if (!d) return out;

  out.steps = d.steps.slice(-STEPS_SHOWN).map((s) => ({ tool: s.tool, title: s.title, status: s.status }));
  out.error = d.error;

  if (d.status === "missing") {
    return {
      ...out,
      phase: "lost",
      line: "Your PC no longer has this build — it was probably restarted. Press build again when you're ready.",
    };
  }

  if (d.gate) {
    return {
      ...out,
      phase: "asking",
      gate: d.gate.title || d.gate.name,
      line: "It stopped to ask you something — open it to answer.",
    };
  }

  if (d.status === "ended") {
    const { pr, preview } = buildLinks(d.said);
    const done = pr || preview;
    return {
      ...out,
      phase: "ended",
      pr: pr ?? "",
      preview: preview ?? "",
      line: done
        ? "Done — it shipped and left you the links."
        : "It finished without leaving a link. Open it and read its last message.",
    };
  }

  const steps = d.steps.length;
  if (d.status === "waiting") {
    return { ...out, phase: "working", line: "Waiting on something — open it to see what." };
  }
  return {
    ...out,
    phase: "working",
    line: steps ? `Working · ${countWord(steps, "step")} so far` : "Reading the code…",
  };
}

/** Does this build still need watching? Ended and lost ones never change again. */
export function stillRunning(p: BuildProgress): boolean {
  return p.phase !== "ended" && p.phase !== "lost";
}
