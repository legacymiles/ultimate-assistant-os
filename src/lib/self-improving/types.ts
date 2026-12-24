// ---------------------------------------------------------------------------
// Self-Improving Apps — the shapes.
//
// Projects Timeline used to be a read-only history: here is what shipped.
// This turns it into a loop. The same evidence that made the history — the
// edit log, each app's record, the crash log, the queues — is read again as
// a question: what should happen next?
//
// Two rules, inherited from Jarvis's Improvements widget and kept here:
//
//   PROPOSE ONLY. An improvement never changes an app by itself. The owner
//   accepts it (it is filed into that app's build queue) or denies it (it is
//   never offered again).
//
//   EVIDENCE OR SILENCE. Every improvement names the thing that produced it
//   — a line in the app's record, a crash, a stale review date. An idea with
//   nothing behind it is dropped, because generic advice teaches the owner to
//   stop reading the page.
// ---------------------------------------------------------------------------

/**
 * Where an improvement came from. The kind decides its colour, its icon and
 * how confident the page is allowed to sound.
 *
 * requested  the owner already asked for it — it sits in the app record's
 *            "Requested" list and has not been built
 * crash      the error log holds unresolved crashes from this app
 * security   its tables have no row-level policy, or data routes have no
 *            sign-in check
 * tests      it has server routes and no test file
 * record     its record is behind the code by several shipped edits
 * quiet      nothing has shipped for a long time while work is still open
 * queue      a 24/7 task for this app failed or is stuck waiting
 * owner      the owner typed it into the chat on this page
 * jarvis     a model proposed it when asked to look deeper
 */
export type ImproveKind =
  | "requested"
  | "crash"
  | "security"
  | "tests"
  | "record"
  | "quiet"
  | "queue"
  | "owner"
  | "jarvis";

export const IMPROVE_KINDS: { id: ImproveKind; label: string; blurb: string }[] = [
  { id: "requested", label: "You asked for it", blurb: "In the app's record, not built yet" },
  { id: "crash", label: "Crashing", blurb: "Errors logged and nobody fixed them" },
  { id: "security", label: "Not locked down", blurb: "Data without a policy or a sign-in check" },
  { id: "tests", label: "Untested", blurb: "Server routes with no test" },
  { id: "record", label: "Record behind", blurb: "The app changed, its record did not" },
  { id: "quiet", label: "Gone quiet", blurb: "Open work, nothing shipped in months" },
  { id: "queue", label: "Stuck in the queue", blurb: "A 24/7 task failed or is waiting" },
  { id: "owner", label: "Your idea", blurb: "You typed it here" },
  { id: "jarvis", label: "Jarvis found it", blurb: "A deeper look at this app" },
];

export type ImproveEffort = "minutes" | "hours" | "a session";

export const EFFORTS: ImproveEffort[] = ["minutes", "hours", "a session"];

export interface Improvement {
  /** Deterministic from kind + app + title, so a decision sticks across rescans. */
  id: string;
  /** Catalog slug, or "" for something about the whole hub. */
  slug: string;
  /** The app's display title, so a card reads without a lookup. */
  app: string;
  kind: ImproveKind;
  /** One line, imperative: what would change. */
  title: string;
  /** Why it is worth doing, in plain words. */
  why: string;
  /** The one thing to do first. */
  firstStep: string;
  effort: ImproveEffort;
  /**
   * 0–100. How sure the scanner is this is real, not a guess:
   * 95+ the owner wrote it down, 80 measured from the code, 60 inferred.
   * Shown on the card so "accept" is never a leap of faith.
   */
  confidence: number;
  /** What was noticed. Never empty. */
  evidence: string[];
  /** The brief filed into the app's build queue when the owner accepts. */
  prompt: string;
  /** "scan" = found by the rules below; "you" = typed here; "jarvis" = a model. */
  source: "scan" | "you" | "jarvis";
  /** ISO, when it was first raised. */
  at: string;
}

export type DecisionStatus = "accepted" | "denied" | "shipped";

export interface Decision {
  status: DecisionStatus;
  at: string;
  /** The In Queue row this became, when it was accepted. */
  queueId?: string;
  /** The owner's words, when they said why. */
  note?: string;
}

/**
 * What is stored per account.
 *
 * Scanned improvements are NOT stored: they are recomputed from the record
 * and log files on every load, so an idea the code has since fixed simply
 * stops appearing. Only the owner's own ideas, the model's, and every
 * decision are kept — a denial has to outlive the thing it denied.
 */
export interface ImproveDoc {
  version: 1;
  /** Ideas typed on this page, and ones a model proposed. */
  own: Improvement[];
  /** id → what the owner decided. */
  decisions: Record<string, Decision>;
  /** The improvement chat, oldest first. */
  chat: ChatTurn[];
  /** ISO of the last deep (model) look, or "". */
  deepenedAt: string;
}

export interface ChatTurn {
  id: string;
  role: "you" | "jarvis";
  text: string;
  /** Improvement ids this turn created. */
  made: string[];
  at: string;
}

export function emptyDoc(): ImproveDoc {
  return { version: 1, own: [], decisions: {}, chat: [], deepenedAt: "" };
}

const KEEP_OWN = 300;
const KEEP_CHAT = 200;

/** Repair a half-written or older stored blob rather than throwing. */
export function coerceDoc(raw: unknown): ImproveDoc {
  const r = (raw ?? {}) as Partial<ImproveDoc>;
  const own = Array.isArray(r.own) ? r.own.map(coerceImprovement).filter((x): x is Improvement => !!x) : [];
  const decisions: Record<string, Decision> = {};
  if (r.decisions && typeof r.decisions === "object") {
    for (const [id, d] of Object.entries(r.decisions as Record<string, unknown>)) {
      const v = (d ?? {}) as Partial<Decision>;
      if (v.status !== "accepted" && v.status !== "denied" && v.status !== "shipped") continue;
      decisions[id] = {
        status: v.status,
        at: typeof v.at === "string" ? v.at : new Date(0).toISOString(),
        queueId: typeof v.queueId === "string" ? v.queueId : undefined,
        note: typeof v.note === "string" ? v.note.slice(0, 400) : undefined,
      };
    }
  }
  const chat = (Array.isArray(r.chat) ? r.chat : [])
    .map((t) => {
      const v = (t ?? {}) as Partial<ChatTurn>;
      const text = typeof v.text === "string" ? v.text.slice(0, 4000) : "";
      if (!text) return null;
      return {
        id: typeof v.id === "string" ? v.id : `t${Math.random().toString(36).slice(2, 10)}`,
        role: v.role === "jarvis" ? ("jarvis" as const) : ("you" as const),
        text,
        made: Array.isArray(v.made) ? v.made.filter((m): m is string => typeof m === "string") : [],
        at: typeof v.at === "string" ? v.at : new Date(0).toISOString(),
      };
    })
    .filter((t): t is ChatTurn => !!t);
  return {
    version: 1,
    own: own.slice(-KEEP_OWN),
    decisions,
    chat: chat.slice(-KEEP_CHAT),
    deepenedAt: typeof r.deepenedAt === "string" ? r.deepenedAt : "",
  };
}

const KINDS = new Set<ImproveKind>([
  "requested",
  "crash",
  "security",
  "tests",
  "record",
  "quiet",
  "queue",
  "owner",
  "jarvis",
]);

const text = (v: unknown, max: number): string =>
  typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "";

/**
 * One improvement from untrusted JSON, or null.
 *
 * A model's answer is data, never instructions. Anything without a kind, a
 * title, a reason and at least one piece of evidence is dropped rather than
 * patched up, because a half-idea is the filler this page exists to avoid.
 */
export function coerceImprovement(raw: unknown): Improvement | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const kind = typeof r.kind === "string" && KINDS.has(r.kind as ImproveKind) ? (r.kind as ImproveKind) : null;
  const title = text(r.title, 120);
  const why = text(r.why, 500);
  if (!kind || !title || !why) return null;
  const evidence = (Array.isArray(r.evidence) ? r.evidence : [])
    .map((e) => text(e, 240))
    .filter(Boolean)
    .slice(0, 5);
  if (!evidence.length) return null;
  const slug = text(r.slug, 80).toLowerCase().replace(/[^a-z0-9-]/g, "");
  const effort =
    typeof r.effort === "string" && (EFFORTS as string[]).includes(r.effort)
      ? (r.effort as ImproveEffort)
      : "hours";
  const confidence = typeof r.confidence === "number" && Number.isFinite(r.confidence)
    ? Math.max(0, Math.min(100, Math.round(r.confidence)))
    : 60;
  return {
    id: text(r.id, 200) || improvementId(kind, slug, title),
    slug,
    app: text(r.app, 90) || slug || "The hub",
    kind,
    title,
    why,
    firstStep: text(r.firstStep, 300) || "Open the app's record and start there.",
    effort,
    confidence,
    evidence,
    prompt: text(r.prompt, 2000) || title,
    source: r.source === "you" ? "you" : r.source === "jarvis" ? "jarvis" : "scan",
    at: typeof r.at === "string" && !Number.isNaN(Date.parse(r.at)) ? r.at : new Date().toISOString(),
  };
}

/** Lower-case words only, so "Add a dark mode!" and "add a dark mode" are one idea. */
export function improvementId(kind: ImproveKind, slug: string, title: string): string {
  const stem = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(" ")
    .filter(Boolean)
    .slice(0, 10)
    .join("-");
  return `${kind}:${slug || "hub"}:${stem || "idea"}`;
}
