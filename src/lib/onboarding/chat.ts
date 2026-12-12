// ---------------------------------------------------------------------------
// The two things this app's conversation needs that the interview did not.
//
// Everything else is already built and tested, and is reused rather than
// rewritten: the transcript, "picks up where you left off" and "never asks
// twice" are `src/lib/interview/store.ts` + `coverage.ts`; the system prompt
// is `interview/prompt.ts`; the brain ladder is the one door
// (`src/lib/jarvis-brain`); the write path is `capture/live.ts`; and the
// credential scrubber is `capture/scrub.ts`.
//
// What is new here:
//
//   1  CORRECTIONS. The interview could only ADD. The owner's record is
//      already wrong — "Osh" sat in it for weeks — so the conversation has to
//      be able to mean "that entry is wrong" and not have it filed as a brand
//      new fact beside the wrong one. Two of the same field with different
//      values is worse than one wrong field, because now nothing can tell
//      which is current.
//
//   2  A VISIBLE REFUSAL. `scrub` already stops a secret reaching the model
//      and `detect` already stops one reaching the record, but both are
//      silent. Silence reads as "it saved my password", so the app says out
//      loud what it dropped and what it kept.
//
// Pure: no React, no storage, no model.
// ---------------------------------------------------------------------------

import { hadSecrets, scrub } from "../capture/scrub";

export type Role = "jarvis" | "you";

export interface ChatLine {
  id: string;
  role: Role;
  text: string;
  at: string;
  /** The topic this question belongs to, when Jarvis asked one. */
  topic?: string;
  /** Quick answers offered under the question. */
  chips?: string[];
  /** A notice the app itself added — not words from a model. */
  notice?: "secret" | "correction" | "saved" | "undone";
}

// --- 1. corrections ---------------------------------------------------------

/**
 * "that's wrong", "actually it's Joshua", "my name is not Osh", "change my
 * name to Joshua", "no, it's 12 Mill St".
 *
 * Anchored on the CORRECTING phrase rather than on a field name, because the
 * field is whatever the conversation was already about. Matching field names
 * would mean a list of every label in the record, and would still miss the
 * plain "no, that's not right".
 */
const CORRECTING = [
  /\b(that'?s|thats|this is|it'?s)\s+(not\s+right|wrong|incorrect|a\s+typo)\b/i,
  /\b(not|isn'?t)\s+(my|the|his|her|their|our)\b/i,
  // "my name is not Osh" — a field word, then a negated copula. Anchored on
  // the field word on purpose: a bare "I'm not married" is a NEW fact, not a
  // correction, and reading it as one would send the model hunting for an
  // existing field to overwrite.
  /\b(name|address|phone|number|email|title|role|company|business|birthday|spelling|handle|site|website|plate)\s+(is|was|are|were)\s+not\b/i,
  /\bactually\b/i,
  /\b(change|fix|correct|update|replace)\s+(my|the|that|this|his|her|their|our)\b/i,
  /\b(wrong|incorrect|outdated|out of date|a typo)\b/i,
  /\bno,?\s+(it'?s|its|that'?s|thats|i'?m|im|my)\b/i,
  /\b(used to be|no longer|not any ?more)\b/i,
];

export function isCorrection(text: string): boolean {
  const t = text.trim();
  if (!t) return false;
  return CORRECTING.some((re) => re.test(t));
}

/**
 * What the app tells the model when the owner is correcting something.
 *
 * It is an instruction about the OP, not about the value: the point is that
 * the result must replace, so the record ends with one answer rather than two
 * that disagree.
 */
export const CORRECTION_NOTE =
  "The owner is CORRECTING something that is already in their record, not adding something new. " +
  "Work out which existing field or entry they mean — it is almost always the one the last few " +
  "turns were about — and propose it as a replacement for that exact field, so the old value is " +
  "overwritten rather than sitting beside the new one. If you cannot tell which field they mean, " +
  "ask which one before proposing anything.";

/** The line the owner reads when the app has noticed a correction. */
export const CORRECTION_LINE =
  "Reading that as a correction, so it replaces what's there instead of being added next to it.";

// --- 2. the visible refusal -------------------------------------------------

export interface SecretCheck {
  /** Did the owner's words contain something that must not be stored? */
  found: boolean;
  /** The words with the secret taken out, which is what the model receives. */
  safe: string;
  /** What the app says out loud. "" when nothing was found. */
  line: string;
}

/**
 * Catch a credential in the owner's own words, say so, and carry on.
 *
 * Carrying on matters: the alternative is refusing the whole turn, which loses
 * the useful half of "my Chase login is me@x.com / hunter2" — the fact that
 * there IS a Chase account, which belongs in the record. So the secret is
 * dropped, the rest is kept, and the owner is told which half happened.
 */
export function checkSecret(text: string): SecretCheck {
  if (!hadSecrets([text])) return { found: false, safe: text, line: "" };
  return {
    found: true,
    safe: scrub(text),
    line:
      "There's a password or key in that — I've dropped it before sending, and it will never be " +
      "written into your record. I'll note that the account exists. Put the secret itself in " +
      "Jarvis › Passwords, which is encrypted; this app is not.",
  };
}

// --- plumbing ---------------------------------------------------------------

let seq = 0;

/** Ids are per-session and only ever used as React keys and for undo. */
export function lineId(role: Role): string {
  seq += 1;
  return `${role}-${Date.now().toString(36)}-${seq}`;
}

export function line(role: Role, text: string, extra: Partial<ChatLine> = {}): ChatLine {
  return { id: lineId(role), role, text, at: new Date().toISOString(), ...extra };
}

/**
 * The opening line.
 *
 * Named separately because it is the one piece of copy that decides whether
 * somebody stays: a greeting that re-introduces itself every visit reads like
 * a form, and a greeting that pretends to remember when it does not reads
 * worse.
 */
export function greeting(o: { name?: string; answered: boolean; next?: string }): string {
  if (!o.answered) {
    return (
      "I'm here to get your record right — the profiles and folders the rest of Jarvis reads when " +
      "it fills a form or writes on your behalf. Tell me anything and I'll show you exactly where " +
      "it's going before it's saved. Nothing is written until you tick it."
    );
  }
  const who = o.name ? `, ${o.name}` : "";
  if (o.next) return `Welcome back${who}. We left off before ${o.next.toLowerCase()} — want to pick that up, or is there something else?`;
  return `Welcome back${who}. What's changed, or what should I fix?`;
}

// --- 3. one reply shape, whichever rung answered ----------------------------

/**
 * Read an interview reply out of whatever the brain returned.
 *
 * The ladder has two rungs that answer in different ways, and the app must not
 * care which one it got:
 *
 *   - the CLOUD rung is `/api/jarvis/interview`, which returns a structured
 *     `InterviewReply` and has already run `coerceFacts` on it;
 *   - the PLAN rung is Claude on the owner's PC, which returns text. Asked for
 *     JSON it returns JSON, sometimes wrapped in a ```json fence.
 *
 * So: try to read JSON, and if there is none, the words ARE the reply. That
 * last part is the important one — a model that ignores the format instruction
 * and just asks a good question should produce a good question on screen, not
 * an error. Facts are dropped in that case rather than guessed at, because a
 * fact invented by a parser is exactly what this app must never write.
 */
/**
 * Cut a reply off at the point it stops being words and starts being machine.
 *
 * Seen in the wild on 2026-12-11: the model escaped its own JSON INSIDE the
 * "say" string, so the envelope parsed perfectly and the owner was shown
 *
 *   Nights on the road - what's the company called?","topic":"work","facts":[...]}{
 *
 * Nothing was broken enough to throw: it is a valid JSON string whose contents
 * happen to be JSON. So the guard cannot live in the parser - it has to live
 * here, on the words themselves, right before they reach a bubble. Whatever a
 * model does, a person never reads a field name.
 */
export function cleanSay(say: string): string {
  const t = String(say ?? "");
  // The first point where prose turns into a key: `","topic":`, `,"facts":[`,
  // and friends, with or without the quote that closed the sentence.
  const m = t.match(/"?\s*,\s*"(?:topic|facts|chips|satisfied)"\s*:/);
  const cut = m ? t.slice(0, m.index) : t;
  return cut.replace(/["{\s]+$/, "").trim();
}

export function parseReply(text: string): { say: string; topic?: string; chips?: string[]; raw?: unknown } {
  const t = String(text ?? "").trim();
  if (!t) return { say: "" };

  const fenced = t.match(/```(?:json)?\s*([\s\S]*?)```/);
  const body = (fenced ? fenced[1] : t).trim();

  if (body.startsWith("{")) {
    try {
      const parsed = JSON.parse(body) as Record<string, unknown>;
      const say = cleanSay(typeof parsed.say === "string" ? parsed.say : "");
      if (say) {
        const chips = Array.isArray(parsed.chips)
          ? parsed.chips.filter((c): c is string => typeof c === "string" && c.trim().length > 0).slice(0, 6)
          : undefined;
        return {
          say,
          ...(typeof parsed.topic === "string" && parsed.topic ? { topic: parsed.topic } : {}),
          ...(chips && chips.length ? { chips } : {}),
          raw: parsed,
        };
      }
      // It IS the envelope, it just carried no words. Hand back the facts
      // and NO words, so the caller says its own line. Printing the raw
      // object here is what used to put `{"topic":"business"` in a bubble.
      return { say: "", raw: parsed };
    } catch {
      // Not JSON after all. Fall through and treat it as words.
    }
  }
  return { say: cleanSay(t) };
}
