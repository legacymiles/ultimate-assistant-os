// ---------------------------------------------------------------------------
// The production knowledge base — pure rules.
//
// Entries are deduplicated by kind + title, so studying the same trick twice
// strengthens one entry (more evidence) instead of making two. Retrieval is by
// production type first: the chat for a music video is handed music-video
// technique and the failures that hit music videos, never the whole pile.
// ---------------------------------------------------------------------------

import {
  CONFIDENCE_RANK,
  KIND_LABEL,
  PRODUCTION_LABEL,
  PRODUCTION_TYPES,
  type Confidence,
  type KnowledgeDoc,
  type KnowledgeEntry,
  type KnowledgeEvidence,
  type KnowledgeKind,
  type ProductionType,
  type StudyMeta,
} from "./types";

export const MAX_ENTRIES = 600;
export const MAX_STUDIES = 200;
const MAX_EVIDENCE = 12;

const KINDS: readonly KnowledgeKind[] = ["technique", "failure", "example", "template", "workflow", "capability"];
const CONFIDENCES: readonly Confidence[] = ["hypothesis", "tested", "proven", "retired"];

/** Words that point at each production type. Checked as whole words / phrases. */
const TYPE_WORDS: Record<ProductionType, string[]> = {
  "funny-3d": ["funny 3d", "3d animation", "pixar", "cartoon", "animated", "3d", "claymation", "comedy animation"],
  "character-swap": ["swap", "replace", "character replacement", "face swap", "viggle", "recast", "put me in", "as me"],
  reaction: ["reaction", "react", "reacting", "reacts", "surprised", "scared", "shocked"],
  commentary: ["commentary", "narrat*", "voiceover", "voice over", "roast", "storytime", "explains", "talks over"],
  cinematic: ["cinematic", "hollywood", "film look", "real footage", "camera footage", "transform*", "documentary", "luxury commercial"],
  "short-film": ["short film", "story", "film about", "drama", "narrative", "episode"],
  "music-video": ["music video", "song", "lyrics", "visualizer", "rapper", "singer"],
  suspense: ["suspense", "thriller", "horror", "scary", "creepy", "tension", "high-suspense"],
  action: ["action", "fight", "chase", "explosion", "stunt", "battle"],
  "social-short": ["short", "tiktok", "reel", "reels", "shorts", "viral", "social"],
  recreation: ["like this", "recreate", "remake", "same as", "copy this", "something like", "in the style of"],
  captions: ["subtitle", "subtitles", "caption", "captions", "transcribe", "text overlay"],
  meme: ["meme", "memes", "image macro"],
};

const now = () => new Date().toISOString();

export function normTitle(s: string): string {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Whole word or phrase; a trailing "*" makes it a stem ("narrat*" matches narrator, narration). */
function hasWord(text: string, word: string): boolean {
  const stem = word.endsWith("*");
  const esc = (stem ? word.slice(0, -1) : word).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(?<![a-z0-9])${esc}${stem ? "" : "(?![a-z0-9])"}`, "i").test(text);
}

/** Production types a piece of text is about, most specific first. */
export function typesIn(text: string): ProductionType[] {
  const t = ` ${text.toLowerCase()} `;
  const hits: Array<[ProductionType, number]> = [];
  for (const type of PRODUCTION_TYPES) {
    const n = TYPE_WORDS[type].filter((w) => hasWord(t, w)).length;
    if (n) hits.push([type, n]);
  }
  return hits.sort((a, b) => b[1] - a[1]).map(([type]) => type);
}

export function isProductionType(x: unknown): x is ProductionType {
  return typeof x === "string" && (PRODUCTION_TYPES as readonly string[]).includes(x);
}

/** The production types a Studio card serves, from its words. Falls back to social-short. */
export function typesForWorkflow(w: { id: string; name: string; blurb?: string; category?: string; keywords?: string[] }): ProductionType[] {
  const found = typesIn([w.id.replace(/-/g, " "), w.name, w.blurb ?? "", w.category ?? "", ...(w.keywords ?? [])].join(" "));
  return found.length ? found.slice(0, 3) : ["social-short"];
}

const clip = (s: unknown, n: number) => (typeof s === "string" ? s.replace(/\s+/g, " ").trim().slice(0, n) : "");
const list = (x: unknown, n: number, each: number): string[] =>
  Array.isArray(x) ? [...new Set(x.map((v) => clip(v, each).toLowerCase()).filter(Boolean))].slice(0, n) : [];

export interface LessonInput {
  kind: KnowledgeKind;
  title: string;
  body: string;
  types: ProductionType[];
  engines: string[];
  confidence?: Confidence;
}

/** Make untrusted input (a model's answer, an API body) into a lesson, or null. */
export function cleanLesson(raw: unknown): LessonInput | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const kind = KINDS.includes(r.kind as KnowledgeKind) ? (r.kind as KnowledgeKind) : "technique";
  const title = clip(r.title, 140);
  const body = typeof r.body === "string" ? r.body.trim().slice(0, 1500) : "";
  if (title.length < 4 || body.length < 8) return null;
  const types = Array.isArray(r.types) ? [...new Set(r.types.filter(isProductionType))] : [];
  return {
    kind,
    title,
    body,
    types: types.length ? types : typesIn(`${title} ${body}`).slice(0, 2),
    engines: list(r.engines, 6, 30),
    ...(CONFIDENCES.includes(r.confidence as Confidence) ? { confidence: r.confidence as Confidence } : {}),
  };
}

export function newEntryId(): string {
  return `k_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36).slice(-4)}`;
}

/**
 * Add what was learned. The same kind + title strengthens the entry that is
 * already there (more evidence, more types) rather than making a duplicate.
 * A retired entry is never revived by re-learning it — it stays retired, with
 * the new sighting recorded, so the owner can see it keeps coming up.
 */
export function addLesson(
  doc: KnowledgeDoc,
  lesson: LessonInput,
  evidence: Omit<KnowledgeEvidence, "at">,
  by: KnowledgeEntry["createdBy"],
  at = now(),
): { entry: KnowledgeEntry; created: boolean } {
  const key = normTitle(lesson.title);
  const found = doc.entries.find((e) => e.kind === lesson.kind && normTitle(e.title) === key);
  const ev: KnowledgeEvidence = { ...evidence, at };
  if (found) {
    found.types = [...new Set([...found.types, ...lesson.types])];
    found.engines = [...new Set([...found.engines, ...lesson.engines])];
    if (!found.evidence.some((e) => e.source === ev.source && e.ref && e.ref === ev.ref)) {
      found.evidence = [ev, ...found.evidence].slice(0, MAX_EVIDENCE);
    }
    // A longer, fuller instruction replaces a thin one; never the other way.
    if (lesson.body.length > found.body.length * 1.3 && found.confidence !== "retired") found.body = lesson.body;
    if (lesson.confidence && CONFIDENCE_RANK[lesson.confidence] > CONFIDENCE_RANK[found.confidence] && found.confidence !== "retired") {
      found.confidence = lesson.confidence;
    }
    found.updatedAt = at;
    return { entry: found, created: false };
  }
  const entry: KnowledgeEntry = {
    id: newEntryId(),
    kind: lesson.kind,
    title: lesson.title,
    body: lesson.body,
    types: lesson.types,
    engines: lesson.engines,
    confidence: lesson.confidence ?? "hypothesis",
    evidence: [ev],
    uses: 0,
    createdBy: by,
    createdAt: at,
    updatedAt: at,
  };
  doc.entries.unshift(entry);
  prune(doc);
  return { entry, created: true };
}

/** Over the cap, the least useful go first: retired, then untested and never used, oldest first. */
function prune(doc: KnowledgeDoc) {
  if (doc.entries.length <= MAX_ENTRIES) return;
  const weight = (e: KnowledgeEntry) => CONFIDENCE_RANK[e.confidence] * 10 + Math.min(e.uses, 9) + (e.confidence === "retired" ? -100 : 0);
  const keep = [...doc.entries].sort((a, b) => weight(b) - weight(a) || b.updatedAt.localeCompare(a.updatedAt)).slice(0, MAX_ENTRIES);
  const ids = new Set(keep.map((e) => e.id));
  doc.entries = doc.entries.filter((e) => ids.has(e.id));
}

/** Move an entry's trust level, with the reason recorded as evidence. */
export function setConfidence(doc: KnowledgeDoc, id: string, confidence: Confidence, note: string, source: KnowledgeEvidence["source"], at = now()): KnowledgeEntry | null {
  const e = doc.entries.find((x) => x.id === id);
  if (!e || !CONFIDENCES.includes(confidence)) return null;
  e.confidence = confidence;
  e.evidence = [{ source, note: clip(note, 400) || `Marked ${confidence}.`, at }, ...e.evidence].slice(0, MAX_EVIDENCE);
  e.updatedAt = at;
  return e;
}

/** The owner's own edit to an entry. */
export function editEntry(doc: KnowledgeDoc, id: string, patch: Partial<Pick<KnowledgeEntry, "title" | "body" | "types" | "engines" | "kind">>, at = now()): KnowledgeEntry | null {
  const e = doc.entries.find((x) => x.id === id);
  if (!e) return null;
  if (patch.title && clip(patch.title, 140).length >= 4) e.title = clip(patch.title, 140);
  if (typeof patch.body === "string" && patch.body.trim().length >= 8) e.body = patch.body.trim().slice(0, 1500);
  if (patch.kind && KINDS.includes(patch.kind)) e.kind = patch.kind;
  if (Array.isArray(patch.types)) e.types = [...new Set(patch.types.filter(isProductionType))];
  if (Array.isArray(patch.engines)) e.engines = list(patch.engines, 6, 30);
  e.updatedAt = at;
  return e;
}

export interface RetrieveQuery {
  types?: ProductionType[];
  engines?: string[];
  /** Free words (the request, the card name) — a tie-breaker, never the main signal. */
  text?: string;
  limit?: number;
  kinds?: KnowledgeKind[];
}

/**
 * The entries that matter for one production, best first. Production type
 * leads; trust and evidence follow; words break ties. Failures are always in
 * the running — the mistakes a production type keeps making are worth more
 * than one more technique.
 */
export function retrieve(doc: KnowledgeDoc, q: RetrieveQuery): KnowledgeEntry[] {
  const types = new Set(q.types ?? []);
  const engines = new Set((q.engines ?? []).map((e) => e.toLowerCase()));
  const words = new Set(normTitle(q.text ?? "").split(" ").filter((w) => w.length > 3));
  const scored: Array<[KnowledgeEntry, number]> = [];
  for (const e of doc.entries) {
    if (e.confidence === "retired") continue;
    if (q.kinds && !q.kinds.includes(e.kind)) continue;
    const typeHits = e.types.filter((t) => types.has(t)).length;
    if (types.size && !typeHits) continue;
    if (engines.size && e.engines.length && !e.engines.some((x) => engines.has(x))) continue;
    const text = normTitle(`${e.title} ${e.body}`);
    const wordHits = [...words].filter((w) => text.includes(w)).length;
    const score = typeHits * 6 + CONFIDENCE_RANK[e.confidence] * 4 + Math.min(e.evidence.length, 5) + Math.min(wordHits, 4) + (e.kind === "failure" ? 2 : 0);
    scored.push([e, score]);
  }
  return scored
    .sort((a, b) => b[1] - a[1] || b[0].updatedAt.localeCompare(a[0].updatedAt))
    .slice(0, Math.max(1, Math.min(q.limit ?? 12, 40)))
    .map(([e]) => e);
}

/** Count that these entries were handed to a production. */
export function markUsed(doc: KnowledgeDoc, ids: string[]) {
  const set = new Set(ids);
  for (const e of doc.entries) if (set.has(e.id)) e.uses++;
}

/**
 * The prompt block a production reads. Trust is stated on every line so the
 * model weighs a hypothesis as a hypothesis.
 */
export function knowledgeBlock(entries: KnowledgeEntry[], types: ProductionType[] = []): string {
  if (!entries.length) return "";
  const head = types.length ? ` for ${types.map((t) => PRODUCTION_LABEL[t]).join(", ")}` : "";
  const order: KnowledgeKind[] = ["failure", "technique", "template", "workflow", "capability", "example"];
  const lines: string[] = [
    `### WHAT REVERSE ENGINEER HAS LEARNED${head}`,
    "Production knowledge from studied references and judged renders. PROVEN beats TESTED beats HYPOTHESIS; a hypothesis is a lead to try, not a rule. Avoid every failure listed.",
  ];
  for (const kind of order) {
    const group = entries.filter((e) => e.kind === kind);
    if (!group.length) continue;
    lines.push("", `**${KIND_LABEL[kind]}s**`);
    for (const e of group) lines.push(`- [${e.confidence.toUpperCase()}] ${e.title} — ${e.body.replace(/\s+/g, " ")}`);
  }
  return lines.join("\n");
}

export function addStudyMeta(doc: KnowledgeDoc, meta: StudyMeta) {
  doc.studies = [meta, ...doc.studies.filter((s) => s.id !== meta.id)].slice(0, MAX_STUDIES);
}

/** Make a stored doc safe to work on, whatever shape it was saved in. */
export function normalizeKnowledge(raw: unknown): KnowledgeDoc {
  const r = (raw && typeof raw === "object" ? raw : {}) as Partial<KnowledgeDoc>;
  return {
    schema: 1,
    entries: Array.isArray(r.entries) ? r.entries.filter((e) => e && typeof e.id === "string" && typeof e.title === "string") : [],
    studies: Array.isArray(r.studies) ? r.studies.filter((s) => s && typeof s.id === "string") : [],
  };
}

/** At a glance, for the dashboard. */
export function knowledgeStats(doc: KnowledgeDoc) {
  const live = doc.entries.filter((e) => e.confidence !== "retired");
  const byType = Object.fromEntries(PRODUCTION_TYPES.map((t) => [t, live.filter((e) => e.types.includes(t)).length])) as Record<ProductionType, number>;
  const byConfidence = Object.fromEntries(CONFIDENCES.map((c) => [c, doc.entries.filter((e) => e.confidence === c).length])) as Record<Confidence, number>;
  return {
    entries: live.length,
    studies: doc.studies.length,
    failures: live.filter((e) => e.kind === "failure").length,
    missingCapabilities: live.filter((e) => e.kind === "capability").length,
    byType,
    byConfidence,
  };
}
