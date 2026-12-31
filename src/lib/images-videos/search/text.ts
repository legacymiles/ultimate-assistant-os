// Words, the way people type and say them: plurals, accents, small slips.

/** Lower case, no accents, no apostrophes ("Mama's" and "mama" are one word). */
export const fold = (s: string): string => clean(s).normalize("NFD").replace(/\p{M}/gu, "");
/** As fold(), with accents kept, because the database compares letters exactly. */
export const clean = (s: string): string => s.toLowerCase().replace(/['’]s\b/gu, "").replace(/['’]/gu, "");
export const split = (s: string): string[] => s.split(/[^\p{L}\p{N}]+/u).filter(Boolean);

/** One key for "puppy" and "puppies", "movie" and "movies", "beach" and "beaches". */
export function stem(w: string): string {
  if (w.length <= 3) return w;
  let s = w;
  if (/(ch|sh|x|ss|zz)es$/.test(s)) s = s.slice(0, -2);
  else if (/[^su]s$/.test(s) && !s.endsWith("is")) s = s.slice(0, -1);
  if (/ie$/.test(s)) return s.slice(0, -1);
  return /[^aeiou]y$/.test(s) ? `${s.slice(0, -1)}i` : s;
}
export const keys = (s: string): string[] => split(fold(s)).map(stem);

/** A piece of text both the singular and the plural contain, for the database. */
export function needle(word: string): string {
  const w = split(clean(word)).sort((a, b) => b.length - a.length)[0] ?? "", s = stem(w);
  return s.endsWith("i") && !w.endsWith("i") ? s.slice(0, -1) : s;
}

/** Does this text hold that phrase, as whole words in a row? `loose` lets "roof" find "rooftop". */
export function holds(text: string, phrase: string[], loose = false): boolean {
  const have = keys(text);
  if (!phrase.length) return false;
  for (let i = 0; i + phrase.length <= have.length; i++) {
    if (phrase.every((p, n) => have[i + n] === p || (loose && p.length >= 4 && have[i + n].startsWith(p)))) return true;
  }
  return false;
}

/** Letters added, dropped, changed or swapped to turn one word into the other. */
export function slips(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array<number>(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  }
  return d[a.length][b.length];
}

/** The one word this was probably meant to be, or null. A tie is not a guess. */
export function meant(word: string, choices: string[]): string | null {
  const w = fold(word);
  if (w.length < 4) return choices.find((c) => fold(c) === w) ?? null;
  const near = [...new Set(choices)].map((c) => ({ c, n: slips(w, fold(c)) }))
    .filter(({ c, n }) => n === 0 || (fold(c)[0] === w[0] && n <= (w.length >= 8 ? 2 : 1)))
    .sort((a, b) => a.n - b.n);
  return near[0] && (near.length === 1 || near[1].n > near[0].n) ? near[0].c : null;
}
