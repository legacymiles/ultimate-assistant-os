// ---------------------------------------------------------------------------
// What this site's form taught us last time. Mappings, never answers.
//
// The owner asked for reusable website memory, and the shape of it matters
// more than the fact of it. What is remembered here is "the box called
// employerName wants your Work history: Employer" — a mapping from the page's
// own control name to a key in a store that already exists. Not the answer.
//
// That line is deliberate. A cache of answers would be a second copy of the
// owner's personal information, living in a different place from the Profile
// and the Record, going stale on its own schedule, and growing by itself every
// time a form was filled. The brief rules it out in one sentence — use the
// existing profile data rather than a separate competing database — and this
// is where that sentence is kept. A new fact the owner supplies goes to the
// Profile (see `learn.ts`); the mapping comes here.
//
// The single exception is `pinned`: a value that genuinely belongs to one site
// and nowhere else — an application reference number, a case id. It is only
// ever written when the owner explicitly asks for it to be.
//
// IDENTITY. A mapping is keyed by the control's own name or id, not by its
// label and not by the form's shape. A site that translates its labels has not
// changed its form; a site that renames its inputs has, and then the mapping
// simply does not match and we are back to reading the page. The form
// signature is kept too, but only to TELL the owner the form changed — never
// to decide whether to look at it. The form is always read fresh.
// ---------------------------------------------------------------------------

import type { Remembered } from "./match";
import type { FillMode, FormSnapshot, Proposal } from "./types";

export const FORMS_KEY = "jarvis-forms-v1";

/** One run, as the history keeps it. Counts and questions — no values. */
export interface RunLog {
  at: string;
  url: string;
  mode: FillMode;
  filled: number;
  verified: number;
  failed: number;
  skipped: number;
  /** The questions Jarvis could not answer, by label, so gaps are visible. */
  unanswered: string[];
  /** Where the owner corrected a mapping: which box, and to what. */
  corrections: { controlKey: string; question: string; to: string | null }[];
}

export interface Mapping {
  /** The Record key, or null meaning "the owner said leave this box alone". */
  key: string | null;
  /** How many times it has been used and not corrected. */
  confirmed: number;
  updatedAt: string;
}

export interface SiteMemory {
  site: string;
  title: string;
  /** Control name → what goes in it. */
  mappings: Record<string, Mapping>;
  /** The form's shape last time, to spot a form that has changed. */
  signature: string;
  /** Values the owner pinned to this site on purpose. Rare. */
  pinned?: Record<string, { value: string; label: string; updatedAt: string }>;
  history: RunLog[];
  updatedAt: string;
}

export interface FormsStore {
  version: 1;
  sites: Record<string, SiteMemory>;
}

/** Runs kept per site. Enough to see a pattern, not enough to be a log file. */
const KEEP_RUNS = 12;

export function emptyForms(): FormsStore {
  return { version: 1, sites: {} };
}

/** Defensive: this comes back from synced storage written by older versions. */
export function readForms(raw: unknown): FormsStore {
  if (!raw || typeof raw !== "object") return emptyForms();
  const r = raw as Partial<FormsStore>;
  if (!r.sites || typeof r.sites !== "object") return emptyForms();
  return { version: 1, sites: r.sites };
}

/** The mappings to try on this site, as the matcher wants them. */
export function rememberedFor(store: FormsStore, site: string): Map<string, Remembered> {
  const out = new Map<string, Remembered>();
  const mem = store.sites[site];
  if (!mem) return out;
  for (const [controlKey, m] of Object.entries(mem.mappings)) {
    out.set(controlKey, { controlKey, key: m.key, confirmed: m.confirmed });
  }
  return out;
}

export function pinnedFor(store: FormsStore, site: string): Record<string, { value: string; label: string; updatedAt: string }> {
  return store.sites[site]?.pinned ?? {};
}

/**
 * What is different about this form since last time.
 *
 * Shown as the site-memory line in the panel. "Three boxes are new" is the
 * difference between trusting a reused mapping and looking twice at it.
 */
export function changedSince(
  store: FormsStore,
  site: string,
  snapshot: FormSnapshot,
): { seenBefore: boolean; changed: boolean; newControls: string[]; lastRun?: RunLog } {
  const mem = store.sites[site];
  if (!mem) return { seenBefore: false, changed: false, newControls: [] };
  // The SIGNATURE is the set of controls the form had last time. The mappings
  // are only the ones that were successfully placed, so comparing against
  // those called every unmapped box "new" on every visit — which made the
  // badge meaningless on exactly the forms it was meant to help with.
  const known = new Set(mem.signature.split("|").filter(Boolean));
  const newControls = snapshot.controls
    .filter((c) => c.key && !known.has(c.key))
    .map((c) => c.label || c.key);
  return {
    seenBefore: true,
    changed: newControls.length > 0,
    newControls,
    lastRun: mem.history[0],
  };
}

/**
 * Keep what worked, and forget what the owner corrected.
 *
 * A mapping is only strengthened by a row that was actually VERIFIED on the
 * page. A fill that silently failed teaches nothing, and recording it would
 * make the assistant more confident every time it got something wrong.
 *
 * A rejected row is remembered as `key: null` — "nothing goes here" — which is
 * a real answer and the only way to stop the assistant proposing the same
 * wrong thing on every visit.
 */
export function learnFromRun(
  store: FormsStore,
  site: string,
  title: string,
  snapshot: FormSnapshot,
  proposals: Proposal[],
  log: RunLog,
  now = new Date().toISOString(),
): FormsStore {
  const existing = store.sites[site];
  const mappings: Record<string, Mapping> = { ...(existing?.mappings ?? {}) };

  for (const p of proposals) {
    if (!p.controlKey) continue;

    if (p.decision === "rejected") {
      mappings[p.controlKey] = { key: null, confirmed: 1, updatedAt: now };
      continue;
    }
    // A skip is not a judgement about the mapping, so it changes nothing.
    if (p.decision === "skipped") continue;

    if (p.verified === true && p.origin?.kind === "record") {
      const prior = mappings[p.controlKey];
      const same = prior?.key === p.origin.key;
      mappings[p.controlKey] = {
        key: p.origin.key,
        confirmed: same ? prior.confirmed + 1 : 1,
        updatedAt: now,
      };
    }
  }

  const history = [log, ...(existing?.history ?? [])].slice(0, KEEP_RUNS);

  return {
    ...store,
    sites: {
      ...store.sites,
      [site]: {
        site,
        title: title || existing?.title || site,
        mappings,
        signature: snapshotSignature(snapshot),
        ...(existing?.pinned ? { pinned: existing.pinned } : {}),
        history,
        updatedAt: now,
      },
    },
  };
}

/** Pin one answer to one site, because the owner asked. */
export function pin(
  store: FormsStore,
  site: string,
  controlKey: string,
  value: string,
  label: string,
  now = new Date().toISOString(),
): FormsStore {
  const existing = store.sites[site];
  if (!existing) return store;
  return {
    ...store,
    sites: {
      ...store.sites,
      [site]: {
        ...existing,
        pinned: { ...(existing.pinned ?? {}), [controlKey]: { value, label, updatedAt: now } },
        updatedAt: now,
      },
    },
  };
}

export function unpin(store: FormsStore, site: string, controlKey: string): FormsStore {
  const existing = store.sites[site];
  if (!existing?.pinned) return store;
  const pinned = { ...existing.pinned };
  delete pinned[controlKey];
  return { ...store, sites: { ...store.sites, [site]: { ...existing, pinned } } };
}

/** Forget a site entirely. The owner's escape hatch for a bad mapping set. */
export function forget(store: FormsStore, site: string): FormsStore {
  const sites = { ...store.sites };
  delete sites[site];
  return { ...store, sites };
}

function snapshotSignature(snap: FormSnapshot): string {
  return snap.controls.map((c) => c.key || c.label).filter(Boolean).sort().join("|").slice(0, 2000);
}

/** Every form the owner has had Jarvis fill, newest first. For the history. */
export function recentSites(store: FormsStore, limit = 20): SiteMemory[] {
  return Object.values(store.sites)
    .sort((a, b) => (b.updatedAt ?? "").localeCompare(a.updatedAt ?? ""))
    .slice(0, limit);
}
