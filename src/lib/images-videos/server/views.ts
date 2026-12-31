import "server-only";

// Rows in, views out. The one place a media_files row becomes something a page
// may see. Every lookup here is one query per table for the whole list.

import type { DriveRow, FileRow, FileView, LocationRow, PreviewRow, Receipt, UploadRow, WordRow } from "../types";
import { repo, type Repo } from "./repo";

/** Whose rows these are. For room footage pass the room OWNER, not the person looking. */
export interface Holder { id: string; db: Repo }

const DATE = new Intl.DateTimeFormat("en-US", { month: "short", year: "numeric", timeZone: "UTC" });

/** "Brandy, Dec 2026" */
export function captionOf(row: Pick<FileRow, "kind" | "name" | "place" | "taken_at">, words: Pick<WordRow, "label" | "kind">[]): string {
  const named = words.filter((w) => w.kind === "person").map((w) => w.label);
  const who = named.length > 2 ? `${named[0]}, ${named[1]} and ${named.length - 2} more` : named.join(" and ");
  const about = who || words.find((w) => w.kind === "holiday" || w.kind === "event")?.label || row.place || words[0]?.label || (row.kind === "video" ? row.name : "");
  const when = row.taken_at && !Number.isNaN(Date.parse(row.taken_at)) ? DATE.format(new Date(row.taken_at)) : "";
  return [about, when].filter(Boolean).join(", ") || row.name;
}

/** waiting = no yes yet · uploading = approved, not in Drive · in_drive = there, not compared yet · checked = compared and equal. */
export function safeOf(row: Pick<FileRow, "approved_at">, home: Pick<LocationRow, "state"> | undefined, upload: Pick<UploadRow, "state"> | undefined): FileView["safe"] {
  if (home?.state === "verified") return "checked";
  if (home?.state === "uploaded") return "in_drive";
  if (home) return "problem";
  if (!row.approved_at) return "waiting";
  return upload?.state === "failed" || upload?.state === "expired" ? "problem" : "uploading";
}

export async function fileViews(who: Holder, rows: FileRow[]): Promise<FileView[]> {
  if (!rows.length) return [];
  const list = [...new Set(rows.map((r) => r.id))], server = repo(who.id, { as: "server" });
  const [previews, homes, uploads, words] = await Promise.all([
    who.db.list("media_previews", { media_id: { in: list } }),
    who.db.list("media_locations", { media_id: { in: list }, role: "original", state: { neq: "superseded" } }),
    server.list("media_upload_sessions", { media_id: { in: list } }, { order: "created_at" }),
    who.db.list("media_words", { media_id: { in: list }, state: "kept" }, { order: "created_at" }),
  ]);
  const variants = group(previews), said = group(words);
  const home = new Map(homes.map((l) => [l.media_id, l]));
  // Oldest first, so the last one written per file is the newest try.
  const upload = new Map(uploads.map((u) => [u.media_id, u]));
  return rows.map((r) => {
    const best = pick(r, variants.get(r.id));
    return {
      id: r.id, kind: r.kind, name: r.name, bytes: Number(r.bytes), width: r.width, height: r.height, durationMs: r.duration_ms,
      takenAt: r.taken_at, place: r.place,
      preview: best ? `/api/images-videos/preview/${r.id}/${best}` : null,
      caption: captionOf(r, said.get(r.id) ?? []),
      safe: safeOf(r, home.get(r.id), upload.get(r.id)),
    };
  });
}

export async function fileView(who: Holder, row: FileRow): Promise<FileView> {
  return (await fileViews(who, [row]))[0];
}

function pick(row: FileRow, have: PreviewRow[] = []): PreviewRow["variant"] | null {
  const order = row.kind === "video" ? (["poster", "thumb"] as const) : (["thumb", "poster"] as const);
  return order.find((v) => have.some((p) => p.variant === v)) ?? null;
}

function group<T extends { media_id: string }>(rows: T[]): Map<string, T[]> {
  const out = new Map<string, T[]>();
  for (const r of rows) (out.get(r.media_id) ?? out.set(r.media_id, []).get(r.media_id)!).push(r);
  return out;
}

export function receiptFrom(home: LocationRow, drive: Pick<DriveRow, "label" | "email"> | null): Receipt {
  return {
    driveId: home.drive_id,
    driveName: drive?.label || drive?.email || "A Drive you disconnected",
    folderPath: home.folder_path,
    bytes: Number(home.bytes),
    state: home.state,
    checkedAt: home.last_checked_at ?? home.verified_at,
    openUrl: `https://drive.google.com/file/d/${encodeURIComponent(home.drive_file_id)}/view`,
    error: home.last_error,
  };
}

/** Where this file's original is right now, or null when it is not in a Drive yet. */
export async function receiptOf(who: Holder, mediaId: string): Promise<Receipt | null> {
  const home = await who.db.get("media_locations", { media_id: mediaId, role: "original", state: { neq: "superseded" } });
  if (!home) return null;
  return receiptFrom(home, await repo(who.id, { as: "server" }).get("media_drives", { id: home.drive_id }));
}
