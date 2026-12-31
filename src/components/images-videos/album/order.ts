"use client";

// The album as this tab last saw it: so Back returns to the same place, and a
// photo opened from an album knows its neighbours without loading it all again.

import { api } from "@/lib/images-videos/client";
import type { AlbumDetail, FileView } from "@/lib/images-videos/types";

const seen = new Map<string, AlbumDetail>();

export const recallAlbum = (id: string) => seen.get(id) ?? null;
export const keepAlbum = (a: AlbumDetail) => { seen.set(a.id, a); };
export const forgetAlbum = (id: string) => { seen.delete(id); };
/** A photo that was binned or changed leaves every remembered album stale. */
export const forgetAlbums = () => seen.clear();

export const albumPage = (id: string, cursor?: string | null) => api.get<AlbumDetail>(`albums/${id}${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ""}`);

/** Add the next page to what is held, never the same photo twice. */
export async function more(a: AlbumDetail): Promise<AlbumDetail> {
  const next = await albumPage(a.id, a.nextCursor);
  const have = new Set(a.items.map((f) => f.id));
  const all = { ...next, items: [...a.items, ...next.items.filter((f) => !have.has(f.id))] };
  keepAlbum(all);
  return all;
}

export interface Neighbours { name: string; before: FileView | null; after: FileView | null; at: number; of: number }

export async function neighbours(albumId: string, fileId: string): Promise<Neighbours | null> {
  let a = seen.get(albumId);
  if (!a) { a = await albumPage(albumId); keepAlbum(a); }
  for (;;) {
    const i = a.items.findIndex((f) => f.id === fileId);
    if (i >= 0 && (i < a.items.length - 1 || !a.nextCursor)) return { name: a.name, before: a.items[i - 1] ?? null, after: a.items[i + 1] ?? null, at: i + 1, of: a.count };
    if (!a.nextCursor) return null; // no longer in this album
    a = await more(a);
  }
}
