// Naming rules shared by styles and designs. No imports, so anything can use it.

/** "X copy", then "X copy 2", "X copy 3" — never two copies with one name. */
export function copyName(name: string, taken: string[], max = 60): string {
  const base = name.replace(/ copy( \d+)?$/, "");
  const used = new Set(taken.map((t) => t.toLowerCase()));
  for (let n = 1; n < 1000; n++) {
    const suffix = n === 1 ? " copy" : ` copy ${n}`;
    const candidate = base.slice(0, max - suffix.length) + suffix;
    if (!used.has(candidate.toLowerCase())) return candidate;
  }
  return `${base.slice(0, max - 5)} copy`;
}
