import "server-only";

import type { FileRow, PileRow, TableName, Tables } from "../../types";
import type { Who } from "../access";
import { notFound } from "../http";
import { sampleMode, type Repo, type Where } from "../repo";

/** What these functions need of the caller. `db` is that person's own rows. */
export type Holder = Pick<Who, "id" | "db">;
export const nowIso = () => new Date().toISOString();
export const unique = <T,>(a: T[]): T[] => [...new Set(a)];

const PAGE = 1000, CHUNK = 150, AT_ONCE = 6;

/** Run jobs a few at a time, keeping their order. */
export async function pool<T, R>(items: T[], run: (item: T) => Promise<R>, atOnce = AT_ONCE): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(atOnce, items.length) }, async () => {
    for (let i = next++; i < items.length; i = next++) out[i] = await run(items[i]);
  }));
  return out;
}

/** Every matching row. Past the first page the rest are fetched side by side. */
export async function every<T extends TableName>(db: Repo, t: T, where: Where<Tables[T]> = {}): Promise<Tables[T][]> {
  // The sample file has no pages to save on.
  if (sampleMode()) return db.list(t, where);
  const first = await db.list(t, where, { limit: PAGE });
  if (first.length < PAGE) return first;
  const total = await db.count(t, where), offsets: number[] = [];
  for (let o = PAGE; o < total; o += PAGE) offsets.push(o);
  return first.concat(...(await pool(offsets, (offset) => db.list(t, where, { limit: PAGE, offset }))));
}

/** Rows whose `key` is one of `ids`, a few short requests side by side. */
export async function among<T extends TableName>(db: Repo, t: T, key: keyof Tables[T] & string, ids: string[], where: Where<Tables[T]> = {}): Promise<Tables[T][]> {
  const parts: string[][] = [];
  for (let i = 0; i < ids.length; i += CHUNK) parts.push(ids.slice(i, i + CHUNK));
  return ([] as Tables[T][]).concat(...(await pool(parts, (part) => db.list(t, { ...where, [key]: { in: part } } as Where<Tables[T]>))));
}

/** Files by id, in no order. A big ask reads the whole shoebox once instead of a hundred small bites. */
export async function filesByIds(db: Repo, ids: string[]): Promise<FileRow[]> {
  if (ids.length <= 1500) return among(db, "media_files", "id", ids);
  const want = new Set(ids);
  return (await every(db, "media_files")).filter((f) => want.has(f.id));
}

export async function ownFile(who: Holder, id: string): Promise<FileRow> {
  const f = await who.db.get("media_files", { id });
  if (!f) throw notFound("that photo");
  return f;
}

/** The two ways a file is dated newest first: when it was taken, else when it came in. */
export function newest(a: FileRow, b: FileRow): number {
  const x = a.taken_at ?? a.created_at, y = b.taken_at ?? b.created_at;
  return x === y ? (a.id < b.id ? -1 : 1) : x > y ? -1 : 1;
}

/** How a word is stored: lower case, single spaces. */
export const wordOf = (label: string) => label.toLowerCase().replace(/\s+/g, " ").trim();

const UNNAMED = /^(?:(?:(?:old|older|young|little)\s+)?(?:woman|man|lady|guy|kid|child|boy|girl|baby|teen|person|people|face|group|someone|somebody|stranger)\s*#?\d+|unknown.*|someone|somebody|not sure)$/i;
/** "Woman 1" is a place holder, "Brandy" is a name. Only faces need one. */
export const isNamed = (p: Pick<PileRow, "kind" | "label" | "identity_id">) => p.kind !== "person" || Boolean(p.identity_id) || !UNNAMED.test(p.label.trim());

export const NOT_SURE = "Not sure";
export const isNotSure = (p: Pick<PileRow, "kind" | "label">) => p.kind === "other" && p.label === NOT_SURE;
