// ---------------------------------------------------------------------------
// What is known about an app before a tutorial is written.
//
// Two sources, both already true:
//
//   src/lib/catalog.ts        the list of apps the hub has — one engine, 48 apps
//   src/lib/timeline/         app-records.json, generated from docs/apps/<slug>.md
//
// The record is read from that committed JSON rather than from `docs/` on
// disk, because a deployed filesystem does not carry the repo's docs folder
// and a drafting feature that only works locally is not a feature.
//
// The third source — the buttons on the live page — cannot be known here. It
// is read in the browser and passed in.
// ---------------------------------------------------------------------------

import { PROJECTS } from "@/lib/catalog";
import { APP_RECORDS } from "@/lib/timeline/appRecords";
import { MAX_HOOKS, type AppFacts, type PageHook } from "./draft";

const RECORD = new Map(APP_RECORDS.map((r) => [r.slug, r]));

/** An app a tutorial may be written for: live, with a route of its own. */
export interface TutorialApp {
  slug: string;
  title: string;
  route: string;
  category: string;
  /** Does the app have a record to draft from? */
  hasRecord: boolean;
  /** How many approved tutorials it already has. Filled in by the caller. */
  tutorials?: number;
  /** True when a tutorial for it ships with the code (see `starters.ts`). */
  starter?: boolean;
}

export function tutorialApps(): TutorialApp[] {
  return PROJECTS.filter((p) => p.status === "live" && p.appUrl)
    .map((p) => ({
      slug: p.slug,
      title: p.title,
      route: p.appUrl as string,
      category: p.category as string,
      hasRecord: RECORD.has(p.slug),
    }))
    .sort((a, b) => a.title.localeCompare(b.title));
}

export const isTutorialApp = (slug: string): boolean => tutorialApps().some((a) => a.slug === slug);

export function routeFor(slug: string): string | null {
  return PROJECTS.find((p) => p.slug === slug)?.appUrl ?? null;
}

/**
 * A feature bullet in the record is markdown: "**Bold lead-in.** The rest."
 * The model and the offline draft both want the words, not the asterisks.
 */
export function plainFeature(line: string): string {
  return line
    .replace(/\*\*/g, "")
    .replace(/`/g, "")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

/** Everything known about one app, plus whatever the browser read off its page. */
export function factsFor(slug: string, hooks: PageHook[] = []): AppFacts | null {
  const app = PROJECTS.find((p) => p.slug === slug && p.appUrl);
  if (!app) return null;
  const record = RECORD.get(slug);
  return {
    slug,
    title: app.title,
    route: app.appUrl as string,
    whatItDoes: plainFeature(record?.whatItDoes ?? app.overview),
    features: (record?.features ?? []).map(plainFeature).filter(Boolean),
    pages: (record?.code.pages ?? []).map((p) => p.path),
    hooks: hooks.slice(0, MAX_HOOKS),
  };
}

/** The shape the browser sends after reading a page. Checked, not trusted. */
export function readHooks(raw: unknown): PageHook[] {
  if (!Array.isArray(raw)) return [];
  const out: PageHook[] = [];
  const seen = new Set<string>();
  for (const row of raw) {
    if (!row || typeof row !== "object") continue;
    const r = row as Record<string, unknown>;
    const selector = typeof r.selector === "string" ? r.selector.trim().slice(0, 300) : "";
    if (!selector || seen.has(selector)) continue;
    const kind = r.kind;
    seen.add(selector);
    out.push({
      selector,
      label: (typeof r.label === "string" ? r.label : "").replace(/\s+/g, " ").trim().slice(0, 80),
      kind: kind === "hook" || kind === "id" || kind === "testid" || kind === "text" ? kind : "label",
    });
    if (out.length >= MAX_HOOKS) break;
  }
  return out;
}
