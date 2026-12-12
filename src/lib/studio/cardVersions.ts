// ---------------------------------------------------------------------------
// Studio card versions — how Reverse Engineer improves a Video Studio card
// without making a second card, and without shipping an untested change.
//
// A card's skill starts as its file in the repo (src/lib/studio/skills/<id>.md),
// "version 0". Every improvement is a new numbered version of the SAME card id:
//
//   experimental  proposed (by Reverse Engineer, an agent, or the owner) — never served
//   validated     passed the card checks; can be tried on purpose, still not served
//   production    the one version every Studio run reads ("live")
//
// Rollback points live at any earlier production version or back at the repo
// file. Nothing here deletes a version, so every change can be undone.
//
// The owner's own edit in Skills Library (a fork with slug studio:<id>) still
// outranks all of this: agents propose, the owner decides.
//
// Pure: no I/O, safe in the browser, the server and tests.
// ---------------------------------------------------------------------------

export type CardStatus = "experimental" | "validated" | "production";
export type CardSource = "reverse-engineer" | "owner" | "agent";

export interface CardCheck {
  name: string;
  ok: boolean;
  note?: string;
}

export interface CardLint {
  ok: boolean;
  checks: CardCheck[];
}

export interface CardVersion {
  version: number;
  body: string;
  status: CardStatus;
  /** What changed and why, in plain words. */
  note: string;
  source: CardSource;
  /** The version this was written on top of; 0 = the repo file. */
  basedOn: number;
  /** Studies and knowledge entries this change came from — its evidence. */
  studyIds: string[];
  knowledgeIds: string[];
  lint: CardLint;
  createdAt: string;
  statusAt: string;
}

export interface CardHistory {
  cardId: string;
  versions: CardVersion[];
  /** The production version Studio runs read; 0 = the repo file. */
  live: number;
  log: Array<{ at: string; what: string }>;
}

export interface CardVersionsDoc {
  schema: 1;
  cards: Record<string, CardHistory>;
}

export const EMPTY_CARD_VERSIONS: CardVersionsDoc = { schema: 1, cards: {} };

const MAX_VERSIONS = 30;
const MAX_LOG = 60;
const MAX_BODY = 60_000;

export const CARD_STATUS_LABEL: Record<CardStatus, string> = {
  experimental: "Experimental",
  validated: "Validated",
  production: "Production",
};

/**
 * The checks a card must pass before it can be validated. The same rules the
 * Video Studio registry runs on the repo files (video-hub/server/checks.ts),
 * so a version is held to exactly the bar the shipped card was.
 */
export function lintCard(body: string, engine: "h3" | "pc" = "h3"): CardLint {
  const checks: CardCheck[] = [];
  const add = (name: string, ok: boolean, note?: string) => checks.push({ name, ok, ...(note ? { note } : {}) });
  const rounds = [1, 2, 3].filter((n) => new RegExp(`##\\s+Round ${n}`, "i").test(body)).length;
  add("All three rounds written", rounds === 3, rounds === 3 ? undefined : `${rounds} of 3`);
  add("Has its hard rules", /##\s+(Global constraints|Quality gate)/i.test(body));
  const tool = engine === "h3" ? "studio_generate" : "studio_queue";
  add(engine === "h3" ? "Can start a render" : "Hands the job to your PC", body.includes(tool));
  const n = body.split(/\s+/).filter(Boolean).length;
  add("Full-length craft notes", n > 700, `${n} words`);
  return { ok: checks.every((c) => c.ok), checks };
}

const now = () => new Date().toISOString();

function history(doc: CardVersionsDoc, cardId: string): CardHistory {
  return (doc.cards[cardId] ??= { cardId, versions: [], live: 0, log: [] });
}

function note(h: CardHistory, what: string, at: string) {
  h.log = [{ at, what }, ...h.log].slice(0, MAX_LOG);
}

export function versionOf(doc: CardVersionsDoc, cardId: string, version: number): CardVersion | null {
  return doc.cards[cardId]?.versions.find((v) => v.version === version) ?? null;
}

/** The version Studio runs read, or null when the repo file is live. */
export function liveVersion(doc: CardVersionsDoc, cardId: string): CardVersion | null {
  const h = doc.cards[cardId];
  if (!h || !h.live) return null;
  const v = h.versions.find((x) => x.version === h.live);
  return v && v.status === "production" ? v : null;
}

export interface Proposal {
  body: string;
  note: string;
  source: CardSource;
  basedOn: number;
  studyIds?: string[];
  knowledgeIds?: string[];
  engine?: "h3" | "pc";
}

/**
 * Propose a new version. Always lands as experimental. An identical body to a
 * version that already exists returns that version instead of a copy.
 */
export function propose(doc: CardVersionsDoc, cardId: string, p: Proposal, at = now()): { version: CardVersion; created: boolean } {
  const h = history(doc, cardId);
  const body = p.body.replace(/\r\n/g, "\n").trim().slice(0, MAX_BODY);
  const same = h.versions.find((v) => v.body === body);
  if (same) return { version: same, created: false };
  const version: CardVersion = {
    version: h.versions.reduce((m, v) => Math.max(m, v.version), 0) + 1,
    body,
    status: "experimental",
    note: p.note.trim().slice(0, 600) || "No note.",
    source: p.source,
    basedOn: Math.max(0, Math.floor(p.basedOn)),
    studyIds: [...new Set(p.studyIds ?? [])].slice(0, 20),
    knowledgeIds: [...new Set(p.knowledgeIds ?? [])].slice(0, 40),
    lint: lintCard(body, p.engine ?? "h3"),
    createdAt: at,
    statusAt: at,
  };
  h.versions.unshift(version);
  // Over the cap the oldest experimental drafts go first; production versions are rollback points and stay.
  while (h.versions.length > MAX_VERSIONS) {
    const i = h.versions.map((v) => v.status).lastIndexOf("experimental");
    if (i < 0) break;
    h.versions.splice(i, 1);
  }
  note(h, `v${version.version} proposed by ${p.source}: ${version.note}`, at);
  return { version, created: true };
}

export class CardVersionError extends Error {}

/**
 * Move a version along. Validating and going to production both need the card
 * checks to pass; production also needs it validated first, so nothing goes
 * live untested. Going to production makes it the live version.
 */
export function setStatus(doc: CardVersionsDoc, cardId: string, version: number, status: CardStatus, by: CardSource, at = now()): CardVersion {
  const h = doc.cards[cardId];
  const v = h?.versions.find((x) => x.version === version);
  if (!h || !v) throw new CardVersionError(`Card ${cardId} has no version ${version}.`);
  if (status !== "experimental" && !v.lint.ok) {
    const failed = v.lint.checks.filter((c) => !c.ok).map((c) => c.name.toLowerCase());
    throw new CardVersionError(`v${version} fails its checks (${failed.join(", ")}), so it can't be ${status}.`);
  }
  if (status === "production" && v.status === "experimental") {
    throw new CardVersionError(`Validate v${version} before putting it in production.`);
  }
  if (status === "production" && by !== "owner") {
    throw new CardVersionError("Only the owner puts a card version in production.");
  }
  v.status = status;
  v.statusAt = at;
  if (status === "production") {
    h.live = version;
    note(h, `v${version} is now live (by ${by}).`, at);
  } else {
    if (h.live === version) h.live = 0;
    note(h, `v${version} marked ${status} by ${by}.`, at);
  }
  return v;
}

/** Make an earlier production version — or the repo file (0) — live again. */
export function rollback(doc: CardVersionsDoc, cardId: string, to: number, at = now()): void {
  const h = history(doc, cardId);
  if (to !== 0) {
    const v = h.versions.find((x) => x.version === to);
    if (!v) throw new CardVersionError(`Card ${cardId} has no version ${to}.`);
    if (v.status !== "production") throw new CardVersionError(`v${to} was never in production, so it isn't a rollback point.`);
  }
  const from = h.live;
  h.live = to;
  note(h, `Rolled back from ${from ? `v${from}` : "the repo file"} to ${to ? `v${to}` : "the repo file"}.`, at);
}

// ----- writing a lesson into a card -----------------------------------------

export const LESSONS_HEADING = "## What Reverse Engineer learned";

/**
 * A card body with the learned section written in. The section is REPLACED,
 * never stacked, so re-running it on new knowledge does not grow the card
 * without end. Everything above it is the card as it was.
 */
export function withLessons(base: string, lessons: Array<{ title: string; body: string; confidence: string; kind: string }>, label: string): string {
  const clean = base.replace(/\r\n/g, "\n");
  const at = clean.indexOf(LESSONS_HEADING);
  const head = (at >= 0 ? clean.slice(0, at) : clean).trimEnd();
  if (!lessons.length) return `${head}\n`;
  const failures = lessons.filter((l) => l.kind === "failure");
  const rest = lessons.filter((l) => l.kind !== "failure");
  const line = (l: { title: string; body: string; confidence: string }) => `- **${l.title}** (${l.confidence}) — ${l.body.replace(/\s+/g, " ")}`;
  const section = [
    LESSONS_HEADING,
    "",
    `_${label}. Apply these on top of the rounds above; where one contradicts a hard rule, the hard rule wins. Hypotheses are leads to try, not rules._`,
    ...(rest.length ? ["", "### Do", ...rest.map(line)] : []),
    ...(failures.length ? ["", "### Avoid", ...failures.map(line)] : []),
  ].join("\n");
  return `${head}\n\n${section}\n`;
}

/** A short line-count diff, so a proposal can say how big it is. */
export function changeSize(before: string, after: string): { added: number; removed: number } {
  const a = new Set(before.split("\n").map((l) => l.trim()).filter(Boolean));
  const b = new Set(after.split("\n").map((l) => l.trim()).filter(Boolean));
  let added = 0;
  let removed = 0;
  for (const l of b) if (!a.has(l)) added++;
  for (const l of a) if (!b.has(l)) removed++;
  return { added, removed };
}

export function normalizeCardVersions(raw: unknown): CardVersionsDoc {
  const r = (raw && typeof raw === "object" ? raw : {}) as Partial<CardVersionsDoc>;
  const cards: Record<string, CardHistory> = {};
  for (const [id, h] of Object.entries(r.cards ?? {})) {
    if (!h || typeof h !== "object" || !Array.isArray(h.versions)) continue;
    cards[id] = { cardId: id, versions: h.versions, live: typeof h.live === "number" ? h.live : 0, log: Array.isArray(h.log) ? h.log : [] };
  }
  return { schema: 1, cards };
}
