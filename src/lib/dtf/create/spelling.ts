// ---------------------------------------------------------------------------
// The spelling check. A shirt with a misspelled word is a ruined print, and the
// local drawer (Flux 2 Klein) misspells often — "IRON WILL" came back as
// "IRON VILL" and "IIBN WIL" on 29 Dec 2026. After a draw, a vision model reads
// the words that are really on the artwork, and this compares them with the
// words the person confirmed. Pure, so it is tested; the reading is server-side.
// ---------------------------------------------------------------------------

/** Letters and digits only, upper case, single spaces — "Iron-Will!" → "IRON WILL". */
export function normWords(s: string): string {
  return s
    .toUpperCase()
    .replace(/[’']/g, "")
    .replace(/[^A-Z0-9]+/g, " ")
    .trim();
}

export interface SpellResult {
  ok: boolean;
  /** Confirmed phrases that are not on the artwork as written. */
  missing: string[];
  /** Words on the artwork one letter away from a confirmed word — "VILL" for "WILL". */
  nearMisses: string[];
  /** What the reader saw, for the message. */
  read: string;
}

/**
 * Every confirmed phrase must appear, in order of its words, in what was read.
 * Spaces are ignored (a stacked "IRON / WILL" reads as "IRONWILL" too), extra
 * words around it are fine — a drawer adding sparks that look like letters is
 * not a spelling mistake.
 */
export function checkSpelling(expected: string[], readWords: string[]): SpellResult {
  const read = readWords.map(normWords).filter(Boolean).join(" ");
  const squashed = read.replace(/ /g, "");
  const missing = expected.filter((phrase) => {
    const want = normWords(phrase);
    if (!want) return false;
    return !read.includes(want) && !squashed.includes(want.replace(/ /g, ""));
  });
  const want = new Set(expected.flatMap((p) => normWords(p).split(" ")).filter((w) => w.length >= 3));
  const nearMisses = [...new Set(read.split(" "))].filter((r) => r.length >= 3 && !want.has(r) && [...want].some((w) => oneEdit(r, w)));
  return { ok: missing.length === 0 && nearMisses.length === 0, missing, nearMisses, read };
}

/** True when a and b differ by exactly one substitution, insertion or deletion. */
export function oneEdit(a: string, b: string): boolean {
  if (a === b || Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  if (a.length === b.length) return a.slice(i + 1) === b.slice(i + 1);
  return a.length > b.length ? a.slice(i + 1) === b.slice(i) : a.slice(i) === b.slice(i + 1);
}
