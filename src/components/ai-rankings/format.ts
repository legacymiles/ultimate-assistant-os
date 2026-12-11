// ---------------------------------------------------------------------------
// The small shared formatters the graph, the table and the model sheet all
// write numbers with.
//
// They lived in the chart component until the chart was rebuilt as maker
// curves; three files importing a date formatter out of a <svg> renderer is
// the kind of thing that makes a component impossible to delete.
// ---------------------------------------------------------------------------

/** Reserved for $0. Never handed to a maker — see `families.ts`. */
export const FREE_INK = "#10b981";

/** The house accent, used where one paid colour is needed and no maker ink is. */
export const PAID_INK = "#6366f1";

/** A price per million tokens. */
export function money(v: number): string {
  if (v === 0) return "Free";
  if (v < 0.1) return `$${v.toFixed(3)}`;
  if (v < 10) return `$${v.toFixed(2)}`;
  return `$${v.toFixed(0)}`;
}

export function tokens(n: number): string {
  if (!n) return "—";
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(n % 1_000_000 ? 1 : 0)}M`;
  if (n >= 1000) return `${Math.round(n / 1000)}K`;
  return String(n);
}

export function listedOn(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "unknown";
  return d.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}
