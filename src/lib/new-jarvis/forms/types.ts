// ---------------------------------------------------------------------------
// The Form Assistant: what a page is asking, and what we are allowed to answer.
//
// The brief this was built from has one line that outranks every other: never
// make up an answer to finish a form. That is not a prompt instruction here,
// it is the shape of these types.
//
//   A `Proposal` cannot hold a value without an `origin`.
//
// An origin is a place the value was already written down — a Life Record
// field, a Profile node field, an answer confirmed on this site before, or the
// owner typing it into the panel just now. There is no origin meaning "the
// model thought of it", so a model has nowhere to put an invention. The most a
// wrong model call can do is point at the wrong saved fact, which the panel
// shows with its source and the owner can reject in one click.
//
// The second rule is the one the rest of Jarvis already follows: values do not
// travel. Matching runs on labels and keys — "which saved detail does the box
// called Employer want?" — and the answer is a key. Resolving that key to a
// value happens in the owner's own tab, and the filled value goes from that tab
// to the page through the bridge. Nothing in this file is ever serialised into
// a prompt except `FormControl` (which carries masked previews, never values)
// and the candidate key lists.
// ---------------------------------------------------------------------------

import type { Source as ProfileSource } from "@/lib/profile/types";
import type { ValueSource } from "@/lib/jarvis/record/types";

/**
 * What kind of control it is, collapsed to the handful that change our
 * behaviour. The page's own `type` is kept on `inputType` when it matters.
 */
export type ControlKind =
  | "text"
  | "longtext"
  | "email"
  | "tel"
  | "number"
  | "date"
  | "select"
  | "radio"
  | "checkbox"
  | "password"
  | "file"
  | "other";

/** One thing the page is asking for. Values are never in here, only previews. */
export interface FormControl {
  /** `data-jb-ref`, valid until the next page read. The only safe handle. */
  ref: string;
  /** The control's own name or id. Stable across visits; the mapping key. */
  key: string;
  /** What a person reads next to the box. */
  label: string;
  kind: ControlKind;
  /** The raw `type` attribute, where it carries more than `kind` does. */
  inputType?: string;
  /** The page's own `autocomplete` token. The single most reliable signal. */
  autocomplete?: string;
  required?: boolean;
  disabled?: boolean;
  /** Choices, for select and radio groups. Verbatim, so we can match exactly. */
  options?: string[];
  /** A radio group's shared name, so the group is answered once not five times. */
  groupName?: string;
  /**
   * For a collapsed radio group: which ref to click for each option. The group
   * keeps the first member's `ref` so it always has a target, but choosing
   * "No" has to click No's own input, not Yes's.
   */
  refsByOption?: Record<string, string>;
  /** The fieldset legend or heading above it: "Previous employer", "Spouse". */
  section?: string;
  /** Already has something in it. We do not overwrite without being told to. */
  filled: boolean;
  /** Masked shape of what is in there now, for the owner's eyes only. */
  preview: string;
  /** The bridge's own judgement: a password, card, ID or account box. */
  secret: boolean;
  maxLength?: number;
}

/** A page's form, as read. One of these per step of a multi-step form. */
export interface FormSnapshot {
  tabId: string;
  url: string;
  title: string;
  controls: FormControl[];
  /** "Step 2 of 5", where the page says so. Drives the panel's progress line. */
  step?: { label: string; index?: number; total?: number };
}

/**
 * Where a proposed answer came from. There is deliberately no variant for
 * "the model wrote it" — see the header.
 */
export type Origin =
  | {
      kind: "record";
      /** `legal_last`, or `jobs.employer`, or `jobs.2.employer`. */
      key: string;
      label: string;
      source: ValueSource;
      updatedAt: string;
      /** Which document it was read off, when it was. */
      document?: string;
    }
  | {
      kind: "profile";
      nodeId: string;
      fieldId: string;
      /** "Businesses › T-shirt printing › Equipment". Shown as the citation. */
      path: string;
      label: string;
      source: ProfileSource;
      /** False means the AI drafted it and the owner has not agreed yet. */
      confirmed: boolean;
      updatedAt: string;
    }
  | {
      /**
       * The Profiles BOARD — a different store from the Profile tree above.
       *
       * The tree is the owner's own record. The board is the web of people
       * and businesses around them, and it is where a business's trading
       * name, its registered address and its own phone number actually live,
       * because that is where `capture` files anything belonging to a named
       * business. Without this, a business registration form could see the
       * owner's personal details and none of the company's, which is the
       * exact mix-up the owner asked never to happen.
       */
      kind: "profiles";
      nodeId: string;
      itemId: string;
      /** "Honey Suite Studios › Details". Shown as the citation. */
      path: string;
      label: string;
      /** Whose profile it came from, so a row can say "that is the business's". */
      profileName: string;
      /** A business's details must never silently fill a personal box. */
      profileKind: "person" | "business";
    }
  | {
      kind: "prior";
      /** The site the answer was confirmed on, and when. */
      site: string;
      label: string;
      updatedAt: string;
    }
  | {
      kind: "user";
      /** The owner typed it into the panel for this form. */
      label: string;
      at: string;
    };

/**
 * What the panel shows per row, and the only thing a fill may act on.
 *
 * The six statuses are the owner's, from the brief, and they are ordered by how
 * much attention each needs — `order` in `status.ts` relies on that.
 */
export type AnswerStatus =
  | "confirmed"
  | "likely"
  | "confirm"
  | "unknown"
  | "conflict"
  | "sensitive";

/** What the owner did with a row. Absent means they have not looked yet. */
export type Decision = "approved" | "rejected" | "skipped" | "edited";

/** A rival answer: what it says, and where it is written down. */
export interface Alternative {
  value: string;
  origin: Origin;
}

export interface Proposal {
  ref: string;
  /** The control's key, so a mapping learned here is reusable next visit. */
  controlKey: string;
  /** The field's label, as the page asks it. */
  question: string;
  kind: ControlKind;
  status: AnswerStatus;
  /**
   * The answer, when there is one we may show. Absent for `unknown` always,
   * and for `sensitive` always — a sensitive value is never copied into a
   * proposal even client-side, because proposals are what the panel renders
   * and what a screenshot of the panel would capture.
   */
  value?: string;
  /** For `sensitive`: `{{ssn}}`. The owner's tab substitutes it, or they type it. */
  token?: string;
  /** Null only for `unknown`. Every other status has a place it came from. */
  origin: Origin | null;
  /**
   * The Record key the matcher landed on, even when that field is empty.
   *
   * Carried separately from `origin` on purpose: a row can know WHICH field a
   * box wants while having no value for it, and that is exactly the row that
   * can offer to save the owner's answer into the right place afterwards.
   * Without this, learning would have to guess where a new fact belongs.
   */
  recordKey?: string;
  /**
   * The rival answers, when two stores disagree. Shown side by side.
   *
   * Carries each rival's VALUE, not only where it came from. A row that says
   * "two answers" while showing one of them is not a conflict report, it is a
   * riddle: the owner cannot choose without going to look the other one up,
   * which is the work this panel exists to save them.
   *
   * Never conflated with `builtFrom`. This field used to hold both, so a
   * joined first-and-last name was rendered with "Jarvis will not choose
   * between these. Pick one" under a perfectly good answer.
   */
  others?: Alternative[];
  /**
   * The parts a composite answer was built from — a `name` box filled from
   * first plus last. Provenance, not a disagreement: nothing to choose.
   */
  builtFrom?: Origin[];
  /** 0–1. Deterministic matches are 1; a JEV pick carries JEV's own number. */
  confidence: number;
  /** How the match was made, in plain words. The "why this answer" line. */
  why: string;
  /** For `unknown`: what is missing and where it would be saved. */
  missing?: { what: string; wouldSaveTo: string };
  /** True when the mapping was reused from a previous visit to this site. */
  reused?: boolean;
  decision?: Decision;
  /** Set after the fill is read back. Null while unchecked. */
  verified?: boolean | null;
  /** Why verification failed, when it did. */
  verifyNote?: string;
}

/**
 * How much the assistant may do without being asked each time.
 *
 * `manual` is not "off" — it still fills what is already confirmed, which is
 * the part that is never worth a click, and leaves everything else alone.
 */
export type FillMode = "safe" | "review" | "manual";

export const MODE_LABEL: Record<FillMode, string> = {
  safe: "Safe auto-fill",
  review: "Review first",
  manual: "Manual assistance",
};

export const MODE_BLURB: Record<FillMode, string> = {
  safe: "Fills what it is sure of, then shows you everything it did.",
  review: "Shows you every answer first. Nothing is typed until you approve it.",
  manual: "Fills only what you have already confirmed. You finish the rest.",
};

