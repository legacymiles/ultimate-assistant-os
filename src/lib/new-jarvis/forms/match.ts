// ---------------------------------------------------------------------------
// Which saved detail does this box want?
//
// Four passes, cheapest and surest first. Each one that answers ends the
// matching for that control, so a model is only ever asked about the boxes
// nothing else could place.
//
//   1. BLOCKED      a password, card, CVV or one-time-code box. Not matched,
//                   not offered to a model, not filled. This runs FIRST so
//                   that no later pass can reach such a box by another route.
//   2. REMEMBERED   this exact control on this exact form was mapped before
//                   and the owner kept it. Reused, but the form is still read
//                   fresh every time — a remembered mapping names a key, it
//                   never stands in for looking.
//   3. THE PAGE     `autocomplete`, then the field's own label against the
//                   Record's labels and the alias table. No model, no cost.
//   4. JEV          what is left, as one batched multiple-choice call.
//
// Two properties of pass 4 are load-bearing and easy to lose in an edit:
//
//   Every option JEV is given is a real Record key that is really filled, plus
//   a "none" option. So its wrongest possible answer is the wrong saved fact,
//   which the panel shows with its source. It has nowhere to put an invention,
//   and an answer that is not on the list is discarded.
//
//   Sensitive keys are never in the option list. They are matched in pass 3,
//   locally, on this machine, and the matcher's output for them is a key and a
//   status — never a value. A model is not told the owner has an SSN on file.
// ---------------------------------------------------------------------------

import { confidentChoice, JEV, type DecisionRequest, type DecisionResult } from "@/lib/ai/decisions";
import { FIELD_BY_KEY, GROUPS, labelForKey } from "@/lib/jarvis/record/types";
import { keyIsReal, keyIsSensitive } from "./keys";
import type { FormControl } from "./types";
import { aboutSomeoneElse, aliasIn, AUTOCOMPLETE_KEY, COMPOSITE_AUTOCOMPLETE, NEVER_FILL, normalise, tokens } from "./synonyms";

export type How = "blocked" | "remembered" | "autocomplete" | "composite" | "alias" | "label" | "jev" | "none";

export interface Match {
  ref: string;
  controlKey: string;
  /** The Record key, or null when nothing placed it. */
  key: string | null;
  /** For a one-box whole-name field: the keys that join to make it. */
  compositeOf?: string[];
  confidence: number;
  how: How;
  /** Plain words, shown as the "why this answer" line. */
  why: string;
  /**
   * Which entry of a repeating group the box means, where the page said.
   * 1 = most recent. Absent means "the most recent one".
   */
  entry?: number;
}

/** Below this a deterministic label match is not good enough; JEV gets it. */
export const LABEL_FLOOR = 0.7;

/** How sure JEV must be before its pick is used at all. */
export const JEV_FLOOR = 0.6;

/** Questions in one JEV call. More than this and the call gets slow and vague. */
export const BATCH = 20;

/** Record keys whose box we never fill, found by label rather than by token. */
const BLOCKED_LABEL = /\b(password|passcode|pin|cvv|cvc|security code|card number|credit card|debit card|routing|account number|verification code|one[- ]time)\b/i;

/** True when this control must never be matched or filled. */
export function blocked(c: FormControl): boolean {
  if (c.kind === "password" || c.secret) return true;
  if (c.autocomplete && NEVER_FILL.has(c.autocomplete)) return true;
  return BLOCKED_LABEL.test(`${c.label} ${c.key} ${c.section ?? ""}`);
}

/**
 * "Previous employer" is entry 2, "most recent" is entry 1.
 *
 * Read off the label and the section together, because a form puts the ordinal
 * in whichever of the two it feels like.
 */
export function entryHint(c: FormControl): number | undefined {
  const text = normalise(`${c.section ?? ""} ${c.label} ${c.key}`);
  if (/\b(most recent|current|present|latest|1st|first)\b/.test(text)) return 1;
  if (/\b(previous|prior|former|last|2nd|second)\b/.test(text)) return 2;
  if (/\b(3rd|third)\b/.test(text)) return 3;
  const numbered = text.match(/\b(?:employer|job|school|reference|position)\s*([1-9])\b/);
  if (numbered) return Number(numbered[1]);
  return undefined;
}

interface Target {
  key: string;
  label: string;
  /**
   * The normalised label that may be matched EXACTLY.
   *
   * For a group field this is the qualified label ("work history employer"),
   * never the bare one. A group's bare labels are generic — Name, City, Phone,
   * Year, Amount — and exact-matching them turned a box labelled just "Name"
   * into "References: Name", which is how this comment came to exist. The bare
   * specific words that ARE worth matching (employer, supervisor, duties) are
   * in the alias table, where the choice is explicit instead of depending on
   * the order the catalogue happens to iterate in.
   */
  norm: string;
  /** Tokens for the scored fallback, group label included for context. */
  norms: string[];
}

/**
 * Every key the matcher may land on, with its label.
 *
 * Group fields appear in their `group.field` shape — the shape `parseKey`
 * documents as "what the matcher produces" — so a work-history box maps to
 * `jobs.employer` and resolving picks the entry.
 */
export function targets(): Target[] {
  const out: Target[] = [];
  for (const [key, { field }] of FIELD_BY_KEY) {
    out.push({ key, label: field.label, norm: normalise(field.label), norms: tokens(field.label) });
  }
  for (const g of GROUPS) {
    for (const f of g.fields) {
      const key = `${g.id}.${f.key}`;
      // "Work history: Employer" reads better than "Employer" when two groups
      // both have a `city`, and it is what `labelForKey` already says.
      const label = labelForKey(key) ?? f.label;
      out.push({ key, label, norm: normalise(label), norms: tokens(`${g.label} ${f.label}`) });
    }
  }
  return out;
}

const TARGETS = targets();

/** 0–1 overlap of two label token lists. */
export function overlap(a: string[], b: string[]): number {
  if (!a.length || !b.length) return 0;
  const set = new Set(b);
  const hit = a.filter((t) => set.has(t)).length;
  return hit / Math.max(a.length, b.length);
}

/** The page's own words, placed against the catalogue. No model. */
export function fromPage(c: FormControl): Match | null {
  const base = { ref: c.ref, controlKey: c.key, entry: entryHint(c) };

  const ac = c.autocomplete;
  if (ac) {
    const composite = COMPOSITE_AUTOCOMPLETE[ac];
    if (composite) {
      return {
        ...base,
        key: composite[0],
        compositeOf: composite,
        confidence: 1,
        how: "composite",
        why: `The page asked for a full name (autocomplete="${ac}").`,
      };
    }
    const key = AUTOCOMPLETE_KEY[ac];
    if (key) {
      return { ...base, key, confidence: 1, how: "autocomplete", why: `The page said this box wants your ${labelForKey(key) ?? key} (autocomplete="${ac}").` };
    }
  }

  // A box about somebody else is not placed from the owner's own fields. It
  // goes to JEV with its section heading, which can reach a household member's
  // field or answer "none" — both better than the owner's surname.
  const whole = `${c.section ?? ""} ${c.label} ${c.key}`;
  if (aboutSomeoneElse(whole)) return null;

  // The label, then the control's own name, which on a government form is
  // often the more honest of the two ("applicantLastName" vs "Name").
  for (const text of [c.label, c.key]) {
    const norm = normalise(text);
    if (!norm) continue;

    const exact = TARGETS.find((t) => t.norm === norm);
    if (exact) {
      return { ...base, key: exact.key, confidence: 0.95, how: "label", why: `"${text}" matches your saved ${exact.label}.` };
    }

    const alias = aliasIn(text);
    if (alias) {
      return { ...base, key: alias, confidence: 0.92, how: "alias", why: `"${text}" is how forms ask for your ${labelForKey(alias) ?? alias}.` };
    }
  }

  // Scored overlap, with the section's words included for context: a "City"
  // box inside an "Employer" fieldset is the employer's city.
  const words = tokens(`${c.section ?? ""} ${c.label} ${c.key}`);
  let best: { t: Target; score: number } | null = null;
  for (const t of TARGETS) {
    const score = overlap(t.norms, words);
    if (!best || score > best.score) best = { t, score };
  }
  if (best && best.score >= LABEL_FLOOR) {
    return {
      ...base,
      key: best.t.key,
      confidence: Math.min(0.9, best.score),
      how: "label",
      why: `"${c.label || c.key}" lines up with your saved ${best.t.label}.`,
    };
  }
  return null;
}

/** What a remembered mapping says, when the owner kept one for this control. */
export interface Remembered {
  controlKey: string;
  key: string | null;
  /** How many times it was used and verified. */
  confirmed: number;
}

/**
 * Pass 1–3 for a whole form. Everything unplaced comes back in `ask`.
 *
 * `filledKeys` is what the Record actually holds, used only to decide which
 * leftovers are worth a JEV question — a box nothing could answer is left for
 * the unknown list rather than costing a model call.
 */
export function matchLocally(
  controls: FormControl[],
  remembered: Map<string, Remembered>,
  filledKeys: Set<string>,
): { matches: Match[]; ask: FormControl[] } {
  const matches: Match[] = [];
  const ask: FormControl[] = [];

  for (const c of controls) {
    if (blocked(c)) {
      matches.push({
        ref: c.ref,
        controlKey: c.key,
        key: null,
        confidence: 1,
        how: "blocked",
        why: "A password, card or ID box. Jarvis never fills these — type it in yourself.",
      });
      continue;
    }

    const mem = c.key ? remembered.get(c.key) : undefined;
    if (mem && mem.key) {
      matches.push({
        ref: c.ref,
        controlKey: c.key,
        key: mem.key,
        confidence: 1,
        how: "remembered",
        why: `You used your ${labelForKey(mem.key) ?? mem.key} here before.`,
        entry: entryHint(c),
      });
      continue;
    }
    // A mapping the owner rejected is remembered as "nothing goes here".
    if (mem && mem.key === null) {
      matches.push({ ref: c.ref, controlKey: c.key, key: null, confidence: 1, how: "remembered", why: "You told Jarvis to leave this one alone." });
      continue;
    }

    const page = fromPage(c);
    if (page) {
      matches.push(page);
      continue;
    }

    // Only worth asking about if there is something on file to pick.
    if (filledKeys.size) ask.push(c);
    else matches.push({ ref: c.ref, controlKey: c.key, key: null, confidence: 0, how: "none", why: "Nothing on file looks like an answer to this." });
  }

  return { matches, ask };
}

/**
 * One JEV call's worth of questions: a box, and the saved details it could be.
 *
 * `state` carries the form's own context so JEV can tell an employer's city
 * from the owner's. It carries labels only — the option list is keys and
 * labels, exactly as `savedFields.ts` established, and never a value.
 */
export function askRequest(controls: FormControl[], offer: { key: string; label: string }[], pageTitle: string): DecisionRequest {
  const criteria: Record<string, string> = { none: "Nothing in the saved list is an answer to this box. Pick this whenever you are unsure." };
  for (const o of offer) criteria[o.key] = o.label;

  const questions: DecisionRequest["questions"] = {};
  for (const c of controls) {
    questions[c.ref] = {
      type: "choice",
      instructions:
        `A form on "${pageTitle}" has a ${c.kind} box labelled "${c.label || c.key}"`
        + (c.section ? ` inside the section "${c.section}"` : "")
        + (c.options?.length ? ` whose choices are: ${c.options.slice(0, 12).join(", ")}` : "")
        + ". Which of the owner's saved details belongs in it? Pick \"none\" unless you are sure.",
      criteria,
    };
  }
  return { model: JEV, state: { form: pageTitle }, questions };
}

/** JEV's answers, checked against what was offered. Anything else is dropped. */
export function readAsk(
  result: DecisionResult | null,
  controls: FormControl[],
  offered: Set<string>,
): Match[] {
  return controls.map((c) => {
    const pick = confidentChoice(result, c.ref, JEV_FLOOR);
    const answer = result?.answers[c.ref];
    const confidence = answer && answer.type === "choice" ? answer.confidence : 0;

    // `none`, an unsure pick, or a key that was never on the list.
    if (!pick || pick === "none" || !offered.has(pick) || keyIsSensitive(pick) || !keyIsReal(pick)) {
      return {
        ref: c.ref,
        controlKey: c.key,
        key: null,
        confidence,
        how: "jev" as const,
        why: pick === "none" ? "Nothing on file answers this one." : "Jarvis could not tell what this box wants.",
      };
    }
    return {
      ref: c.ref,
      controlKey: c.key,
      key: pick,
      confidence,
      how: "jev" as const,
      why: `Your saved ${labelForKey(pick) ?? pick} looks like the answer to "${c.label || c.key}".`,
      entry: entryHint(c),
    };
  });
}

/**
 * A control stripped to what a matching question actually needs.
 *
 * Only this shape crosses to the server. `preview` goes — it is masked, but a
 * masked preview still says how long a value is and what its last characters
 * are, and a matcher has no use for either. `filled` goes for the same reason:
 * whether the owner's address is already in the box is none of the model's
 * business. What is left is the page's own words about itself.
 */
export function forPrompt(c: FormControl): Pick<FormControl, "ref" | "key" | "label" | "kind" | "section" | "options" | "required"> {
  return {
    ref: c.ref,
    key: c.key,
    label: c.label,
    kind: c.kind,
    ...(c.section ? { section: c.section } : {}),
    ...(c.options?.length ? { options: c.options.slice(0, 12) } : {}),
    ...(c.required ? { required: true } : {}),
  };
}

/** Split the leftovers into calls of at most `BATCH` questions. */
export function batches<T>(items: T[], size = BATCH): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}
