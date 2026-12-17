// ---------------------------------------------------------------------------
// Websites ← Client Review.
//
// The addresses set once per client: where the site is live, the preview the
// client is shown, and its code. A version's own siteUrl is build output (a new
// one per build) and stays out. So do the owner's hub apps opened in Client
// Review: they all live in the one hub repo, which is not a client's website.
// ---------------------------------------------------------------------------

import type { ClientProject, ReviewIndex } from "@/lib/client-review/types";
import type { ClientSiteSourceItem } from "./collect";

export function clientSiteSourcesFrom(
  row: ReviewIndex["projects"][number],
  project: ClientProject | null,
): ClientSiteSourceItem[] {
  if (!project || row.archived || row.appSlug) return [];
  const where = project.projectBrief?.where;
  // The repo may be set for Approve & build without any brief being written.
  const repo = where?.repo || project.repo;
  const out: ClientSiteSourceItem[] = [];
  const add = (url: string | undefined, which: string) => {
    if (!url) return;
    out.push({
      id: `${row.id}:${which.toLowerCase()}`,
      url,
      project: row.name,
      clientName: row.clientName || null,
      which,
      at: row.updatedAt,
    });
  };
  add(where?.liveUrl, "Live");
  add(where?.previewUrl, "Preview");
  // "owner/name" is how a repo is stored; the owner opens it on GitHub.
  add(repo ? `https://github.com/${repo}` : undefined, "Code");
  return out;
}
