// ---------------------------------------------------------------------------
// The two silent failures — the rules, with no DOM in them.
//
// The owner, 2026-12-24: "any website that doesnt work any button that gets
// pushed and gets a error, or doesnt work and gets no action". Measured that
// day: 347 files in this repo call fetch(); 26 report a failure. So the two
// biggest holes in the crash log were never crashes at all —
//
//   1. a request that came back 4xx/5xx and was swallowed, and
//   2. a control that was pressed and simply did nothing.
//
// Both now report themselves (`fetchGuard.ts`, `deadClick.ts`). The judgement
// calls live here, pure, so they are tested: what counts as a failure, what
// counts as a control, and what counts as the page responding.
// ---------------------------------------------------------------------------

/** A status in plain words, so the fingerprint separates a 404 from a 500. */
export function statusWord(status: number): string {
  if (status === 401) return "signed-out";
  if (status === 403) return "forbidden";
  if (status === 404) return "missing";
  if (status === 408 || status === 504) return "timed-out";
  if (status === 409) return "conflict";
  if (status === 413) return "too-large";
  if (status === 429) return "rate-limited";
  if (status === 402) return "payment-required";
  if (status >= 500) return "server-error";
  if (status >= 400) return "bad-request";
  return "ok";
}

/** Paths whose own failures must not be reported, or one failure becomes a loop. */
const NEVER_REPORT = [
  "/api/site-errors",
  "/jarvis-errors.js",
  // Polling a PC that is off is the normal state, not a crash (the bridge's
  // own panels say so on screen); reporting it would bury the real errors.
  "127.0.0.1",
  "localhost:39",
  "/api/new-jarvis/bridge",
];

export function shouldReportStatus(url: string, status: number): boolean {
  if (status < 400) return false;
  // A sign-in check answering "no" is how the app asks you to sign in.
  if (status === 401 && /\/me$|\/portal\/me|\/session/.test(url)) return false;
  // Next prefetches the next page itself; a stale link 404ing there is not a
  // failure anyone saw. A 5xx still is — that is a page that cannot render.
  if (status === 404 && /[?&]_rsc=/.test(url)) return false;
  return !NEVER_REPORT.some((p) => url.includes(p));
}

/**
 * The message a failed request lands in the log as. No quotes and no bare
 * number first: `normalizeMessage` flattens quoted text to <s> and digits to
 * <n>, so a quoted label or a leading status would fold every failure in the
 * app into one entry.
 */
export function fetchFailureMessage(method: string, path: string, status: number, note?: string): string {
  const head = `[request] ${statusWord(status)} from ${method.toUpperCase()} ${path}`;
  return (note ? `${head} — ${note}` : head).slice(0, 500);
}

/** A request that never answered at all: offline, DNS, CORS, a dead server. */
export function fetchDeadMessage(method: string, path: string, reason: string): string {
  return `[request] no answer from ${method.toUpperCase()} ${path} — ${reason}`.slice(0, 500);
}

// --- Dead controls ---------------------------------------------------------

/** What a click landed on, read off the DOM by `deadClick.ts` and judged here. */
export interface ControlInfo {
  tag: string;
  role?: string | null;
  type?: string | null;
  href?: string | null;
  target?: string | null;
  download?: boolean;
  disabled?: boolean;
  ariaDisabled?: string | null;
  /** Set by `data-inert` on anything deliberately decorative. */
  inert?: boolean;
  text?: string | null;
  ariaLabel?: string | null;
  title?: string | null;
  name?: string | null;
}

// Left out on purpose, because their answer is invisible to a DOM watcher and
// a false "dead" is worse than a missed one: `select` and `input[type=file]`
// (the browser draws the picker), and checkboxes, radios, switches and
// `label` (React sets `.checked` as a property, which mutates no attribute).
const CONTROL_TAGS = new Set(["button", "a", "summary"]);
const CONTROL_ROLES = new Set(["button", "link", "tab", "menuitem"]);
const CONTROL_INPUTS = new Set(["submit", "button", "reset"]);

/**
 * Whether this is something a person pressed expecting an answer.
 *
 * Deliberately narrow. Everything this returns false for can never be
 * reported, so the detector errs towards silence: a missed dead button is a
 * bug the owner still has to find, but a false one teaches them to stop
 * reading the log, which costs every other entry too.
 */
export function isControl(el: ControlInfo): boolean {
  if (el.inert || el.disabled || el.ariaDisabled === "true") return false;
  const tag = el.tag.toLowerCase();
  // A link that leaves the page, opens a tab or downloads is the browser's
  // job; nothing in this document is expected to change.
  if (tag === "a") {
    if (el.target && el.target !== "_self") return false;
    if (el.download) return false;
    const href = el.href ?? "";
    if (/^(mailto:|tel:|sms:|blob:|data:)/i.test(href)) return false;
    if (/^https?:\/\//i.test(href) && typeof location !== "undefined" && !href.startsWith(location.origin)) return false;
    // `href="#"` stays: that IS the fake button this was written for.
  }
  if (tag === "input") return CONTROL_INPUTS.has((el.type ?? "text").toLowerCase());
  if (tag === "textarea") return false;
  if (CONTROL_TAGS.has(tag)) return true;
  return Boolean(el.role && CONTROL_ROLES.has(el.role.toLowerCase()));
}

/** What to call the control in the log — the words the owner saw on it. */
export function controlLabel(el: ControlInfo): string {
  const words = (el.text ?? "").replace(/\s+/g, " ").trim();
  const pick = words || el.ariaLabel?.trim() || el.title?.trim() || el.name?.trim() || "";
  if (pick) return pick.slice(0, 60);
  return `${el.tag.toLowerCase()}${el.role ? `[${el.role}]` : ""}`;
}

export function deadClickMessage(label: string, path: string): string {
  return `[dead control] ${label} — pressed, nothing happened, on ${path}`.slice(0, 500);
}

/**
 * Attributes whose change means the page answered. `style` is NOT one: the
 * motion library writes transforms into it on every frame, so counting it
 * would make every page look responsive whether or not it is.
 */
export function isResponseAttribute(name: string): boolean {
  if (name === "style") return false;
  return name === "class" || name === "disabled" || name === "value" || name === "checked" || name === "open" || name === "hidden" || name === "selected" || name.startsWith("aria-") || name.startsWith("data-");
}

/** How long a control gets to do something before it counts as dead. */
export const DEAD_CLICK_MS = 1_200;

/**
 * Past this many changes a second of its own, a page cannot be judged: a
 * polling list or a running animation redraws whether or not the button
 * worked, so "the DOM changed" stops being evidence of anything.
 */
export const BUSY_LIMIT = 20;

export interface ClickSigns {
  /** The address changed. */
  navigated: boolean;
  /** A request went out. */
  requested: boolean;
  scrolled: boolean;
  /** Focus moved somewhere that is not the control itself. */
  movedFocus: boolean;
  /** Something changed inside the control or its own container. */
  subtreeChanged: boolean;
  /** A video or audio element started, stopped, muted or moved. A transport
   *  button can answer with no DOM change at all. */
  playedMedia?: boolean;
  /** Changes anywhere in the page while we waited. */
  documentChanges: number;
  /** Changes in the same span of time BEFORE the click — what the page does
   *  by itself, with nobody pressing anything. */
  backgroundChanges: number;
}

/**
 * Did the page answer the press?
 *
 * The first version of this asked only "did the DOM change", and on a real
 * page the answer is always yes: a queue polls, a clock ticks, a spinner
 * spins. So the question is now "did it do MORE than it was already doing",
 * and on a page too busy to tell, nothing is claimed at all — "cannot-tell"
 * is reported as nothing, never as a bug.
 */
export function deadVerdict(s: ClickSigns): "responded" | "dead" | "cannot-tell" {
  if (s.navigated || s.requested || s.scrolled || s.movedFocus || s.subtreeChanged || s.playedMedia) return "responded";
  if (s.backgroundChanges > BUSY_LIMIT) return "cannot-tell";
  if (s.documentChanges > s.backgroundChanges) return "responded";
  return "dead";
}

/** Reports per page load, so one broken list cannot fill the log. */
export const DEAD_CLICK_CAP = 12;
