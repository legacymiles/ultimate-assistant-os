// ---------------------------------------------------------------------------
// Deal Scout › Watching — the pure half of saved searches: what one sends to
// the sweep, when it is due for a look, which rows are new, the add form's
// checks, and the small per-device trace of how many new rows each check found.
//
// The watch only runs while Deal Scout is open (on open, for any search not
// checked in 12 hours, and on Check now). It never texts or emails anyone.
// ---------------------------------------------------------------------------

import { categoryById, dealCategoryById } from "./categories";
import { dealKey, type SavedSearch } from "./board";
import { cleanZip } from "./sources";

export const DUE_HOURS = 12;

export function categoryLabel(app: "property" | "deals", id: string): string {
  if (!id) return app === "property" ? "Any property" : "Any deal";
  return (app === "property" ? categoryById(id)?.label : dealCategoryById(id)?.label) ?? id;
}

/** Whether a search has not been looked at in the last `hours` (never checked = due). */
export function isDue(s: Pick<SavedSearch, "checkedAt">, now = Date.now(), hours = DUE_HOURS): boolean {
  if (!s.checkedAt) return true;
  const t = Date.parse(s.checkedAt);
  return !Number.isFinite(t) || now - t >= hours * 3_600_000;
}

/** The words the sweep searches for: the owner's words (or the kind), plus the zip for property. */
export function sweepTerms(s: Pick<SavedSearch, "app" | "q" | "category" | "zip">): string {
  const words = s.q.trim() || (s.category ? categoryLabel(s.app, s.category).replace(/\(.*?\)/g, "").trim() : s.app === "property" ? "homes for sale" : "for sale");
  return [words, s.app === "property" ? s.zip ?? "" : ""].filter(Boolean).join(" ").slice(0, 120);
}

export function sweepParams(s: Pick<SavedSearch, "app" | "q" | "category" | "zip">): Record<string, string> {
  const p: Record<string, string> = { kind: "sweep", app: s.app, q: sweepTerms(s) };
  if (s.category) p.category = s.category;
  return p;
}

/** A sweep row's identity — the same key the pipeline uses for a deal's link. */
export function rowKey(r: { url: string; title: string }): string {
  return dealKey({ url: r.url, address: null, zip: null, title: r.title });
}

/** Rows not in the search's seen list (call BEFORE recordCheck). On the first check nothing counts as new. */
export function freshRows<T extends { url: string; title: string }>(s: Pick<SavedSearch, "seen" | "checkedAt">, rows: T[]): T[] {
  if (s.checkedAt == null) return [];
  const seen = new Set(s.seen);
  return rows.filter((r) => !seen.has(rowKey(r)));
}

export function defaultLabel(app: "property" | "deals", category: string, zip: string | null, q: string): string {
  const base = q.trim() ? `${q.trim()}` : categoryLabel(app, category);
  return `${base}${zip ? ` in ${zip}` : ""}`.slice(0, 80);
}

// --- The add form ---------------------------------------------------------------

export interface WatchForm {
  app: "property" | "deals";
  zip: string;
  q: string;
  category: string;
  label: string;
}

export type WatchFormErrors = Partial<Record<keyof WatchForm, string>>;

export function checkWatchForm(f: WatchForm, existing: SavedSearch[]): WatchFormErrors {
  const e: WatchFormErrors = {};
  const zip = f.zip.trim() ? cleanZip(f.zip) : null;
  if (f.app === "property" && !zip) e.zip = "A property watch needs a zip — five digits, like 44105.";
  else if (f.zip.trim() && !zip) e.zip = "A zip is five digits, like 44105.";
  if (f.app === "deals" && !f.q.trim() && !f.category) e.q = "Say what to look for, or pick a kind.";
  if (f.q.trim().length > 100) e.q = "Keep the words under 100 characters.";
  if (f.label.trim().length > 80) e.label = "Keep the name under 80 characters.";
  if (!e.zip && !e.q) {
    const same = existing.some((x) => x.app === f.app && x.zip === zip && x.q.trim().toLowerCase() === f.q.trim().toLowerCase() && x.category === f.category);
    if (same) e.q = "You already watch that search.";
  }
  return e;
}

// --- The trace (new rows per check, this device) ------------------------------------

export const TRACE_LEN = 14;

export function pushTrace(trace: number[] | undefined, n: number, len = TRACE_LEN): number[] {
  return [...(trace ?? []), Math.max(0, Math.round(n))].slice(-len);
}

/** SVG points for a trace in a 200×40 box; an empty trace draws nothing. */
export function tracePoints(trace: number[], w = 200, h = 40): [number, number][] {
  if (trace.length === 0) return [];
  const max = Math.max(4, ...trace);
  const step = trace.length > 1 ? w / (trace.length - 1) : 0;
  return trace.map((v, i) => [Math.round(i * step * 10) / 10, Math.round((h - (v / max) * (h - 4)) * 10) / 10]);
}

/** "just now", "4 min ago", "3 h ago", "2 days ago", "never". */
export function agoText(iso: string | null, now = Date.now()): string {
  if (!iso) return "never";
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return "never";
  const m = Math.max(0, Math.round((now - t) / 60_000));
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 48) return `${h} h ago`;
  return `${Math.round(h / 24)} days ago`;
}
