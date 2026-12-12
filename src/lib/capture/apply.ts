// ---------------------------------------------------------------------------
// Apply — accepted facts become writes the app already knows how to make.
//
// Nothing here writes anything. It PLANS, into the two vocabularies that
// already exist and are already tested:
//
//   Draft[]        → `applyDrafts` writes the Profile tree (lib/profile/model)
//   AgentAction[]  → `executeAction` writes Folders and Profiles (lib/recall)
//
// Keeping this pure is what makes the hard parts testable without a browser,
// and the hard parts are all grouping problems:
//
//   - Two facts about one new person must be ONE create_profile, or the owner
//     gets two profiles with the same name.
//   - A price and a renewal date for one new subscription must be ONE account,
//     for the same reason.
//   - A value the owner EDITED in the popup has to reach the account field it
//     belongs in, not just the row they typed it into.
// ---------------------------------------------------------------------------

import type { Draft, Source } from "@/lib/profile/types";
import type { AgentAction, Profile, ProfileKind } from "@/lib/recall/types";
import { normaliseText } from "@/lib/jarvis/record/diff";
import type { CapturedFact, CaptureTarget } from "./types";

type PersonTarget = Extract<CaptureTarget, { surface: "person" }>;
type AccountSpec = NonNullable<PersonTarget["account"]>;

const key = (s: string) => normaliseText(s || "");

/** Does this label name the date a thing RENEWS, rather than the day it began? */
function isRenewalLabel(label: string): boolean {
  return /\b(renew|renewal|next|due|expir|ends?)\b/i.test(label);
}

/**
 * Fold the row's (possibly edited) value into the account it belongs to.
 *
 * The popup shows one headline detail per row — a price, a renewal date, a
 * site. When the owner corrects it there, the correction has to land in the
 * matching account field, or the only thing their edit changes is the row they
 * typed into.
 */
export function foldIntoAccount(spec: AccountSpec, fact: CapturedFact): AccountSpec {
  const value = fact.value.trim();
  if (!value) return spec;

  switch (fact.kind) {
    case "money":
      return { ...spec, value };
    case "url":
      return { ...spec, url: value };
    case "date":
      return isRenewalLabel(fact.label) ? { ...spec, renewalDate: value } : { ...spec, openedDate: value };
    default: {
      // Anything else is kept as a readable line on the account rather than
      // dropped — losing a detail the owner just confirmed is worse than a
      // slightly untidy note.
      const line = `${fact.label}: ${value}`;
      return { ...spec, notes: [spec.notes, line].filter(Boolean).join("\n") };
    }
  }
}

// ---------------------------------------------------------------------------
// The Profile tree
// ---------------------------------------------------------------------------

/**
 * Profile-surface facts become drafts, one per destination node.
 *
 * Grouped by path+pack so three facts about one folder are one draft; a draft
 * per field would walk and re-create the same path three times.
 */
export function planDrafts(facts: CapturedFact[], source: Source = "ai"): Draft[] {
  const byNode = new Map<string, Draft>();

  for (const fact of facts) {
    if (fact.target.surface !== "profile") continue;
    const { path, pack } = fact.target;
    const id = `${path.map(key).join("/")}::${pack}`;

    const draft = byNode.get(id) ?? { path, pack, fields: [], notes: "" };
    // An ended fact is recorded as its own dated field. The original value
    // stays exactly where it was: the owner still needs to know what they had.
    const label = fact.op === "end" ? `${fact.label} ended` : fact.label;
    draft.fields.push({ label, kind: fact.kind, value: fact.value, source });
    byNode.set(id, draft);
  }

  return [...byNode.values()];
}

// ---------------------------------------------------------------------------
// Folders and Profiles
// ---------------------------------------------------------------------------

function planFolderNotes(facts: CapturedFact[]): AgentAction[] {
  return facts
    .filter((f) => f.target.surface === "folder")
    .map((f) => {
      const target = f.target as Extract<CaptureTarget, { surface: "folder" }>;
      return {
        type: "create_note" as const,
        title: f.op === "end" ? `${f.label} ended` : f.label,
        body: f.quote ? `${f.value}\n\n— ${f.quote}` : f.value,
        path: target.path,
        tags: [],
        reason: "Captured from a conversation",
      };
    });
}

function planForExistingPerson(
  profile: Profile,
  group: CapturedFact[],
  today: string,
): AgentAction[] {
  const actions: AgentAction[] = [];
  /** New accounts being built up across several facts, by account label. */
  const fresh = new Map<string, AccountSpec>();

  for (const fact of group) {
    const target = fact.target as PersonTarget;
    const spec = target.account;

    if (!spec) {
      actions.push({
        type: "update_profile_field",
        profileId: profile.id,
        label: fact.op === "end" ? `${fact.label} ended` : fact.label,
        value: fact.value,
      });
      continue;
    }

    // Match on label, then on provider — "SimpleFIN Bridge" and "SimpleFIN"
    // are one account, and the second mention must not create a twin.
    const existing =
      profile.accounts.find((a) => key(a.label) === key(spec.label)) ??
      (spec.provider ? profile.accounts.find((a) => key(a.provider ?? "") === key(spec.provider!)) : undefined);

    if (fact.op === "end") {
      if (existing) {
        actions.push({
          type: "close_profile_account",
          profileId: profile.id,
          accountId: existing.id,
          closedDate: fact.kind === "date" && fact.value ? fact.value : today,
        });
      } else {
        // Nothing on file to close, so record that it ended rather than
        // inventing an account purely to shut it.
        actions.push({
          type: "update_profile_field",
          profileId: profile.id,
          label: `${spec.label} ended`,
          value: fact.kind === "date" && fact.value ? fact.value : today,
        });
      }
      continue;
    }

    if (existing) {
      const patch = foldIntoAccount({ ...spec }, fact);
      actions.push({
        type: "update_profile_account",
        profileId: profile.id,
        accountId: existing.id,
        patch: {
          provider: patch.provider,
          openedDate: patch.openedDate,
          renewalDate: patch.renewalDate,
          url: patch.url,
          value: patch.value,
          currency: patch.currency,
          notes: patch.notes,
        },
      });
      continue;
    }

    const id = key(spec.label);
    fresh.set(id, foldIntoAccount(fresh.get(id) ?? { ...spec }, fact));
  }

  for (const spec of fresh.values()) {
    actions.push({ type: "add_profile_account", profileId: profile.id, ...spec });
  }

  return actions;
}

function planForNewPerson(group: CapturedFact[]): AgentAction[] {
  const first = group[0].target as PersonTarget;
  const fields: { label: string; value: string }[] = [];
  const accounts = new Map<string, AccountSpec>();

  for (const fact of group) {
    const spec = (fact.target as PersonTarget).account;
    if (!spec) {
      fields.push({
        label: fact.op === "end" ? `${fact.label} ended` : fact.label,
        value: fact.value,
      });
      continue;
    }
    const id = key(spec.label);
    accounts.set(id, foldIntoAccount(accounts.get(id) ?? { ...spec }, fact));
  }

  return [
    {
      type: "create_profile",
      kind: first.kind as ProfileKind,
      displayName: first.displayName,
      fields,
      accounts: [...accounts.values()],
      tags: [],
    },
  ];
}

/**
 * Plan every write for the accepted facts outside the Profile tree.
 *
 * `today` is passed in rather than read, so a test can assert the date an
 * "I cancelled it" fact lands on.
 */
export function planActions(facts: CapturedFact[], profiles: Profile[], today: string): AgentAction[] {
  const people = new Map<string, CapturedFact[]>();

  for (const fact of facts) {
    if (fact.target.surface !== "person") continue;
    const id = key(fact.target.displayName);
    people.set(id, [...(people.get(id) ?? []), fact]);
  }

  const actions: AgentAction[] = [];
  for (const group of people.values()) {
    const name = (group[0].target as PersonTarget).displayName;
    const existing = profiles.find((p) => key(p.displayName) === key(name));
    actions.push(...(existing ? planForExistingPerson(existing, group, today) : planForNewPerson(group)));
  }

  actions.push(...planFolderNotes(facts));
  return actions;
}

/** One plain sentence per accepted fact, for the "saved" line after the popup. */
export function describeFact(fact: CapturedFact): string {
  const where =
    fact.target.surface === "person"
      ? fact.target.account
        ? `${fact.target.displayName} › ${fact.target.account.label}`
        : fact.target.displayName
      : fact.target.path.join(" › ");
  return fact.op === "end"
    ? `Closed ${where} — ended ${fact.value}`
    : `${where} · ${fact.label}: ${fact.value}`;
}
