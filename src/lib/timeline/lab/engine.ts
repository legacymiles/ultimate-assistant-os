// ---------------------------------------------------------------------------
// Build Lab — the pure engine behind Projects Timeline's App Design & Build Lab.
//
// One project's lab holds a structured spec (an opening sentence, twelve
// sections, a feature inventory with nine statuses), its version history, its
// clickable prototype and its conversation. The Master Remake Prompt is never
// stored as text: it is RENDERED whole from the spec every time, so it can
// never become an old prompt with patches appended to the end (the owner's
// rule 9: "do not simply append new instructions to an old prompt").
//
// Nothing here touches the network, the DOM or storage — useLab.ts does that —
// so every rule is covered by engine.test.ts.
// ---------------------------------------------------------------------------

export type LabKind = "app" | "website" | "game";

export const STATUSES = [
  "proposed",
  "approved",
  "designed",
  "prompted",
  "implemented",
  "verified",
  "needs-correction",
  "deferred",
  "removed",
] as const;
export type FeatureStatus = (typeof STATUSES)[number];

export const STATUS_LABEL: Record<FeatureStatus, string> = {
  proposed: "Proposed",
  approved: "Approved",
  designed: "Designed",
  prompted: "Prompted",
  implemented: "Implemented",
  verified: "Verified",
  "needs-correction": "Needs correction",
  deferred: "Deferred",
  removed: "Removed",
};

export const STATUS_MEANING: Record<FeatureStatus, string> = {
  proposed: "Suggested, not approved yet.",
  approved: "A confirmed requirement.",
  designed: "Its look and behaviour are settled.",
  prompted: "Written into the latest Master Remake Prompt.",
  implemented: "A coding agent says it is finished.",
  verified: "Tested and confirmed to work.",
  "needs-correction": "Built, but not the way the prompt says.",
  deferred: "Intentionally postponed.",
  removed: "Intentionally dropped.",
};

/** Statuses that make a feature part of the product the prompt describes. */
export const IN_PRODUCT: FeatureStatus[] = ["approved", "designed", "prompted", "implemented", "verified", "needs-correction"];

export const PRIORITIES = ["essential", "high", "advanced", "future"] as const;
export type Priority = (typeof PRIORITIES)[number];
export const PRIORITY_LABEL: Record<Priority, string> = {
  essential: "Essential",
  high: "High value",
  advanced: "Advanced",
  future: "Future",
};

export const SECTIONS = [
  { id: "overview", title: "Product overview", covers: "the product's name, what it is, what it is designed to achieve, who it is for, the main problems it solves, and the complete product vision" },
  { id: "design", title: "Design system", covers: "the visual identity, design references, colour palette, typography, component styling, layout, navigation, responsive behaviour, animations and interactions, and the design of each screen" },
  { id: "features", title: "Complete feature inventory", covers: "how the features fit together; the feature list itself is written out from the inventory under this section" },
  { id: "ux", title: "User experience", covers: "the user journeys, navigation paths, screen transitions, onboarding, settings, permissions, and the empty, loading and error states" },
  { id: "architecture", title: "System architecture", covers: "the frontend, backend, database, authentication, APIs, AI models, agents, outside integrations, storage and infrastructure" },
  { id: "connections", title: "Feature connections", covers: "how the modules talk to each other: shared data, events, dependencies and workflows" },
  { id: "workflows", title: "Automation and workflows", covers: "each complete workflow with its triggers, inputs, outputs, decisions, error handling and the point at which it counts as finished" },
  { id: "existing", title: "Existing functionality", covers: "what must be preserved when an existing project is improved: modules, routes, integrations, data and behaviour that must not break" },
  { id: "implementation", title: "Implementation requirements", covers: "the technical decisions, dependencies, build order, architectural constraints and performance expectations" },
  { id: "qa", title: "Quality assurance", covers: "the functional, visual, integration, responsive, security and performance testing that is required" },
  { id: "acceptance", title: "Acceptance criteria", covers: "what must actually work before each feature can be called complete" },
  { id: "delivery", title: "Final delivery", covers: "the expected deliverables, documentation, setup instructions, test results and known limitations" },
] as const;
export type SectionId = (typeof SECTIONS)[number]["id"];
export const SECTION_IDS = SECTIONS.map((s) => s.id) as SectionId[];

export interface LabFeature {
  id: string;
  name: string;
  purpose: string;
  /** What it does, in detail. */
  detail: string;
  /** Where it lives in the UI. */
  where: string;
  interactions: string;
  backend: string;
  dependsOn: string;
  integrations: string;
  tests: string;
  status: FeatureStatus;
  priority?: Priority;
  /** "now" or "later" — the recommendation's timing. */
  when?: "now" | "later";
  /** Why it was recommended, for a proposal. */
  why?: string;
  createdAt: string;
  updatedAt: string;
}

export interface LabVersion {
  n: number;
  at: string;
  summary: string;
  added: string[];
  modified: string[];
  removed: string[];
  opening: string;
  sections: Record<SectionId, string>;
  features: { name: string; status: FeatureStatus }[];
}

export interface LabMessage {
  id: string;
  role: "you" | "jarvis";
  text: string;
  at: string;
  /** The model that actually answered. */
  model?: string;
  /** The ladder's one line when it stepped down a brain. */
  note?: string;
  /** What this turn changed, one short line each. */
  changes?: string[];
  /** Names of features this turn proposed — the chat shows Approve / Reject on them. */
  proposed?: string[];
  error?: boolean;
}

export interface PrototypeShot {
  html: string;
  at: string;
  summary: string;
}

/** Something the owner showed the lab: a picture, a link or a note, and what to take from it. */
export interface LabReference {
  id: string;
  kind: "image" | "link" | "note";
  /** File name, page address or a few words. */
  name: string;
  url?: string;
  /** A downscaled JPEG data URL (image references only). */
  image?: string;
  /** What to take from it — the owner's words. */
  take: string;
  at: string;
}

export const MAX_REFERENCES = 12;
export const MAX_REFERENCE_IMAGES = 6;
/** ~600 KB of base64 per picture; the browser downscales well under it. */
export const MAX_REFERENCE_IMAGE_CHARS = 600_000;

export interface Lab {
  v: 1;
  projectId: string;
  name: string;
  kind: LabKind;
  /** "Create an app that…" */
  opening: string;
  sections: Record<SectionId, string>;
  features: LabFeature[];
  versions: LabVersion[];
  prototype: PrototypeShot | null;
  /** Earlier prototypes, newest first, for undo. */
  prototypeHistory: PrototypeShot[];
  messages: LabMessage[];
  /** Decisions still open. */
  decisions: string[];
  /** Recommendations the owner rejected — kept so they are not suggested again. */
  rejected: { name: string; at: string }[];
  /** Approvals made by button that the prompt's prose has not been rewritten for yet. */
  unfolded: string[];
  /** Pictures, links and notes the owner showed the lab (rule 5). */
  references?: LabReference[];
  /** Existing apps this product was started from. */
  basedOn?: { slug: string; title: string; at: string }[];
  updatedAt: string;
}

export const MAX_MESSAGES = 80;
export const MAX_VERSIONS = 30;
export const MAX_PROTOTYPES = 6;
export const MAX_PROTOTYPE_CHARS = 200_000;

// --- small helpers ----------------------------------------------------------

const blankSections = (): Record<SectionId, string> =>
  Object.fromEntries(SECTION_IDS.map((id) => [id, ""])) as Record<SectionId, string>;

export function uid(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

const clean = (v: unknown, max = 4000): string => (typeof v === "string" ? v.trim().slice(0, max) : "");
const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
export const isStatus = (v: unknown): v is FeatureStatus => typeof v === "string" && (STATUSES as readonly string[]).includes(v);
const isPriority = (v: unknown): v is Priority => typeof v === "string" && (PRIORITIES as readonly string[]).includes(v);

export function findFeature(lab: Lab, name: string): LabFeature | undefined {
  return lab.features.find((f) => sameName(f.name, name));
}

export function openingFor(kind: LabKind, what: string): string {
  const body = what.trim().replace(/\.$/, "");
  const noun = kind === "website" ? "a website" : kind === "game" ? "a game" : "an app";
  if (!body) return "";
  if (/^create (an app|a website|a game)\b/i.test(body)) return `${body}.`;
  const lowered = body.charAt(0).toLowerCase() + body.slice(1);
  return `Create ${noun} that ${lowered.replace(/^(an? )?(app|website|game) that /i, "")}.`;
}

export function blankFeature(name: string, status: FeatureStatus, now: string, extra: Partial<LabFeature> = {}): LabFeature {
  return {
    id: uid("f"),
    name: name.trim().slice(0, 120),
    purpose: "",
    detail: "",
    where: "",
    interactions: "",
    backend: "",
    dependsOn: "",
    integrations: "",
    tests: "",
    status,
    createdAt: now,
    updatedAt: now,
    ...extra,
  };
}

// --- seeding ----------------------------------------------------------------

export interface SeedInput {
  projectId: string;
  name: string;
  oneLiner: string;
  overview: string;
  /** Feature titles the project already lists (Projects Timeline's own Features). */
  projectFeatures: { title: string; description: string }[];
  /** The hub app's record, when the project is a catalog app. */
  record?: {
    whatItDoes: string;
    features: string[];
    mustKeep: string[];
    category: string;
    route: string;
    routes: string[];
    tables: string[];
  } | null;
  now: string;
}

/**
 * A lab's first state. A catalog app starts from its record (what it does,
 * its features as Implemented, what must keep working), so the 58 apps that
 * already exist never open on a blank page.
 */
export function seedLab(s: SeedInput): Lab {
  const r = s.record ?? null;
  // A catalog app's category says what it is; only a new project is guessed from its words.
  const said = r ? r.category : s.oneLiner;
  const kind: LabKind = /^websites?\b|\bwebsite\b/i.test(said) && (r ? /^websites?$/i.test(r.category) : true) ? "website" : /\bgames?\b/i.test(said) ? "game" : "app";
  const sections = blankSections();
  sections.overview = [s.overview || r?.whatItDoes || ""].filter(Boolean).join("\n\n").trim();
  if (r) {
    sections.existing = [
      `This is an existing app in the Ultimate Assistant OS hub at ${r.route}. Everything below must keep working after any change.`,
      ...r.mustKeep.map((m) => `- ${m}`),
    ].join("\n");
    const arch: string[] = [];
    if (r.routes.length) arch.push(`Server routes today: ${r.routes.slice(0, 12).join(", ")}.`);
    if (r.tables.length) arch.push(`Database tables today: ${r.tables.slice(0, 12).join(", ")}.`);
    sections.architecture = arch.join("\n");
  }
  const features: LabFeature[] = [];
  const add = (title: string, detail: string, status: FeatureStatus) => {
    const name = title.replace(/\s*\(.*?\)\s*$/, "").replace(/\s+—.*$/, "").trim().slice(0, 90);
    if (!name || features.some((f) => sameName(f.name, name))) return;
    features.push(blankFeature(name, status, s.now, { detail: detail.slice(0, 1200) }));
  };
  // A record's features exist in code; Projects Timeline's own list is what
  // the owner wrote down — both are real, neither is verified yet.
  for (const f of r?.features ?? []) add(f.split(/ — | - /)[0] ?? f, f, "implemented");
  for (const f of s.projectFeatures) add(f.title, f.description, r ? "implemented" : "approved");

  return {
    v: 1,
    projectId: s.projectId,
    name: s.name,
    kind,
    opening: openingFor(kind, s.oneLiner),
    sections,
    features,
    versions: [],
    prototype: null,
    prototypeHistory: [],
    messages: [],
    decisions: [],
    rejected: [],
    unfolded: [],
    updatedAt: s.now,
  };
}

// --- counting ---------------------------------------------------------------

export function statusCounts(lab: Lab): Record<FeatureStatus, number> {
  const out = Object.fromEntries(STATUSES.map((s) => [s, 0])) as Record<FeatureStatus, number>;
  for (const f of lab.features) out[f.status] += 1;
  return out;
}

export function currentVersion(lab: Lab): number {
  return lab.versions.length ? lab.versions[lab.versions.length - 1].n : 0;
}

// --- the Master Remake Prompt -------------------------------------------------

/**
 * How the receiving coding agent must work — the owner's rule 11, fixed text,
 * written into every prompt's Implementation requirements.
 */
export const IMPLEMENTATION_PROTOCOL = `How to build this. Read this whole prompt before you start. Inspect the existing codebase before changing anything, and work out its architecture and what already works. Compare the current application against every requirement here, list what is missing and anything that conflicts, and write a detailed implementation plan. Preserve everything that already works. Build the approved design and functionality, and connect real backend services and APIs wherever this prompt asks for them — never a fake button or a placeholder in place of working functionality. Test each feature and the connections between features, look at the rendered interface against the design described here and fix every visual and functional difference, then run a final audit against this prompt and report what is verified, what is unfinished and what is blocked.

How to save effort. Do not ask questions this prompt already answers. Do not rewrite working code without a reason, change unrelated modules or add dependencies you do not need; reuse the components and infrastructure that already exist. Work systematically rather than making random interface adjustments, raise major blockers early, batch related changes, and never claim a feature works without having tested it. The goal is the intended result with as few rounds of correction as possible.`;

function featureBlock(f: LabFeature): string {
  const lines = [`### ${f.name}`, `Status: ${STATUS_LABEL[f.status]}.`];
  const field = (label: string, v: string) => {
    if (v.trim()) lines.push(`${label}: ${v.trim()}`);
  };
  field("Purpose", f.purpose);
  field("What it does", f.detail);
  field("Where it appears", f.where);
  field("How people use it", f.interactions);
  field("Backend", f.backend);
  field("Depends on", f.dependsOn);
  field("Integrations", f.integrations);
  field("How to test it", f.tests);
  return lines.join("\n");
}

const NOT_YET = "(Not specified yet.)";

/** The whole document, rendered from the spec. One coherent document, every time. */
export function renderMasterPrompt(lab: Lab, at?: { version: number; date: string }): string {
  const version = at?.version ?? currentVersion(lab);
  const date = at?.date ?? (lab.versions[lab.versions.length - 1]?.at ?? lab.updatedAt).slice(0, 10);
  const out: string[] = [];
  out.push(`# ${lab.name} — Master Remake Prompt`);
  out.push(`Version ${version || "draft"} · updated ${date}. This is the one authoritative description of the product; any older copy is out of date.`);
  out.push(lab.opening.trim() || openingFor(lab.kind, lab.name) || NOT_YET);

  SECTIONS.forEach((s, i) => {
    out.push(`## ${i + 1}. ${s.title}`);
    const body = lab.sections[s.id]?.trim();
    if (s.id === "features") {
      if (body) out.push(body);
      const live = lab.features.filter((f) => IN_PRODUCT.includes(f.status));
      out.push(live.length ? live.map(featureBlock).join("\n\n") : "No approved features yet.");
      const later = lab.features.filter((f) => f.status === "deferred");
      if (later.length) out.push(`Deferred — do not build these now: ${later.map((f) => f.name).join(", ")}.`);
      const dropped = lab.features.filter((f) => f.status === "removed");
      if (dropped.length) out.push(`Removed on purpose — do not build these: ${dropped.map((f) => f.name).join(", ")}.`);
      return;
    }
    if (s.id === "implementation") {
      out.push(body || NOT_YET);
      out.push(IMPLEMENTATION_PROTOCOL);
      return;
    }
    if (s.id === "acceptance") {
      out.push(body || NOT_YET);
      const fix = lab.features.filter((f) => f.status === "needs-correction");
      if (fix.length) out.push(`These are built but wrong, and must be corrected before anything is called finished: ${fix.map((f) => f.name).join(", ")}.`);
      return;
    }
    out.push(body || NOT_YET);
  });

  const refs = lab.references ?? [];
  if (refs.length || lab.basedOn?.length) {
    out.push("## Reference material");
    if (lab.basedOn?.length) out.push(`Started from the existing ${lab.basedOn.length === 1 ? "app" : "apps"} ${lab.basedOn.map((b) => `${b.title} (${b.slug})`).join(", ")} in the Ultimate Assistant OS hub. Read ${lab.basedOn.length === 1 ? "its" : "their"} code and docs/apps record before building; reuse what fits.`);
    let pic = 0;
    for (const r of refs) {
      const what = r.take.trim() ? ` — take from it: ${r.take.trim()}` : "";
      if (r.kind === "image") out.push(`- Picture ${++pic}, "${r.name}"${what}`);
      else if (r.kind === "link") out.push(`- Link ${r.url ?? r.name}${what}`);
      else out.push(`- Note: ${r.name}${what}`);
    }
  }

  if (lab.decisions.length) {
    out.push("## Open decisions");
    out.push(lab.decisions.map((d) => `- ${d}`).join("\n"));
  }
  return out.join("\n\n");
}

// --- the audit (rule 6) -------------------------------------------------------

export interface AuditItem {
  level: "block" | "warn";
  text: string;
  /** Where to fix it. */
  at: "opening" | SectionId | "inventory" | "prototype" | "decisions";
}

export function audit(lab: Lab): AuditItem[] {
  const items: AuditItem[] = [];
  if (!/^create (an app|a website|a game) that\b/i.test(lab.opening.trim())) {
    items.push({ level: "block", at: "opening", text: 'The prompt must open with "Create an app that…", "Create a website that…" or "Create a game that…".' });
  }
  for (const s of SECTIONS) {
    if (s.id === "features") continue;
    const body = lab.sections[s.id]?.trim() ?? "";
    if (body.length < 40) {
      items.push({ level: s.id === "existing" ? "warn" : "block", at: s.id, text: `${s.title} is ${body ? "too thin" : "empty"} — it should cover ${s.covers}.` });
    }
  }
  const live = lab.features.filter((f) => IN_PRODUCT.includes(f.status));
  if (!live.length) items.push({ level: "block", at: "inventory", text: "No feature is approved yet, so there is nothing to build." });
  for (const f of live) {
    const missing = [!f.detail.trim() && "what it does", !f.where.trim() && "where it appears", !f.tests.trim() && "how to test it"].filter(Boolean);
    if (missing.length) items.push({ level: "warn", at: "inventory", text: `${f.name}: say ${missing.join(", ")}.` });
  }
  const proposed = lab.features.filter((f) => f.status === "proposed");
  if (proposed.length) items.push({ level: "warn", at: "inventory", text: `${proposed.length} suggestion${proposed.length === 1 ? " is" : "s are"} still waiting for approve or reject: ${proposed.map((f) => f.name).join(", ")}.` });
  const unverified = lab.features.filter((f) => f.status === "implemented");
  if (unverified.length) items.push({ level: "warn", at: "inventory", text: `${unverified.length} implemented but not verified — never treat these as done: ${unverified.slice(0, 6).map((f) => f.name).join(", ")}${unverified.length > 6 ? "…" : ""}.` });
  const backendy = live.some((f) => f.backend.trim());
  if (backendy && (lab.sections.architecture?.trim().length ?? 0) < 40) {
    items.push({ level: "block", at: "architecture", text: "Some features need a backend, but System architecture does not say what it is." });
  }
  if (lab.unfolded.length) items.push({ level: "block", at: "inventory", text: `Approved by button but not folded into the prompt's prose yet: ${lab.unfolded.join(", ")}.` });
  // Rule 9: nothing silently disappears between versions.
  const prev = lab.versions[lab.versions.length - 1];
  if (prev) {
    for (const old of prev.features) {
      if (!lab.features.some((f) => sameName(f.name, old.name))) {
        items.push({ level: "block", at: "inventory", text: `"${old.name}" was in version ${prev.n} and has vanished without being removed on purpose.` });
      }
    }
  }
  if (!lab.prototype) items.push({ level: "warn", at: "prototype", text: "There is no prototype yet — ask Jarvis to build one so the design can be seen, not just read." });
  if (lab.decisions.length) items.push({ level: "warn", at: "decisions", text: `${lab.decisions.length} decision${lab.decisions.length === 1 ? " is" : "s are"} still open.` });
  return items;
}

export const readyToHandOff = (lab: Lab) => !audit(lab).some((i) => i.level === "block");

// --- versions (rule 10) ---------------------------------------------------------

function snapshot(lab: Lab, n: number, at: string, summary: string, added: string[], modified: string[], removed: string[]): LabVersion {
  return {
    n,
    at,
    summary,
    added,
    modified,
    removed,
    opening: lab.opening,
    sections: { ...lab.sections },
    features: lab.features.map((f) => ({ name: f.name, status: f.status })),
  };
}

/** Records a new version of the whole prompt. Every confirmed change goes through here. */
export function commitVersion(lab: Lab, at: string, summary: string, added: string[] = [], modified: string[] = [], removed: string[] = []): Lab {
  const n = currentVersion(lab) + 1;
  const versions = [...lab.versions, snapshot(lab, n, at, summary, added, modified, removed)].slice(-MAX_VERSIONS);
  return { ...lab, versions, updatedAt: at };
}

/** A version as a lab, so the same renderer shows any of them. */
export function labAtVersion(lab: Lab, n: number): Lab | null {
  const v = lab.versions.find((x) => x.n === n);
  if (!v) return null;
  const features = v.features.map((f) => {
    const now = findFeature(lab, f.name);
    return now ? { ...now, status: f.status } : blankFeature(f.name, f.status, v.at);
  });
  return { ...lab, opening: v.opening, sections: { ...v.sections }, features, decisions: [] };
}

export interface DiffLine {
  kind: "same" | "add" | "del";
  text: string;
}

/** A line diff (longest common subsequence). Small inputs only — a prompt, not a codebase. */
export function diffLines(before: string, after: string): DiffLine[] {
  const a = before.split("\n");
  const b = after.split("\n");
  if (a.length * b.length > 4_000_000) {
    return [...a.map((text) => ({ kind: "del" as const, text })), ...b.map((text) => ({ kind: "add" as const, text }))];
  }
  const dp: number[][] = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i -= 1) {
    for (let j = b.length - 1; j >= 0; j -= 1) {
      dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }
  const out: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      out.push({ kind: "same", text: a[i] });
      i += 1;
      j += 1;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      out.push({ kind: "del", text: a[i] });
      i += 1;
    } else {
      out.push({ kind: "add", text: b[j] });
      j += 1;
    }
  }
  while (i < a.length) out.push({ kind: "del", text: a[i++] });
  while (j < b.length) out.push({ kind: "add", text: b[j++] });
  return out;
}

// --- direct edits (buttons, not the model) --------------------------------------

export function setStatus(lab: Lab, name: string, status: FeatureStatus, at: string): Lab {
  const f = findFeature(lab, name);
  if (!f || f.status === status) return lab;
  const features = lab.features.map((x) => (x.id === f.id ? { ...x, status, updatedAt: at } : x));
  const unfolded =
    f.status === "proposed" && status === "approved"
      ? [...lab.unfolded.filter((u) => !sameName(u, f.name)), f.name]
      : lab.unfolded.filter((u) => !sameName(u, f.name) || status === "approved");
  const next = { ...lab, features, unfolded, updatedAt: at };
  // A suggestion becoming a requirement (or leaving the product) changes the prompt: new version.
  const changesPrompt = IN_PRODUCT.includes(status) !== IN_PRODUCT.includes(f.status) || status === "deferred" || status === "removed";
  return changesPrompt ? commitVersion(next, at, `${f.name}: ${STATUS_LABEL[f.status]} → ${STATUS_LABEL[status]}`, [], [f.name]) : next;
}

/** Rejecting a suggestion takes it out of the inventory and remembers it was rejected. */
export function rejectFeature(lab: Lab, name: string, at: string): Lab {
  const f = findFeature(lab, name);
  if (!f || f.status !== "proposed") return lab;
  return {
    ...lab,
    features: lab.features.filter((x) => x.id !== f.id),
    rejected: [...lab.rejected.filter((r) => !sameName(r.name, name)), { name: f.name, at }].slice(-100),
    updatedAt: at,
  };
}

export function editFeature(lab: Lab, id: string, patch: Partial<Omit<LabFeature, "id" | "createdAt">>, at: string): Lab {
  const f = lab.features.find((x) => x.id === id);
  if (!f) return lab;
  const next = { ...lab, features: lab.features.map((x) => (x.id === id ? { ...x, ...patch, updatedAt: at } : x)), updatedAt: at };
  return IN_PRODUCT.includes(f.status) ? commitVersion(next, at, `Edited ${f.name} by hand`, [], [f.name]) : next;
}

export function addFeatureByHand(lab: Lab, name: string, at: string): Lab {
  if (!name.trim() || findFeature(lab, name)) return lab;
  const f = blankFeature(name, "approved", at);
  return commitVersion({ ...lab, features: [...lab.features, f], updatedAt: at }, at, `Added ${f.name} by hand`, [f.name]);
}

export function editSection(lab: Lab, id: SectionId | "opening", text: string, at: string): Lab {
  const value = text.trim();
  if (id === "opening") {
    if (value === lab.opening) return lab;
    return commitVersion({ ...lab, opening: value, updatedAt: at }, at, "Rewrote the opening by hand");
  }
  if (value === (lab.sections[id] ?? "")) return lab;
  const title = SECTIONS.find((s) => s.id === id)?.title ?? id;
  return commitVersion({ ...lab, sections: { ...lab.sections, [id]: value }, updatedAt: at }, at, `Rewrote ${title} by hand`);
}

export function restorePrototype(lab: Lab, index: number, at: string): Lab {
  const shot = lab.prototypeHistory[index];
  if (!shot) return lab;
  const history = [...(lab.prototype ? [lab.prototype] : []), ...lab.prototypeHistory.filter((_, i) => i !== index)].slice(0, MAX_PROTOTYPES);
  return { ...lab, prototype: { ...shot, at }, prototypeHistory: history, updatedAt: at };
}

export function addMessage(lab: Lab, m: LabMessage): Lab {
  return { ...lab, messages: [...lab.messages, m].slice(-MAX_MESSAGES), updatedAt: m.at };
}

// --- one model turn ---------------------------------------------------------------

export interface TurnFeature {
  name: string;
  purpose?: string;
  detail?: string;
  where?: string;
  interactions?: string;
  backend?: string;
  dependsOn?: string;
  integrations?: string;
  tests?: string;
  why?: string;
  priority?: Priority;
  when?: "now" | "later";
}

/** What the model answers with each turn. Every field but `reply` is optional. */
export interface Turn {
  reply: string;
  kind?: LabKind;
  opening?: string;
  sections: Partial<Record<SectionId, string>>;
  proposals: TurnFeature[];
  featureEdits: TurnFeature[];
  statusChanges: { name: string; status: FeatureStatus }[];
  prototype?: string;
  decisions?: string[];
  summary?: string;
}

/** The JSON object inside whatever the model said, or null. */
function jsonIn(text: string): Record<string, unknown> | null {
  const t = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "");
  const start = t.indexOf("{");
  const end = t.lastIndexOf("}");
  if (start < 0) return null;
  const asObject = (raw: string) => {
    const v = JSON.parse(raw) as unknown;
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  };
  try {
    if (end <= start) throw new Error("cut off");
    return asObject(t.slice(start, end + 1));
  } catch {
    // Free models writing 40k characters of JSON slip: a stray "}" that ends
    // the answer halfway, or an answer cut off at the token limit. Mend the
    // brackets once and try again before giving up on the turn.
    try {
      return asObject(repairJson(t.slice(start)));
    } catch {
      return null;
    }
  }
}

/**
 * Mends the bracket mistakes models make in long JSON, reading strings
 * properly so nothing inside a string (the prototype's HTML) is touched:
 * drops a closer that closes nothing or ends the answer while more keys
 * follow, and closes whatever a cut-off answer left open.
 */
export function repairJson(t: string): string {
  let out = "";
  const stack: string[] = [];
  let inStr = false;
  let esc = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (inStr) {
      if (esc) {
        esc = false;
        // \' and friends are not JSON escapes: keep the character, drop the slash.
        out += '"\\/bfnrtu'.includes(c) ? "\\" + c : c;
      } else if (c === "\\") esc = true;
      else if (c === '"') {
        inStr = false;
        out += c;
      } else if (c < " ") out += c === "\n" ? "\\n" : c === "\t" ? "\\t" : c === "\r" ? "\\r" : ""; // raw line breaks in a string
      else out += c;
      continue;
    }
    if (c === '"') {
      inStr = true;
      out += c;
    } else if (c === "{" || c === "[") {
      stack.push(c === "{" ? "}" : "]");
      out += c;
    } else if (c === "}" || c === "]") {
      if (stack[stack.length - 1] !== c) continue; // closes nothing that is open
      if (stack.length === 1 && /^\s*,\s*"/.test(t.slice(i + 1))) continue; // ends the answer while more keys follow
      stack.pop();
      out += c;
      if (!stack.length) return out;
    } else {
      out += c;
    }
  }
  if (inStr) out += '"'; // a dangling backslash was never written, so this closes cleanly
  out = out.replace(/,\s*$/, "");
  while (stack.length) out += stack.pop();
  return out;
}

function turnFeature(v: unknown): TurnFeature | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  const name = clean(o.name, 120);
  if (!name) return null;
  const out: TurnFeature = { name };
  for (const k of ["purpose", "detail", "where", "interactions", "backend", "dependsOn", "integrations", "tests", "why"] as const) {
    const s = clean(o[k], 3000);
    if (s) out[k] = s;
  }
  if (isPriority(o.priority)) out.priority = o.priority;
  if (o.when === "now" || o.when === "later") out.when = o.when;
  return out;
}

/**
 * Reads a model's answer. A model that ignored the JSON contract still gets
 * its words shown — as the reply, changing nothing — rather than an error.
 */
/**
 * The words of an answer that is JSON we could not read: its "reply" string
 * when one can be found, else the text itself. Keeps 40k characters of raw
 * JSON out of the chat (and out of the history the next turn is sent).
 */
export function plainReply(text: string): string {
  const t = text.trim();
  if (!/^(```(json)?\s*)?\{\s*"reply"/i.test(t)) return t;
  const m = t.match(/"reply"\s*:\s*"((?:[^"\\]|\\.)*)"/);
  if (!m) return "Jarvis answered, but the answer could not be read. Ask again.";
  try {
    return plainReply(JSON.parse(`"${m[1]}"`) as string);
  } catch {
    return m[1];
  }
}

export function parseTurn(text: string, depth = 0): Turn {
  const o = jsonIn(text);
  if (!o) return { reply: plainReply(text) || "(no answer)", sections: {}, proposals: [], featureEdits: [], statusChanges: [] };
  // A model copying an earlier mistake nests a whole answer inside "reply".
  if (depth < 2 && typeof o.reply === "string" && /^\s*\{\s*"reply"/.test(o.reply)) {
    const inner = parseTurn(o.reply, depth + 1);
    const outer = parseTurn(JSON.stringify({ ...o, reply: "" }), depth + 1);
    return {
      ...outer,
      ...inner,
      sections: { ...outer.sections, ...inner.sections },
      proposals: inner.proposals.length ? inner.proposals : outer.proposals,
      featureEdits: inner.featureEdits.length ? inner.featureEdits : outer.featureEdits,
      statusChanges: inner.statusChanges.length ? inner.statusChanges : outer.statusChanges,
    };
  }
  const sections: Partial<Record<SectionId, string>> = {};
  // A section the model left at the top level (its "sections" object closed
  // too early) still counts; the "sections" object wins when both have one.
  for (const source of [o, o.sections]) {
    if (!source || typeof source !== "object") continue;
    for (const [k, v] of Object.entries(source as Record<string, unknown>)) {
      if ((SECTION_IDS as string[]).includes(k)) {
        const s = clean(v, 20_000);
        if (s) sections[k as SectionId] = s;
      }
    }
  }
  const list = (v: unknown) => (Array.isArray(v) ? v.map(turnFeature).filter((f): f is TurnFeature => f !== null).slice(0, 30) : []);
  const statusChanges = Array.isArray(o.statusChanges)
    ? (o.statusChanges as unknown[])
        .map((s) => (s && typeof s === "object" ? (s as Record<string, unknown>) : null))
        .filter((s): s is Record<string, unknown> => s !== null && Boolean(clean(s.name)) && isStatus(s.status))
        .map((s) => ({ name: clean(s.name, 120), status: s.status as FeatureStatus }))
        .slice(0, 40)
    : [];
  const proto = typeof o.prototype === "string" && /<(html|body|div|main|!doctype)/i.test(o.prototype) ? o.prototype.slice(0, MAX_PROTOTYPE_CHARS) : undefined;
  const kind = o.kind === "app" || o.kind === "website" || o.kind === "game" ? o.kind : undefined;
  return {
    reply: clean(o.reply, 6000) || "Done.",
    ...(kind ? { kind } : {}),
    ...(clean(o.opening) ? { opening: clean(o.opening, 1200) } : {}),
    sections,
    proposals: list(o.proposals),
    featureEdits: list(o.featureEdits),
    statusChanges,
    ...(proto ? { prototype: proto } : {}),
    ...(Array.isArray(o.decisions) ? { decisions: (o.decisions as unknown[]).map((d) => clean(d, 400)).filter(Boolean).slice(0, 20) } : {}),
    ...(clean(o.summary) ? { summary: clean(o.summary, 200) } : {}),
  };
}

function patchOf(t: TurnFeature): Partial<LabFeature> {
  const p: Partial<LabFeature> = {};
  for (const k of ["purpose", "detail", "where", "interactions", "backend", "dependsOn", "integrations", "tests", "why", "priority", "when"] as const) {
    if (t[k] !== undefined) (p as Record<string, unknown>)[k] = t[k];
  }
  return p;
}

/**
 * Applies a turn. Proposals land as Proposed (never as requirements — rule 2);
 * anything that changes the product itself records a new version of the whole
 * prompt (rule 9). Returns the new lab and one short line per change.
 */
export function applyTurn(lab: Lab, turn: Turn, at: string): { lab: Lab; changes: string[]; proposed: string[] } {
  let next: Lab = { ...lab, sections: { ...lab.sections }, features: [...lab.features] };
  const changes: string[] = [];
  const added: string[] = [];
  const modified: string[] = [];
  const removed: string[] = [];
  const proposed: string[] = [];

  if (turn.kind && turn.kind !== next.kind) {
    next.kind = turn.kind;
    changes.push(`It is now ${turn.kind === "app" ? "an app" : `a ${turn.kind}`}`);
  }
  if (turn.opening && turn.opening !== next.opening) {
    next.opening = turn.opening;
    changes.push("Opening rewritten");
  }
  for (const [id, text] of Object.entries(turn.sections) as [SectionId, string][]) {
    if (text && text !== next.sections[id]) {
      next.sections[id] = text;
      changes.push(`${SECTIONS.find((s) => s.id === id)?.title ?? id} rewritten`);
    }
  }
  for (const p of turn.proposals) {
    if (findFeature(next, p.name) || next.rejected.some((r) => sameName(r.name, p.name))) continue;
    next.features.push(blankFeature(p.name, "proposed", at, patchOf(p)));
    proposed.push(p.name);
  }
  if (proposed.length) changes.push(`${proposed.length} feature${proposed.length === 1 ? "" : "s"} proposed`);
  for (const e of turn.featureEdits) {
    const f = findFeature(next, e.name);
    if (!f) {
      next.features.push(blankFeature(e.name, "approved", at, patchOf(e)));
      added.push(e.name);
      continue;
    }
    next.features = next.features.map((x) => (x.id === f.id ? { ...x, ...patchOf(e), updatedAt: at } : x));
    modified.push(f.name);
  }
  if (added.length) changes.push(`Added ${added.join(", ")}`);
  if (modified.length) changes.push(`Detailed ${modified.join(", ")}`);
  for (const c of turn.statusChanges) {
    const f = findFeature(next, c.name);
    if (!f || f.status === c.status) continue;
    next.features = next.features.map((x) => (x.id === f.id ? { ...x, status: c.status, updatedAt: at } : x));
    if (c.status === "removed") removed.push(f.name);
    else if (!modified.includes(f.name)) modified.push(f.name);
    changes.push(`${f.name} → ${STATUS_LABEL[c.status]}`);
  }
  if (turn.decisions) {
    next.decisions = turn.decisions;
  }
  if (turn.prototype) {
    next.prototypeHistory = [...(next.prototype ? [next.prototype] : []), ...next.prototypeHistory].slice(0, MAX_PROTOTYPES);
    next.prototype = { html: turn.prototype, at, summary: turn.summary ?? "Prototype updated" };
    changes.push("Prototype updated");
  }

  const productChanged = changes.some((c) => c !== "Prototype updated" && !/proposed$/.test(c));
  // The prose was rewritten this turn, so button approvals are folded in.
  if (Object.keys(turn.sections).length) next.unfolded = [];
  next.updatedAt = at;
  if (productChanged) next = commitVersion(next, at, turn.summary ?? changes.join(" · "), added, modified, removed);
  return { lab: next, changes, proposed };
}

// --- the prototype frame ---------------------------------------------------------

/**
 * The prototype is the model's own HTML, so it runs in an iframe with
 * `sandbox="allow-scripts"` and no `allow-same-origin` — an opaque origin that
 * cannot read the hub's cookies or storage. This adds a Content Security Policy
 * as the first thing in <head> so it cannot call out to the network either:
 * its buttons work, nothing leaves the frame.
 */
export const PROTOTYPE_CSP =
  "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com data:; img-src data: blob: https:; media-src data: blob: https:; connect-src 'none'; form-action 'none'; base-uri 'none'; frame-src 'none'";

export function prototypeDoc(html: string): string {
  let doc = html.slice(0, MAX_PROTOTYPE_CHARS).replace(/<meta[^>]+http-equiv=["']?(refresh|content-security-policy)["']?[^>]*>/gi, "");
  const csp = `<meta http-equiv="Content-Security-Policy" content="${PROTOTYPE_CSP}">`;
  if (/<head[^>]*>/i.test(doc)) doc = doc.replace(/<head[^>]*>/i, (m) => `${m}${csp}`);
  else if (/<html[^>]*>/i.test(doc)) doc = doc.replace(/<html[^>]*>/i, (m) => `${m}<head>${csp}</head>`);
  else doc = `<!doctype html><html><head>${csp}<meta charset="utf-8"></head><body>${doc}</body></html>`;
  if (!/^\s*<!doctype/i.test(doc)) doc = `<!doctype html>${doc}`;
  return doc;
}

// --- hand-off ------------------------------------------------------------------

/**
 * Handing the prompt to a coding agent: every approved or designed feature is
 * now in the prompt that left the lab, so it becomes Prompted (rule 5).
 */
export function markPrompted(lab: Lab, at: string): Lab {
  const moving = lab.features.filter((f) => f.status === "approved" || f.status === "designed");
  if (!moving.length) return lab;
  const features = lab.features.map((f) => (moving.includes(f) ? { ...f, status: "prompted" as const, updatedAt: at } : f));
  return commitVersion({ ...lab, features, updatedAt: at }, at, `Handed off — ${moving.length} feature${moving.length === 1 ? "" : "s"} now Prompted`, [], moving.map((f) => f.name));
}

// --- start from an existing app ------------------------------------------------

export interface AppBase {
  slug: string;
  title: string;
  category: string;
  route: string;
  whatItDoes: string;
  features: string[];
  mustKeep: string[];
  routes: string[];
  tables: string[];
}

const thin = (t: string | undefined) => (t ?? "").trim().length < 40;

/**
 * Uses an existing app as the starting point. Adds what the app does and its
 * features, and fills only what is still empty — nothing the owner or Jarvis
 * wrote is overwritten, and a feature already in the lab is left as it is.
 * When the lab IS that app, its features count as built (Implemented);
 * otherwise they are Approved for the new product, to keep or drop.
 */
export function startFromApp(lab: Lab, app: AppBase, at: string, sameApp = false): { lab: Lab; added: string[]; filled: string[] } {
  const status: FeatureStatus = sameApp ? "implemented" : "approved";
  const features = [...lab.features];
  const added: string[] = [];
  for (const line of app.features) {
    const name = (line.split(/ — | - /)[0] ?? line).replace(/\s*\(.*?\)\s*$/, "").trim().slice(0, 90);
    if (!name || features.some((f) => sameName(f.name, name)) || lab.rejected.some((r) => sameName(r.name, name))) continue;
    features.push(blankFeature(name, status, at, { detail: line.slice(0, 1200), ...(sameApp ? {} : { why: `Carried over from ${app.title}.` }) }));
    added.push(name);
  }
  const sections = { ...lab.sections };
  const filled: string[] = [];
  const fill = (id: SectionId, text: string) => {
    if (!text.trim() || !thin(sections[id])) return;
    sections[id] = [sections[id]?.trim(), text.trim()].filter(Boolean).join("\n\n");
    filled.push(SECTIONS.find((x) => x.id === id)?.title ?? id);
  };
  fill("overview", sameApp ? app.whatItDoes : `Starts from ${app.title} (${app.route}): ${app.whatItDoes}`);
  fill(
    "existing",
    [
      sameApp ? `This is an existing app in the Ultimate Assistant OS hub at ${app.route}. Everything below must keep working after any change.` : `Carried over from ${app.title} — keep these working unless this prompt says otherwise:`,
      ...app.mustKeep.map((m) => `- ${m}`),
    ].join("\n"),
  );
  const arch: string[] = [];
  if (app.routes.length) arch.push(`${sameApp ? "Server routes today" : `${app.title}'s server routes, to reuse where they fit`}: ${app.routes.slice(0, 12).join(", ")}.`);
  if (app.tables.length) arch.push(`${sameApp ? "Database tables today" : `${app.title}'s tables`}: ${app.tables.slice(0, 12).join(", ")}.`);
  fill("architecture", arch.join("\n"));
  const category = app.category.toLowerCase();
  const kind: LabKind = lab.features.length || lab.versions.length ? lab.kind : /^websites?$/.test(category) ? "website" : /\bgames?\b/.test(category) ? "game" : lab.kind;
  const opening = lab.opening.trim() ? lab.opening : openingFor(kind, sameApp ? app.whatItDoes : `works like ${app.title}: ${app.whatItDoes}`);
  const basedOn = [...(lab.basedOn ?? []).filter((b) => b.slug !== app.slug), { slug: app.slug, title: app.title, at }];
  const next: Lab = { ...lab, kind, opening, sections, features, basedOn, updatedAt: at };
  // Nothing new: remember the app as a source, but no empty prompt version.
  if (!added.length && !filled.length && opening === lab.opening) return { lab: next, added, filled };
  return {
    lab: commitVersion(next, at, `Started from ${app.title}: ${added.length} feature${added.length === 1 ? "" : "s"} added${filled.length ? `, filled ${filled.join(", ")}` : ""}`, added),
    added,
    filled,
  };
}

// --- references (rule 5) ---------------------------------------------------------

export type NewReference = Omit<LabReference, "id" | "at">;

/** Why a reference can't be added, or null when it can. */
export function referenceRefusal(lab: Lab, r: NewReference): string | null {
  const refs = lab.references ?? [];
  if (refs.length >= MAX_REFERENCES) return `The lab holds ${MAX_REFERENCES} references. Remove one first.`;
  if (r.kind === "image") {
    if (!r.image?.startsWith("data:image/")) return "That file isn't a picture.";
    if (r.image.length > MAX_REFERENCE_IMAGE_CHARS) return "That picture is too big even after shrinking it.";
    if (refs.filter((x) => x.kind === "image").length >= MAX_REFERENCE_IMAGES) return `Up to ${MAX_REFERENCE_IMAGES} pictures. Remove one first.`;
  }
  if (r.kind === "link" && !/^https?:\/\/\S+$/i.test(r.url ?? "")) return "That doesn't look like a web address. It should start with https://";
  if (r.kind === "note" && !r.name.trim()) return "Type the note first.";
  if (r.kind === "link" && refs.some((x) => x.kind === "link" && x.url === r.url)) return "That link is already a reference.";
  return null;
}

export function addReference(lab: Lab, r: NewReference, at: string): Lab {
  if (referenceRefusal(lab, r)) return lab;
  const ref: LabReference = { ...r, id: uid("r"), name: r.name.trim().slice(0, 200), take: r.take.trim().slice(0, 600), at };
  return { ...lab, references: [...(lab.references ?? []), ref], updatedAt: at };
}

export function editReference(lab: Lab, id: string, take: string, at: string): Lab {
  return { ...lab, references: (lab.references ?? []).map((r) => (r.id === id ? { ...r, take: take.trim().slice(0, 600) } : r)), updatedAt: at };
}

export function removeReference(lab: Lab, id: string, at: string): Lab {
  return { ...lab, references: (lab.references ?? []).filter((r) => r.id !== id), updatedAt: at };
}

/** The pictures, in the order the prompt numbers them. */
export function referenceImages(lab: Lab): string[] {
  return (lab.references ?? []).filter((r) => r.kind === "image" && r.image).map((r) => r.image as string);
}

