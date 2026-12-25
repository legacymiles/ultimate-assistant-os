// What a row on the board must not hand to a model.
//
// Why this file exists: a Social Security number reached the board as an
// ORDINARY row. `imports.ts` marks a field `secret` + `noAi` when the Life
// record said it was sensitive, and nothing else ever did — so the same number
// typed by hand, said in a chat, or read off a photo sat in plain sight, got
// counted as "a detail a form can use", and showed in the profile card's
// sample. Nothing was leaking yet; nothing was stopping it either.
//
// Two tiers, because they are two different promises:
//
//   "never"  — there is no form and no prompt where this value belongs. Held
//              back the moment the row is made, without asking. Masking it is
//              one press to undo; a number in a prompt is not.
//   "warn"   — it should not go in a prompt, but a form may genuinely want it
//              (a bank account on a direct-debit page). Nothing is changed
//              behind the owner's back: the row says so and offers the press.
//
// Holding a row back is not cosmetic. `resolve.ts` drops `secret`/`noAi` rows
// from the candidates entirely, `forAgent.ts` leaves them out of the digest,
// and `cardDetail` counts them as held back instead of listing them — so a
// held row stops being fillable too. That is the cost, and it is why "warn" is
// a question and not a decision.

/** Labels that are never a form's business and never a prompt's. */
const NEVER =
  /\b(ssn|socialsecurity|social[ _-]?security|soc[ _-]?sec|password|pass[ _-]?word|passcode|pass code|passphrase|pin|cvv|cvc|security code|api[ _-]?key|access[ _-]?token|private key|seed phrase|recovery phrase|one[ _-]?time code)\b/i;

/** Labels a form may legitimately want, but a model still should not see. */
const WARN = /\b(account number|acct number|routing number|card number|debit card|credit card|licence number|license number|passport number|tax id|ein)\b/i;

/**
 * A bare long digit run is a card or an account whatever it is called. Counted
 * in DIGITS, not characters: "513-555-0184" is a phone number, and a pattern
 * loose enough to call it a card number cries wolf on every row with a phone
 * in it — which is how a warning stops being read at all. A card is 13-19.
 */
function longNumber(v: string): boolean {
  for (const run of v.match(/[\d][\d -]{8,}[\d]/g) ?? []) {
    if (run.replace(/\D/g, "").length >= 13) return true;
  }
  return false;
}

/** A Social Security number by shape, whatever the row is labelled. */
const SSN_SHAPE = /\b\d{3}[ -]\d{2}[ -]\d{4}\b/;

export type Sensitivity = "never" | "warn" | null;

/**
 * How sensitive a row is, from its label and its value. The value is read for
 * SHAPE only — this never returns any part of it.
 */
export function sensitivityOf(label: string, value = ""): Sensitivity {
  const k = String(label ?? "");
  const v = String(value ?? "");
  if (NEVER.test(k)) return "never";
  if (SSN_SHAPE.test(v) && /\b(ssn|social|security|number|no|#)\b/i.test(k)) return "never";
  if (WARN.test(k)) return "warn";
  if (longNumber(v)) return "warn";
  return null;
}

/**
 * Said on the row itself. This line only ever appears on a row that is NOT
 * held back yet — it is the warning, not the receipt — so both tiers describe
 * the row as it stands. Written the other way round it told the owner his
 * son's Social Security number was held back while it sat in the open two
 * lines above, which is worse than saying nothing.
 */
export function sensitivityNote(level: Exclude<Sensitivity, null>, label: string): string {
  const k = label.trim() || "This row";
  return level === "never"
    ? `${k} should never be handed to the AI. Right now it still is.`
    : `${k} reads like a number the AI should not see. Right now it is still being handed out.`;
}
