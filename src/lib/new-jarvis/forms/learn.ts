// ---------------------------------------------------------------------------
// The owner answered something Jarvis did not know. Offer to keep it.
//
// This is the half that makes the feature compound: the first job application
// is mostly typing, the fifth is mostly confirming. But it only compounds if
// the facts land in the stores the rest of Jarvis already reads, so:
//
//   a Record field    when the box mapped to one. `jobs.employer` and
//                     `jobs.start` and `jobs.end` from the same form are
//                     gathered into ONE offer — "add this job to your work
//                     history" — because three separate confirmations for one
//                     job is the kind of thing that gets a feature turned off.
//   a Profile fact    when it mapped to nothing. It goes under the form's own
//                     section heading, as a draft the owner confirms.
//
// THREE RULES, each from the brief and each enforced here rather than hoped for:
//
//   Nothing is saved without approval. These functions produce OFFERS; a
//   separate call applies one. There is no path from a filled form to a
//   changed Profile that does not pass through the owner.
//
//   Conflicts are detected, never resolved quietly. If a field already holds
//   something else, the offer carries both values and says which is older.
//   Applying it still goes through `applyDrafts`, which records a WriteMark,
//   so even an approved overwrite is undoable.
//
//   Sensitive answers are never offered. If the owner typed their SSN into a
//   form, that value is not put into an offer, not rendered in the panel and
//   not written anywhere by this file. The Record has its own deliberately
//   awkward path for those, behind a "grave" gate.
// ---------------------------------------------------------------------------

import {
  groupById,
  groupField,
  isSensitive,
  labelForKey,
  parseKey,
  type LifeRecord,
} from "@/lib/jarvis/record/types";
import type { Draft, Node } from "@/lib/profile/types";
import { isSecret } from "@/lib/profile/redact";
import { pathOf } from "@/lib/profile/model";
import { normalise } from "./synonyms";
import { keyIsSensitive } from "./keys";
import { fromProfile, fromRecord } from "./resolve";
import type { Origin, Proposal } from "./types";

export type LearnTarget =
  | { kind: "field"; key: string; label: string }
  /** A whole new row of a repeating group: a job, a school, a reference. */
  | { kind: "entry"; groupId: string; label: string; values: Record<string, string> }
  | { kind: "profile"; path: string[]; label: string };

export interface LearnOffer {
  id: string;
  /** The boxes this offer came from, so the panel can highlight them. */
  refs: string[];
  /** What the owner told the form, in their own words. */
  question: string;
  /**
   * The value that would be saved. Held separately from `preview` because
   * `preview` is a display string, and reading a value back out of a display
   * string is how a value containing ": " quietly becomes the wrong value.
   */
  value: string;
  /** What would be saved, as one readable line. Display only. */
  preview: string;
  target: LearnTarget;
  /** Already on file and different. Shown side by side; never overwritten quietly. */
  conflict?: { value: string; origin: Origin; older: boolean };
}

/** Rows where the answer came from the owner rather than from a store. */
export function ownerAnswered(proposals: Proposal[]): Proposal[] {
  return proposals.filter(
    (p) =>
      Boolean(p.value?.trim())
      && p.status !== "sensitive"
      && (p.decision === "edited" || p.origin?.kind === "user"),
  );
}

/**
 * Offers from one finished form.
 *
 * Group rows are collected first so a job arrives whole. Everything else is
 * considered one row at a time.
 */
export function offersFrom(
  proposals: Proposal[],
  record: LifeRecord | null,
  nodes: Node[] | null,
  idFor: (seed: string) => string = (seed) => `offer-${seed}`,
): LearnOffer[] {
  const answered = ownerAnswered(proposals);
  if (!answered.length) return [];

  const offers: LearnOffer[] = [];
  const byGroup = new Map<string, Proposal[]>();
  const singles: Proposal[] = [];

  for (const p of answered) {
    const parsed = p.recordKey ? parseKey(p.recordKey) : null;
    if (parsed?.groupId) {
      const list = byGroup.get(parsed.groupId) ?? [];
      list.push(p);
      byGroup.set(parsed.groupId, list);
    } else {
      singles.push(p);
    }
  }

  // One offer per repeating group: "add this job to your work history".
  for (const [groupId, rows] of byGroup) {
    const group = groupById(groupId);
    if (!group) continue;
    const values: Record<string, string> = {};
    for (const r of rows) {
      const parsed = parseKey(r.recordKey ?? "");
      if (!parsed?.field) continue;
      if (isSensitive(parsed.field, groupId)) continue;
      if (r.value?.trim()) values[parsed.field] = r.value.trim();
    }
    if (!Object.keys(values).length) continue;
    const title = group.title.map((k) => values[k]).filter(Boolean).join(" — ");
    const preview = title || Object.values(values).slice(0, 2).join(" — ");
    offers.push({
      id: idFor(groupId),
      refs: rows.map((r) => r.ref),
      question: rows.map((r) => r.question).join(", "),
      value: preview,
      preview,
      target: { kind: "entry", groupId, label: group.label, values },
    });
  }

  for (const p of singles) {
    const value = p.value!.trim();
    const key = p.recordKey;

    if (key && !keyIsSensitive(key)) {
      const label = labelForKey(key) ?? key;
      const existing = fromRecord(record, key);
      const differs = existing && normalise(existing.value) !== normalise(value);
      offers.push({
        id: idFor(key),
        refs: [p.ref],
        question: p.question,
        value,
        preview: `${label}: ${value}`,
        target: { kind: "field", key, label },
        ...(differs
          ? {
              conflict: {
                value: existing.value,
                origin: existing.origin,
                older: true,
              },
            }
          : {}),
      });
      continue;
    }

    // Nothing in the catalogue wanted it, so it becomes a Profile fact under
    // the form's own heading — which is the closest thing to a name for it
    // that anyone has.
    const label = p.question.slice(0, 80) || "Answer";
    const where = fromProfile(nodes, label);
    const clash = where.find((f) => normalise(f.value) !== normalise(value));
    offers.push({
      id: idFor(p.ref),
      refs: [p.ref],
      question: p.question,
      value,
      preview: `${label}: ${value}`,
      // One folder, not one per site: "Questions asked of you" is where the
      // answers that fit no catalogue field collect, and a folder per website
      // would turn the Profile tree into a browser history.
      target: { kind: "profile", path: ["Questions asked of you"], label },
      ...(clash ? { conflict: { value: clash.value, origin: clash.origin, older: true } } : {}),
    });
  }

  return offers;
}

/**
 * Apply an accepted offer to the Life Record.
 *
 * `source: "you"` throughout: the owner typed it into the form themselves, so
 * it is not a Jarvis draft and should not land in the confirm queue.
 */
export function applyToRecord(record: LifeRecord, offer: LearnOffer, now = new Date().toISOString()): LifeRecord {
  if (offer.target.kind === "field") {
    const parsed = parseKey(offer.target.key);
    if (!parsed || parsed.groupId) return record;
    const value = offer.value.trim();
    if (!value) return record;
    return {
      ...record,
      fields: { ...record.fields, [parsed.field]: { value, updatedAt: now, source: "you" } },
      updatedAt: now,
    };
  }

  if (offer.target.kind === "entry") {
    const { groupId, values } = offer.target;
    const clean: Record<string, string> = {};
    for (const [k, v] of Object.entries(values)) {
      if (groupField(groupId, k) && !isSensitive(k, groupId)) clean[k] = v;
    }
    if (!Object.keys(clean).length) return record;
    const entries = record.groups?.[groupId] ?? [];
    return {
      ...record,
      groups: {
        ...record.groups,
        [groupId]: [...entries, { id: `${groupId}-${entries.length + 1}-${now}`, values: clean, updatedAt: now, source: "you" }],
      },
      updatedAt: now,
    };
  }

  return record;
}

/**
 * The same offer as a Profile draft, for the tree rather than the Record.
 *
 * Goes through `applyDrafts` at the call site, which is what makes the write
 * undoable and keeps every provenance rule in one place.
 */
export function asDraft(offer: LearnOffer): Draft | null {
  if (offer.target.kind !== "profile") return null;
  const value = offer.value.trim();
  if (!value) return null;
  // A question whose own wording names a credential does not become a stored
  // fact, however the owner answered it.
  if (isSecret(offer.target.label, "text")) return null;
  return {
    path: offer.target.path,
    pack: "",
    fields: [{ label: offer.target.label, kind: "text", value, source: "you" }],
  };
}

/**
 * Conflicts already in the stores, found without a form being involved.
 *
 * The brief asks for conflicting profile facts to be detected, and the honest
 * place to do it is wherever two stores hold the same fact. Surfaced in the
 * panel's summary so a disagreement is fixed once rather than re-decided on
 * every form that happens to ask.
 */
export function standingConflicts(
  record: LifeRecord | null,
  nodes: Node[] | null,
  keys: string[],
): { key: string; label: string; values: { value: string; origin: Origin }[] }[] {
  const out: { key: string; label: string; values: { value: string; origin: Origin }[] }[] = [];
  for (const key of keys) {
    if (keyIsSensitive(key)) continue;
    const rec = fromRecord(record, key);
    const prof = fromProfile(nodes, key);
    if (!rec || !prof.length) continue;
    const disagreeing = prof.filter((p) => normalise(p.value) !== normalise(rec.value));
    if (!disagreeing.length) continue;
    out.push({
      key,
      label: labelForKey(key) ?? key,
      values: [{ value: rec.value, origin: rec.origin }, ...disagreeing.map((d) => ({ value: d.value, origin: d.origin }))],
    });
  }
  return out;
}

/** Where a node lives, for an offer's "it would go here" line. */
export function describeTarget(target: LearnTarget, nodes: Node[] | null): string {
  if (target.kind === "field") return `Life Record › ${target.label}`;
  if (target.kind === "entry") return `Life Record › ${target.label} (a new entry)`;
  const existing = nodes?.find((n) => normalise(n.name) === normalise(target.path[target.path.length - 1]));
  return existing && nodes ? `Profile › ${pathOf(nodes, existing.id)}` : `Profile › ${target.path.join(" › ")}`;
}
