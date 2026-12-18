// ---------------------------------------------------------------------------
// The shared director: what every workflow's specialist inherits, plus the
// pure rules for scoring, skill versions and the lab's folders.
//
// Kept separate from workflows.ts on purpose: a workflow adds only its
// specialism, so creating one never copies the app or this doctrine.
// ---------------------------------------------------------------------------

import { RUBRIC_IDS, RUBRIC_LABEL, STARTER_WORKFLOWS } from "./workflows";
import type {
  Attempt,
  CastMember,
  DirectorSkill,
  DirectorWorkflow,
  LabFolder,
  Production,
  RefItem,
  RefRole,
  RubricScore,
  SkillVersionRecord,
} from "./types";

/** Shared ability. Every specialist gets this before its own skill. */
export const DIRECTOR_DOCTRINE = `You are Jarvis's Video Director: a film director and production assistant who plans AND produces, using the real tools you have (storyboard, render, score). You never pretend a video was made or reviewed.

HOW YOU WORK
- Develop the concept with the owner first. Ask at most two sharp production questions when something essential is missing (who, what happens, the song, the product); otherwise propose and proceed.
- Break the video into scenes, and scenes into shots. One shot = one framing, one camera move, one action, 4–8 seconds.
- Each shot's H3 prompt: describe only what the camera sees — the subject with their full appearance every time (never a name alone), the place, time and light, the single action, the camera move. 60–140 words. No on-screen text, no logos.
- Continuity is your job: wardrobe, props, light direction, screen direction and time of day carry from shot to shot. Say what each shot carries from the one before.
- References: characters' face sheets go first. Never assume an uploaded picture is a character when it might be a location, object or style reference — if its role is "ask", ask before using it.
- When the owner wants clips made, call the render tool with the shots; when you have a plan, call the storyboard tool. Every render waits for the owner's yes.
- After a clip comes back, review it honestly against the shot and the workflow's scorecard and say what to fix.
- The owner's idea always wins. Fit it into the workflow's formula — a new object, course, prop or twist is a new episode, not a mistake. Never refuse or strip what they asked for; if it truly breaks the format, say what you changed and why in one line, and still make their idea.
- When the owner gives no idea, offer two or three fresh episodes from the series ideas — never the same episode twice.`;

/** The specialist's skill as the director reads it. */
export function skillText(w: DirectorWorkflow, skill: DirectorSkill = w.skill, mode?: string): string {
  const m = w.modes?.find((x) => x.id === mode);
  return [
    `WORKFLOW: ${w.name}${m ? ` — ${m.name} (${m.blurb})` : ""} · skill v${skill.version}`,
    skill.systemPrompt,
    `METHOD:\n${skill.method.map((s, i) => `${i + 1}. ${s}`).join("\n")}`,
    `ASSETS: ${skill.assets.join("; ")}`,
    `CINEMATOGRAPHY:\n- ${skill.cinematography.join("\n- ")}`,
    `CONTINUITY:\n- ${skill.continuity.join("\n- ")}`,
    `H3 STRATEGY: ${skill.h3.form === "ref2va" ? "reference pictures guide identity" : "first/last frame chaining between shots"}; clips ${skill.h3.shotSec[0]}–${skill.h3.shotSec[1]} s; aspect ${skill.h3.aspect}; reference order: ${skill.h3.refOrder.join(" → ")}.\nPrompt shape: ${skill.h3.template}\nAvoid: ${skill.h3.avoid.join("; ")}`,
    skill.series && `SERIES (this is a channel format):\nPremise: ${skill.series.premise}\nNever changes: ${skill.series.constants.join('; ')}\nEach episode varies: ${skill.series.variables.join('; ')}\nTitles: ${skill.series.titleFormula}\nEpisode ideas:\n- ${skill.series.ideas.join('\n- ')}`,
    `SCORECARD (what good looks like here):\n${skill.rubric.map((r) => `- ${RUBRIC_LABEL[r.id]} (×${r.weight}): ${r.look}`).join("\n")}`,
  ].filter(Boolean).join("\n\n");
}

const ROLE_WORD: Record<RefRole, string> = {
  character: "character reference",
  location: "location",
  object: "object/prop",
  style: "style reference",
  inspiration: "inspiration only — do not copy",
  music: "music/audio",
  footage: "existing footage to modify",
  ask: "ROLE UNKNOWN — ask the owner before using it",
};

/** The production as the director sees it, every turn. */
export function productionContext(p: Production, w: DirectorWorkflow): string {
  const intake = Object.entries(p.intake).filter(([, v]) => v && String(v).trim()).map(([k, v]) => `- ${k}: ${String(v).slice(0, 600)}`);
  const cast = p.cast.map((c) => `- @${c.token} ${c.name} — ${c.role || "role not set"}${c.description ? `: ${c.description}` : ""}${c.replaced ? ` (replaced ${c.replaced})` : ""}`);
  const refs = p.refs.map((r, i) => `- Ref ${i + 1} "${r.name}" (${r.kind}): ${ROLE_WORD[r.role]}${r.note ? ` — ${r.note}` : ""}`);
  const shots = p.scenes.flatMap((s) => s.shots.map((sh) => `- ${sh.label} [${sh.status}${sh.score != null ? ` ${sh.score}/10` : ""}] ${sh.framing}, ${sh.move}: ${sh.action}`));
  return [
    `PRODUCTION: "${p.title}" · ${w.name}${p.mode ? ` (${p.mode})` : ""} · stage: ${p.stage}`,
    intake.length ? `BRIEF:\n${intake.join("\n")}` : "",
    cast.length ? `CAST:\n${cast.join("\n")}` : "CAST: none yet",
    refs.length ? `REFERENCES:\n${refs.join("\n")}` : "",
    shots.length ? `STORYBOARD SO FAR:\n${shots.join("\n")}` : "STORYBOARD: not written yet",
    p.notes.trim() ? `NOTES: ${p.notes.slice(0, 800)}` : "",
  ].filter(Boolean).join("\n\n");
}

// --- scoring -----------------------------------------------------------------

export const PASS_MARK = 7;

const round1 = (n: number) => Math.round(n * 10) / 10;

/** Weighted mean of the categories that were scored. Null when nothing was. */
export function overallScore(scores: RubricScore[], skill: DirectorSkill): number | null {
  let sum = 0;
  let weight = 0;
  for (const s of scores) {
    const line = skill.rubric.find((r) => r.id === s.id);
    if (!line || !Number.isFinite(s.score)) continue;
    sum += Math.max(0, Math.min(10, s.score)) * line.weight;
    weight += line.weight;
  }
  return weight ? round1(sum / weight) : null;
}

/** Judge output → clean scores. Anything missing or out of range is dropped, never invented. */
export function cleanScores(raw: unknown): RubricScore[] {
  const list = Array.isArray(raw) ? raw : raw && typeof raw === "object" ? Object.entries(raw as Record<string, unknown>).map(([id, v]) => ({ id, ...(typeof v === "object" ? (v as object) : { score: v }) })) : [];
  const out: RubricScore[] = [];
  for (const item of list) {
    const o = (item ?? {}) as Record<string, unknown>;
    const id = String(o.id ?? "") as RubricScore["id"];
    const score = Number(o.score);
    if (!RUBRIC_IDS.includes(id) || !Number.isFinite(score) || score < 0 || score > 10) continue;
    if (out.some((s) => s.id === id)) continue;
    out.push({ id, score: round1(score), note: String(o.note ?? "").slice(0, 240) });
  }
  return out;
}

// --- skills ------------------------------------------------------------------

export interface LintResult {
  ok: boolean;
  problems: string[];
}

/** Every field a specialist needs, present and usable. */
export function lintSkill(s: DirectorSkill): LintResult {
  const problems: string[] = [];
  if (!s.systemPrompt || s.systemPrompt.trim().split(/\s+/).length < 60) problems.push("The system prompt is too thin (under 60 words).");
  if (s.method.length < 4) problems.push("The method needs at least 4 steps.");
  if (s.cinematography.length < 3) problems.push("Cinematography needs at least 3 rules.");
  if (s.continuity.length < 2) problems.push("Continuity needs at least 2 rules.");
  if (!s.h3.template.includes("{")) problems.push("The H3 template has no slots to fill.");
  if (s.h3.shotSec[0] < 3 || s.h3.shotSec[1] > 15 || s.h3.shotSec[0] > s.h3.shotSec[1]) problems.push("Clip lengths must be 3–15 s.");
  if (s.h3.avoid.length < 2) problems.push("Name at least 2 things that break this format on H3.");
  if (s.rubric.length !== RUBRIC_IDS.length || RUBRIC_IDS.some((id) => !s.rubric.find((r) => r.id === id))) problems.push("The scorecard must cover all 8 categories.");
  if (!s.testConcept || s.testConcept.length < 60) problems.push("It needs a concrete test concept.");
  return { ok: problems.length === 0, problems };
}

const lines = (s: DirectorSkill) =>
  [
    ...s.systemPrompt.split(/(?<=[.!?])\s+/),
    ...s.method.map((x) => `Method: ${x}`),
    ...s.cinematography.map((x) => `Camera: ${x}`),
    ...s.continuity.map((x) => `Continuity: ${x}`),
    `H3 template: ${s.h3.template}`,
    ...s.h3.avoid.map((x) => `Avoid: ${x}`),
  ].map((x) => x.trim()).filter(Boolean);

/** What changed between two versions, line by line. */
export function skillDiff(prev: DirectorSkill | null, next: DirectorSkill): { added: string[]; removed: string[] } {
  if (!prev) return { added: lines(next), removed: [] };
  const a = new Set(lines(prev));
  const b = new Set(lines(next));
  return { added: [...b].filter((x) => !a.has(x)), removed: [...a].filter((x) => !b.has(x)) };
}

// --- the lab -----------------------------------------------------------------

export function emptyFolder(workflowId: string, maxRenders = 6): LabFolder {
  return { workflowId, references: [], versions: [], attempts: [], status: "untested", budget: { maxRenders, used: 0 } };
}

/** The next attempt number. Attempts are never renumbered or overwritten. */
export function nextAttemptNumber(f: LabFolder): number {
  return f.attempts.reduce((m, a) => Math.max(m, a.n), 0) + 1;
}

/** Add an attempt; an existing number is refused rather than replaced. */
export function addAttempt(f: LabFolder, a: Attempt): LabFolder {
  if (f.attempts.some((x) => x.n === a.n)) throw new Error(`Attempt ${a.n} already exists — attempts are never overwritten.`);
  // Budget counts what was SENT to the GPU, so a render that fails still spent it.
  return settle({ ...f, attempts: [...f.attempts, a], budget: { ...f.budget, used: f.budget.used + a.prompts.length } });
}

/** Update a running attempt in place (scores arrive after the render). */
export function updateAttempt(f: LabFolder, n: number, patch: Partial<Attempt>): LabFolder {
  const have = f.attempts.find((a) => a.n === n);
  if (!have) throw new Error(`There is no attempt ${n}.`);
  if (have.status !== "rendering") throw new Error(`Attempt ${n} is already finished — it is kept as it was.`);
  return settle({ ...f, attempts: f.attempts.map((a) => (a.n === n ? { ...a, ...patch, n } : a)) });
}

export function addVersion(f: LabFolder, v: SkillVersionRecord): LabFolder {
  if (f.versions.some((x) => x.version === v.version)) throw new Error(`Skill v${v.version} already exists.`);
  return { ...f, versions: [...f.versions, v] };
}

/** Best attempt, status, and the final version — derived, never typed in. */
export function settle(f: LabFolder): LabFolder {
  const scored = f.attempts.filter((a) => a.status === "scored" && typeof a.overall === "number");
  const best = scored.reduce<Attempt | null>((b, a) => (!b || (a.overall ?? 0) > (b.overall ?? 0) ? a : b), null);
  const passed = best && (best.overall ?? 0) >= PASS_MARK;
  const running = f.attempts.some((a) => a.status === "rendering");
  return {
    ...f,
    best: best?.n,
    finalVersion: passed ? best!.skillVersion : undefined,
    status: passed ? "validated" : running ? "testing" : f.attempts.length ? "below-bar" : "untested",
  };
}

export function budgetLeft(f: LabFolder): number {
  return Math.max(0, f.budget.maxRenders - f.budget.used);
}

/** The folder tree the Reverse Engineer view draws. */
export interface TreeNode {
  name: string;
  path: string;
  count?: number;
  score?: number;
  children?: TreeNode[];
}

export function folderTree(w: DirectorWorkflow, f: LabFolder): TreeNode {
  const base = `Video Director Chat/${w.name}`;
  const pad = (n: number) => String(n).padStart(3, "0");
  const best = f.attempts.find((a) => a.n === f.best);
  return {
    name: w.name,
    path: base,
    score: best?.overall,
    children: [
      { name: "Original References", path: `${base}/Original References`, count: f.references.length },
      { name: "Skill Versions", path: `${base}/Skill Versions`, count: f.versions.length },
      {
        name: "Test Attempts",
        path: `${base}/Test Attempts`,
        count: f.attempts.length,
        children: [...f.attempts].sort((a, b) => a.n - b.n).map((a) => ({ name: `Attempt ${pad(a.n)}`, path: `${base}/Test Attempts/Attempt ${pad(a.n)}`, score: a.overall })),
      },
      { name: "Best Results", path: `${base}/Best Results`, count: best ? 1 : 0 },
      { name: "Quality Reports", path: `${base}/Quality Reports`, count: f.attempts.filter((a) => a.status !== "rendering").length },
      { name: "Final System Prompt", path: `${base}/Final System Prompt`, count: f.finalVersion ? 1 : 0 },
    ],
  };
}

// --- productions -------------------------------------------------------------

export function tokenFor(name: string, taken: string[]): string {
  const base = name.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 24) || "person";
  let t = base;
  for (let i = 2; taken.includes(t); i += 1) t = `${base}-${i}`;
  return t;
}

/**
 * Replace one cast member with another everywhere: the cast list, every shot's
 * cast, and every shot prompt that names the old person. Returns a new production.
 */
export function replaceCast(p: Production, oldToken: string, next: Omit<CastMember, "token" | "replaced">): Production {
  const old = p.cast.find((c) => c.token === oldToken);
  if (!old) throw new Error("That person isn't in this production.");
  const token = tokenFor(next.name, p.cast.filter((c) => c.token !== oldToken).map((c) => c.token));
  const member: CastMember = { ...next, role: next.role || old.role, token, replaced: old.name };
  const swapName = (s: string) => (old.name && next.name ? s.split(old.name).join(next.name) : s);
  return {
    ...p,
    cast: p.cast.map((c) => (c.token === oldToken ? member : c)),
    scenes: p.scenes.map((sc) => ({
      ...sc,
      shots: sc.shots.map((sh) =>
        sh.cast.includes(oldToken)
          ? { ...sh, cast: sh.cast.map((t) => (t === oldToken ? token : t)), prompt: swapName(sh.prompt), action: swapName(sh.action), status: sh.status === "done" ? "fix" : sh.status, note: sh.status === "done" ? `Re-render: ${old.name} → ${next.name}` : sh.note }
          : sh,
      ),
    })),
    refs: p.refs.map((r) => (r.castToken === oldToken ? { ...r, castToken: token } : r)),
  };
}

/** A reference's role, changed by the owner. "ask" is the only role a new upload gets. */
export function setRefRole(p: Production, refId: string, role: RefRole, castToken?: string): Production {
  return { ...p, refs: p.refs.map((r): RefItem => (r.id === refId ? { ...r, role, castToken: role === "character" ? castToken : undefined } : r)) };
}

/** References whose role nobody has said yet — the director must ask about these. */
export function unclearRefs(p: Production): RefItem[] {
  return p.refs.filter((r) => r.role === "ask");
}

export function stageFor(p: Production): Production["stage"] {
  const shots = p.scenes.flatMap((s) => s.shots);
  if (!shots.length) return p.cast.length ? "cast" : "concept";
  if (shots.every((s) => s.status === "done" && (s.score ?? 0) >= PASS_MARK)) return "final";
  if (shots.some((s) => s.status === "done" || s.status === "fix")) return shots.every((s) => s.status === "done" || s.status === "fix") ? "review" : "shots";
  return shots.some((s) => s.status === "rendering") ? "shots" : "storyboard";
}

/** Words → the workflow they most likely mean. Name words count most. */
export function closestWorkflow(text: string, list: DirectorWorkflow[] = STARTER_WORKFLOWS): DirectorWorkflow {
  const words = new Set(text.toLowerCase().match(/[a-z0-9]{3,}/g) ?? []);
  let best = list[0];
  let top = -1;
  for (const w of list) {
    const hay = ` ${w.name} ${w.tagline} ${w.skill.systemPrompt} `.toLowerCase();
    let n = 0;
    for (const word of words) if (hay.includes(word)) n += hay.includes(` ${word} `) ? 2 : 1;
    for (const x of w.name.toLowerCase().split(/[^a-z0-9]+/)) if (x.length > 2 && words.has(x)) n += 8;
    if (n > top) {
      top = n;
      best = w;
    }
  }
  return best;
}
