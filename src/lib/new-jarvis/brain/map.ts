// ---------------------------------------------------------------------------
// Where every app lives — the part of a Claude Code session Jarvis never had.
//
// The owner, 2026-12-28: "i just asked it to edit my baby no scroll app and i
// dont think it even knows where it is". It didn't. The chat's instructions
// said "a change to an existing app is a normal job" and never named an app,
// so the model had a shell, a repo of 55 apps, and no idea which folder.
//
// app-map.json is written by `npm run apps:records` from the same catalog and
// records the timeline reads, and `npm run check:records` fails when it is
// stale. It is the SLIM half on purpose: the full records are ~870 KB and this
// is bundled into a Worker that is close to its size ceiling.
//
// Pure, so the server prompt, the browser's tools and the tests share it.
// ---------------------------------------------------------------------------

import MAP from "./app-map.json";

export interface AppPlace {
  slug: string;
  title: string;
  /** What it is, in a sentence or two, from its record. */
  about: string;
  /** The page's address. */
  route: string;
  /** Code folders, relative to the repo root. */
  folders: string[];
}

export const APP_MAP: AppPlace[] = MAP as AppPlace[];

const words = (s: string) => s.toLowerCase().replace(/[’']/g, "").replace(/[^a-z0-9]+/g, " ").trim();
const tight = (s: string) => words(s).replace(/ /g, "");
/** What was said, without "my … app". Titles are never stripped: "Website Studio" is not "studio". */
const bare = (s: string) => words(s).replace(/\b(the|my|a|an|app|apps|please)\b/g, "").replace(/ /g, "");

/** Edits to turn one word into another, stopping early past `max`. */
function editDistance(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) {
      next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    row = next;
  }
  return row[b.length];
}

type Named = { slug: string; title: string };

/**
 * Which app a NAME means: "baby no scroll", "babynoscroll", "baby no scrol".
 *
 * Null when two apps fit equally well: editing the wrong app is worse than
 * asking which one.
 */
export function resolveApp<T extends Named>(said: string, apps: T[]): T | null {
  const slug = said.trim().toLowerCase().replace(/^\/?apps\//, "").replace(/[/?#].*$/, "");
  const want = bare(said);
  const whole = tight(said);
  const is = (a: T, n: string) => Boolean(n) && (tight(a.title) === n || tight(a.slug) === n);
  const exact = apps.find((a) => a.slug === slug) ?? apps.find((a) => is(a, whole)) ?? apps.find((a) => is(a, want));
  if (exact) return exact;
  if (want.length < 3) return null;

  const part = apps.filter((a) => {
    const t = tight(a.title);
    return t.includes(want) || (t.length >= 4 && want.includes(t));
  });
  if (part.length === 1) return part[0];
  if (part.length > 1) return null;

  // A typo or a dictation slip. One slip per five letters, and it must be the
  // only app that close.
  const max = Math.floor(want.length / 5);
  if (!max) return null;
  const near = apps
    .map((a) => ({ a, d: Math.min(editDistance(want, tight(a.title), max), editDistance(want, tight(a.slug), max)) }))
    .filter((x) => x.d <= max)
    .sort((x, y) => x.d - y.d);
  if (!near.length || (near.length > 1 && near[0].d === near[1].d)) return null;
  return near[0].a;
}

/** Apps a whole MESSAGE names, longest title first, so "Cook Connect" wins over a shorter overlap. */
export function appsNamed(message: string, apps: AppPlace[] = APP_MAP, limit = 3): AppPlace[] {
  let text = ` ${words(message)} `;
  const out: AppPlace[] = [];
  for (const a of [...apps].sort((x, y) => words(y.title).length - words(x.title).length)) {
    const hit = [words(a.title), words(a.slug)].find((n) => n.length >= 4 && text.includes(` ${n} `));
    if (!hit) continue;
    text = text.replace(` ${hit} `, "  ");
    out.push(a);
  }
  // "Jarvis, edit my baby app" is talking TO Jarvis, not about it.
  const about = out.length > 1 ? out.filter((a) => a.slug !== "jarvis") : out;
  return about.slice(0, limit);
}

/**
 * The apps a CONVERSATION is about, from the owner's messages, oldest first:
 * the ones just named, else the last ones named before. "What does it do?"
 * names nothing and still means the app from the message above it.
 */
export function appsMeant(said: string[], apps: AppPlace[] = APP_MAP): AppPlace[] {
  for (const text of said.slice(-8).reverse()) {
    const hit = appsNamed(text, apps);
    if (hit.length) return hit;
  }
  return [];
}

export const recordPath = (slug: string) => `docs/apps/${slug}.md`;
export const pagePath = (slug: string) => `src/app/apps/${slug}/page.tsx`;

/** One app, as the lines a builder needs before touching it. */
export function placeText(a: AppPlace): string {
  return [
    `${a.title} — slug \`${a.slug}\`, opens at ${a.route || `/apps/${a.slug}`}`,
    `  what it is: ${a.about || "read its record before saying"}`,
    `  page: ${pagePath(a.slug)}`,
    `  code: ${a.folders.join(", ") || "find it from the page's imports"}`,
    `  record (read first, update with the change): ${recordPath(a.slug)}`,
  ].join("\n");
}

/** Every app on one line each. Rides in the prompt, so it is kept terse. */
export function mapText(apps: AppPlace[] = APP_MAP): string {
  return apps.map((a) => `${a.title} = ${a.slug}`).join(" · ");
}
