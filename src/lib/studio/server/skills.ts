import "server-only";

import { readFile } from "node:fs/promises";
import path from "node:path";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import { liveVersion } from "../cardVersions";
import { readCardVersions } from "./cardVersions";

// ---------------------------------------------------------------------------
// Reads Studio skill files (src/lib/studio/skills/<id>.md) at request time.
// They travel with the deployment via outputFileTracingIncludes in
// next.config — nothing imports them, so tracing can't infer it.
//
// loadSkill / loadSkills read the repo file only. loadSkillFor / loadSkillsFor
// read what a run for this owner should actually use, in this order:
//
//   1. the owner's own edit in Skills Library (a fork, slug studio:<id>)
//   2. the card version the owner put in production (Reverse Engineer's
//      improvements land here — see ../cardVersions.ts)
//   3. the repo file
// ---------------------------------------------------------------------------

const cache = new Map<string, string | null>();

export async function loadSkill(id: string): Promise<string | null> {
  if (!/^[a-z0-9-]+$/.test(id)) return null;
  if (process.env.NODE_ENV === "production" && cache.has(id)) return cache.get(id)!;
  let text: string | null = null;
  try {
    text = await readFile(path.join(process.cwd(), "src", "lib", "studio", "skills", `${id}.md`), "utf8");
  } catch {
    // No skill file yet: the catalog's short brief stands in.
  }
  cache.set(id, text);
  return text;
}

export async function loadSkills(ids: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  for (const id of [...new Set(ids)]) {
    const text = await loadSkill(id);
    if (text) out.set(id, text);
  }
  return out;
}

export interface ResolvedSkill {
  text: string;
  from: "owner-edit" | "version" | "repo";
  /** The card version number when from = "version". */
  version?: number;
}

/** The owner's own edits of Studio cards in Skills Library, newest per card. Best effort. */
async function ownerEdits(ids: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  try {
    const sb = await getSupabaseServerClient();
    if (!sb || !ids.length) return out;
    const { data } = await sb
      .from("skills")
      .select("slug, body, updated_at")
      .in("slug", ids.map((id) => `studio:${id}`))
      .order("updated_at", { ascending: false });
    for (const row of (data ?? []) as Array<{ slug: string | null; body: string | null }>) {
      const id = row.slug?.slice("studio:".length);
      if (id && row.body?.trim() && !out.has(id)) out.set(id, row.body);
    }
  } catch {
    // No database or no session: the versions and the repo still answer.
  }
  return out;
}

export async function loadSkillsFor(uid: string, ids: string[]): Promise<Map<string, ResolvedSkill>> {
  const unique = [...new Set(ids)].filter((id) => /^[a-z0-9-]+$/.test(id));
  const out = new Map<string, ResolvedSkill>();
  if (!unique.length) return out;
  const [edits, versions] = await Promise.all([ownerEdits(unique), readCardVersions(uid).catch(() => null)]);
  for (const id of unique) {
    const edit = edits.get(id);
    if (edit) {
      out.set(id, { text: edit, from: "owner-edit" });
      continue;
    }
    const live = versions ? liveVersion(versions, id) : null;
    if (live) {
      out.set(id, { text: live.body, from: "version", version: live.version });
      continue;
    }
    const repo = await loadSkill(id);
    if (repo) out.set(id, { text: repo, from: "repo" });
  }
  return out;
}

export async function loadSkillFor(uid: string, id: string): Promise<ResolvedSkill | null> {
  return (await loadSkillsFor(uid, [id])).get(id) ?? null;
}

/** Just the text of each, for callers that only want what loadSkills gave them. */
export function textsOf(resolved: Map<string, ResolvedSkill>): Map<string, string> {
  return new Map([...resolved].map(([id, r]) => [id, r.text]));
}
