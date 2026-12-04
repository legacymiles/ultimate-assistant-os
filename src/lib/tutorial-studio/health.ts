// ---------------------------------------------------------------------------
// The health check: which steps would point at nothing if someone ran this
// tutorial right now.
//
// It exists because a tutorial rots quietly. The app gets restyled, a button
// moves into a menu, and the walk-through goes on claiming the button is
// there. The check is run from the browser against the app's real page, so
// what it reports is what a reader would get — not what the code says.
// ---------------------------------------------------------------------------

import { resolveStep, stateOf, type Probe } from "./targets";
import type { HealthReport, StepHealth, Tutorial } from "./types";
import { fragileReason } from "./targets";

/** Fold one tutorial's steps into a report. Pure: the probing happens outside. */
export function checkHealth(t: Tutorial, path: string, probe: Probe, now: string): HealthReport {
  const steps: StepHealth[] = t.steps.map((s) => {
    const resolution = resolveStep(s, probe);
    const state = stateOf(resolution);
    if (resolution.kind === "found") {
      return {
        stepId: s.id,
        title: s.title,
        state,
        selector: resolution.selector,
        ...(resolution.fragile ? { note: fragileReason(resolution.selector) ?? undefined } : {}),
      };
    }
    if (resolution.kind === "missing") {
      return {
        stepId: s.id,
        title: s.title,
        state,
        note: `None of its targets are on ${path} (${s.targets.join(", ") || "no target"}).`,
      };
    }
    return { stepId: s.id, title: s.title, state };
  });
  return {
    tutorialId: t.id,
    checkedAt: now,
    path,
    steps,
    dead: steps.filter((s) => s.state === "missing").length,
    shaky: steps.filter((s) => s.state === "fragile").length,
  };
}

/** One sentence for the studio, in the owner's words rather than counts alone. */
export function healthSummary(report: HealthReport): string {
  const total = report.steps.length;
  if (!total) return "Nothing to check — it has no steps.";
  if (report.dead === 0 && report.shaky === 0) return `All ${total} steps land on something real.`;
  const parts: string[] = [];
  if (report.dead) parts.push(`${report.dead} step${report.dead === 1 ? "" : "s"} would point at nothing`);
  if (report.shaky) parts.push(`${report.shaky} ${report.shaky === 1 ? "is" : "are"} shaky`);
  return `${parts.join(" and ")}, out of ${total}.`;
}

/** Worst first, so the studio's list opens on what needs fixing. */
export function byTrouble(reports: HealthReport[]): HealthReport[] {
  return [...reports].sort((a, b) => b.dead - a.dead || b.shaky - a.shaky || a.tutorialId.localeCompare(b.tutorialId));
}
