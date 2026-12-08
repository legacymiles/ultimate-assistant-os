// ---------------------------------------------------------------------------
// Websites — the owner's profile as a source.
//
// The profile has no `url` column. The addresses in it are written into prose
// the owner curated by hand: the tool behind a connection, a link in an intake
// answer, a decision that cites one. That hand-curation is why a URL here
// counts as SAVED rather than merely mentioned — unlike a link that happens to
// appear in the middle of a note.
//
// Pure, so it is unit tested without a browser or a store.
// ---------------------------------------------------------------------------

import type { DashboardStore, Profile } from "@/lib/new-dashboard/types";
import { isSensitiveField } from "@/lib/recall/profiles";
import type { Profile as RecallProfile } from "@/lib/recall/types";
import type { ProfileSourceItem } from "./collect";

/** Every URL-bearing field of the active profile, named by where it sits. */
export function profileSources(store: DashboardStore | null | undefined): ProfileSourceItem[] {
  const profile = activeProfile(store);
  if (!profile) return [];
  const at = profile.updatedAt || profile.createdAt;
  const out: ProfileSourceItem[] = [];

  for (const c of profile.connections ?? []) {
    out.push({
      id: `profile:connection:${c.domain}:${c.tool}`,
      section: "Profile · Connections",
      title: c.tool || c.domain,
      text: `${c.domain} — ${c.tool} (${c.mechanism})`,
      at: c.lastChecked || at,
    });
  }
  for (const c of profile.capabilities ?? []) {
    out.push({
      id: `profile:capability:${c.id}`,
      section: "Profile · Capabilities",
      title: c.name,
      text: `${c.trigger} ${c.output}`,
      at,
    });
  }
  for (const d of profile.decisions ?? []) {
    out.push({
      id: `profile:decision:${d.id}`,
      section: "Profile · Decisions",
      title: d.title,
      text: `${d.decision} ${d.why}`,
      at: d.date || at,
    });
  }

  // The seven intake answers. q2 and q3 are tuples of raw voice samples, so
  // they are flattened rather than stringified — `String(["a","b"])` would
  // glue two answers together with a comma and break a URL at the join.
  const intake = profile.intake;
  if (intake) {
    const answers: [string, string][] = [
      ["q1", intake.q1],
      ["q4", intake.q4],
      ["q5", intake.q5],
      ["q6", intake.q6],
      ["q7", intake.q7],
      ...intake.q2.map((v, i) => [`q2.${i + 1}`, v] as [string, string]),
      ...intake.q3.map((v, i) => [`q3.${i + 1}`, v] as [string, string]),
    ];
    for (const [id, text] of answers) {
      if (!text?.trim()) continue;
      out.push({
        id: `profile:intake:${id}`,
        section: "Profile · About you",
        title: profile.name ? `${profile.name}'s profile` : "Your profile",
        text,
        at,
      });
    }
  }

  return out;
}

function activeProfile(store: DashboardStore | null | undefined): Profile | null {
  if (!store?.profiles?.length) return null;
  return store.profiles.find((p) => p.id === store.activeId) ?? store.profiles[0];
}

/**
 * The OTHER profiles — the ones behind Jarvis > Profiles.
 *
 * There are two profile stores and they are not the same thing: the Four-Cs
 * intake above, and Recall's per-person and per-business records, which is what
 * the rail tab labelled "Profiles" actually shows. Reading only the first is
 * how the library came up short of what the owner could see — "my profiles"
 * means the tab they open, so both are read.
 *
 * An account's `url` is the clearest case of a saved address anywhere in
 * Jarvis: a field whose whole job is to hold one. A sensitive field is skipped
 * outright rather than scanned, and a password is never read at all — the only
 * parts of an account taken here are its label, provider, address and notes.
 */
export function recallProfileSources(profiles: RecallProfile[] | null | undefined): ProfileSourceItem[] {
  const out: ProfileSourceItem[] = [];
  for (const profile of profiles ?? []) {
    const who = profile.displayName || (profile.kind === "business" ? "A business" : "Someone");
    const section = `Profiles · ${who}`;
    const at = profile.updatedAt || profile.createdAt;

    for (const field of profile.fields ?? []) {
      if (isSensitiveField(field) || !field.value.trim()) continue;
      out.push({
        id: `recall-profile:${profile.id}:field:${field.id}`,
        section,
        title: field.label,
        text: field.value,
        at,
      });
    }

    for (const account of profile.accounts ?? []) {
      const text = [account.url, account.provider, account.notes].filter(Boolean).join(" ");
      if (!text.trim()) continue;
      out.push({
        id: `recall-profile:${profile.id}:account:${account.id}`,
        section,
        title: account.label || account.provider || "Account",
        text,
        at: account.renewalDate || at,
      });
    }

    const prose = [profile.headline, profile.notes].filter(Boolean).join("\n");
    if (prose.trim()) {
      out.push({
        id: `recall-profile:${profile.id}:notes`,
        section,
        title: who,
        text: prose,
        at,
      });
    }
  }
  return out;
}
