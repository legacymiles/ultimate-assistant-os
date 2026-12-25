// Crashes that file themselves.
//
// The owner, 2026-12-24: "things need to be identified and fixed quickly."
// Identifying them is the rest of this folder. This is the other half — the
// worst of them stop waiting for the owner to open a page and accept them, and
// land in that app's In Queue overnight with the stack and the deploy that
// brought them, ready for a 24/7 agent or the next session.
//
// The bar is deliberately high. Self-Improving Apps is PROPOSE ONLY by
// contract, and that still holds: filing a fix TASK changes no app, and what
// the task ships is still gated by the agent's own ship mode. But a queue
// filled with every console warning is a queue nobody reads, so only a crash
// that is hurting someone right now gets through.

import type { Weighed } from "./log";

/** Whose app it is, from the pages it happened on. "" when it is site-wide.
 *  (Same rule as `slugFromUrl` in self-improving/facts.ts, kept local so the
 *  error log does not depend on the app that reads it.) */
export function slugOf(w: Weighed): string {
  for (const url of w.entry.urls) {
    const m = url.match(/\/apps\/([a-z0-9][a-z0-9-]*)/i);
    if (m) return m[1].toLowerCase();
  }
  return "";
}

/**
 * The bar: it must be urgent on its own weight, AND either be new since this
 * deploy (a regression, so the cause is one commit away) or have hit several
 * browsers or several times (so it is not one person's one bad moment).
 * Already filed, already fixed, or no app to file it against → no.
 */
export function autoFileable(w: Weighed): boolean {
  const e = w.entry;
  if (e.resolvedAt || e.filedAt) return false;
  if (w.urgency !== "now") return false;
  if (e.kind === "console") return false;
  if (!slugOf(w)) return false;
  return w.isNew || e.agents.length > 1 || e.count >= 5;
}

/** What the queue row says. Written to be worked from, not read and re-asked about. */
export function fixBrief(w: Weighed, site: string): string {
  const e = w.entry;
  const lines = [
    `Fix this crash — it filed itself because ${w.why.join(", ")}.`,
    "",
    `What: ${e.message}`,
    `Kind: ${e.kind} · ${e.count}× · ${e.agents.length} browser${e.agents.length === 1 ? "" : "s"}`,
    e.urls.length ? `Where: ${e.urls.join(", ")}` : "",
    e.firstRelease ? `First seen on deploy ${e.firstRelease}${w.isNew ? " — the one that is live, so this is a regression IT caused" : ""}` : "",
    `First ${e.firstSeen} · last ${e.lastSeen}`,
    "",
    e.stack ? `Stack:\n${e.stack.slice(0, 1_200)}\n` : "",
    "Read the entry with the site_errors connector tool before anything else — do not ask what broke.",
    w.isNew && e.firstRelease ? `Start at \`git show ${e.firstRelease}\`: that deploy introduced it.` : "",
    "Fix the cause, add the test that would have caught it, then mark the entry resolved.",
    `Entry: ${site}/apps/jarvis#site-errors (id ${e.id})`,
  ];
  return lines.filter((l) => l !== "").join("\n").slice(0, 3_800);
}

export interface Filing {
  id: string;
  slug: string;
  folder: string;
  title: string;
  text: string;
}

/** Everything worth filing, worst first, one row each. */
export function filings(ranked: Weighed[], site: string): Filing[] {
  return ranked.filter(autoFileable).map((w) => ({
    id: w.entry.id,
    slug: slugOf(w),
    folder: `app:${slugOf(w)}`,
    title: w.entry.message.slice(0, 110),
    text: fixBrief(w, site),
  }));
}
