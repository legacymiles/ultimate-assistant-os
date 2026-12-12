// ---------------------------------------------------------------------------
// Take facts from either rung of the ladder, without trusting either one.
//
// This exists because of a bug that made the whole destination panel dead
// without failing anywhere. The two rungs hand back facts in DIFFERENT shapes:
//
//   - the CLOUD rung is `/api/jarvis/interview`, which has already run
//     `coerceFacts`, so its facts arrive COERCED: { id, op, target, label,
//     value, kind, quote }.
//   - the PLAN rung is Claude on the owner's PC answering in raw JSON, so its
//     facts arrive the way the MODEL writes them: { surface, path, pack,
//     valueKind, … } with no `target` at all.
//
// Running `coerceFacts` on an already-coerced fact drops it: it reads
// `o.surface`, which by then lives at `o.target.surface`. So every fact the
// hub's own route returned was thrown away, silently, and the panel stayed
// empty while the conversation looked perfect. Nothing threw, nothing logged.
//
// So: sniff the shape, and run the right path. The secret check runs on BOTH,
// because a trust boundary that only guards one of two doors is not one.
// ---------------------------------------------------------------------------

import { coerceFacts, smellsSecret } from "../capture/facts";
import type { CaptureTarget, CapturedFact } from "../capture/types";

/** A fact as the capture pipeline has already shaped it. */
type Coerced = Omit<CapturedFact, "verdict" | "chosen" | "current">;

function looksCoerced(o: Record<string, unknown>): boolean {
  const t = o.target as Record<string, unknown> | undefined;
  return !!t && typeof t === "object" && typeof t.surface === "string";
}

function validTarget(t: unknown): t is CaptureTarget {
  if (!t || typeof t !== "object") return false;
  const o = t as Record<string, unknown>;
  if (o.surface === "person") return typeof o.displayName === "string";
  if (o.surface === "profile" || o.surface === "folder") return Array.isArray(o.path) && o.path.length > 0;
  return false;
}

/**
 * Read a reply's `facts` into usable facts, whichever rung produced them.
 *
 * Returns only well-formed facts with a real target and no credential in
 * them. Anything else is dropped rather than repaired — a fact a parser
 * patched up is exactly what must never reach the owner's record.
 */
export function adoptFacts(raw: unknown): Coerced[] {
  const list = Array.isArray(raw) ? raw : [];
  if (!list.length) return [];

  const first = list.find((f) => f && typeof f === "object") as Record<string, unknown> | undefined;
  if (!first) return [];

  // The PC rung's shape: let the existing boundary do the whole job.
  if (!looksCoerced(first)) return coerceFacts({ facts: list }).facts;

  const out: Coerced[] = [];
  for (const [i, f] of list.slice(0, 20).entries()) {
    if (!f || typeof f !== "object") continue;
    const o = f as Record<string, unknown>;
    const label = typeof o.label === "string" ? o.label.trim() : "";
    const value = typeof o.value === "string" ? o.value.trim() : "";
    if (!label || !value) continue;
    if (!validTarget(o.target)) continue;
    // Runs on this path too: the route guards its own output, but a fact that
    // reaches the record must have been checked on the way in regardless of
    // which door it came through.
    if (smellsSecret(label, value)) continue;
    out.push({
      id: typeof o.id === "string" && o.id ? o.id : `cf-${Date.now().toString(36)}-${i}`,
      op: o.op === "end" ? "end" : "set",
      target: o.target,
      label,
      value,
      kind: (typeof o.kind === "string" ? o.kind : "text") as Coerced["kind"],
      quote: typeof o.quote === "string" ? o.quote.slice(0, 140) : "",
    });
  }
  return out;
}
