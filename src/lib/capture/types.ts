// ---------------------------------------------------------------------------
// Capture — what Jarvis noticed in a conversation, before anything is written.
//
// The owner never says "save this". They say "I paid for a subscription on
// beta-bridge.simplefin.org" in the middle of a conversation about something
// else, and three weeks later the renewal is a surprise. So every turn — in
// Jarvis's own chat AND in a Claude Code session — is read for durable facts,
// and what it finds arrives as ONE popup they confirm in a single click.
//
// This file is the vocabulary. Two rules shape it:
//
//   1. It does not invent a second store. A captured fact is expressed in a
//      destination the app ALREADY writes to — a Profile-tree draft, a Recall
//      profile/account, or a folder note — so accepting one runs code that is
//      already tested rather than a parallel write path that can disagree.
//
//   2. A fact that ENDS is a fact. "I cancelled that" is the case every notes
//      system gets wrong: it adds a second truth beside the first and leaves
//      the owner with two. `op: "end"` exists so the popup can offer to close
//      a fact with a date instead of stacking another one on top.
// ---------------------------------------------------------------------------

import type { FieldKind } from "@/lib/profile/types";
import type { ProfileKind } from "@/lib/recall/types";

/**
 * Judged against what is already stored. Same four words the Record scanner
 * uses (`lib/jarvis/record/diff.ts`), deliberately: the owner should not have
 * to learn a second vocabulary for the same idea.
 *
 *   new       nothing is stored there. Offer it, pre-ticked.
 *   adds      something it already has, gaining a detail. Safe, pre-ticked.
 *   conflict  it already says something DIFFERENT. Never pre-ticked.
 *   same      it already says exactly this. Collapsed behind a count.
 */
export type CaptureVerdict = "new" | "adds" | "conflict" | "same";

/** `set` writes or updates a value. `end` closes one that stopped being true. */
export type CaptureOp = "set" | "end";

/**
 * Where a fact is going. Three surfaces, because the owner has three places
 * facts actually live and the popup has to name the real one:
 *
 *   profile  the Profile tree — typed folders shaped by a pack (Money ›
 *            Subscriptions, Work › Acme). The owner's own record.
 *   person   somebody else's (or a business's) profile on the Profiles board,
 *            with its fields and accounts. A subscription is an ACCOUNT here,
 *            which is why it can carry a renewal date.
 *   folder   a plain folder in Folders, as a note. The fallback for a fact
 *            that is real but has no shape yet.
 */
export type CaptureTarget =
  | {
      surface: "profile";
      /** Breadcrumb of names, e.g. ["Money","Subscriptions","SimpleFIN"]. */
      path: string[];
      /** A `packs.ts` id, or "" for a plain folder. */
      pack: string;
    }
  | {
      surface: "person";
      /** Set when it matched somebody already on the board. */
      profileId?: string;
      displayName: string;
      kind: ProfileKind;
      /**
       * Present when the fact is a subscription, card or bank — anything with
       * a renewal. Written as a `ProfileAccount`, not a flat field, so the
       * date has somewhere real to go.
       */
      account?: {
        label: string;
        provider?: string;
        kind?: string;
        url?: string;
        value?: string;
        currency?: string;
        openedDate?: string;
        renewalDate?: string;
        login?: string;
        /** Any detail the account has no field for, kept rather than dropped. */
        notes?: string;
      };
    }
  | {
      surface: "folder";
      path: string[];
    };

export interface CapturedFact {
  id: string;
  op: CaptureOp;
  target: CaptureTarget;
  /** "Renewal date", "Price", "Site". A pack field label where one fits. */
  label: string;
  value: string;
  kind: FieldKind;
  /**
   * The owner's own words that produced this, trimmed. Shown in the popup so a
   * proposal can be checked against what was actually said rather than taken
   * on trust. Display only — it is not written into the record (the persistent
   * audit trail is a separate feature the owner left out).
   */
  quote: string;
  verdict: CaptureVerdict;
  /** What is stored now. Only set for a conflict, and shown struck through. */
  current?: string;
  /** Ticked by default? `new` and `adds` yes; `conflict` and `same` never. */
  chosen: boolean;
}

/** Where a batch came from, so the popup can say so in the owner's words. */
export interface CaptureSource {
  kind: "jarvis-chat" | "claude-code";
  /** "this conversation", or a Claude Code session title. */
  label: string;
  /** Opaque id of the conversation, so one turn cannot be captured twice. */
  ref?: string;
}

/**
 * One popup's worth. A batch, never a single fact: interrupting once per fact
 * is the behaviour that makes people click Yes without reading.
 */
export interface CaptureBatch {
  id: string;
  at: string;
  source: CaptureSource;
  facts: CapturedFact[];
  /** How many proposals were dropped as `same`. Shown as a quiet line. */
  knownCount: number;
}

export interface CaptureStore {
  version: 1;
  pending: CaptureBatch[];
  /** Conversation refs already captured, so a re-render cannot double-ask. */
  seen: string[];
}

/** Shared with the rest of the hub's `app_state` keys. */
export const CAPTURE_KEY = "jarvis-capture-v1";

export function emptyCaptureStore(): CaptureStore {
  return { version: 1, pending: [], seen: [] };
}

/** Verdicts that are ticked when a batch opens. */
export function preChosen(verdict: CaptureVerdict): boolean {
  return verdict === "new" || verdict === "adds";
}

/** A one-line sentence for a destination, for the popup's group headers. */
export function targetLabel(target: CaptureTarget): string {
  switch (target.surface) {
    case "profile":
      return target.path.join(" › ");
    case "person":
      return target.account
        ? `${target.displayName} › ${target.account.label}`
        : target.displayName;
    case "folder":
      return `Folders › ${target.path.join(" › ")}`;
  }
}

/** Which surface a group header names, in the owner's words. */
export function surfaceLabel(target: CaptureTarget): string {
  switch (target.surface) {
    case "profile":
      return "Profile";
    case "person":
      return target.kind === "business" ? "Business profile" : "Person";
    case "folder":
      return "Folder";
  }
}
