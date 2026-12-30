// ---------------------------------------------------------------------------
// Bringing the old Photos tab over. Copy, never move: nothing here deletes or
// edits a Recall item, its folder, or a file kept in the browser.
//
// Only pictures and videos inside the Photos folder come across. A photographed
// lease filed under "House" is paperwork, not a family photo; it stays where it
// is and is counted, so the numbers always add up in front of the person.
// ---------------------------------------------------------------------------

import type { Folder, Item, RecallData } from "@/lib/recall/types";
import type { MediaKind } from "../types";

export interface LegacyItem {
  legacyId: string;
  name: string;
  mime: string;
  bytes: number;
  kind: MediaKind;
  /** When it was filed. The owner approved it then, so it counts as approved. */
  filedAt: string;
  album: { legacyId: string; name: string; identityId: string | null } | null;
  /** The small preview already inside the item. */
  thumb: string | null;
  driveFileId: string | null;
  phash: string | null;
  /** identityId set = a person. The server works out what the others are. */
  words: { label: string; identityId: string | null }[];
  note: string | null;
  /** IndexedDB key on the device that has the original. Stays in the browser. */
  localKey: string | null;
}
export interface LegacyPlan { items: LegacyItem[]; elsewhere: number }

function kindOf(i: Item): MediaKind | null {
  const a = i.attachment;
  if (!a) return null;
  if (a.type?.startsWith("video/") || a.category === "video") return "video";
  if (a.type?.startsWith("image/") || a.category === "image") return "photo";
  return null;
}

/** Folder ids at or below the Photos root. A loop in old data ends the walk. */
export function photoFolders(folders: Folder[]): Set<string> {
  const roots = folders.filter((f) => f.role === "photos" || (f.parentId === null && f.name === "Photos"));
  const inside = new Set(roots.map((f) => f.id)), queue = [...inside];
  while (queue.length) {
    const parent = queue.pop()!;
    for (const f of folders) if (f.parentId === parent && !inside.has(f.id)) { inside.add(f.id); queue.push(f.id); }
  }
  return inside;
}

export function planLegacy(data: Pick<RecallData, "items" | "folders">, names: Record<string, string> = {}): LegacyPlan {
  const inside = photoFolders(data.folders), byId = new Map(data.folders.map((f) => [f.id, f]));
  const items: LegacyItem[] = [];
  let elsewhere = 0;
  for (const i of data.items) {
    const kind = kindOf(i);
    if (!kind) continue;
    if (!i.folderId || !inside.has(i.folderId)) { elsewhere++; continue; }
    const a = i.attachment!, f = byId.get(i.folderId)!;
    const root = f.role === "photos" || f.parentId === null;
    const people = (i.identityIds ?? []).filter((id) => names[id]).map((id) => ({ label: names[id], identityId: id }));
    const seen = new Set(people.map((p) => p.label.toLowerCase()));
    const tags = i.tags.map((t) => t.replace(/^#/, "").replace(/[-_]+/g, " ").trim()).filter((t) => t && t.length <= 60 && !seen.has(t.toLowerCase()) && seen.add(t.toLowerCase()))
      .slice(0, 30).map((label) => ({ label, identityId: null }));
    items.push({
      legacyId: i.id,
      name: a.name || i.title || "photo",
      mime: a.type?.includes("/") ? a.type : kind === "video" ? "video/mp4" : "image/jpeg",
      bytes: Math.max(0, a.size || 0),
      kind,
      filedAt: i.createdAt,
      album: root ? null : { legacyId: f.id, name: f.name, identityId: f.identityId ?? null },
      thumb: a.url?.startsWith("data:image/") ? a.url : null,
      driveFileId: a.driveFileId ?? i.driveBackupId ?? null,
      phash: i.fingerprint ?? null,
      words: [...people, ...tags],
      note: [i.title && i.title !== a.name ? i.title : "", "summary" in i && typeof i.summary === "string" ? i.summary : ""].filter(Boolean).join(". ").slice(0, 2000) || null,
      localKey: a.fileId ?? null,
    });
  }
  return { items, elsewhere };
}
