// ---------------------------------------------------------------------------
// The sign-ins Jarvis borrows from somewhere else.
//
// The owner, 2026-12-24: *"these are both i guess endpoints trying to use
// another website. we have to make this more user friendly."*
//
// That sentence is the design. gflow and Claude looked like two unrelated bugs
// and are one shape of problem: something on this PC holds a session for a
// website it does not own, that session lapses on that website's schedule, and
// until now each one answered with its own dead end —
//
//   gflow  →  "Not signed in. Run `node flow.mjs signin` first."
//             ...handed to a hub page, which has no shell.
//   Claude →  "Claude isn't signed in on this PC. Run /login."
//             ...advice that does not work, because the desktop app refreshes
//             its auth in memory and never writes the file a headless run reads.
//
// So there is ONE registry, one set of states, one popup and one rule: a sign-in
// is never an error message, it is always a button that opens the real login
// screen. Anything else borrowing a session later (a social account, a storage
// provider) is a row added here, not a third dead end.
//
// PURE. No fetch, no window, no React — the popup, the probes and the tests all
// read the same words from here.
// ---------------------------------------------------------------------------

export type ConnectionId = "claude" | "gflow";

/**
 * Where gflow answers.
 *
 * It lives here rather than in pcDraw so that the sign-in client can reach it
 * without importing the drawer, and the drawer can raise the sign-in popup
 * without importing the client. Two modules that each need one thing from the
 * other is a cycle; one pure module both read from is not.
 */
export const GFLOW_URL = "http://127.0.0.1:3392";

/**
 * - `in`       working now
 * - `out`      needs the owner to sign in
 * - `signing`  the real login screen is open and we are waiting
 * - `offline`  the PC helper or the drawer is not running, so nothing is known
 * - `unknown`  nothing has been checked yet
 */
export type SignInState = "in" | "out" | "signing" | "offline" | "unknown";

export interface Connection {
  id: ConnectionId;
  /** What the owner calls it. */
  title: string;
  /** Whose website the session belongs to. */
  site: string;
  /** What stops working while it is signed out, in the owner's terms. */
  stakes: string;
  /**
   * The same thing as a sentence, for the line under the headline.
   *
   * `stakes` is a fragment because it reads inside a longer line; on its own it
   * came out as "gflow pictures — Nano Banana 3 and 2.1 — the sharp pictures,
   * and the legible text", which is three dashes and no verb.
   */
  role: string;
  /** What carries on regardless — there is always a solution. */
  fallback: string;
  /** The button that opens the real login screen. */
  action: string;
  /** How long a sign-in lasts once done. */
  lasts: string;
  /**
   * What is carrying the work WHILE it is signed out — three or four words.
   *
   * This is the pill's job. A pill reading "Sign in needed" over a headline
   * reading "flow.google.com wants you to sign in again" spends a row saying
   * what the owner has already read; saying "Flux 2 is drawing" tells them the
   * thing they actually want to know, which is whether they have lost anything.
   */
  meanwhile: string;
  /**
   * What pressing the button actually does, in one line.
   *
   * A button whose whole job is to launch something outside the page has to say
   * what will appear and roughly how long it takes, or pressing it is a leap.
   */
  after: string;
}

export const CONNECTIONS: Record<ConnectionId, Connection> = {
  claude: {
    id: "claude",
    title: "Claude on this PC",
    site: "claude.ai",
    stakes: "Jarvis thinking on your own plan, app builds and 24/7 agents",
    role: "This is what lets Jarvis think on your own plan, build apps, and run the 24/7 agents.",
    fallback: "Until then Jarvis thinks with a free cloud model, so chat keeps working.",
    action: "Sign Claude in",
    lasts: "about a year",
    meanwhile: "Free cloud brain",
    after: "A terminal window opens on this PC and runs the sign-in. Approve it in the browser page it opens — under a minute.",
  },
  gflow: {
    id: "gflow",
    title: "gflow pictures",
    site: "flow.google.com",
    stakes: "Nano Banana 3 and 2.1 — the sharp pictures, and the legible text",
    role: "This is what draws your sharpest pictures, and the only ones with legible text in them.",
    fallback: "Until then pictures are drawn by Flux 2 on your own card, free — a notch softer, never nothing.",
    action: "Open the Google sign-in window",
    lasts: "weeks, and Jarvis now checks it every few hours",
    meanwhile: "Flux 2 is drawing",
    after: "Google's own sign-in page opens in the Flow profile's browser, here on this PC. Once it is up, this card shows it live so you can see which step it is on.",
  },
};

export const CONNECTION_IDS: ConnectionId[] = ["claude", "gflow"];

export function connectionById(id: string): Connection | null {
  return CONNECTIONS[id as ConnectionId] ?? null;
}

// ---------------------------------------------------------------------------
// Reading a health reply
// ---------------------------------------------------------------------------

/** What the PC helper's /health says about Claude. */
export function readClaudeHealth(body: unknown): { state: SignInState; why: string; hasToken: boolean } {
  if (!body || typeof body !== "object") return { state: "offline", why: "", hasToken: false };
  const c = (body as { claude?: unknown }).claude as
    | { signedIn?: boolean; why?: string; hasToken?: boolean }
    | undefined;
  // An older helper has no `claude` key at all. Reading that as "signed in"
  // would put the owner back where they started — in the middle of a job.
  if (!c || typeof c.signedIn !== "boolean") return { state: "unknown", why: "", hasToken: false };
  return {
    state: c.signedIn ? "in" : "out",
    why: typeof c.why === "string" ? c.why : "",
    hasToken: c.hasToken === true,
  };
}

/** How long a remembered gflow verdict is worth trusting before it is re-checked. */
export const SESSION_STALE_MS = 6 * 60 * 60 * 1000;

/** What gflow's /health says about the Google session. */
export function readGflowHealth(body: unknown, staleMs = SESSION_STALE_MS): { state: SignInState; why: string } {
  if (!body || typeof body !== "object") return { state: "offline", why: "" };
  const b = body as { ok?: boolean; session?: unknown };
  if (b.ok !== true) return { state: "offline", why: "" };
  const s = b.session as
    | { state?: string; ageMs?: number | null; needsSignin?: boolean; why?: string; signingIn?: boolean }
    | undefined;
  // An older gflow reports no session at all. "Not told" is not "fine".
  if (!s) return { state: "unknown", why: "" };
  if (s.signingIn) return { state: "signing", why: "" };
  if (s.needsSignin) {
    return { state: "out", why: s.why || "Google has signed the Flow profile out." };
  }
  if (s.state === "out") return { state: "out", why: s.why || "Google has signed the Flow profile out." };
  // A verdict nobody has refreshed in hours is not evidence that it still holds.
  if (s.state === "in") {
    const age = typeof s.ageMs === "number" ? s.ageMs : null;
    return { state: age !== null && age > staleMs ? "unknown" : "in", why: "" };
  }
  return { state: "unknown", why: "" };
}

// ---------------------------------------------------------------------------
// Turning any failure into a button
// ---------------------------------------------------------------------------

const CLAUDE_HINTS =
  /claude (code )?(is|isn'?t|was not|not) ?(signed in|logged in)|not logged in|please run \/login|oauth session expired|could not be refreshed|claude isn'?t signed in/i;
const GFLOW_HINTS =
  /not signed in\. run `?node flow|flow\.mjs signin|signed (this profile |the flow profile )?out|signed out of flow|google has signed/i;

/**
 * Which connection a failure is really about, if any.
 *
 * The point is C4 — *"we always need a solution for our problems"*. Messages
 * like these used to reach the owner as text with nothing to press, from a
 * dozen different code paths. Any one of them can now be run through here and
 * turned into the popup instead. Matching on the OLD wording as well as the new
 * is deliberate: a worktree, a cached page or an older helper will keep saying
 * "Run `node flow.mjs signin` first" for a while yet, and that sentence should
 * still produce a button.
 */
export function signInProblem(message: unknown): ConnectionId | null {
  const t = String(message ?? "");
  if (!t) return null;
  if (GFLOW_HINTS.test(t)) return "gflow";
  if (CLAUDE_HINTS.test(t)) return "claude";
  return null;
}

// ---------------------------------------------------------------------------
// The words the popup shows
// ---------------------------------------------------------------------------

export interface SignInWords {
  headline: string;
  /**
   * The line under the headline.
   *
   * Never the site name when the headline already says it — "flow.google.com
   * wants you to sign in again" over "flow.google.com" is a line that costs a
   * row and tells the owner nothing. It names what this is FOR instead.
   */
  sub: string;
  body: string;
  /** "" when there is nothing to press. */
  action: string;
  tone: "ok" | "warn" | "wait" | "off";
}

export function wordsFor(id: ConnectionId, state: SignInState, why = ""): SignInWords {
  const c = CONNECTIONS[id];
  switch (state) {
    case "in":
      return {
        headline: `${c.title} is signed in`,
        sub: c.site,
        body: `${c.stakes} — all working. A sign-in lasts ${c.lasts}.`,
        action: "",
        tone: "ok",
      };
    case "signing":
      return {
        headline: `Finish signing in to ${c.site}`,
        sub: c.title,
        body: "The real sign-in window is open on your screen. Sign in there and this closes by itself — nothing else to press.",
        action: "",
        tone: "wait",
      };
    case "offline":
      return {
        sub: c.site,
        headline: `${c.title} can't be reached`,
        body:
          id === "gflow"
            ? "The picture drawer isn't running on this PC, so nothing can be checked. Pictures still come from Flux 2 when it is up."
            : "The PC helper isn't running, so nothing can be checked. Press Connect in the chat to start it.",
        action: "",
        tone: "off",
      };
    case "out":
      return {
        headline: `${c.site} wants you to sign in again`,
        sub: c.role,
        body: `${why ? `${why} ` : ""}${c.fallback}`,
        action: c.action,
        tone: "warn",
      };
    default:
      return {
        sub: c.site,
        headline: `${c.title} — not checked yet`,
        body: `Checking takes a moment. ${c.fallback}`,
        action: c.action,
        tone: "off",
      };
  }
}

/** The one line a badge shows. */
export function badgeFor(state: SignInState): { label: string; tone: SignInWords["tone"] } {
  switch (state) {
    case "in":
      return { label: "Signed in", tone: "ok" };
    case "out":
      return { label: "Sign in needed", tone: "warn" };
    case "signing":
      return { label: "Signing in…", tone: "wait" };
    case "offline":
      return { label: "PC off", tone: "off" };
    default:
      return { label: "Checking…", tone: "off" };
  }
}

/**
 * What a Claude long-lived token looks like, so a wrong paste is caught in the
 * box rather than failing a minute later on the PC. Shape only — never a check
 * that the token is valid, which is the helper's job and nobody else's.
 */
export const CLAUDE_TOKEN_PREFIX = "sk-ant-oat";

export function looksLikeClaudeToken(value: string): boolean {
  const v = value.trim();
  return v.startsWith(CLAUDE_TOKEN_PREFIX) && v.length >= 24 && !/\s/.test(v);
}

/**
 * The pill on the popup's header — what is carrying the work right now.
 *
 * `badgeFor` is still the right thing for a LIST, where a row has no headline
 * to repeat. Inside the card the headline already says a sign-in is wanted, so
 * the pill says what is happening instead of it.
 */
export function pillFor(id: ConnectionId, state: SignInState): { label: string; tone: SignInWords["tone"] } {
  if (state === "out" || state === "unknown") {
    return { label: CONNECTIONS[id].meanwhile, tone: state === "out" ? "warn" : "off" };
  }
  return badgeFor(state);
}

/** True when something needs the owner. Drives the dot on the Jarvis dock. */
export function needsOwner(states: Partial<Record<ConnectionId, SignInState>>): boolean {
  return CONNECTION_IDS.some((id) => states[id] === "out");
}
