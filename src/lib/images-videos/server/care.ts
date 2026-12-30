import "server-only";

// Looking after what is kept: doubles and blurry photos, the 30-day bin, and
// which photos may leave the phone. The rules are pure functions; the phone rule
// answers exactly like the SQL view media_safe_to_delete, and both are tested
// against tools/images-videos-db/safe-cases.json.

import type { CleanupView, FileRow, LocationRow, PhoneView } from "../types";
import type { Who } from "./access";
import { bad, Fail } from "./http";
import type { Repo } from "./repo";
import { fileViews } from "./views";

const DAY = 86_400_000;
export const BIN_DAYS = 30, CHECKED_WITHIN_DAYS = 7;
/**
 * Variance of the Laplacian from sort/pixels.ts, below which we ASK about a photo.
 * Nothing is ticked for the owner, so asking once too often costs a glance.
 */
export const BLURRY_BELOW = 230;
export const PHONE_SHORTCUT = "Shoebox Clean Up";

// ----- rules ----------------------------------------------------------------------

type Loc = Pick<LocationRow, "media_id" | "role" | "state" | "last_checked_at" | "bytes">;
export type HomeOf = Map<string, Loc>;
export const homes = (locations: Loc[]): HomeOf => new Map(locations.filter((l) => l.role === "original" && l.state !== "superseded").map((l) => [l.media_id, l]));

function safeInDrive(f: Pick<FileRow, "id" | "bytes">, home: Loc | undefined, now: number): boolean {
  return home?.state === "verified" && Number(home.bytes) === Number(f.bytes) && !!home.last_checked_at && Date.parse(home.last_checked_at) >= now - CHECKED_WITHIN_DAYS * DAY;
}
/** May this photo be deleted from the phone? Same answer as the view media_safe_to_delete. */
export function safeToDelete(f: Pick<FileRow, "id" | "bytes" | "device_ref" | "phone_state" | "trashed_at">, home: Loc | undefined, now = Date.now()): boolean {
  return !!f.device_ref && ["on_phone", "safe", "asked"].includes(f.phone_state) && !f.trashed_at && safeInDrive(f, home, now);
}

export interface CleanupPlan { doubles: { keep: FileRow; extras: FileRow[]; canRemove: boolean }[]; blurry: FileRow[]; bin: FileRow[] }
export function planCleanup(files: FileRow[], home: HomeOf, now = Date.now()): CleanupPlan {
  const byId = new Map(files.map((f) => [f.id, f]));
  /** Follows "double of a double" to the picture that is really kept. */
  const keeperOf = (f: FileRow): FileRow | null => {
    const seen = new Set([f.id]);
    let at = f;
    while (at.duplicate_of && at.extra_decision !== "keep") {
      const next = byId.get(at.duplicate_of);
      if (!next || seen.has(next.id)) return null;
      seen.add(next.id);
      at = next;
    }
    return at.id === f.id || at.trashed_at ? null : at;
  };
  const groups = new Map<string, { keep: FileRow; extras: FileRow[]; canRemove: boolean }>(), leaned = new Set<string>();
  for (const f of files) {
    if (!f.duplicate_of || f.extra_decision === "keep") continue;
    const keep = keeperOf(f);
    if (!keep) continue;
    leaned.add(keep.id);
    if (f.trashed_at) continue;
    const g = groups.get(keep.id) ?? { keep, extras: [], canRemove: home.get(keep.id)?.state === "verified" };
    g.extras.push(f);
    groups.set(keep.id, g);
  }
  const extra = new Set([...groups.values()].flatMap((g) => g.extras.map((e) => e.id)));
  return {
    doubles: [...groups.values()],
    // Never offer the one good copy of something whose doubles are leaving.
    blurry: files.filter((f) => f.kind === "photo" && !f.trashed_at && !f.extra_decision && f.sharpness !== null && f.sharpness < BLURRY_BELOW && !extra.has(f.id) && !leaned.has(f.id)),
    bin: files.filter((f) => f.trashed_at && Date.parse(f.trashed_at) >= now - BIN_DAYS * DAY).sort((a, b) => b.trashed_at!.localeCompare(a.trashed_at!)),
  };
}

// ----- clean up -------------------------------------------------------------------

const CURRENT = { role: "original", state: { neq: "superseded" } } as const;
/**
 * Only the rows a decision needs, because every page asks for these counts: the
 * doubles and whatever they are doubles of, the blurry ones, and the bin. A
 * client's footage (room_id) is never offered for clean-up.
 */
async function loadCleanup(db: Repo): Promise<CleanupPlan> {
  const [doubles, blurry, binned] = await Promise.all([
    db.list("media_files", { room_id: null, duplicate_of: { not: null } }),
    db.list("media_files", { room_id: null, kind: "photo", trashed_at: null, extra_decision: null, sharpness: { lt: BLURRY_BELOW } }),
    db.list("media_files", { room_id: null, trashed_at: { not: null } }),
  ]);
  const files = new Map([...doubles, ...blurry, ...binned].map((f) => [f.id, f]));
  for (let hop = 0; hop < 20; hop++) {
    const missing = [...new Set([...files.values()].flatMap((f) => (f.duplicate_of && !files.has(f.duplicate_of) ? [f.duplicate_of] : [])))];
    const found = missing.length ? await db.list("media_files", { id: { in: missing }, room_id: null }) : [];
    if (!found.length) break;
    for (const f of found) files.set(f.id, f);
  }
  const keepers = [...new Set(doubles.map((f) => f.duplicate_of!))];
  const home = homes(keepers.length ? await db.list("media_locations", { media_id: { in: [...files.keys()] }, ...CURRENT }) : []);
  return planCleanup([...files.values()].sort((a, b) => b.created_at.localeCompare(a.created_at) || a.id.localeCompare(b.id)), home);
}
async function loadPhone(db: Repo, now = Date.now()) {
  const [files, locations] = await Promise.all([
    db.list("media_files", { room_id: null, trashed_at: null, phone_state: { neq: "gone" }, source: { in: ["phone", "upload", "legacy"] } }, { order: "taken_at", desc: true }),
    db.list("media_locations", { role: "original", state: "verified", last_checked_at: { gte: new Date(now - CHECKED_WITHIN_DAYS * DAY).toISOString() } }),
  ]);
  return { files, home: homes(locations) };
}

export async function cleanupView(who: Pick<Who, "id" | "db">): Promise<CleanupView> {
  const plan = await loadCleanup(who.db);
  const rows = [...plan.doubles.flatMap((d) => [d.keep, ...d.extras]), ...plan.blurry, ...plan.bin];
  const views = new Map((await fileViews(who, rows)).map((v) => [v.id, v])), see = (f: FileRow) => views.get(f.id)!;
  return {
    doubles: plan.doubles.map((d) => ({ keep: see(d.keep), extras: d.extras.map(see), canRemove: d.canRemove })),
    blurry: plan.blurry.map(see), bin: plan.bin.map(see),
    removableBytes: plan.doubles.filter((d) => d.canRemove).flatMap((d) => d.extras).reduce((n, f) => n + Number(f.bytes), 0),
  };
}

export async function cleanupAct(who: Pick<Who, "id" | "db">, act: { remove: string[]; keep: string[]; restore: string[] }): Promise<CleanupView> {
  const plan = await loadCleanup(who.db);
  const all = [...act.remove, ...act.keep, ...act.restore];
  if (new Set(all).size !== all.length) throw bad("The same photo came through twice. Pick one thing to do with it.");
  const offered = new Map<string, boolean>([...plan.blurry.map((f) => [f.id, true] as const), ...plan.doubles.flatMap((d) => d.extras.map((e) => [e.id, d.canRemove] as const))]);
  // Everything is checked before anything moves.
  if (act.remove.some((x) => offered.get(x) === false)) {
    throw new Fail(409, "keeper_not_safe", "The copy we're keeping isn't checked in your Drive yet, so the double stays for now.", { label: "See storage", href: "/apps/images-videos/storage" });
  }
  if ([...act.remove, ...act.keep].some((x) => !offered.has(x))) throw stale();
  const binned = new Set(plan.bin.map((f) => f.id));
  if (act.restore.some((x) => !binned.has(x))) throw stale();

  if (act.remove.length) await who.db.update("media_files", { id: { in: act.remove }, trashed_at: null }, { trashed_at: new Date().toISOString(), extra_decision: "remove" });
  if (act.keep.length) await who.db.update("media_files", { id: { in: act.keep } }, { extra_decision: "keep" });
  if (act.restore.length) await who.db.update("media_files", { id: { in: act.restore } }, { trashed_at: null, extra_decision: null });
  await recount(who.db, [...act.remove, ...act.restore]);
  return cleanupView(who);
}
const stale = () => new Fail(409, "stale", "That pile changed since you looked. Here's how it stands now.", { label: "Look again", action: "retry" });

/** Piles say how many photos are really in them, so a binned one stops counting. */
async function recount(db: Repo, changed: string[]): Promise<void> {
  if (!changed.length) return;
  const piles = [...new Set((await db.list("media_pile_items", { media_id: { in: changed }, removed_at: null })).map((i) => i.pile_id))];
  for (const pile of piles) {
    const items = (await db.list("media_pile_items", { pile_id: pile, removed_at: null })).map((i) => i.media_id);
    await db.update("media_piles", { id: pile }, { count: await db.count("media_files", { id: { in: items }, trashed_at: null }) });
  }
}

// ----- the phone ------------------------------------------------------------------

/**
 * Opens the clean-up Shortcut with only the photos just agreed to. Null until
 * something was agreed, so an unticked photo can never travel along.
 */
export function shortcutUrl(refs: string[]): string | null {
  return refs.length ? `shortcuts://run-shortcut?name=${encodeURIComponent(PHONE_SHORTCUT)}&input=text&text=${encodeURIComponent(refs.join("\n"))}` : null;
}

export async function phoneView(who: Pick<Who, "id" | "db">): Promise<PhoneView> {
  const now = Date.now(), { files, home } = await loadPhone(who.db, now);
  const safe = files.filter((f) => safeToDelete(f, home.get(f.id), now));
  return {
    safe: await fileViews(who, safe), bytes: safe.reduce((n, f) => n + Number(f.bytes), 0),
    waiting: files.filter((f) => f.device_ref && !f.trashed_at && ["on_phone", "safe", "asked"].includes(f.phone_state)).length - safe.length,
    byHand: files.filter((f) => !f.device_ref && !f.trashed_at && f.phone_state !== "gone" && ["phone", "upload"].includes(f.source) && safeInDrive(f, home.get(f.id), now)).length,
    shortcutUrl: shortcutUrl(safe.filter((f) => f.phone_state === "asked").map((f) => f.device_ref!)),
  };
}

export async function phoneAct(who: Pick<Who, "id" | "db">, act: { asked?: string[]; gone?: string[] }): Promise<PhoneView> {
  const { files, home } = await loadPhone(who.db);
  if (act.asked) {
    const ok = new Set(files.filter((f) => safeToDelete(f, home.get(f.id))).map((f) => f.id));
    if (act.asked.some((x) => !ok.has(x))) throw new Fail(409, "not_safe", "Some of those aren't checked in your Drive any more, so nothing was sent to your phone.", { label: "See the new list", action: "retry" });
    // This list replaces the last one: a photo unticked today must not ride along from yesterday.
    await who.db.update("media_files", { phone_state: "asked" }, { phone_state: "on_phone" });
    if (act.asked.length) await who.db.update("media_files", { id: { in: act.asked } }, { phone_state: "asked" });
  }
  if (act.gone) {
    // Counted from the table, not the list above: a photo can be binned here first and leave the phone after.
    if (act.gone.length && (await who.db.count("media_files", { id: { in: act.gone }, device_ref: { not: null } })) !== act.gone.length) throw stale();
    if (act.gone.length) await who.db.update("media_files", { id: { in: act.gone } }, { phone_state: "gone" });
  }
  return phoneView(who);
}

export async function careCounts(db: Repo): Promise<{ extras: number; safeOnPhone: number; files: number }> {
  const now = Date.now(), [count, plan, { files, home }] = await Promise.all([db.count("media_files", { room_id: null, trashed_at: null }), loadCleanup(db), loadPhone(db, now)]);
  return {
    files: count,
    extras: plan.blurry.length + plan.doubles.reduce((n, d) => n + d.extras.length, 0),
    safeOnPhone: files.filter((f) => safeToDelete(f, home.get(f.id), now)).length,
  };
}
