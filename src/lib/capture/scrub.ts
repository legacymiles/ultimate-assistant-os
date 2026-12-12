// ---------------------------------------------------------------------------
// Scrub — what never leaves the machine a conversation happened on.
//
// `detect.ts` guarantees no credential can be WRITTEN into the record. This
// file is the other half: no credential is SENT to the model in the first
// place.
//
// The distinction matters because of where the two conversations live. Jarvis's
// own chat already sends the owner's turns to a model — that is what a chat is
// — so scrubbing there is belt and braces. A Claude Code session is different:
// its text sits on the owner's PC and has never been sent anywhere, so a
// capture hook that shipped a turn containing `DB_PASSWORD=hunter2` would have
// created an exposure that did not exist before this feature.
//
// So the hook scrubs before it posts, and the shape of the secret survives
// while the secret does not: `DB_PASSWORD: [removed]` still tells the model a
// credential was mentioned, which is what stops it guessing something else was
// meant and filing that instead.
// ---------------------------------------------------------------------------

const REMOVED = "[removed]";

/** Vendor-prefixed keys, matched on their own prefixes rather than on entropy. */
const KEY_SHAPES: RegExp[] = [
  /\bsk-[A-Za-z0-9_-]{12,}/g,
  /\bghp_[A-Za-z0-9]{16,}/g,
  /\bgithub_pat_[A-Za-z0-9_]{20,}/g,
  /\bxox[baprs]-[A-Za-z0-9-]{10,}/g,
  /\bAKIA[0-9A-Z]{12,}/g,
  /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{5,}/g,
  /\bAIza[0-9A-Za-z_-]{30,}/g,
];

/**
 * `NAME=value` and `name: value` where the name says credential.
 *
 * Two patterns, not one. The loose names may carry a prefix or a suffix,
 * because `DB_PASSWORD=x` is the common real shape and a word boundary does
 * NOT fire between "_" and "P" — the first version of this used one and missed
 * every environment variable it was written to catch. The short names stay
 * strict: matched loosely, "pin" also matches "shipping", and the scrubber
 * would quietly eat "shipping: free".
 */
const LABELLED_LOOSE =
  /([A-Za-z0-9_-]*(?:password|passwd|pwd|passcode|pass[ _-]?phrase|api[ _-]?key|apikey|access[ _-]?token|auth[ _-]?token|private[ _-]?key|client[ _-]?secret|service[ _-]?role[ _-]?key|anon[ _-]?key|seed[ _-]?phrase|secret)[A-Za-z0-9_-]*)\s*[:=]\s*("[^"]+"|'[^']+'|\S+)/gi;

const LABELLED_TIGHT = /\b(pin|cvv|cvc|otp)\b\s*[:=]\s*("[^"]+"|'[^']+'|\S+)/gi;

/**
 * The SPOKEN form: "my password is hunter2", "the pin is 4821".
 *
 * The two matchers above only see `name: value` and `name=value`, which is how
 * a secret appears in a config file or a terminal paste — the material this
 * scrubber was originally written for. It is not how anyone says it out loud,
 * and the Onboarding app's whole input is someone talking, so without this a
 * conversational password reached the model untouched.
 *
 * The stop-word guard is what keeps it honest. "my password is in 1Password"
 * and "the api key is not set yet" contain no secret, and eating the word
 * after "is" would turn a sentence about WHERE a secret lives into nonsense.
 * Over-removal is the safe direction for a secret and the wrong direction for
 * meaning, so the cases that are plainly not values are listed and skipped.
 */
const NOT_A_VALUE =
  "in|on|at|under|inside|within|saved|stored|kept|set|unset|blank|empty|the|a|my|our|his|her|their|its|not|never|still|already|same|different|wrong|right|correct|changed|fine|ok|okay|there|here|somewhere|elsewhere|missing|gone|rotated|expired";

const SPOKEN_SECRET = new RegExp(
  "\\b((?:[A-Za-z0-9_-]*(?:password|passwd|pwd|passcode|pass[ _-]?phrase|api[ _-]?key|apikey|access[ _-]?token|auth[ _-]?token|private[ _-]?key|client[ _-]?secret|seed[ _-]?phrase|secret)[A-Za-z0-9_-]*|pin|cvv|cvc|otp))" +
    "\\s+(?:is|was|=)\\s+" +
    `(?!(?:${NOT_A_VALUE})\\b)` +
    "(\"[^\"]+\"|'[^']+'|\\S+)",
  "gi",
);

/** A long run of digits is a card or account number whatever introduced it. */
const LONG_NUMBER = /\b\d(?:[\d -]{11,})\d\b/g;

/** `Authorization: Bearer <...>` as pasted from a terminal. */
const BEARER = /\b(bearer)\s+[A-Za-z0-9._-]{12,}/gi;

/**
 * Remove credentials from one turn, keeping its shape.
 *
 * The labelled forms run first, so `api_key=sk-abc…` is replaced once as a
 * pair rather than twice, leaving a tidy `api_key: [removed]`.
 */
export function scrub(text: string): string {
  let out = String(text ?? "");
  out = out.replace(LABELLED_LOOSE, (_m, name: string) => `${name}: ${REMOVED}`);
  out = out.replace(LABELLED_TIGHT, (_m, name: string) => `${name}: ${REMOVED}`);
  out = out.replace(SPOKEN_SECRET, (_m, name: string) => `${name} is ${REMOVED}`);
  out = out.replace(BEARER, (_m, name: string) => `${name} ${REMOVED}`);
  for (const re of KEY_SHAPES) out = out.replace(re, REMOVED);
  out = out.replace(LONG_NUMBER, REMOVED);
  return out;
}

export function scrubTurns(turns: string[]): string[] {
  return (turns ?? []).map((t) => scrub(t));
}

/** True when scrubbing changed anything, so a caller can say that it did. */
export function hadSecrets(turns: string[]): boolean {
  return turns.some((t) => scrub(t) !== t);
}
