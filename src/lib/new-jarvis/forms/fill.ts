// ---------------------------------------------------------------------------
// What may be filled, how it gets there, and whether it actually arrived.
//
// THE MODE decides how much happens without being asked. `manual` is not off:
// it fills what the owner has already confirmed, which is the part no one
// wants to click through, and leaves every judgement to them.
//
// THE STEP KIND decides where the value travels, and the four kinds exist for
// one reason — keeping values out of the transcript. `record_fill` was built so
// the owner's tab reads the value and the tool call carries only a key; a run
// log of that call is harmless. If this file put values into every call
// instead, a form run would write the owner's address, income and work history
// into a chat transcript that later turns send upstream.
//
//   record    a Life Record key. The tab reads the value. Nothing in the args.
//   profile   a Profile node + field id. Same deal, different store.
//   option    one of the page's OWN option labels, for a dropdown or a tick
//             box. It is page text already — logging it leaks nothing that was
//             not on screen — and it is the only way to answer a `<select>`,
//             which cannot be filled by key.
//   value     a literal. Only ever something the owner typed into the panel in
//             this session: they are looking at it, and it came from no store.
//
// VERIFICATION is not optional politeness. A masked input rejects characters,
// a React field resets on blur, a date box silently refuses a format it does
// not like — and every one of those fails while reporting success. Filling
// twelve boxes and telling the owner twelve when it was nine is worse than
// filling none, so each fill is read back and compared.
// ---------------------------------------------------------------------------

import type { FillMode, Proposal } from "./types";
import { refForOption } from "./recognize";
import type { FormControl } from "./types";
import { normalise } from "./synonyms";

/** Statuses a given mode may fill without the owner saying so each time. */
const AUTO: Record<FillMode, Proposal["status"][]> = {
  safe: ["confirmed", "likely"],
  review: [],
  manual: ["confirmed"],
};

/**
 * May this row be filled right now?
 *
 * An explicit approval always wins — the owner overruling the mode is the
 * point of the panel. A rejection or a skip always loses, in every mode. The
 * three statuses that need a human (`unknown`, `conflict`, `sensitive`) are
 * never auto-filled in any mode, because each one means we do not know the
 * answer, know two answers, or must not touch it.
 */
export function mayFill(mode: FillMode, p: Proposal): boolean {
  if (p.decision === "rejected" || p.decision === "skipped") return false;
  if (p.status === "unknown" || p.status === "sensitive") return false;
  if (p.decision === "approved" || p.decision === "edited") return Boolean(p.value);
  if (p.status === "conflict") return false;
  return AUTO[mode].includes(p.status) && Boolean(p.value);
}

export type FillStep =
  | { kind: "record"; ref: string; name: string; key: string }
  | { kind: "profile"; ref: string; name: string; nodeId: string; fieldId: string }
  | { kind: "option"; ref: string; name: string; value: string; shape: "select" | "checkbox" | "radio" }
  | { kind: "value"; ref: string; name: string; value: string };

/**
 * The step that puts this row's answer on the page.
 *
 * Returns null when the row has no deliverable answer, which `mayFill` should
 * already have caught — belt and braces, because this is the last place before
 * something is typed into a real form.
 */
export function stepFor(p: Proposal, control: FormControl): FillStep | null {
  if (!p.value) return null;
  const name = p.question;

  // A dropdown, tick box or radio is answered with the page's own wording.
  if (control.options?.length && (control.kind === "select" || control.kind === "radio")) {
    if (control.kind === "radio") {
      // Which member of the group to click. An answer that matches none of
      // them cannot be clicked, and must not be approximated: this is
      // reachable whenever the owner approves or edits a row whose saved
      // value is not one of the page's choices, and a wrong radio on a form
      // is worse than an unanswered one, because it reads as a real answer.
      const ref = refForOption(control, p.value);
      if (!ref) return null;
      return { kind: "option", ref, name, value: p.value, shape: "radio" };
    }
    return { kind: "option", ref: p.ref, name, value: p.value, shape: "select" };
  }
  if (control.kind === "checkbox") {
    return { kind: "option", ref: p.ref, name, value: p.value, shape: "checkbox" };
  }

  // The owner's own edit: a literal, and they are looking at it.
  if (p.decision === "edited" || p.origin?.kind === "user") {
    return { kind: "value", ref: p.ref, name, value: p.value };
  }

  if (p.origin?.kind === "record") {
    return { kind: "record", ref: p.ref, name, key: p.origin.key };
  }
  if (p.origin?.kind === "profile") {
    return { kind: "profile", ref: p.ref, name, nodeId: p.origin.nodeId, fieldId: p.origin.fieldId };
  }
  // A pinned site answer: stored by the owner, for this site, deliberately.
  return { kind: "value", ref: p.ref, name, value: p.value };
}

/** Every step a run would take, in page order. */
export function plan(mode: FillMode, proposals: Proposal[], controls: Map<string, FormControl>): FillStep[] {
  const steps: FillStep[] = [];
  for (const p of proposals) {
    if (!mayFill(mode, p)) continue;
    const control = controls.get(p.ref);
    if (!control) continue;
    const step = stepFor(p, control);
    if (step) steps.push(step);
  }
  return steps;
}

/**
 * Did the value land?
 *
 * Deliberately generous about formatting and strict about content. A phone box
 * that turns 6145551234 into (614) 555-1234 did its job; a box that kept three
 * of the ten digits did not. Comparing the raw strings would report the first
 * as a failure, which trains the owner to ignore the column.
 */
export function landed(expected: string, actual: string | null, kind: FormControl["kind"]): boolean {
  if (actual === null) return false;
  const want = String(expected ?? "");
  if (!want) return true;

  if (kind === "tel" || kind === "number") {
    const a = want.replace(/\D/g, "");
    const b = actual.replace(/\D/g, "");
    return Boolean(a) && a === b;
  }
  if (kind === "checkbox") {
    const on = /^(yes|true|on|1)$/i.test(want);
    return on ? actual !== "" : actual === "";
  }
  if (kind === "date") {
    const digits = (s: string) => s.replace(/\D/g, "").split("").sort().join("");
    return digits(want) === digits(actual);
  }
  const a = normalise(want);
  const b = normalise(actual);
  // Both sides must have content. Without the check on `b`, `a.includes("")`
  // is true and an empty box reported every fill as a success — the exact
  // failure verification exists to catch.
  if (!a || !b) return false;
  return a === b || b.includes(a) || a.includes(b);
}

/** The read-back applied to the rows it covers. */
export function applyVerification(
  proposals: Proposal[],
  values: Record<string, string | null>,
  controls: Map<string, FormControl>,
  filled: Set<string>,
): Proposal[] {
  return proposals.map((p) => {
    if (!filled.has(p.ref)) return p;
    const control = controls.get(p.ref);
    const actual = values[p.ref] ?? null;
    const ok = landed(p.value ?? "", actual, control?.kind ?? "text");
    if (ok) return { ...p, verified: true };
    return {
      ...p,
      verified: false,
      status: "confirm" as const,
      verifyNote:
        actual === null
          ? "That box is gone from the page now — the form may have moved on."
          : actual === ""
            ? "The page did not keep it. Some forms reject what Jarvis typed; fill this one yourself."
            : `The page now shows "${actual.slice(0, 40)}" instead. Worth a look.`,
    };
  });
}

/** A one-line account of a run, for the panel's summary and the history. */
export function summarise(proposals: Proposal[]): {
  filled: number;
  verified: number;
  failed: number;
  unknown: number;
  sensitive: number;
  conflicts: number;
  waiting: number;
} {
  let filled = 0;
  let verified = 0;
  let failed = 0;
  let unknown = 0;
  let sensitive = 0;
  let conflicts = 0;
  let waiting = 0;
  for (const p of proposals) {
    if (p.verified === true) {
      filled += 1;
      verified += 1;
    } else if (p.verified === false) {
      filled += 1;
      failed += 1;
    }
    if (p.status === "unknown") unknown += 1;
    else if (p.status === "sensitive") sensitive += 1;
    else if (p.status === "conflict") conflicts += 1;
    else if (p.status === "confirm" && p.verified !== true) waiting += 1;
  }
  return { filled, verified, failed, unknown, sensitive, conflicts, waiting };
}

/**
 * The order the panel shows rows in: what needs the owner, first.
 *
 * Conflicts lead because they are the only status where Jarvis knows two
 * answers and refuses to choose. Everything already confirmed sinks, because a
 * row that is right needs no attention and a panel that opens on thirty
 * correct rows hides the four that matter.
 */
const RANK: Record<Proposal["status"], number> = {
  conflict: 0,
  confirm: 1,
  unknown: 2,
  sensitive: 3,
  likely: 4,
  confirmed: 5,
};

export function byAttention(a: Proposal, b: Proposal): number {
  const failedFirst = Number(a.verified === false) - Number(b.verified === false);
  if (failedFirst) return -failedFirst;
  return RANK[a.status] - RANK[b.status];
}
