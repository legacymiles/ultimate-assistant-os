// ---------------------------------------------------------------------------
// Explore: which published styles belong on which shelf, and how a search or
// a filter narrows them.
//
// Pure, so the same ordering runs on the server for a first paint and in the
// browser while someone types. Nothing here reads a private style: the caller
// passes in only what the viewer is allowed to see.
// ---------------------------------------------------------------------------

import { searchText } from "./spec";
import type { Category, Origin, Styleprint } from "./types";

export const SHELVES = ["featured", "trending", "popular", "recent", "staff", "creators"] as const;
export type ShelfId = (typeof SHELVES)[number];

export const SORTS = ["trending", "newest", "popular", "favorites", "name"] as const;
export type SortId = (typeof SORTS)[number];

export const SHELF_LABEL: Record<ShelfId, string> = {
  featured: "Featured",
  trending: "Trending now",
  popular: "Most used",
  recent: "Recently added",
  staff: "Staff picks",
  creators: "New creators",
};

const DAY = 86_400_000;

/** Days since a style was published, at least a fraction so nothing divides by zero. */
export function ageDays(s: Styleprint, now: number): number {
  return Math.max(0.5, (now - Date.parse(s.createdAt)) / DAY);
}

/**
 * Uses per day since publication, which is what "trending" has to mean here:
 * total uses alone just lists the oldest styles forever, and a style published
 * this morning with nine uses is genuinely the thing people are reaching for.
 * Favourites count for less than uses — saving a style is cheaper than using it.
 */
export function heat(s: Styleprint, now = Date.now()): number {
  return (s.uses + s.favorites * 0.4) / ageDays(s, now);
}

export interface Filter {
  q?: string;
  category?: Category | "";
  origin?: Origin | "";
  sort?: SortId;
}

function matches(s: Styleprint, q: string): boolean {
  if (!q) return true;
  const hay = searchText(s);
  return q
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((word) => hay.includes(word));
}

export function sortStyles(styles: Styleprint[], sort: SortId = "trending", now = Date.now()): Styleprint[] {
  const out = [...styles];
  switch (sort) {
    case "newest":
      return out.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    case "popular":
      return out.sort((a, b) => b.uses - a.uses || b.createdAt.localeCompare(a.createdAt));
    case "favorites":
      return out.sort((a, b) => b.favorites - a.favorites || b.createdAt.localeCompare(a.createdAt));
    case "name":
      return out.sort((a, b) => a.name.localeCompare(b.name));
    default:
      return out.sort((a, b) => heat(b, now) - heat(a, now));
  }
}

export function filterStyles(styles: Styleprint[], f: Filter = {}, now = Date.now()): Styleprint[] {
  const q = (f.q ?? "").trim();
  const kept = styles.filter(
    (s) => (!f.category || s.category === f.category) && (!f.origin || s.origin === f.origin) && matches(s, q),
  );
  return sortStyles(kept, f.sort ?? "trending", now);
}

export interface Shelf {
  id: ShelfId;
  label: string;
  styles: Styleprint[];
}

/**
 * The shelves Explore opens with.
 *
 * A style may appear on more than one — that is the point of a shelf, not a
 * bug — but "Recently added" deliberately drops anything already featured, so
 * the first two rows are not the same six cards twice.
 */
export function shelves(styles: Styleprint[], now = Date.now(), per = 12): Shelf[] {
  const featured = styles.filter((s) => s.featured);
  const byAge = [...styles].sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  // A style belongs to one shelf, not to four. Each shelf takes its pick from
  // what the shelves above it left: with a small library, drawing every shelf
  // from the whole set showed the same four styles three bands running, which
  // reads as a page repeating itself rather than as a library with depth.
  const taken = new Set<string>();
  const claim = (list: Styleprint[]): Styleprint[] => {
    const keep = list.filter((s) => !taken.has(s.id)).slice(0, per);
    for (const s of keep) taken.add(s.id);
    return keep;
  };

  const out: Shelf[] = [
    { id: "featured", label: SHELF_LABEL.featured, styles: claim(sortStyles(featured, "trending", now)) },
    { id: "staff", label: SHELF_LABEL.staff, styles: claim(sortStyles(styles.filter((s) => s.staffPick), "trending", now)) },
    { id: "trending", label: SHELF_LABEL.trending, styles: claim(sortStyles(styles, "trending", now)) },
    { id: "popular", label: SHELF_LABEL.popular, styles: claim(sortStyles(styles, "popular", now)) },
    { id: "recent", label: SHELF_LABEL.recent, styles: claim(byAge) },
  ];
  return out.filter((s) => s.styles.length > 0);
}

export interface CreatorCard {
  id: string;
  handle: string;
  styles: number;
  uses: number;
  newest: string;
  /** A few of their styles, for the preview fan on the card. */
  sample: Styleprint[];
}

/**
 * Creators, newest arrival first — the "New creators" shelf and the Explore
 * creator row. A creator with one style still counts: this shelf exists so a
 * first style gets seen at all.
 */
export function creators(styles: Styleprint[], limit = 12): CreatorCard[] {
  const by = new Map<string, Styleprint[]>();
  for (const s of styles) {
    if (!s.ownerId) continue;
    const list = by.get(s.ownerId) ?? [];
    list.push(s);
    by.set(s.ownerId, list);
  }
  return [...by.entries()]
    .map(([id, list]) => {
      const sorted = [...list].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      return {
        id,
        handle: sorted[0].creator,
        styles: list.length,
        uses: list.reduce((a, s) => a + s.uses, 0),
        newest: sorted[0].createdAt,
        sample: sorted.slice(0, 3),
      };
    })
    .sort((a, b) => b.newest.localeCompare(a.newest))
    .slice(0, limit);
}

/** How many published styles sit in each category, for the filter chips. */
export function categoryCounts(styles: Styleprint[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const s of styles) out[s.category] = (out[s.category] ?? 0) + 1;
  return out;
}
