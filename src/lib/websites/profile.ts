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
