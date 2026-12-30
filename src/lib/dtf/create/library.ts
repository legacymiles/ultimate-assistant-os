// ---------------------------------------------------------------------------
// DTF Studio › Create — the design library and its history.
//
// A DESIGN is artwork with versions. Every edit — a redraw, a variation, a
// background removed, a recolour, a crop — appends a version; nothing is ever
// overwritten, so "Preserve the original generated design so users can return
// to previous versions" is true by construction. Undo/redo move `current`;
// a new edit after an undo drops the redo branch, the way every editor does.
//
// Pure: the page and the server both use it, and it is tested.
// ---------------------------------------------------------------------------

import { cleanBrief } from "./brief";
import { copyName } from "./names";

export { copyName };
import type { CreateMode, Design, DesignBrief, DesignVersion } from "./types";

const clip = (s: unknown, max: number): string => (typeof s === "string" ? s.replace(/\s+/g, " ").trim().slice(0, max) : "");

export const MAX_VERSIONS = 40;
export const MAX_DESIGNS = 500;

export function newDesign(brief: DesignBrief, first: Omit<DesignVersion, "createdAt"> & { createdAt?: string }, now = new Date().toISOString()): Design {
  return {
    id: `des_${Math.random().toString(36).slice(2, 10)}`,
    name: nameFor(brief),
    mode: brief.mode,
    brief,
    versions: [{ ...first, createdAt: first.createdAt ?? now }],
    current: 0,
    createdAt: now,
    updatedAt: now,
  };
}

/** A name a person would give it: the words on it, else the subject, short. */
export function nameFor(b: DesignBrief): string {
  if (b.text[0]) {
    const t = b.text[0].replace(/[“”"]/g, "").trim();
    return t.split(/\s+/).slice(0, 6).join(" ").slice(0, 48);
  }
  // The subject is a drawing brief ("A muscular grey wolf blacksmith, half-body,
  // wearing…"): keep its first clause, drop the article, end on a word.
  let t = (b.subject || "").replace(/[“”"]/g, "").split(/[,;:.(—–]| - | with | wearing | holding | riding | in a | on a /i)[0].trim();
  t = t.replace(/^(a|an|the)\s+/i, "");
  const words = t.split(/\s+/).filter(Boolean).slice(0, 5).join(" ").slice(0, 48);
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : "Untitled design";
}

export function currentVersion(d: Design): DesignVersion | null {
  return d.versions[d.current] ?? d.versions[d.versions.length - 1] ?? null;
}

/** Add a version after the current one. A redo branch is dropped; the original is never lost. */
export function addVersion(d: Design, v: DesignVersion, now = new Date().toISOString()): Design {
  let versions = [...d.versions.slice(0, d.current + 1), v];
  // Over the cap, drop the oldest EXCEPT the original.
  if (versions.length > MAX_VERSIONS) versions = [versions[0], ...versions.slice(versions.length - MAX_VERSIONS + 1)];
  return { ...d, versions, current: versions.length - 1, updatedAt: now };
}

export function canUndo(d: Design): boolean {
  return d.current > 0;
}

export function canRedo(d: Design): boolean {
  return d.current < d.versions.length - 1;
}

export function undo(d: Design): Design {
  return canUndo(d) ? { ...d, current: d.current - 1 } : d;
}

export function redo(d: Design): Design {
  return canRedo(d) ? { ...d, current: d.current + 1 } : d;
}

/** Jump to any version — the history rail. */
export function goTo(d: Design, index: number): Design {
  return index >= 0 && index < d.versions.length ? { ...d, current: index } : d;
}

export function duplicateDesign(d: Design, now = new Date().toISOString(), taken: string[] = []): Design {
  const v = currentVersion(d);
  return {
    ...d,
    id: `des_${Math.random().toString(36).slice(2, 10)}`,
    name: copyName(d.name, taken, 60),
    versions: v ? [{ ...v, note: `copied from “${d.name}”` }] : [],
    current: 0,
    favorite: undefined,
    createdAt: now,
    updatedAt: now,
  };
}

export type LibrarySort = "recent" | "oldest" | "name";
export interface LibraryQuery {
  q?: string;
  filter?: "all" | "favourites" | CreateMode;
  sort?: LibrarySort;
}

/** The library list: newest first by default, every word of the search must match. */
export function libraryList(designs: Design[], query: LibraryQuery = {}): Design[] {
  const words = (query.q ?? "").toLowerCase().split(/\s+/).filter(Boolean);
  const f = query.filter ?? "all";
  return designs
    .filter((d) => {
      if (f === "favourites" && !d.favorite) return false;
      if (f !== "all" && f !== "favourites" && d.mode !== f) return false;
      if (!words.length) return true;
      const hay = [d.name, d.brief.subject, ...d.brief.text, d.brief.direction].join(" ").toLowerCase();
      return words.every((w) => hay.includes(w));
    })
    .sort((a, b) => {
      if (query.sort === "oldest") return a.createdAt.localeCompare(b.createdAt);
      if (query.sort === "name") return a.name.localeCompare(b.name);
      return b.updatedAt.localeCompare(a.updatedAt);
    });
}

/** Any design from the browser or an old save, made safe. Unknown versions are dropped, never invented. */
export function cleanDesign(input: unknown, now = new Date().toISOString()): Design | null {
  const o = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const versions: DesignVersion[] = (Array.isArray(o.versions) ? o.versions : [])
    .map((v) => (v && typeof v === "object" ? (v as Record<string, unknown>) : null))
    .filter((v): v is Record<string, unknown> => Boolean(v && /^[A-Za-z0-9_-]{4,80}$/.test(String(v.assetId ?? ""))))
    .slice(-MAX_VERSIONS)
    .map((v) => ({
      id: clip(v.id, 80) || `ver_${Math.random().toString(36).slice(2, 10)}`,
      assetId: String(v.assetId),
      width: Math.max(1, Math.round(Number(v.width) || 1)),
      height: Math.max(1, Math.round(Number(v.height) || 1)),
      note: clip(v.note, 120) || "drawn",
      drawnBy: clip(v.drawnBy, 60) || undefined,
      transparentShare: Math.max(0, Math.min(1, Number(v.transparentShare) || 0)),
      rawAssetId: /^[A-Za-z0-9_-]{4,80}$/.test(String(v.rawAssetId ?? "")) ? String(v.rawAssetId) : undefined,
      createdAt: clip(v.createdAt, 40) || now,
    }));
  if (!versions.length) return null;
  const brief = cleanBrief(o.brief);
  const id = clip(o.id, 80);
  return {
    id: /^[A-Za-z0-9_-]{4,80}$/.test(id) ? id : `des_${Math.random().toString(36).slice(2, 10)}`,
    name: clip(o.name, 60) || nameFor(brief),
    mode: brief.mode,
    brief,
    versions,
    current: Math.max(0, Math.min(versions.length - 1, Math.round(Number(o.current) || 0))),
    favorite: o.favorite === true ? true : undefined,
    createdAt: clip(o.createdAt, 40) || now,
    updatedAt: now,
  };
}
