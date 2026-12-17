// ---------------------------------------------------------------------------
// Websites — which rows are NEW.
//
// The library fills itself, so a site can appear without the owner doing
// anything here. New = arrived after the library was first looked at on this
// device, and not yet opened, starred or edited. Whatever was already there on
// that first look counts as known: a page where every row shines says nothing.
// ---------------------------------------------------------------------------

export function arrivals(
  known: readonly string[] | null,
  keys: readonly string[],
  overrides: Record<string, unknown>,
): { known: string[] | null; fresh: Set<string> } {
  // An empty first look is not a baseline: a source that failed to load would
  // make every site "new" when it came back.
  if (!known) return { known: keys.length ? [...keys] : null, fresh: new Set() };
  const have = new Set(known);
  const fresh = new Set<string>();
  for (const key of keys) {
    if (have.has(key)) continue;
    // Touched by the owner = reviewed, and it stays that way.
    if (overrides[key]) have.add(key);
    else fresh.add(key);
  }
  return { known: [...have], fresh };
}
