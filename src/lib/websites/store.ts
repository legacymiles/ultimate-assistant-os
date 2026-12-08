// ---------------------------------------------------------------------------
// Websites — the only state this app owns.
//
// Not the websites: those are derived (collect.ts). What lives here is the AI's
// cached work and the owner's own edits, keyed by canonical URL so both outlive
// the folder item, the list row or the memory that first produced the site.
// Synced through app_state, like the folders and lists are, so a site indexed
// on the laptop is already indexed on the phone.
//
// The cache is capped. A library that grows forever eventually blows the 5 MB
// localStorage quota and takes the folders down with it, so the oldest
// enrichment for a site that no longer exists anywhere is the first to go.
// ---------------------------------------------------------------------------

import { loadLocal, saveSynced } from "@/lib/sync/appState";
import type { WebsiteEnrichment, WebsiteOverride, WebsitesData } from "./types";
import { emptyWebsitesData } from "./types";

/** Also the app_state sync key; the component passes it to useRemotePull. */
export const KEY = "websites:v1";

/** Roughly 1.5 KB of enrichment each, so this is a ~3 MB ceiling. */
const MAX_CACHED = 2000;

function normalise(raw: unknown): WebsitesData {
  const d = (raw ?? {}) as Partial<WebsitesData>;
  return {
    enrichment: d.enrichment && typeof d.enrichment === "object" ? d.enrichment : {},
    overrides: d.overrides && typeof d.overrides === "object" ? d.overrides : {},
    customCategories: Array.isArray(d.customCategories) ? d.customCategories : [],
  };
}

export function getWebsitesData(): WebsitesData {
  return normalise(loadLocal<WebsitesData>(KEY, emptyWebsitesData()));
}

function write(data: WebsitesData): WebsitesData {
  saveSynced(KEY, data);
  return data;
}

/**
 * Drop cached enrichment for sites that are no longer saved anywhere, oldest
 * first, once the cache is over its ceiling. An override is never dropped: it
 * is the owner's own words, and it is tiny.
 */
export function prune(data: WebsitesData, liveKeys: Set<string>): WebsitesData {
  const keys = Object.keys(data.enrichment);
  if (keys.length <= MAX_CACHED) return data;
  const dead = keys
    .filter((k) => !liveKeys.has(k))
    .sort((a, b) =>
      (data.enrichment[a]?.indexedAt ?? "").localeCompare(data.enrichment[b]?.indexedAt ?? ""),
    );
  const enrichment = { ...data.enrichment };
  for (const k of dead) {
    if (Object.keys(enrichment).length <= MAX_CACHED) break;
    delete enrichment[k];
  }
  return { ...data, enrichment };
}

export function saveEnrichment(entries: WebsiteEnrichment[]): WebsitesData {
  const data = getWebsitesData();
  const enrichment = { ...data.enrichment };
  for (const e of entries) enrichment[e.key] = e;
  return write({ ...data, enrichment });
}

export function setOverride(key: string, patch: WebsiteOverride): WebsitesData {
  const data = getWebsitesData();
  const next = { ...(data.overrides[key] ?? {}), ...patch };
  // An override that says nothing is removed, so an un-favourited site stops
  // carrying a row forever.
  const meaningful = Object.entries(next).filter(
    ([, v]) => v !== undefined && v !== null && v !== false && !(Array.isArray(v) && !v.length),
  );
  const overrides = { ...data.overrides };
  if (meaningful.length) overrides[key] = Object.fromEntries(meaningful) as WebsiteOverride;
  else delete overrides[key];
  return write({ ...data, overrides });
}

export function toggleFavorite(key: string, favorite: boolean): WebsitesData {
  return setOverride(key, { favorite });
}

/** Called when a site is actually opened — this is what "recently visited" is. */
export function recordVisit(key: string): WebsitesData {
  const data = getWebsitesData();
  const prev = data.overrides[key] ?? {};
  return setOverride(key, {
    visits: (prev.visits ?? 0) + 1,
    lastVisitedAt: new Date().toISOString(),
  });
}

export function addCustomCategory(name: string): WebsitesData {
  const clean = name.trim().slice(0, 60);
  const data = getWebsitesData();
  if (!clean || data.customCategories.some((c) => c.toLowerCase() === clean.toLowerCase())) return data;
  return write({ ...data, customCategories: [...data.customCategories, clean] });
}

/** Forget what the AI said, so the next pass re-indexes from scratch. */
export function clearEnrichment(keys: string[]): WebsitesData {
  const data = getWebsitesData();
  const enrichment = { ...data.enrichment };
  for (const k of keys) delete enrichment[k];
  return write({ ...data, enrichment });
}

export function replaceData(data: WebsitesData): WebsitesData {
  return write(normalise(data));
}

/**
 * Union two copies of the data, for the cross-device merge. Enrichment: the
 * later index wins. Overrides: merged field by field, because two devices
 * editing different fields of the same site must not undo each other.
 */
export function mergeWebsitesData(localRaw: unknown, remoteRaw: unknown): WebsitesData {
  const local = normalise(localRaw);
  const remote = normalise(remoteRaw);

  const enrichment: Record<string, WebsiteEnrichment> = { ...remote.enrichment };
  for (const [k, v] of Object.entries(local.enrichment)) {
    const other = enrichment[k];
    if (!other || (v.indexedAt ?? "") > (other.indexedAt ?? "")) enrichment[k] = v;
  }

  const overrides: Record<string, WebsiteOverride> = { ...remote.overrides };
  for (const [k, v] of Object.entries(local.overrides)) {
    const other = overrides[k];
    if (!other) {
      overrides[k] = v;
      continue;
    }
    overrides[k] = {
      ...other,
      ...v,
      // Visits are counts on two devices, not a value to pick between.
      visits: Math.max(other.visits ?? 0, v.visits ?? 0) || undefined,
      lastVisitedAt:
        (other.lastVisitedAt ?? "") > (v.lastVisitedAt ?? "") ? other.lastVisitedAt : v.lastVisitedAt,
    };
  }

  return {
    enrichment,
    overrides,
    customCategories: [
      ...new Set([...remote.customCategories, ...local.customCategories].map((c) => c.trim()).filter(Boolean)),
    ],
  };
}
