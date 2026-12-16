// ---------------------------------------------------------------------------
// Every social-link download, kept — the successes and above all the failures.
//
// Why this exists, in the owner's words: "I shouldn't have to keep telling you
// and resending links." Until now every failed download was handled politely
// and then vanished. The route caught the error, wrote one sentence on screen,
// and kept nothing — so the only record of a failure was the owner noticing it
// and pasting the link into a chat. Four apps, weeks of failures, and not one
// of them was written down anywhere.
//
// That is the real defect behind "it works one time in five": not any single
// site, but that nobody could see the pattern. A dead keyless route looks
// exactly like a private post when you are told about one link at a time.
//
// So every attempt now lands here with its whole trail: which strategies ran,
// what each one said, how long it took, whether the PC was asked, and the
// sentence the person actually read. Then:
//
//   * the owner sees it in the app,
//   * Claude Code reads it through the connector (`download_failures`) without
//     anyone resending anything,
//   * and `summarise` groups it, which is what turns nine separate reports into
//     "Facebook ×9, every one of them an app shell with no video".
//
// Pure, so the rules are tested rather than eyeballed. The store is
// server/attemptStore.ts; the one door that writes to it is getVideo.ts.
// ---------------------------------------------------------------------------

import type { Platform } from "./platform";

/** How many attempts are kept at all. Enough to see a pattern, bounded. */
export const MAX_ATTEMPTS = 300;
/** And for how long. A failure older than this says nothing about today. */
export const KEEP_DAYS = 30;

/** Where the download was tried from. */
export type AttemptWhere = "server" | "pc";

/** One download, as it happened. */
export interface DownloadAttempt {
  id: string;
  /** ISO. */
  at: string;
  url: string;
  platform: Platform;
  /** Which screen asked — "cook-connect", "dance-studio", "viral-studio", "queue-247". */
  app: string;
  where: AttemptWhere;
  ok: boolean;
  /** How long it took, milliseconds. */
  ms: number;
  /** The strategy that worked, when one did. */
  via?: string;
  bytes?: number;
  /** The sentence the person read. Only on a failure. */
  error?: string;
  /** The site really answered with a login wall. */
  needsLogin?: boolean;
  /** Every strategy that ran and what it said. */
  trail: string[];
}

export interface AttemptsDoc {
  attempts: DownloadAttempt[];
}

export const emptyAttempts = (): AttemptsDoc => ({ attempts: [] });

/** A stored document from any version, as this one. */
export function normalizeAttempts(doc: Partial<AttemptsDoc> | null | undefined): AttemptsDoc {
  const list = Array.isArray(doc?.attempts) ? doc.attempts : [];
  return { attempts: list.filter((a): a is DownloadAttempt => Boolean(a && typeof a === "object" && typeof a.id === "string")) };
}

/**
 * Newest first, capped, and anything older than KEEP_DAYS dropped.
 *
 * `now` is a parameter because a pruning rule tested against the real clock is
 * a test that passes today and fails on the boundary.
 */
export function prune(doc: AttemptsDoc, now = Date.now()): AttemptsDoc {
  const floor = now - KEEP_DAYS * 86_400_000;
  const kept = doc.attempts
    .filter((a) => {
      const t = Date.parse(a.at);
      return !Number.isFinite(t) || t >= floor;
    })
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
    .slice(0, MAX_ATTEMPTS);
  return { attempts: kept };
}

/** One attempt recorded. */
export function addAttempt(doc: AttemptsDoc, attempt: DownloadAttempt, now = Date.now()): AttemptsDoc {
  return prune({ attempts: [attempt, ...doc.attempts.filter((a) => a.id !== attempt.id)] }, now);
}

/** Just the failures, newest first. */
export function failures(doc: AttemptsDoc): DownloadAttempt[] {
  return doc.attempts.filter((a) => !a.ok);
}

/** One group of failures that share a site and a reason. */
export interface FailureGroup {
  platform: Platform;
  /** The shared reason, as the person read it. */
  error: string;
  count: number;
  /** Which screens hit it. */
  apps: string[];
  /** The most recent link, so it can be retried without asking anyone. */
  lastUrl: string;
  /** ISO of the most recent one. */
  lastAt: string;
  /** Whether the PC was ever asked for any of them. */
  askedPc: boolean;
}

/**
 * Failures grouped by site and reason, worst first.
 *
 * This is the whole point of keeping them. Nine reports of "it didn't work"
 * are nine mysteries; "Facebook ×9, all of them the keyless pages answering
 * with no video, the PC never asked" is a bug with an address.
 */
export function summarise(doc: AttemptsDoc): FailureGroup[] {
  const groups = new Map<string, FailureGroup>();
  for (const a of failures(doc)) {
    // The reason, not the link: two different posts failing the same way are
    // one problem, and grouping by URL would hide exactly that.
    const error = (a.error ?? "unknown").trim();
    const key = `${a.platform}\u0000${error}`;
    const seen = groups.get(key);
    if (!seen) {
      groups.set(key, {
        platform: a.platform,
        error,
        count: 1,
        apps: [a.app],
        lastUrl: a.url,
        lastAt: a.at,
        askedPc: a.where === "pc",
      });
      continue;
    }
    seen.count++;
    if (!seen.apps.includes(a.app)) seen.apps.push(a.app);
    if (Date.parse(a.at) > Date.parse(seen.lastAt)) {
      seen.lastAt = a.at;
      seen.lastUrl = a.url;
    }
    if (a.where === "pc") seen.askedPc = true;
  }
  return [...groups.values()].sort((x, y) => y.count - x.count || Date.parse(y.lastAt) - Date.parse(x.lastAt));
}

/** How many attempts succeeded, out of how many, over the whole log. */
export function successRate(doc: AttemptsDoc): { ok: number; total: number } {
  return { ok: doc.attempts.filter((a) => a.ok).length, total: doc.attempts.length };
}

/**
 * The log as a few lines of plain text, for an agent reading it through the
 * connector. Written to be read, not parsed: the thing that has to survive is
 * "what is failing, where, and is there a link I can try right now".
 */
export function describeFailures(doc: AttemptsDoc, limit = 12): string {
  const groups = summarise(doc).slice(0, limit);
  const { ok, total } = successRate(doc);
  if (!total) return "No social-link downloads have been recorded yet.";
  const head = `${ok} of ${total} recorded downloads worked (last ${KEEP_DAYS} days).`;
  if (!groups.length) return `${head} No failures.`;
  const lines = groups.map((g) => {
    const apps = g.apps.join(", ");
    const pc = g.askedPc ? "" : " — the PC was never asked";
    return `${g.platform} ×${g.count} in ${apps}${pc}\n  "${g.error}"\n  latest ${g.lastAt}: ${g.lastUrl}`;
  });
  return [head, "", ...lines].join("\n");
}
