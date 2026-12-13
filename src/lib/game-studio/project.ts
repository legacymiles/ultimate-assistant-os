// ---------------------------------------------------------------------------
// Projects: create-or-resume (never a duplicate), one section at a time,
// evidence in, and "what happens next" out. Pure — the server store and every
// caller (Studio tab, Jarvis, Claude Code) go through these functions.
// ---------------------------------------------------------------------------

import { chooseEngine } from "./engine";
import { computeGates, latestQa, latestRun, weakestAxes } from "./gates";
import { summarize } from "./assets";
import {
  SECTION_IDS,
  type Blueprint,
  type GameProject,
  type Issue,
  type Origin,
  type PlaytestRun,
  type QaReport,
  type RecreationMode,
  type Reference,
  type ReferenceAnalysis,
  type SectionId,
  type Stage,
  type Version,
} from "./types";

export function slugify(s: string): string {
  return s
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48) || "game";
}

export function emptyBlueprint(now: string, by: string): Blueprint {
  const sections = Object.fromEntries(SECTION_IDS.map((id) => [id, { updatedAt: now, by }])) as Blueprint["sections"];
  return {
    version: 1,
    design: { concept: "", mechanics: [], controls: [], objectives: [], interactions: [], sequence: [] },
    visual: {
      artDirection: "",
      characters: [],
      environments: [],
      camera: { kind: "third-person", back: 8, height: 3, side: 1, fov: 62, notes: "" },
      lighting: "",
      materials: [],
      postFx: [],
    },
    animation: { rigs: [], moves: [], transitions: [], advanced: [] },
    technical: {
      physics: "",
      collisions: "",
      navigation: "",
      sceneStructure: [],
      engine: chooseEngine({
        browser: true,
        dimension: "3d",
        skeletal: true,
        characters: 1,
        photoreal: false,
        metahuman: false,
        physics: "character",
        splats: false,
        multiplayer: false,
        nativeStores: false,
        xr: false,
        shaderArt: false,
      }),
      performance: { targetFps: 60, maxDrawCalls: 400, maxTriangles: 1_500_000, maxLoadSeconds: 8, device: "a mid laptop GPU (RTX 3050 class) and a recent phone" },
      multiplayer: "",
    },
    assets: { entries: [] },
    sections,
  };
}

export function newProject(input: {
  title: string;
  origin: Origin;
  now: string;
  mode?: RecreationMode;
  forWhom?: string;
  id?: string;
}): GameProject {
  return {
    id: input.id ?? slugify(input.title),
    title: input.title.trim(),
    createdAt: input.now,
    updatedAt: input.now,
    origin: input.origin,
    mode: input.mode ?? "creative",
    forWhom: input.forWhom,
    references: [],
    blueprint: emptyBlueprint(input.now, input.origin),
    runs: [],
    qa: [],
    issues: [],
    versions: [],
    requests: [],
  };
}

const STOP = new Set(["a", "an", "the", "game", "my", "of", "for", "and", "to", "make", "build", "me", "new", "please"]);

function words(s: string): string[] {
  return s.toLowerCase().replace(/['’]/g, "").split(/[^a-z0-9]+/).filter((w) => w.length > 1 && !STOP.has(w));
}

/**
 * Which existing project a request is about, if any. An exact id or title
 * wins; otherwise most of the title's words must appear in the request.
 */
export function matchProject(projects: GameProject[], text: string, id?: string): GameProject | undefined {
  if (id) {
    const byId = projects.find((p) => p.id === id);
    if (byId) return byId;
  }
  const t = text.toLowerCase().replace(/['’]/g, "");
  const exact = projects.find((p) => t.includes(p.title.toLowerCase().replace(/['’]/g, "")) || t.includes(p.id));
  if (exact) return exact;
  const want = new Set(words(text));
  let best: { p: GameProject; score: number } | undefined;
  for (const p of projects) {
    const tw = words(p.title);
    if (!tw.length) continue;
    const hit = tw.filter((w) => want.has(w)).length / tw.length;
    if (hit >= 0.75 && (!best || hit > best.score)) best = { p, score: hit };
  }
  return best?.p;
}

export interface Intake {
  project: GameProject;
  created: boolean;
}

/**
 * The single door. Jarvis and Claude Code both call this with a request; it
 * resumes the matching project or creates exactly one new one, and records
 * the request on it either way.
 */
export function intake(
  projects: GameProject[],
  req: { text: string; title?: string; id?: string; from: Origin; now: string; mode?: RecreationMode; forWhom?: string },
): Intake {
  const found = matchProject(projects, `${req.title ?? ""} ${req.text}`, req.id);
  if (found) {
    return {
      project: { ...found, updatedAt: req.now, requests: [...found.requests, { at: req.now, from: req.from, text: req.text }] },
      created: false,
    };
  }
  const title = req.title?.trim() || titleFrom(req.text);
  let id = slugify(title);
  const taken = new Set(projects.map((p) => p.id));
  for (let n = 2; taken.has(id); n++) id = `${slugify(title)}-${n}`;
  const p = newProject({ title, origin: req.from, now: req.now, mode: req.mode, forWhom: req.forWhom, id });
  p.requests.push({ at: req.now, from: req.from, text: req.text });
  return { project: p, created: true };
}

/** A short working title from a request, when none was given. */
export function titleFrom(text: string): string {
  const quoted = text.match(/["“]([^"”]{3,40})["”]/);
  if (quoted) return quoted[1];
  const called = text.match(/\b(?:called|named|titled)\s+([A-Z][\w'’ ]{2,40})/);
  if (called) return called[1].split(/\s+(?:for|with|where|that|about|in|on)\s+/)[0].trim();
  const w = words(text).slice(0, 4);
  return w.length ? w.map((x) => x[0].toUpperCase() + x.slice(1)).join(" ") : "Untitled game";
}

// ---- edits ----------------------------------------------------------------

export function touch(p: GameProject, now: string): GameProject {
  return { ...p, updatedAt: now };
}

/** Replace ONE blueprint section; the rest are untouched. */
export function setSection<K extends SectionId>(
  p: GameProject,
  id: K,
  value: Blueprint[K],
  by: string,
  now: string,
  note?: string,
): GameProject {
  const bp: Blueprint = {
    ...p.blueprint,
    [id]: value,
    version: p.blueprint.version + 1,
    sections: { ...p.blueprint.sections, [id]: { updatedAt: now, by, note } },
  };
  return { ...p, blueprint: bp, updatedAt: now };
}

export function addReference(p: GameProject, r: Reference, now: string): GameProject {
  const dupe = p.references.find((x) => (r.url && x.url === r.url) || (r.localPath && x.localPath === r.localPath));
  if (dupe) return p;
  return { ...p, references: [...p.references, r], updatedAt: now };
}

export function setAnalysis(p: GameProject, refId: string, a: ReferenceAnalysis, now: string): GameProject {
  return {
    ...p,
    references: p.references.map((r) => (r.id === refId ? { ...r, analysis: a } : r)),
    updatedAt: now,
  };
}

export function recordRun(p: GameProject, run: PlaytestRun): GameProject {
  return { ...p, runs: [...p.runs.filter((r) => r.id !== run.id), run].slice(-20), updatedAt: run.at };
}

export function recordQa(p: GameProject, qa: QaReport): GameProject {
  // Every critical/major problem becomes a tracked issue, so it cannot be
  // forgotten between rounds.
  const issues: Issue[] = [...p.issues];
  for (const pr of qa.problems) {
    if (pr.severity === "minor") continue;
    if (issues.some((i) => i.status === "open" && i.what === pr.what)) continue;
    issues.push({ id: `${qa.id}-${issues.length + 1}`, at: qa.at, severity: pr.severity, area: pr.axis, what: pr.what, status: "open" });
  }
  return { ...p, qa: [...p.qa.filter((q) => q.id !== qa.id), qa].slice(-20), issues, updatedAt: qa.at };
}

export function recordScorecard(p: GameProject, card: import("./scorecard").Scorecard): GameProject {
  return { ...p, scorecards: [...(p.scorecards ?? []).filter((c) => c.id !== card.id), card].slice(-20), updatedAt: card.at };
}

export function closeIssue(p: GameProject, id: string, status: "fixed" | "wont-fix", now: string, fixedIn?: string): GameProject {
  return { ...p, issues: p.issues.map((i) => (i.id === id ? { ...i, status, fixedIn } : i)), updatedAt: now };
}

export function addVersion(p: GameProject, v: Version): GameProject {
  return { ...p, versions: [...p.versions, v], updatedAt: v.at };
}

// ---- where it is, what's next --------------------------------------------

export function stageOf(p: GameProject): Stage {
  const gates = computeGates(p);
  const g = Object.fromEntries(gates.map((x) => [x.id, x.status]));
  if (p.references.length === 0 && !p.blueprint.design.concept) return "reference";
  if (p.references.some((r) => (r.kind === "video" || r.kind === "image") && !r.analysis)) return "analysis";
  if (g.reference !== "pass") return "blueprint";
  if (g.asset !== "pass") return "assets";
  const run = latestRun(p);
  if (!run) return "construction";
  if (g.construction !== "pass" || g.playable !== "pass") return "construction";
  if (!run.captures.length) return "capture";
  const qa = latestQa(p);
  if (!qa || qa.runId !== run.id) return "compare";
  if (g.visual !== "pass" || g.final !== "pass") return "improve";
  return "final";
}

/** One plain sentence: the next thing an agent should do on this project. */
export function nextStep(p: GameProject): string {
  const stage = stageOf(p);
  const gates = computeGates(p);
  const first = (id: string) => gates.find((g) => g.id === id)?.reasons[0];
  switch (stage) {
    case "reference":
      return "Add references: the brief, gameplay video, character and environment images.";
    case "analysis": {
      const r = p.references.find((x) => (x.kind === "video" || x.kind === "image") && !x.analysis);
      return `Send "${r?.title}" to Reverse Engineer Studio and save its analysis on the project.`;
    }
    case "blueprint":
      return `Finish the blueprint: ${first("reference") ?? "fill every section"}`;
    case "assets": {
      const s = summarize(p.blueprint.assets);
      return `Source the assets: ${first("asset") ?? `${s.missing.length} missing`}`;
    }
    case "construction":
      return latestRun(p)
        ? `Fix the build: ${first("playable") ?? first("construction")}`
        : "Build it, then run the playtest (tools/game-qa) so there is evidence.";
    case "capture":
      return "Run the playtest with captures on.";
    case "compare":
      return "Compare the newest run's captures with the reference frames and blueprint, and save the QA report.";
    case "improve": {
      const w = weakestAxes(latestQa(p));
      return `Improve: ${first("visual") ?? first("final") ?? w.map((x) => `${x.axis} ${x.score}`).join(", ")}`;
    }
    case "final":
      return "Every gate passes. Save a version.";
    default:
      return "Run the playtest (tools/game-qa) and record the evidence.";
  }
}

/** A compact plain-text brief of the whole project for an agent. */
export function projectBrief(p: GameProject): string {
  const gates = computeGates(p);
  const lines = [
    `GAME STUDIO PROJECT ${p.id} — ${p.title}${p.forWhom ? ` (for ${p.forWhom})` : ""}`,
    `Mode: ${p.mode === "faithful" ? "Faithful recreation" : "Creative improvement"} · Engine: ${p.blueprint.technical.engine.engine} · Stage: ${stageOf(p)} · Blueprint v${p.blueprint.version}`,
    p.playUrl ? `Plays at: ${p.playUrl}` : "",
    p.code ? `Code: ${Object.values(p.code).filter(Boolean).join(" · ")}` : "",
    `Next: ${nextStep(p)}`,
    "",
    "Gates:",
    ...gates.map((g) => `- ${g.label}: ${g.status}${g.reasons[0] ? ` — ${g.reasons[0]}` : ""}`),
    "",
    `Concept: ${p.blueprint.design.concept}`,
    `References: ${p.references.map((r) => `${r.title} (${r.kind}${r.analysis ? ", analysed" : ""})`).join("; ") || "none"}`,
    `Open issues: ${p.issues.filter((i) => i.status === "open").map((i) => `[${i.severity}] ${i.what}`).join("; ") || "none"}`,
  ];
  return lines.filter((l) => l !== "").join("\n");
}
