// ---------------------------------------------------------------------------
// Quality gates. Each one is computed from what is stored on the project —
// analyses, the manifest, playtest runs, visual comparisons — so a gate can
// only pass on evidence. There is no "mark as passed". A gate with no evidence
// says "not run", never "pass".
// ---------------------------------------------------------------------------

import { rigCoverage, summarize } from "./assets";
import { evaluate, type Scorecard } from "./scorecard";
import type { GameProject, PlaytestRun, QaAxis, QaReport } from "./types";

export type GateId = "reference" | "asset" | "construction" | "playable" | "visual" | "final";
export type GateStatus = "pass" | "fail" | "not-run";

export interface Gate {
  id: GateId;
  label: string;
  status: GateStatus;
  /** Why it is not passing, in plain words. Empty on a pass. */
  reasons: string[];
  /** What it was decided on. */
  evidence: string[];
}

export const GATE_LABEL: Record<GateId, string> = {
  reference: "References analysed, blueprint complete",
  asset: "Characters, worlds and moves sourced",
  construction: "Mechanics, camera, physics built",
  playable: "Launches and plays",
  visual: "Looked at and fixed",
  final: "Nothing critical, no stand-ins",
};

/** The lowest score any axis may have in the latest comparison. */
export const VISUAL_FLOOR = 7;

export function latestRun(p: GameProject): PlaytestRun | undefined {
  return p.runs.reduce<PlaytestRun | undefined>((a, r) => (!a || r.at > a.at ? r : a), undefined);
}

export function latestScorecard(p: GameProject): Scorecard | undefined {
  return (p.scorecards ?? []).reduce<Scorecard | undefined>((a, c) => (!a || c.at > a.at ? c : a), undefined);
}

export function latestQa(p: GameProject): QaReport | undefined {
  return p.qa.reduce<QaReport | undefined>((a, r) => (!a || r.at > a.at ? r : a), undefined);
}

function referenceGate(p: GameProject): Gate {
  const reasons: string[] = [];
  const evidence: string[] = [];
  if (p.references.length === 0) reasons.push("No references yet.");
  const unanalysed = p.references.filter((r) => (r.kind === "video" || r.kind === "image") && !r.analysis);
  if (unanalysed.length) reasons.push(`${unanalysed.length} reference(s) not analysed: ${unanalysed.map((r) => r.title).join(", ")}.`);
  for (const r of p.references) if (r.analysis) evidence.push(`${r.title}: ${r.analysis.source}, ${r.analysis.shots.length} shots`);
  const d = p.blueprint.design;
  if (!d.concept.trim()) reasons.push("Blueprint has no concept.");
  if (d.mechanics.length < 3) reasons.push(`Only ${d.mechanics.length} mechanic(s) defined; a playable game needs at least 3.`);
  if (d.controls.length < 3) reasons.push("Controls are not defined.");
  if (p.blueprint.visual.characters.length === 0) reasons.push("No character specs.");
  if (p.blueprint.visual.environments.length === 0) reasons.push("No environment specs.");
  if (p.blueprint.animation.moves.length === 0) reasons.push("No moves listed.");
  const status: GateStatus = p.references.length === 0 && d.mechanics.length === 0 ? "not-run" : reasons.length ? "fail" : "pass";
  return { id: "reference", label: GATE_LABEL.reference, status, reasons, evidence };
}

function assetGate(p: GameProject): Gate {
  const s = summarize(p.blueprint.assets);
  const reasons: string[] = [];
  const evidence = [`${s.ready}/${s.total} assets ready`, ...Object.entries(s.byKind).map(([k, v]) => `${k}: ${v.ready}/${v.total}`)];
  if (s.total === 0) return { id: "asset", label: GATE_LABEL.asset, status: "not-run", reasons: ["The manifest is empty."], evidence: [] };
  for (const m of s.missing) reasons.push(`Missing: ${m.name} (${m.kind}).`);
  for (const u of s.unlicensed) reasons.push(`No licence recorded for ${u.name}.`);
  const unmodelled = p.blueprint.visual.characters.filter((c) => !c.model);
  for (const c of unmodelled) reasons.push(`${c.name} has no model.`);
  for (const c of rigCoverage(p.blueprint)) reasons.push(`${c.character}: ${c.problem}`);
  return { id: "asset", label: GATE_LABEL.asset, status: reasons.length ? "fail" : "pass", reasons, evidence };
}

function checkPassed(run: PlaytestRun | undefined, id: string): boolean | undefined {
  const c = run?.checks.find((x) => x.id === id);
  return c ? c.pass : undefined;
}

function constructionGate(p: GameProject): Gate {
  const run = latestRun(p);
  if (!run) return { id: "construction", label: GATE_LABEL.construction, status: "not-run", reasons: ["No playtest has run."], evidence: [] };
  const reasons: string[] = [];
  const evidence: string[] = [`run ${run.id}`];
  for (const m of p.blueprint.design.mechanics) {
    if (!m.check) {
      reasons.push(`${m.name} has no playtest check.`);
      continue;
    }
    const ok = checkPassed(run, m.check);
    if (ok === undefined) reasons.push(`${m.name}: check "${m.check}" did not run.`);
    else if (!ok) reasons.push(`${m.name}: check "${m.check}" failed.`);
    else evidence.push(`${m.name} ✓`);
  }
  return { id: "construction", label: GATE_LABEL.construction, status: reasons.length ? "fail" : "pass", reasons, evidence };
}

function playableGate(p: GameProject): Gate {
  const run = latestRun(p);
  if (!run) return { id: "playable", label: GATE_LABEL.playable, status: "not-run", reasons: ["No playtest has run."], evidence: [] };
  const reasons: string[] = [];
  const budget = p.blueprint.technical.performance;
  if (!run.launched) reasons.push("The game did not launch.");
  if (run.consoleErrors.length) reasons.push(`${run.consoleErrors.length} console error(s): ${run.consoleErrors[0]}`);
  if (!run.fps) reasons.push("Frame rate was not measured.");
  else if (run.fps.avg < budget.targetFps * 0.8) reasons.push(`Average ${run.fps.avg.toFixed(0)} fps, budget ${budget.targetFps}.`);
  if (!run.captures.some((c) => c.kind === "image")) reasons.push("No screenshots were captured.");
  const failed = run.checks.filter((c) => !c.pass);
  for (const c of failed) reasons.push(`${c.label}: ${c.detail}`);
  const evidence = [
    `run ${run.id} · ${run.seconds}s · ${run.renderer ?? "renderer unknown"}`,
    run.fps ? `fps avg ${run.fps.avg.toFixed(0)} · p5 ${run.fps.p5.toFixed(0)}` : "no fps",
    `${run.checks.filter((c) => c.pass).length}/${run.checks.length} checks`,
    `${run.captures.length} captures`,
  ];
  return { id: "playable", label: GATE_LABEL.playable, status: reasons.length ? "fail" : "pass", reasons, evidence };
}

function visualGate(p: GameProject): Gate {
  const qa = latestQa(p);
  const run = latestRun(p);
  if (!qa) return { id: "visual", label: GATE_LABEL.visual, status: "not-run", reasons: ["Nobody has compared a capture to the references yet."], evidence: [] };
  const reasons: string[] = [];
  if (run && qa.runId !== run.id) reasons.push("The latest comparison is of an older run; compare the newest one.");
  if (qa.looked.length === 0) reasons.push("The comparison lists no images it looked at.");
  for (const s of qa.scores) if (s.score < VISUAL_FLOOR) reasons.push(`${s.axis} ${s.score}/10: ${s.evidence}`);
  const open = p.issues.filter((i) => i.status === "open" && (i.severity === "critical" || i.severity === "major"));
  for (const i of open) reasons.push(`Open ${i.severity}: ${i.what}`);
  const evidence = [`${qa.judge} looked at ${qa.looked.length} image(s)`, ...qa.scores.map((s) => `${s.axis} ${s.score}`)];
  return { id: "visual", label: GATE_LABEL.visual, status: reasons.length ? "fail" : "pass", reasons, evidence };
}

export function computeGates(p: GameProject): Gate[] {
  const g = [referenceGate(p), assetGate(p), constructionGate(p), playableGate(p), visualGate(p)];
  const reasons: string[] = [];
  for (const x of g) if (x.status !== "pass") reasons.push(`${x.label}: ${x.status === "not-run" ? "not run" : "failing"}.`);
  const s = summarize(p.blueprint.assets);
  for (const ph of s.placeholders) reasons.push(`Stand-in still in use: ${ph.name}${ph.placeholder?.replaceWith ? ` (replace with ${ph.placeholder.replaceWith})` : ""}.`);
  const card = latestScorecard(p);
  if (card) {
    const v = evaluate(card);
    if (!v.releaseReady) reasons.push(`Scorecard ${v.total}/100: ${v.blockers[0]}`);
  }
  const crit = p.issues.filter((i) => i.status === "open" && i.severity === "critical");
  for (const c of crit) reasons.push(`Critical: ${c.what}`);
  g.push({
    id: "final",
    label: GATE_LABEL.final,
    status: g.every((x) => x.status === "not-run") ? "not-run" : reasons.length ? "fail" : "pass",
    reasons,
    evidence: g.filter((x) => x.status === "pass").map((x) => `${x.label} ✓`),
  });
  return g;
}

/** Lowest-scoring axes first — what the improve step works on. */
export function weakestAxes(qa: QaReport | undefined, n = 3): { axis: QaAxis; score: number }[] {
  if (!qa) return [];
  return [...qa.scores].sort((a, b) => a.score - b.score).slice(0, n).map(({ axis, score }) => ({ axis, score }));
}
