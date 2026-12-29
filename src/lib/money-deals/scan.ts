// ---------------------------------------------------------------------------
// Property scan, pure: the contour map drawn for a zip (seeded, so 44105 always
// looks like 44105), where a saved deal sits on the scan table, the sweep the
// "Find deals" button runs, and every source for a zip grouped by kind.
//
// The contours are decoration seeded by the zip; the brackets on them are the
// owner's real saved deals placed by their real latitude and longitude.
// ---------------------------------------------------------------------------

import {
  PROPERTY_CATEGORIES,
  categoryById,
  type PropertyCategoryId,
} from "./categories";
import { milesBetween } from "./feeds";
import { EXTRA_KINDS, openUrl, type SearchTerms, type Source } from "./sources";

// --- Seeded randomness --------------------------------------------------------

/** FNV-1a: a stable 32-bit number for any string. */
export function hashSeed(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** mulberry32: a tiny seeded generator returning 0..1. */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// --- Contours (marching squares over a seeded height field) -------------------

export interface ContourPath {
  d: string;
  /** Every fourth line is an index contour, drawn darker. */
  index: boolean;
}

type Hill = [x: number, y: number, sigma: number, amp: number];

export function hillsFor(seed: string, w = 1000, h = 700): Hill[] {
  const r = seededRandom(hashSeed(seed || "00000"));
  const hills: Hill[] = [];
  for (let i = 0; i < 6; i++) {
    hills.push([
      Math.round(r() * w),
      Math.round(r() * h),
      Math.round(110 + r() * 120),
      Math.round((r() < 0.2 ? -0.5 : 0.5 + r() * 0.5) * 100) / 100,
    ]);
  }
  return hills;
}

/** The contour lines of a zip's seeded terrain, as SVG path data in a w×h box. */
export function contourPaths(
  seed: string,
  opts: { w?: number; h?: number; step?: number; levels?: number } = {},
): ContourPath[] {
  const w = opts.w ?? 1000;
  const h = opts.h ?? 700;
  const S = opts.step ?? 12;
  const levels = opts.levels ?? 16;
  const hills = hillsFor(seed, w, h);
  const phase = (hashSeed(seed) % 997) / 50;
  const height = (x: number, y: number) => {
    let v = 0;
    for (const [hx, hy, sg, amp] of hills) {
      const dx = x - hx;
      const dy = y - hy;
      v += amp * Math.exp(-(dx * dx + dy * dy) / (2 * sg * sg));
    }
    return (
      v +
      0.06 * Math.sin(x / 53 + phase) * Math.cos(y / 41) +
      0.04 * Math.sin((x + y) / 29 + phase)
    );
  };
  const cols = Math.ceil(w / S) + 1;
  const rows = Math.ceil(h / S) + 1;
  const g: number[][] = [];
  for (let j = 0; j < rows; j++) {
    g[j] = [];
    for (let i = 0; i < cols; i++) g[j][i] = height(i * S, j * S);
  }
  const t = (lv: number, p: number, q: number) =>
    q === p ? 0.5 : (lv - p) / (q - p);
  const f = (n: number) => n.toFixed(1);
  const out: ContourPath[] = [];
  for (let L = 0; L < levels; L++) {
    const lv = -0.3 + L * 0.085;
    let d = "";
    for (let j = 0; j < rows - 1; j++) {
      for (let i = 0; i < cols - 1; i++) {
        const a = g[j][i];
        const b = g[j][i + 1];
        const c = g[j + 1][i + 1];
        const e = g[j + 1][i];
        const idx =
          (a > lv ? 8 : 0) |
          (b > lv ? 4 : 0) |
          (c > lv ? 2 : 0) |
          (e > lv ? 1 : 0);
        if (idx === 0 || idx === 15) continue;
        const x = i * S;
        const y = j * S;
        const T: [number, number] = [x + S * t(lv, a, b), y];
        const R: [number, number] = [x + S, y + S * t(lv, b, c)];
        const B: [number, number] = [x + S * t(lv, e, c), y + S];
        const Lf: [number, number] = [x, y + S * t(lv, a, e)];
        const SEGS: Record<number, [number, number][][]> = {
          1: [[Lf, B]],
          2: [[B, R]],
          3: [[Lf, R]],
          4: [[T, R]],
          5: [
            [T, Lf],
            [B, R],
          ],
          6: [[T, B]],
          7: [[T, Lf]],
          8: [[T, Lf]],
          9: [[T, B]],
          10: [
            [T, R],
            [Lf, B],
          ],
          11: [[T, R]],
          12: [[Lf, R]],
          13: [[B, R]],
          14: [[Lf, B]],
        };
        for (const [p, q] of SEGS[idx])
          d += `M${f(p[0])} ${f(p[1])}L${f(q[0])} ${f(q[1])}`;
      }
    }
    if (d) out.push({ d, index: L % 4 === 0 });
  }
  return out;
}

// --- Placing saved deals on the scan table -------------------------------------

export interface LatLng {
  lat: number;
  lng: number;
}

/** A radius that fits every point, rounded up to a readable figure (never under 1 mile). */
export function scanRadius(center: LatLng, points: LatLng[]): number {
  const far = points.reduce((m, p) => Math.max(m, milesBetween(center, p)), 0);
  const want = Math.max(1, far * 1.18);
  const nice = [1, 1.5, 2, 3, 4, 5, 8, 10, 15, 20, 30];
  return nice.find((n) => n >= want) ?? Math.ceil(want / 10) * 10;
}

/**
 * Where a point sits on the stage, in percent of width (x) and height (y).
 * The radius reaches 47% of the stage's width in every direction, so circles stay
 * round whatever the stage's aspect (width / height). Clamped to stay on screen.
 */
export function plotPoint(
  center: LatLng,
  p: LatLng,
  radiusMiles: number,
  aspect: number,
): { x: number; y: number } {
  const dxMi =
    (p.lng - center.lng) * 69.17 * Math.cos((center.lat * Math.PI) / 180);
  const dyMi = (p.lat - center.lat) * 69.0;
  const k = 47 / Math.max(0.1, radiusMiles);
  const x = 50 + dxMi * k;
  const y = 50 - dyMi * k * Math.max(0.2, aspect);
  const clamp = (n: number) =>
    Math.round(Math.min(94, Math.max(6, n)) * 10) / 10;
  return { x: clamp(x), y: clamp(y) };
}

/** "½ MI", "1 MI", "1.5 MI" — the label on a range ring. */
export function milesLabel(mi: number): string {
  if (mi === 0.5) return "½ MI";
  if (mi === 0.25) return "¼ MI";
  return `${Math.round(mi * 10) / 10} MI`;
}

// --- The sweep the "Find deals" button runs -------------------------------------

/** The words added to the search for each strategy, so the sites' own pages come back. */
export const STRATEGY_WORDS: Record<PropertyCategoryId, string> = {
  "tax-lien": "tax lien sale delinquent",
  "tax-deed": "tax deed sale",
  "land-bank": "land bank property",
  "pre-foreclosure": "pre-foreclosure notice of default",
  probate: "probate estate property",
  "sheriff-sale": "sheriff sale",
  "bank-owned": "bank owned REO",
  "gov-owned": "HUD home government owned",
  "motivated-seller": "motivated seller",
  cashflowing: "rental income property",
  "fix-and-flip": "fixer upper as-is",
};

/**
 * The sweep feed's params. The strategy adds its words, and narrows the sources
 * to its own category only when some source really is filed under it.
 */
export function sweepParams(
  zip: string,
  city: string | null | undefined,
  strategy: string,
  sourceCategories: Iterable<string>,
): Record<string, string> {
  const words =
    strategy !== "all"
      ? ((STRATEGY_WORDS as Record<string, string>)[strategy] ?? "")
      : "";
  const q = [zip, city ?? "", words]
    .map((s) => s.trim())
    .filter(Boolean)
    .join(" ");
  const params: Record<string, string> = { kind: "sweep", app: "property", q };
  if (strategy !== "all" && new Set(sourceCategories).has(strategy))
    params.category = strategy;
  return params;
}

// --- Every source for a zip ---------------------------------------------------

export interface SourceLink {
  source: Source;
  href: string;
  /** True when the link already searches this zip / county / state. */
  searched: boolean;
}

export interface SourceGroup {
  id: string;
  label: string;
  links: SourceLink[];
}

/** The live property sources (not paused), grouped by kind in strategy order, each with its link filled. */
export function groupSources(
  sources: Source[],
  terms: SearchTerms,
): SourceGroup[] {
  const order = [
    ...PROPERTY_CATEGORIES.map((c) => c.id as string),
    ...Object.keys(EXTRA_KINDS),
  ];
  const groups = new Map<string, SourceLink[]>();
  for (const s of sources) {
    if (s.app !== "property" || s.paused) continue;
    const { href, searched } = openUrl(s, terms);
    const list = groups.get(s.category) ?? [];
    list.push({ source: s, href, searched });
    groups.set(s.category, list);
  }
  const rank = (id: string) => {
    const i = order.indexOf(id);
    return i < 0 ? order.length : i;
  };
  return [...groups.entries()]
    .sort((a, b) => rank(a[0]) - rank(b[0]) || a[0].localeCompare(b[0]))
    .map(([id, links]) => ({
      id,
      label:
        categoryById(id)?.label ?? EXTRA_KINDS[id] ?? id.replace(/-/g, " "),
      // Links that already search the zip first, then by the owner's rating, then name.
      links: links.sort(
        (a, b) =>
          Number(b.searched) - Number(a.searched) ||
          (b.source.rating ?? 0) - (a.source.rating ?? 0) ||
          a.source.name.localeCompare(b.source.name),
      ),
    }));
}

/** A short date for a ledger row: "Jan 14" (this year) or "Jan 14 2027". */
export function shortDate(iso: string, now = new Date()): string {
  const d = new Date(`${iso}T12:00:00`);
  if (Number.isNaN(d.getTime())) return iso;
  const s = d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  return d.getFullYear() === now.getFullYear() ? s : `${s} ${d.getFullYear()}`;
}

// --- Addresses ------------------------------------------------------------------

/** A read address tidied for the map lookup: no trailing country, single spaces. Null stays null. */
export function cleanAddress(
  address: string | null | undefined,
): string | null {
  if (!address) return null;
  const out = address
    .replace(/\s+/g, " ")
    .replace(
      /[,\s]*\b(United States(?: of America)?|USA|U\.S\.A\.?|US)\.?\s*$/i,
      "",
    )
    .replace(/[,\s]+$/, "")
    .trim();
  return out || null;
}

/** What the map lookup is asked: the tidy address, plus the zip only when the address lacks it. */
export function geocodeQuery(
  address: string | null | undefined,
  zip: string | null | undefined,
): string {
  const a = cleanAddress(address) ?? "";
  return zip && !a.includes(zip) ? `${a} ${zip}`.trim() : a;
}
