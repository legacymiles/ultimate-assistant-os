// ---------------------------------------------------------------------------
// Site errors — every crash on the hub, and on client sites, in one log.
//
// The first rung of Felix's "keep it crash-free" ladder is knowing a crash
// happened before anyone reports it. Browsers send a report (the hub through
// ErrorReporter, client sites through /jarvis-errors.js); the server folds it
// into one entry per FINGERPRINT, so a crash that fires a thousand times is
// one row with a count of a thousand, not a thousand rows.
//
// The log feeds three things: the Site errors widget on the Deck, the Improve
// self-audit, and super-board's super-collect (as the `jarvis-errors` custom
// source), which files verified Backlog cards from it.
//
// Pure: no I/O here, so the folding and the noise filter are tested.
// ---------------------------------------------------------------------------

/**
 * "caught" = a failure the page handled (it showed the owner a message) but that still means
 * something broke. "http" = a request that came back 4xx/5xx or never answered, reported by the
 * fetch wrapper whether or not any caller noticed. "dead" = a control that was pressed and did
 * nothing at all — no crash, no request, no change on screen (owner, 2026-12-24).
 */
export type ErrorKind = "error" | "rejection" | "render" | "server" | "console" | "caught" | "http" | "dead";

export interface ErrorReport {
  /** Which site: "hub" for this one, or the client site's name from the script tag. */
  site: string;
  kind: ErrorKind;
  message: string;
  stack?: string;
  /** Page it happened on (path + query stripped of anything that looks like a secret). */
  url?: string;
  /** Short browser label, e.g. "iPhone Safari". */
  agent?: string;
  /** Next.js error digest, when the boundary has one. */
  digest?: string;
  /** Which deploy the browser was running (NEXT_PUBLIC_RELEASE — a commit, or a build stamp). */
  release?: string;
}

export interface ErrorEntry {
  id: string;
  site: string;
  kind: ErrorKind;
  message: string;
  stack: string;
  /** Up to five distinct pages it has happened on. */
  urls: string[];
  agents: string[];
  count: number;
  firstSeen: string;
  lastSeen: string;
  /** Owner marked it fixed. A new occurrence after that re-opens it. */
  resolvedAt?: string;
  /** The deploy it was first seen on, and the latest one it has been seen on. */
  firstRelease?: string;
  lastRelease?: string;
  /** When it filed itself as a fix task, so it files once (see autofile.ts). */
  filedAt?: string;
}

export interface ErrorLog {
  entries: ErrorEntry[];
}

export const MAX_ENTRIES = 300;
const MAX_MESSAGE = 500;
const MAX_STACK = 4_000;

/** Errors no one can act on: browser noise, extensions, cross-origin "Script error.". */
const NOISE = [
  /^script error\.?$/i,
  /resizeobserver loop/i,
  /^(uncaught )?(abort|cancel)ed?/i,
  /the user aborted a request/i,
  /^loading chunk \d+ failed/i, // a deploy landed mid-session; the reload fixes it
  /^network ?error$/i,
];

/** A crash whose stack starts inside a browser extension is the extension's, not ours. */
const EXTENSION = /(chrome|moz|safari-web)-extension:\/\//;

export function isNoise(r: Pick<ErrorReport, "message" | "stack">): boolean {
  if (NOISE.some((re) => re.test(r.message.trim()))) return true;
  const firstFrame = (r.stack ?? "").split("\n").slice(1).find((l) => l.trim());
  return Boolean(firstFrame && EXTENSION.test(firstFrame));
}

const clip = (s: unknown, n: number) => (typeof s === "string" ? s.slice(0, n) : "");

/** Drop query strings and anything token-shaped, so a log never holds a secret link. */
export function cleanUrl(u: unknown): string {
  const s = clip(u, 600);
  if (!s) return "";
  try {
    const url = new URL(s, "https://x.invalid");
    const path = url.pathname.replace(/[A-Za-z0-9_-]{24,}/g, ":id");
    return url.host === "x.invalid" ? path : `${url.host}${path}`;
  } catch {
    return s.split("?")[0].slice(0, 200);
  }
}

const KINDS: ErrorKind[] = ["error", "rejection", "render", "server", "console", "caught", "http", "dead"];

/** Whatever arrived over the wire, made safe and bounded — or null if unusable. */
export function coerceReport(raw: unknown): ErrorReport | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const message = clip(r.message, MAX_MESSAGE).trim();
  if (!message) return null;
  const site = (clip(r.site, 60).trim() || "hub").replace(/[^\w .-]/g, "").slice(0, 60) || "hub";
  return {
    site,
    kind: KINDS.includes(r.kind as ErrorKind) ? (r.kind as ErrorKind) : "error",
    message,
    stack: clip(r.stack, MAX_STACK) || undefined,
    url: cleanUrl(r.url) || undefined,
    agent: clip(r.agent, 40) || undefined,
    digest: clip(r.digest, 40) || undefined,
    release: clip(r.release, 40).replace(/[^\w.-]/g, "").slice(0, 40) || undefined,
  };
}

/** The same message with its changing parts (ids, numbers, quotes, urls) flattened. */
export function normalizeMessage(m: string): string {
  return m
    .toLowerCase()
    .replace(/https?:\/\/\S+/g, "<url>")
    .replace(/(["'`]).*?\1/g, "<s>")
    .replace(/\b[0-9a-f]{8,}\b/g, "<id>")
    .replace(/\d+/g, "<n>")
    .replace(/\s+/g, " ")
    .trim();
}

/** The first stack frame that is the app's own code, without line numbers. */
function topFrame(stack?: string): string {
  if (!stack) return "";
  for (const line of stack.split("\n").slice(1, 12)) {
    const m = line.match(/(?:\(|@|at )([^()\s]+?\.(?:js|ts|tsx|jsx|mjs))(?::\d+)*\)?\s*$/);
    if (m && !/node_modules|chunks\/framework|react-dom/.test(m[1])) return m[1].replace(/\?.*$/, "").replace(/-[0-9a-f]{8,}/, "");
  }
  return "";
}

/** Small, stable, non-crypto hash (FNV-1a) — ids only need to be stable, not secret. */
function fnv(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36);
}

export function fingerprint(r: ErrorReport): string {
  return `${r.site.toLowerCase()}-${fnv(`${r.site.toLowerCase()}|${r.kind}|${normalizeMessage(r.message)}|${topFrame(r.stack)}`)}`;
}

const addUnique = (list: string[], v: string | undefined, max: number) =>
  !v || list.includes(v) ? list : [...list, v].slice(-max);

/** Fold one report into the log. Returns the new log and the entry it landed on. */
export function record(log: ErrorLog, report: ErrorReport, now: Date): { log: ErrorLog; entry: ErrorEntry } {
  const at = now.toISOString();
  const id = fingerprint(report);
  const existing = log.entries.find((e) => e.id === id);
  let entry: ErrorEntry;
  if (existing) {
    entry = {
      ...existing,
      count: existing.count + 1,
      lastSeen: at,
      urls: addUnique(existing.urls, report.url, 5),
      agents: addUnique(existing.agents, report.agent, 5),
      stack: existing.stack || report.stack || "",
      lastRelease: report.release ?? existing.lastRelease,
      // Happening again after "fixed" means it isn't.
      resolvedAt: undefined,
    };
  } else {
    entry = {
      id,
      site: report.site,
      kind: report.kind,
      message: report.message,
      stack: report.stack ?? "",
      urls: report.url ? [report.url] : [],
      agents: report.agent ? [report.agent] : [],
      count: 1,
      firstSeen: at,
      lastSeen: at,
      firstRelease: report.release,
      lastRelease: report.release,
    };
  }
  const rest = log.entries.filter((e) => e.id !== id);
  // Newest first; past the cap, the oldest resolved entries go first, then the oldest.
  let entries = [entry, ...rest];
  if (entries.length > MAX_ENTRIES) {
    const byAge = [...entries].sort((a, b) => Number(!a.resolvedAt) - Number(!b.resolvedAt) || a.lastSeen.localeCompare(b.lastSeen));
    const drop = new Set(byAge.slice(0, entries.length - MAX_ENTRIES).map((e) => e.id));
    entries = entries.filter((e) => !drop.has(e.id));
  }
  return { log: { entries }, entry };
}

export function resolve(log: ErrorLog, id: string, now: Date, reopen = false): ErrorLog {
  return {
    entries: log.entries.map((e) => (e.id === id ? { ...e, resolvedAt: reopen ? undefined : now.toISOString() } : e)),
  };
}

/** Stamp the entries that have been filed as fix tasks, so they file once. */
export function markFiled(log: ErrorLog, ids: string[], now: Date): ErrorLog {
  const set = new Set(ids);
  const at = now.toISOString();
  return { entries: log.entries.map((e) => (set.has(e.id) ? { ...e, filedAt: at } : e)) };
}

export function openEntries(log: ErrorLog): ErrorEntry[] {
  return log.entries.filter((e) => !e.resolvedAt).sort((a, b) => b.lastSeen.localeCompare(a.lastSeen));
}

/** Open errors seen in the last `days` days. */
export function recentOpen(log: ErrorLog, now: Date, days = 7): ErrorEntry[] {
  const since = now.getTime() - days * 86_400_000;
  return openEntries(log).filter((e) => Date.parse(e.lastSeen) >= since);
}

// --- Which errors actually matter -----------------------------------------
//
// A count is not an impact. 300 console warnings on a page nobody opens matter
// less than one crash screen on the app the owner uses every day, and a crash
// that arrived with THIS deploy is a regression — the thing most worth fixing
// in the next ten minutes, because what caused it is still fresh. So every
// entry is weighed by: what broke, how many different browsers (≈ people) hit
// it, how often, how recently, and whether it is new since the last deploy.

export type Urgency = "now" | "soon" | "watch";

export interface Weighed {
  entry: ErrorEntry;
  urgency: Urgency;
  score: number;
  /** Plain-words reasons, in the order they counted. */
  why: string[];
  /** First seen on the deploy currently live: a regression this deploy caused. */
  isNew: boolean;
}

/** What the person could not do, by kind. A crash screen beats a logged warning. */
const KIND_WEIGHT: Record<ErrorKind, number> = {
  render: 40, // the page replaced itself with a crash screen
  server: 35, // a route answered 5xx
  dead: 30, // a control did nothing at all
  error: 25,
  http: 25,
  caught: 20,
  rejection: 15,
  console: 5,
};

const KIND_WHY: Partial<Record<ErrorKind, string>> = {
  render: "shows a crash screen",
  server: "a route is failing",
  dead: "a control does nothing",
  http: "a request is failing",
};

export function weigh(e: ErrorEntry, now: Date, release?: string): Weighed {
  const why: string[] = [];
  let score = KIND_WEIGHT[e.kind] ?? 20;
  if (KIND_WHY[e.kind]) why.push(KIND_WHY[e.kind]!);

  const isNew = Boolean(release && e.firstRelease && e.firstRelease === release);
  if (isNew) {
    score += 25;
    why.push("new since this deploy");
  }

  // Distinct browsers is the closest thing to "how many people", without
  // tracking anybody: the log keeps at most five, so this tops out at 30.
  if (e.agents.length > 1) {
    score += e.agents.length * 6;
    why.push(`${e.agents.length} browsers`);
  }

  score += Math.min(e.count, 50) / 2;
  if (e.count >= 10) why.push(`${e.count}×`);

  const ageHours = (now.getTime() - Date.parse(e.lastSeen)) / 3_600_000;
  if (ageHours <= 24) {
    score += 15;
    why.push("seen today");
  } else if (ageHours >= 7 * 24) {
    score -= 10;
    why.push("not seen in a week");
  }

  // An app page is somewhere the owner or a user was trying to do something;
  // a legal or error page is not.
  if (e.urls.some((u) => /\/apps\//.test(u))) score += 5;

  const urgency: Urgency = score >= 70 ? "now" : score >= 40 ? "soon" : "watch";
  return { entry: e, urgency, score: Math.round(score), why, isNew };
}

/** Every open error, worst first. The order the fix list should be worked in. */
export function byImpact(log: ErrorLog, now: Date, release?: string): Weighed[] {
  return openEntries(log)
    .map((e) => weigh(e, now, release))
    .sort((a, b) => b.score - a.score || b.entry.lastSeen.localeCompare(a.entry.lastSeen));
}

/**
 * The shape super-collect's custom http source reads
 * (map: items/id/title/body/url/count — see the board config).
 */
export function toCollect(log: ErrorLog, origin: string): { items: { id: string; title: string; body: string; url: string; count: number }[] } {
  return {
    items: openEntries(log).map((e) => ({
      id: e.id,
      title: `[${e.site}] ${e.message}`.slice(0, 200),
      body: [
        `Site: ${e.site} · kind: ${e.kind} · ${e.count}× · first ${e.firstSeen} · last ${e.lastSeen}`,
        e.urls.length ? `Pages: ${e.urls.join(", ")}` : "",
        e.agents.length ? `Browsers: ${e.agents.join(", ")}` : "",
        e.stack ? `Stack:\n${e.stack.slice(0, 1_500)}` : "",
        "Checklist: R2 (logged). Fix the cause, add a test that fails for this reason first, and keep R1/R3 (friendly screen, plain words).",
      ]
        .filter(Boolean)
        .join("\n"),
      url: `${origin}/apps/jarvis#site-errors`,
      count: e.count,
    })),
  };
}

/** A short browser label from a user-agent string, for the row — never the full UA. */
export function agentLabel(ua: string): string {
  const os = /iphone|ipad/i.test(ua) ? "iPhone" : /android/i.test(ua) ? "Android" : /windows/i.test(ua) ? "Windows" : /mac os/i.test(ua) ? "Mac" : /linux/i.test(ua) ? "Linux" : "";
  const br = /edg\//i.test(ua) ? "Edge" : /crios|chrome/i.test(ua) ? "Chrome" : /fxios|firefox/i.test(ua) ? "Firefox" : /safari/i.test(ua) ? "Safari" : "";
  return [os, br].filter(Boolean).join(" ") || "Browser";
}
