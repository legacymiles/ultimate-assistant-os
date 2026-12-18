// ---------------------------------------------------------------------------
// The rewards wallet's secrets.
//
// WHAT THIS STORES AND WHAT IT REFUSES TO
//
// Stores: a loyalty membership number or barcode payload, encrypted.
// Refuses: passwords. There is no column for one, no parameter for one, and
// the route rejects any field that looks like one. The brief says "never store
// provider passwords in plain text or ask users to share passwords with the AI
// agent" — the stronger guarantee, and the one implemented here, is that there
// is nowhere for a password to go at all.
//
// WHY AES-GCM WITH A SERVER KEY
//
// A membership number is low-value on its own and embarrassing in a breach. It
// needs to be unreadable to anyone with database access alone, which a server
// key achieves, and it needs to be readable back to the member so they can show
// the barcode at a till — which rules out hashing.
//
// Per-record salt and a random IV, so two people with the same card number
// produce different ciphertext and nothing can be matched across rows.
//
// NO KEY, NO SECRET
//
// Without DISCOVERY_WALLET_KEY the wallet still works, but it stores only the
// last four digits and says so on screen. The alternative — quietly storing the
// number in the clear — is the kind of thing that is discovered years later.
// Degrading visibly is the rule (checklist R4) and here it is also the only
// safe option.
// ---------------------------------------------------------------------------

import "server-only";

import crypto from "node:crypto";

export interface SealedSecret {
  v: 1;
  /** base64 */
  salt: string;
  iv: string;
  tag: string;
  data: string;
}

export function walletConfigured(): boolean {
  return (process.env.DISCOVERY_WALLET_KEY ?? "").length >= 16;
}

/** Why the wallet cannot hold numbers, in words for the person reading it. */
export const NO_KEY_NOTE =
  "Card numbers are not being stored because this site has no wallet key set. Your programmes, labels and balances still save, and the last four digits are kept so you can tell cards apart. To store full numbers, set DISCOVERY_WALLET_KEY in the environment.";

function keyFor(salt: Buffer): Buffer {
  const secret = process.env.DISCOVERY_WALLET_KEY ?? "";
  if (secret.length < 16) throw new Error("wallet key not configured");
  // scrypt rather than a raw hash: the server key is a passphrase, not key
  // material, and scrypt is what makes a weak one expensive to attack.
  return crypto.scryptSync(secret, salt, 32);
}

export function seal(plaintext: string): SealedSecret {
  const salt = crypto.randomBytes(16);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", keyFor(salt), iv);
  const data = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  return {
    v: 1,
    salt: salt.toString("base64"),
    iv: iv.toString("base64"),
    tag: cipher.getAuthTag().toString("base64"),
    data: data.toString("base64"),
  };
}

/**
 * Open a sealed secret.
 *
 * Returns null rather than throwing on a bad tag or a rotated key: the wallet
 * then shows "this number could not be read — re-enter it", which is a thing
 * the member can act on, instead of a 500.
 */
export function open(sealed: unknown): string | null {
  if (!sealed || typeof sealed !== "object") return null;
  const s = sealed as Partial<SealedSecret>;
  if (s.v !== 1 || !s.salt || !s.iv || !s.tag || !s.data) return null;
  try {
    const decipher = crypto.createDecipheriv(
      "aes-256-gcm",
      keyFor(Buffer.from(s.salt, "base64")),
      Buffer.from(s.iv, "base64"),
    );
    decipher.setAuthTag(Buffer.from(s.tag, "base64"));
    return Buffer.concat([decipher.update(Buffer.from(s.data, "base64")), decipher.final()]).toString("utf8");
  } catch {
    return null;
  }
}

/** The last four, for recognising a card without decrypting it. */
export function hintOf(number: string): string {
  const digits = number.replace(/\D/g, "");
  return digits.length >= 4 ? `••${digits.slice(-4)}` : "";
}

/**
 * Field names that must never reach this table.
 *
 * Checked by the route on every write. A client that sends `password` gets a
 * plain refusal naming the field, rather than having it silently dropped — a
 * silent drop teaches whoever built that client that it worked.
 */
const FORBIDDEN = ["password", "passwd", "pwd", "pin", "ssn", "cvv", "cvc", "securitycode", "card_number", "cardnumber"];

export function rejectSecrets(body: Record<string, unknown>): string | null {
  for (const key of Object.keys(body)) {
    const norm = key.toLowerCase().replace(/[^a-z]/g, "");
    if (FORBIDDEN.some((f) => norm === f.replace(/[^a-z]/g, ""))) {
      return `This wallet never stores a ${key}. Remove that field — your membership number and balance are all it keeps.`;
    }
  }
  return null;
}

/**
 * A membership number, cleaned.
 *
 * Loyalty numbers are digits, letters and the odd dash. Anything else is either
 * a mistake or somebody trying to store something this is not for.
 */
export function cleanMemberNumber(input: string): string {
  return input.replace(/[^A-Za-z0-9-]/g, "").slice(0, 64);
}

/**
 * Does this look like a payment card rather than a loyalty card?
 *
 * 13-19 digits passing Luhn is a bank card. Storing one would turn a loyalty
 * wallet into a card vault with none of the obligations that come with it, so
 * it is refused outright.
 */
export function looksLikePaymentCard(input: string): boolean {
  const digits = input.replace(/\D/g, "");
  if (digits.length < 13 || digits.length > 19) return false;
  let sum = 0;
  let double = false;
  for (let i = digits.length - 1; i >= 0; i -= 1) {
    let d = digits.charCodeAt(i) - 48;
    if (double) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
    double = !double;
  }
  return sum % 10 === 0;
}
