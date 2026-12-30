"use client";

import { applyChanges } from "@/lib/profiles/changes";
import { ROOT_ID } from "@/lib/identity/registry";
import type { ProfilesData } from "@/lib/profiles/types";
import { loadLocal, reconcile, saveSynced } from "@/lib/sync/appState";
import { api, ApiFailure } from "@/lib/images-videos/client";
import type { AlbumView, PileView } from "@/lib/images-videos/types";

const PROFILES = "profiles:v1";

/** A person's name lives in Profiles. Albums and piles that carry the old one follow. */
export async function renamePerson(identityId: string, was: string, name: string, albums: AlbumView[]): Promise<void> {
  await reconcile(PROFILES);
  const data = loadLocal<ProfilesData | null>(PROFILES, null);
  if (!data?.nodes?.[ROOT_ID] || !data.nodes[identityId]) throw new ApiFailure("We can't find that person in your Profiles any more.", "not_found", 404, { label: "Look again", action: "retry" });
  saveSynced(PROFILES, applyChanges(data, [{ op: "rename_node", node: identityId, name }]).data);
  window.dispatchEvent(new Event("profiles:external-change"));
  for (const a of albums) if (a.identityId === identityId && a.name === was) await api.patch(`albums/${a.id}`, { name });
  for (const p of await api.get<PileView[]>("piles")) if (p.identityId === identityId) await api.patch(`piles/${p.id}`, { label: name });
}
