// ---------------------------------------------------------------------------
// The facts the scanner reads, assembled from what the repo already knows.
//
//   app-records.json   each app's record: what it does, what is wanted, and
//                      the generated "From the code" half (routes, tables,
//                      policies, tests) — npm run check:records keeps it true
//   feature-log.json   every change ever shipped, per app, from git
//   the crash log       unresolved site errors, by the page they happened on
//   the two queues      In Queue rows and 24/7 tasks, by app
//
// None of this is new data and none of it is a guess. That matters: it is why
// the scan can run on every page load without spending anything, and why an
// improvement disappears by itself once the code it complained about changes.
// ---------------------------------------------------------------------------

import { APP_RECORDS } from "../timeline/appRecords";
import { APP_EDITS, EXTRA_APPS } from "../timeline/appEdits";
import { PROJECTS } from "../catalog";
import type { AppEditEntry } from "../types";
import type { AppRecord } from "../timeline/records";
import type { AppFacts } from "./scan";
import { byImpact, type ErrorEntry } from "../site-errors/log";

/** `/apps/cook-connect/play` → `cook-connect`. Anything else → "". */
export function slugFromUrl(url: string): string {
  const m = url.match(/\/apps\/([a-z0-9][a-z0-9-]*)/i);
  return m ? m[1].toLowerCase() : "";
}

/** Unresolved crashes per app slug, from the site-error log's entries. */
export function crashesBySlug(
  entries: { urls?: string[]; count?: number; resolvedAt?: string }[],
): Record<string, number> {
  const out: Record<string, number> = {};
  for (const e of entries) {
    if (e.resolvedAt) continue;
    const slugs = new Set((e.urls ?? []).map(slugFromUrl).filter(Boolean));
    for (const slug of slugs) out[slug] = (out[slug] ?? 0) + 1;
  }
  return out;
}

/**
 * The same crashes, weighed (owner, 2026-12-24: a count is not an impact).
 * Per app: how many are open, how many are urgent on their own weight, how
 * many arrived with the deploy that is live, how many are controls that do
 * nothing — and the worst one, in its own words, so the improvement can say
 * what broke instead of "there are 3 errors".
 */
export interface CrashFacts {
  count: number;
  urgent: number;
  fresh: number;
  dead: number;
  worst?: { id: string; message: string; kind: string; count: number; why: string[]; isNew: boolean };
}

export function crashFactsBySlug(entries: ErrorEntry[], now: Date, release?: string): Record<string, CrashFacts> {
  const out: Record<string, CrashFacts> = {};
  for (const w of byImpact({ entries }, now, release)) {
    const slugs = new Set(w.entry.urls.map(slugFromUrl).filter(Boolean));
    for (const slug of slugs) {
      const f = (out[slug] ??= { count: 0, urgent: 0, fresh: 0, dead: 0 });
      f.count++;
      if (w.urgency === "now") f.urgent++;
      if (w.isNew) f.fresh++;
      if (w.entry.kind === "dead") f.dead++;
      // byImpact is already worst-first, so the first one to land is the worst.
      f.worst ??= { id: w.entry.id, message: w.entry.message, kind: w.entry.kind, count: w.entry.count, why: w.why, isNew: w.isNew };
    }
  }
  return out;
}

/** Open In Queue rows per app, from folder ids like `app:cook-connect`. */
export function queueOpenBySlug(rows: { folder?: string; done?: boolean }[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const r of rows) {
    if (r.done) continue;
    const m = (r.folder ?? "").match(/^app:([a-z0-9][a-z0-9-]*)$/i);
    if (!m) continue;
    const slug = m[1].toLowerCase();
    out[slug] = (out[slug] ?? 0) + 1;
  }
  return out;
}

/** 24/7 tasks per app that failed or are stuck waiting on the owner. */
export function queueStuckBySlug(tasks: { app?: string; status?: string }[]): Record<string, number> {
  const stuck = new Set(["failed", "waiting_approval", "needs_input"]);
  const out: Record<string, number> = {};
  for (const t of tasks) {
    if (!t.app || !stuck.has(t.status ?? "")) continue;
    const slug = t.app.toLowerCase();
    out[slug] = (out[slug] ?? 0) + 1;
  }
  return out;
}

export interface Counts {
  crashes?: Record<string, number>;
  crashFacts?: Record<string, CrashFacts>;
  queueOpen?: Record<string, number>;
  queueStuck?: Record<string, number>;
}

/** Edits grouped by app, newest first. */
function editsFor(edits: AppEditEntry[]): Map<string, AppEditEntry[]> {
  const out = new Map<string, AppEditEntry[]>();
  for (const e of edits) {
    const list = out.get(e.slug) ?? [];
    list.push(e);
    out.set(e.slug, list);
  }
  for (const list of out.values()) list.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  return out;
}

const dataCount = (r: AppRecord) => r.code.tables.length + r.code.serverDocs.length;
const policyCount = (r: AppRecord) => r.code.tables.reduce((n, t) => n + t.policies.length, 0);

/**
 * One app's facts.
 *
 * `editsSinceReview` is the number that drives the "record behind" rule, and
 * it is counted rather than estimated: shipped changes dated after the review
 * line in the record.
 */
export function factsForRecord(
  record: AppRecord,
  edits: AppEditEntry[],
  counts: Counts,
): AppFacts {
  const since = record.reviewed
    ? edits.filter((e) => e.date > record.reviewed!).length
    : edits.length;
  return {
    slug: record.slug,
    title: record.title,
    category: record.category,
    reviewed: record.reviewed,
    requested: record.requested,
    features: record.features,
    mustKeep: record.mustKeep,
    tests: record.code.tests.length,
    api: record.code.api.length,
    tables: dataCount(record),
    policies: policyCount(record),
    signIn: record.code.signIn.length,
    editCount: edits.length,
    lastEdit: edits[0]?.date ?? null,
    editsSinceReview: since,
    crashes: counts.crashes?.[record.slug] ?? 0,
    crashUrgent: counts.crashFacts?.[record.slug]?.urgent ?? 0,
    crashFresh: counts.crashFacts?.[record.slug]?.fresh ?? 0,
    deadControls: counts.crashFacts?.[record.slug]?.dead ?? 0,
    worstCrash: counts.crashFacts?.[record.slug]?.worst,
    queueOpen: counts.queueOpen?.[record.slug] ?? 0,
    queueStuck: counts.queueStuck?.[record.slug] ?? 0,
  };
}

/**
 * Every app with a record, newest-shipped first.
 *
 * Apps with no record at all are not scanned — there is nothing measured to
 * scan — but they do show on the board as "no record yet", which is itself
 * the one thing worth doing about them.
 */
export function allFacts(
  counts: Counts = {},
  records: AppRecord[] = APP_RECORDS,
  edits: AppEditEntry[] = APP_EDITS,
): AppFacts[] {
  const byApp = editsFor(edits);
  return records
    .map((r) => factsForRecord(r, byApp.get(r.slug) ?? [], counts))
    .sort((a, b) => (a.lastEdit ?? "").localeCompare(b.lastEdit ?? "") * -1 || a.title.localeCompare(b.title));
}

// --- the app board ------------------------------------------------------------

export type AppHealth = "good" | "watch" | "attention";

/** One tile on the Apps board. */
export interface AppTile {
  slug: string;
  title: string;
  category: string;
  tag: string;
  route: string;
  /** False for an app in the catalog with no record file yet. */
  hasRecord: boolean;
  editCount: number;
  lastEdit: string | null;
  reviewed: string | null;
  editsSinceReview: number;
  crashes: number;
  queueOpen: number;
  queueStuck: number;
  tests: number;
  /** Filled in by the board once the scan has run. */
  openIdeas: number;
  health: AppHealth;
}

/**
 * How an app is doing, from the evidence only.
 *
 * "attention" means something is actually wrong right now — it is crashing or
 * a task of its failed. "watch" means it is drifting: the record is behind, or
 * there are untested routes. Nothing here is a vibe.
 */
export function healthOf(f: Pick<AppFacts, "crashes" | "queueStuck" | "editsSinceReview" | "tests" | "api">): AppHealth {
  if (f.crashes > 0 || f.queueStuck > 0) return "attention";
  if (f.editsSinceReview >= 5 || (f.tests === 0 && f.api > 0)) return "watch";
  return "good";
}

const CATALOG_BY_SLUG = new Map(PROJECTS.map((p) => [p.slug, p]));
const EXTRA_BY_SLUG = new Map(EXTRA_APPS.map((p) => [p.slug, p]));

export function tilesFrom(facts: AppFacts[], openIdeas: Record<string, number> = {}): AppTile[] {
  const seen = new Set(facts.map((f) => f.slug));
  const tiles: AppTile[] = facts.map((f) => ({
    slug: f.slug,
    title: f.title,
    category: f.category,
    tag: CATALOG_BY_SLUG.get(f.slug)?.tag ?? EXTRA_BY_SLUG.get(f.slug)?.tag ?? "",
    route: CATALOG_BY_SLUG.get(f.slug)?.appUrl ?? `/apps/${f.slug}`,
    hasRecord: true,
    editCount: f.editCount,
    lastEdit: f.lastEdit,
    reviewed: f.reviewed,
    editsSinceReview: f.editsSinceReview,
    crashes: f.crashes,
    queueOpen: f.queueOpen,
    queueStuck: f.queueStuck,
    tests: f.tests,
    openIdeas: openIdeas[f.slug] ?? 0,
    health: healthOf(f),
  }));

  // An app in the catalog with no record is still the owner's app. It shows,
  // greyed, because "this has no record" is the useful thing to know about it.
  for (const p of PROJECTS) {
    if (seen.has(p.slug)) continue;
    tiles.push({
      slug: p.slug,
      title: p.title,
      category: p.category,
      tag: p.tag ?? "",
      route: p.appUrl ?? `/apps/${p.slug}`,
      hasRecord: false,
      editCount: 0,
      lastEdit: null,
      reviewed: null,
      editsSinceReview: 0,
      crashes: 0,
      queueOpen: 0,
      queueStuck: 0,
      tests: 0,
      openIdeas: openIdeas[p.slug] ?? 0,
      health: "watch",
    });
  }

  return tiles.sort(
    (a, b) =>
      Number(b.health === "attention") - Number(a.health === "attention") ||
      severityOf(b) - severityOf(a) ||
      b.openIdeas - a.openIdeas ||
      (b.lastEdit ?? "").localeCompare(a.lastEdit ?? "") ||
      a.title.localeCompare(b.title),
  );
}

/**
 * How far one app has drifted, as a single number.
 *
 * The board's whole idea is trajectory, and a coloured dot cannot show it: two
 * apps, one 13 edits past its record and one 127, looked identical. This is
 * what the bar under a tile's name is drawn from, and what orders a band, so
 * the eye reads severity from shape before it reads any number.
 *
 * A crash outranks everything — it is the only kind that means someone hit it
 * today. Stuck work is next, then documentation drift, which is one point per
 * shipped change nobody wrote down.
 */
/** However far behind an app is, it stops counting here, so a crash still tells. */
export const DRIFT_CAP = 120;

export function severityOf(t: AppTile): number {
  return (
    t.crashes * 25 +
    t.queueStuck * 12 +
    Math.min(t.editsSinceReview, DRIFT_CAP) +
    (t.hasRecord ? 0 : 18) +
    (t.tests === 0 && t.hasRecord ? 6 : 0)
  );
}

/**
 * What made that number, in the owner's words. The bar ranks the band, so the
 * card has to be able to say why it sits where it does — a tile reading
 * "13 behind" above a tile reading "18 behind" looks broken until you can see
 * that the first one also has no tests.
 */
export function driftWhy(t: AppTile): string[] {
  const why: string[] = [];
  if (t.crashes > 0) why.push(`${t.crashes} ${t.crashes === 1 ? "crash" : "crashes"}`);
  if (t.queueStuck > 0) why.push(`${t.queueStuck} stuck in the queue`);
  if (t.editsSinceReview > 0) {
    const n = t.editsSinceReview;
    // Say the cap out loud. Otherwise the card reads "drift 120" over
    // "127 behind" and the figure looks wrong rather than deliberate.
    const capped = n > DRIFT_CAP ? ` (counted to ${DRIFT_CAP})` : "";
    why.push(`${n} ${n === 1 ? "change" : "changes"} not written down${capped}`);
  }
  if (!t.hasRecord) why.push("no record");
  else if (t.tests === 0) why.push("no tests");
  return why;
}

/** The biggest severity in a group, never 0, so a bar can be drawn against it. */
export function worstOf(tiles: AppTile[]): number {
  return Math.max(1, ...tiles.map(severityOf));
}

/** The lines about one app the deeper look is shown. */
export function editLinesFor(slug: string, edits: AppEditEntry[] = APP_EDITS, limit = 25): string[] {
  return editsFor(edits)
    .get(slug)
    ?.slice(0, limit)
    .map((e) => `${e.date} · ${e.title}`) ?? [];
}

export function recordBySlug(slug: string, records: AppRecord[] = APP_RECORDS): AppRecord | null {
  return records.find((r) => r.slug === slug) ?? null;
}

/** Every app the chat can name. */
export function appRefs(records: AppRecord[] = APP_RECORDS): { slug: string; title: string }[] {
  const out = new Map<string, string>();
  for (const p of PROJECTS) out.set(p.slug, p.title);
  for (const r of records) out.set(r.slug, r.title);
  for (const x of EXTRA_APPS) if (!out.has(x.slug)) out.set(x.slug, x.title);
  return [...out.entries()].map(([slug, title]) => ({ slug, title }));
}
