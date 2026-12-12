// ---------------------------------------------------------------------------
// Reading a model's answer into facts — the trust boundary, on its own.
//
// This was the back half of `detect.ts`. It had to move because `detect.ts`
// imports `@/lib/ai/provider`, which is `server-only`: any client component
// that wanted to coerce a model's answer dragged the whole server AI chain
// into its bundle and Next refused to build it.
//
// The split is the right shape anyway. `detect.ts` is "ask a model", which
// belongs on a server. This file is "believe as little of the answer as
// possible", which is pure, has no business being near a fetch, and is the
// one place that guarantees nothing credential-shaped and nothing without a
// real target can become a fact. Both the capture route and the Onboarding
// app's PC rung go through it.
// ---------------------------------------------------------------------------

import { PACKS } from "@/lib/profile/packs";
import type { FieldKind } from "@/lib/profile/types";
import type { CaptureOp, CaptureTarget, CapturedFact } from "./types";

const ROOTS = ["Me", "People", "Money", "Work", "Business", "Home", "Legal & Docs"];
const PACK_IDS = new Set(PACKS.map((p) => p.id));

const KINDS = new Set<string>([
  "text", "multiline", "date", "money", "url", "email", "phone", "address",
]);

/**
 * Labels and values that mean a credential. `secret` is not in KINDS, so a
 * secret-kinded field is already impossible; this catches the model putting a
 * password in a field called something else.
 */
const CREDENTIAL = /\b(password|passcode|pass code|pin|cvv|cvc|security code|secret|api[ _-]?key|access[ _-]?token|private key|seed phrase|routing number|account number|card number|ssn|social security)\b/i;
/** A bare long digit run is a card or account number whatever it is labelled. */
const LONG_NUMBER = /\b\d[\d -]{11,}\b/;

export interface DetectResult {
  facts: Omit<CapturedFact, "verdict" | "chosen" | "current">[];
  knownCount: number;
}

// ---------------------------------------------------------------------------
// Coercion — the trust boundary
// ---------------------------------------------------------------------------

export function str(v: unknown, max = 200): string {
  return String(v ?? "").trim().slice(0, max);
}

/** True when anything about this field looks like a credential. */
export function smellsSecret(label: string, value: string): boolean {
  return CREDENTIAL.test(label) || CREDENTIAL.test(value) || LONG_NUMBER.test(value);
}

export function coerceTarget(o: Record<string, unknown>): CaptureTarget | null {
  const surface = str(o.surface, 20);

  if (surface === "person") {
    const displayName = str(o.displayName, 80);
    if (!displayName) return null;
    const kind = str(o.kind, 20) === "business" ? "business" : "person";

    const a = (o.account ?? null) as Record<string, unknown> | null;
    let account: Extract<CaptureTarget, { surface: "person" }>["account"];
    if (a && typeof a === "object" && str(a.label, 80)) {
      const login = str(a.login, 120);
      account = {
        label: str(a.label, 80),
        provider: str(a.provider, 80) || undefined,
        kind: str(a.kind, 40) || undefined,
        url: str(a.url, 300) || undefined,
        value: str(a.value, 40) || undefined,
        currency: str(a.currency, 8) || undefined,
        openedDate: str(a.openedDate, 12) || undefined,
        renewalDate: str(a.renewalDate, 12) || undefined,
        // A login that is an email is an identifier, not a credential. A login
        // that looks like anything else is dropped rather than guessed about.
        login: login && !smellsSecret("login", login) && login.includes("@") ? login : undefined,
      };
    }
    return { surface: "person", displayName, kind, account };
  }

  if (surface === "profile") {
    const path = (Array.isArray(o.path) ? o.path : []).map((s) => str(s, 60)).filter(Boolean).slice(0, 5);
    if (!path.length) return null;
    // A path that does not start at a real root would create an eighth root
    // tile nobody asked for — silent corruption of the owner's tree. But
    // DROPPING the fact is the worse of the two failures: the owner told us
    // something true and watched it disappear, which is what "it didn't save
    // my cat" looked like. So the fact survives as a folder under the name the
    // model chose. The tree is left alone, the owner sees a real destination
    // ("Folders › Pets") and still ticks it before anything is written.
    if (!ROOTS.includes(path[0])) return { surface: "folder", path: path.slice(0, 3) };
    const pack = PACK_IDS.has(str(o.pack, 40)) ? str(o.pack, 40) : "";
    return { surface: "profile", path, pack };
  }

  if (surface === "folder") {
    const path = (Array.isArray(o.path) ? o.path : []).map((s) => str(s, 60)).filter(Boolean).slice(0, 3);
    if (!path.length) return null;
    return { surface: "folder", path };
  }

  return null;
}

export function coerceFacts(parsed: unknown): DetectResult {
  const root = (parsed ?? {}) as Record<string, unknown>;
  const list = Array.isArray(root.facts) ? root.facts : [];
  const knownRaw = Number(root.known ?? 0);

  const facts: DetectResult["facts"] = [];
  for (const [i, f] of list.slice(0, 20).entries()) {
    if (!f || typeof f !== "object") continue;
    const o = f as Record<string, unknown>;

    const label = str(o.label, 60);
    const value = str(o.value, 600);
    if (!label || !value) continue;

    // The guarantee: nothing credential-shaped survives this line, whatever
    // the model called it or which surface it aimed at.
    if (smellsSecret(label, value)) continue;

    const target = coerceTarget(o);
    if (!target) continue;
    if (target.surface === "person" && target.account) {
      const acc = target.account;
      if (smellsSecret(acc.label, [acc.value, acc.provider, acc.url].filter(Boolean).join(" "))) continue;
    }

    const kindRaw = str(o.valueKind, 20);
    const op: CaptureOp = str(o.op, 8) === "end" ? "end" : "set";

    facts.push({
      id: `cf-${Date.now().toString(36)}-${i}`,
      op,
      target,
      label,
      value,
      kind: (KINDS.has(kindRaw) ? kindRaw : "text") as FieldKind,
      quote: str(o.quote, 140),
    });
  }

  return {
    facts,
    knownCount: Number.isFinite(knownRaw) ? Math.max(0, Math.min(99, Math.round(knownRaw))) : 0,
  };
}
