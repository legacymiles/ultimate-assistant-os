// ---------------------------------------------------------------------------
// Jarvis Tutorials — every state change, with no server and no DOM in sight.
//
// Two rules are enforced here rather than in the UI, so no screen can route
// around them:
//
//   1. Nothing publishes without a person's Approve. `publishedFor` reads
//      `status === "approved"`, and only `approve` sets it.
//   2. Editing an approved tutorial puts it back to draft. A tutorial someone
//      approved and then changed has not been approved — if that still
//      published, "approve" would mean nothing after the first press.
// ---------------------------------------------------------------------------

import { isFragile } from "./targets";
import type { Device, DraftSource, Progress, StudioDoc, Tutorial, TutorialStep } from "./types";

// The types travel with the functions that change them, so a caller needs one
// import rather than two.
export type { Device, DraftSource, HealthReport, Progress, Side, StepHealth, StudioDoc, Tutorial, TutorialStatus, TutorialStep } from "./types";

export const MAX_STEPS = 24;
export const MAX_TITLE = 70;
export const MAX_BODY = 420;
export const MAX_TUTORIALS = 200;

// ---------------------------------------------------------------------------
// Ids: made from the words, so a link to a tutorial survives a reload and a
// test can assert on them.
// ---------------------------------------------------------------------------

export function slugify(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
}

/** A free id built from the title: `set-up-notes`, then `-2`, `-3`. */
export function freeId(title: string, taken: Iterable<string>, fallback = "tutorial"): string {
  const used = new Set(taken);
  const base = slugify(title) || fallback;
  if (!used.has(base)) return base;
  for (let n = 2; n < 500; n = n + 1) if (!used.has(`${base}-${n}`)) return `${base}-${n}`;
  return `${base}-${used.size + 1}`;
}

/** `s1`, `s2`, … Stable across reordering, because progress points at them. */
export function nextStepId(steps: TutorialStep[]): string {
  const highest = steps.reduce((max, s) => {
    const m = /^s(\d+)$/.exec(s.id);
    return m ? Math.max(max, Number(m[1])) : max;
  }, 0);
  return `s${highest + 1}`;
}

// ---------------------------------------------------------------------------
// Reading whatever was stored, defensively. A document written by an older
// version, or half-written, must still open — a studio that throws on load
// loses every tutorial in it.
// ---------------------------------------------------------------------------

const str = (v: unknown, max: number): string => (typeof v === "string" ? v.trim().slice(0, max) : "");
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const when = (v: unknown): string => (typeof v === "string" && v ? v : new Date(0).toISOString());

function normalizeStep(raw: unknown, index: number, steps: TutorialStep[]): TutorialStep | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const title = str(r.title, MAX_TITLE);
  const body = str(r.body, MAX_BODY);
  if (!title && !body) return null;
  const id = str(r.id, 24) || `s${index + 1}`;
  const targets = list(r.targets)
    .map((t) => str(t, 300))
    .filter(Boolean)
    .slice(0, 6);
  const side = str(r.side, 10);
  const device = str(r.device, 10);
  return {
    id: steps.some((s) => s.id === id) ? nextStepId(steps) : id,
    title: title || "This step",
    body,
    targets,
    side: side === "top" || side === "right" || side === "left" || side === "over" ? side : "bottom",
    device: device === "phone" || device === "laptop" ? device : "any",
    ...(str(r.image, 500) ? { image: str(r.image, 500) } : {}),
    ...(str(r.missingNote, MAX_BODY) ? { missingNote: str(r.missingNote, MAX_BODY) } : {}),
    ...(str(r.path, 200) ? { path: str(r.path, 200) } : {}),
  };
}

export function normalizeTutorial(raw: unknown, taken: Iterable<string> = []): Tutorial | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const slug = str(r.slug, 80);
  if (!slug) return null;
  const title = str(r.title, MAX_TITLE) || `How to use ${slug}`;
  const steps: TutorialStep[] = [];
  for (const s of list(r.steps).slice(0, MAX_STEPS)) {
    const step = normalizeStep(s, steps.length, steps);
    if (step) steps.push(step);
  }
  const source = str(r.source, 10);
  const approvedAt = str(r.approvedAt, 40);
  // Approved is a word, not two: a document claiming status "approved" with
  // no approval time was not approved by anybody.
  const approved = r.status === "approved" && Boolean(approvedAt);
  return {
    id: str(r.id, 60) || freeId(title, taken, slug),
    slug,
    title,
    summary: str(r.summary, 300),
    steps,
    status: approved ? "approved" : "draft",
    source: source === "ai" || source === "hand" ? (source as DraftSource) : "offline",
    ...(approved ? { approvedAt } : {}),
    createdAt: when(r.createdAt),
    updatedAt: when(r.updatedAt),
    ...(str(r.note, 400) ? { note: str(r.note, 400) } : {}),
    keywords: list(r.keywords)
      .map((k) => str(k, 40).toLowerCase())
      .filter(Boolean)
      .slice(0, 12),
  };
}

function normalizeProgress(raw: unknown): Progress | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const tutorialId = str(r.tutorialId, 60);
  if (!tutorialId) return null;
  const index = typeof r.stepIndex === "number" && Number.isFinite(r.stepIndex) ? Math.max(0, Math.floor(r.stepIndex)) : 0;
  return {
    tutorialId,
    stepIndex: index,
    done: r.done === true,
    startedAt: when(r.startedAt),
    updatedAt: when(r.updatedAt),
    ...(str(r.completedAt, 40) ? { completedAt: str(r.completedAt, 40) } : {}),
    skipped: list(r.skipped)
      .map((s) => str(s, 24))
      .filter(Boolean)
      .slice(0, MAX_STEPS),
  };
}

export function normalizeDoc(raw: unknown): StudioDoc {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const tutorials: Tutorial[] = [];
  for (const t of list(r.tutorials).slice(0, MAX_TUTORIALS)) {
    const tutorial = normalizeTutorial(
      t,
      tutorials.map((x) => x.id),
    );
    if (tutorial) tutorials.push(tutorial);
  }
  const ids = new Set(tutorials.map((t) => t.id));
  const progress: Progress[] = [];
  // Progress for a deleted tutorial is noise; drop it on load.
  for (const p of list(r.progress)) {
    const row = normalizeProgress(p);
    if (row && ids.has(row.tutorialId)) progress.push(row);
  }
  const health = list(r.health).filter((h) => {
    if (!h || typeof h !== "object") return false;
    const id = (h as { tutorialId?: unknown }).tutorialId;
    return typeof id === "string" && ids.has(id);
  }) as StudioDoc["health"];
  return { tutorials, progress, health: health.slice(0, MAX_TUTORIALS) };
}

export const emptyDoc = (): StudioDoc => ({ tutorials: [], progress: [], health: [] });

// ---------------------------------------------------------------------------
// Is this tutorial fit to publish?
// ---------------------------------------------------------------------------

export interface Check {
  /** Things that stop an approval. */
  problems: string[];
  /** Things worth knowing that do not stop one. */
  warnings: string[];
  canApprove: boolean;
}

export function checkTutorial(t: Tutorial): Check {
  const problems: string[] = [];
  const warnings: string[] = [];
  if (!t.steps.length) problems.push("It has no steps yet.");
  if (!t.title.trim()) problems.push("It needs a title.");
  t.steps.forEach((s, i) => {
    const n = i + 1;
    if (!s.body.trim()) problems.push(`Step ${n} ("${s.title}") does not say what to do.`);
    if (!s.targets.length && !s.image && !/^(welcome|that is it|that's it|finish|done|you're done)/i.test(s.title)) {
      warnings.push(`Step ${n} ("${s.title}") points at nothing, so it shows as a note about the whole screen.`);
    }
    for (const sel of s.targets) {
      if (isFragile(sel)) warnings.push(`Step ${n} uses \`${sel}\`, which is shaky — a data-tutorial hook would hold.`);
    }
  });
  // Every step on one device only means a reader on the other sees nothing.
  const devices = new Set(t.steps.map((s) => s.device));
  if (t.steps.length && !devices.has("any") && devices.size === 1) {
    warnings.push(`Every step is marked "${[...devices][0]} only", so the other screen gets an empty tutorial.`);
  }
  return { problems, warnings, canApprove: problems.length === 0 };
}

// ---------------------------------------------------------------------------
// Changes
// ---------------------------------------------------------------------------

/** Any change to the words or the steps un-approves it. See the header. */
function redraft(t: Tutorial, now: string): Tutorial {
  const next = { ...t, status: "draft" as const, updatedAt: now };
  delete (next as { approvedAt?: string }).approvedAt;
  return next;
}

export interface NewTutorial {
  slug: string;
  title: string;
  summary?: string;
  steps?: TutorialStep[];
  source?: DraftSource;
  note?: string;
  keywords?: string[];
}

export function createTutorial(doc: StudioDoc, input: NewTutorial, now: string): { doc: StudioDoc; tutorial: Tutorial } {
  const tutorial: Tutorial = {
    id: freeId(
      input.title,
      doc.tutorials.map((t) => t.id),
      input.slug,
    ),
    slug: input.slug,
    title: input.title.trim().slice(0, MAX_TITLE) || `How to use ${input.slug}`,
    summary: (input.summary ?? "").trim().slice(0, 300),
    steps: (input.steps ?? []).slice(0, MAX_STEPS),
    status: "draft",
    source: input.source ?? "hand",
    createdAt: now,
    updatedAt: now,
    ...(input.note ? { note: input.note.slice(0, 400) } : {}),
    keywords: (input.keywords ?? [])
      .map((k) => k.toLowerCase().trim())
      .filter(Boolean)
      .slice(0, 12),
  };
  return { doc: { ...doc, tutorials: [tutorial, ...doc.tutorials] }, tutorial };
}

export function findTutorial(doc: StudioDoc, id: string): Tutorial | undefined {
  return doc.tutorials.find((t) => t.id === id);
}

type Patch = Partial<Pick<Tutorial, "title" | "summary" | "steps" | "keywords" | "note" | "source">>;

export function updateTutorial(doc: StudioDoc, id: string, patch: Patch, now: string): StudioDoc {
  return {
    ...doc,
    tutorials: doc.tutorials.map((t) => {
      if (t.id !== id) return t;
      const next: Tutorial = {
        ...t,
        ...(patch.title !== undefined ? { title: patch.title.trim().slice(0, MAX_TITLE) || t.title } : {}),
        ...(patch.summary !== undefined ? { summary: patch.summary.trim().slice(0, 300) } : {}),
        ...(patch.steps !== undefined ? { steps: patch.steps.slice(0, MAX_STEPS) } : {}),
        ...(patch.keywords !== undefined
          ? {
              keywords: patch.keywords
                .map((k) => k.toLowerCase().trim())
                .filter(Boolean)
                .slice(0, 12),
            }
          : {}),
        ...(patch.note !== undefined ? { note: patch.note.slice(0, 400) } : {}),
        ...(patch.source !== undefined ? { source: patch.source } : {}),
      };
      return redraft(next, now);
    }),
  };
}

export function approve(doc: StudioDoc, id: string, now: string): { doc: StudioDoc; error?: string } {
  const t = findTutorial(doc, id);
  if (!t) return { doc, error: "That tutorial is not here any more." };
  const check = checkTutorial(t);
  if (!check.canApprove) return { doc, error: check.problems[0] };
  return {
    doc: {
      ...doc,
      tutorials: doc.tutorials.map((x) => (x.id === id ? { ...x, status: "approved" as const, approvedAt: now, updatedAt: now } : x)),
    },
  };
}

/** Back to a draft. Readers stop seeing it at once; the words are kept. */
export function unapprove(doc: StudioDoc, id: string, now: string): StudioDoc {
  return { ...doc, tutorials: doc.tutorials.map((t) => (t.id === id ? redraft(t, now) : t)) };
}

export function removeTutorial(doc: StudioDoc, id: string): StudioDoc {
  return {
    tutorials: doc.tutorials.filter((t) => t.id !== id),
    progress: doc.progress.filter((p) => p.tutorialId !== id),
    health: doc.health.filter((h) => h.tutorialId !== id),
  };
}

// --- steps ---------------------------------------------------------------

export function blankStep(steps: TutorialStep[]): TutorialStep {
  return { id: nextStepId(steps), title: "", body: "", targets: [], side: "bottom", device: "any" };
}

export function addStep(doc: StudioDoc, id: string, now: string, step?: Partial<TutorialStep>): StudioDoc {
  const t = findTutorial(doc, id);
  if (!t || t.steps.length >= MAX_STEPS) return doc;
  const next = { ...blankStep(t.steps), ...step, id: nextStepId(t.steps) };
  return updateTutorial(doc, id, { steps: [...t.steps, next] }, now);
}

export function patchStep(doc: StudioDoc, id: string, stepId: string, patch: Partial<TutorialStep>, now: string): StudioDoc {
  const t = findTutorial(doc, id);
  if (!t) return doc;
  const steps = t.steps.map((s) => (s.id === stepId ? { ...s, ...patch, id: s.id } : s));
  return updateTutorial(doc, id, { steps }, now);
}

export function removeStep(doc: StudioDoc, id: string, stepId: string, now: string): StudioDoc {
  const t = findTutorial(doc, id);
  if (!t) return doc;
  return updateTutorial(
    doc,
    id,
    { steps: t.steps.filter((s) => s.id !== stepId) },
    now,
  );
}

export function moveStep(doc: StudioDoc, id: string, stepId: string, by: -1 | 1, now: string): StudioDoc {
  const t = findTutorial(doc, id);
  if (!t) return doc;
  const from = t.steps.findIndex((s) => s.id === stepId);
  const to = from + by;
  if (from < 0 || to < 0 || to >= t.steps.length) return doc;
  const steps = [...t.steps];
  const held = steps[to];
  steps[to] = steps[from];
  steps[from] = held;
  return updateTutorial(doc, id, { steps }, now);
}

// ---------------------------------------------------------------------------
// Reading: what a person actually gets
// ---------------------------------------------------------------------------

/** The steps this device sees, in order. */
export function stepsFor(t: Tutorial, device: Device): TutorialStep[] {
  if (device === "any") return t.steps;
  return t.steps.filter((s) => s.device === "any" || s.device === device);
}

/**
 * The tutorials a reader may be shown for one app: approved only, and only
 * those that still have a step on this device.
 */
export function publishedFor(doc: StudioDoc, slug: string, device: Device = "any"): Tutorial[] {
  return doc.tutorials
    .filter((t) => t.slug === slug && t.status === "approved" && stepsFor(t, device).length > 0)
    .map((t) => ({ ...t, steps: stepsFor(t, device) }))
    .sort((a, b) => (a.approvedAt ?? "").localeCompare(b.approvedAt ?? ""));
}

/** Every app slug that has at least one approved tutorial. */
export function appsWithTutorials(doc: StudioDoc): string[] {
  return [...new Set(doc.tutorials.filter((t) => t.status === "approved").map((t) => t.slug))].sort();
}

// ---------------------------------------------------------------------------
// Progress
// ---------------------------------------------------------------------------

export function progressFor(doc: StudioDoc, tutorialId: string): Progress | undefined {
  return doc.progress.find((p) => p.tutorialId === tutorialId);
}

export interface ProgressInput {
  tutorialId: string;
  stepIndex: number;
  done?: boolean;
  /**
   * Step ids skipped because their target was not on the page. One or many:
   * a tour reports every skip it made at once, and the runner coalesces its
   * writes, so the whole set travels together rather than one per request.
   */
  skipped?: string | string[];
}

export function recordProgress(doc: StudioDoc, input: ProgressInput, now: string): StudioDoc {
  if (!findTutorial(doc, input.tutorialId)) return doc;
  const existing = progressFor(doc, input.tutorialId);
  const arriving = typeof input.skipped === "string" ? [input.skipped] : (input.skipped ?? []);
  const skipped = [...new Set([...(existing?.skipped ?? []), ...arriving.filter(Boolean)])].slice(0, MAX_STEPS);
  const done = input.done === true || existing?.done === true;
  const next: Progress = {
    tutorialId: input.tutorialId,
    // Furthest reached, never backwards: re-reading step 2 of a tutorial you
    // finished must not look like you got stuck on step 2.
    stepIndex: Math.max(existing?.stepIndex ?? 0, Math.max(0, Math.floor(input.stepIndex))),
    done,
    startedAt: existing?.startedAt ?? now,
    updatedAt: now,
    ...(done ? { completedAt: existing?.completedAt ?? now } : {}),
    skipped,
  };
  return {
    ...doc,
    progress: existing ? doc.progress.map((p) => (p.tutorialId === input.tutorialId ? next : p)) : [...doc.progress, next],
  };
}

/** Where to pick up: the step to open on, and whether it is a resume. */
export function resumeAt(doc: StudioDoc, t: Tutorial, device: Device = "any"): { index: number; resuming: boolean } {
  const p = progressFor(doc, t.id);
  const count = stepsFor(t, device).length;
  if (!p || p.done || p.stepIndex <= 0 || p.stepIndex >= count) return { index: 0, resuming: false };
  return { index: p.stepIndex, resuming: true };
}

export function saveHealth(doc: StudioDoc, report: StudioDoc["health"][number]): StudioDoc {
  return { ...doc, health: [report, ...doc.health.filter((h) => h.tutorialId !== report.tutorialId)].slice(0, MAX_TUTORIALS) };
}
