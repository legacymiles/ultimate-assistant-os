import "server-only";

// The night round, wired to the real Drive chain, inbox and tables.

import { createHash } from "node:crypto";
import { claim, done, pending } from "@/lib/dashboard/inbox";
import { reportServer } from "@/lib/site-errors/store";
import type { FileRow } from "../types";
import { across, releaseDrive, repo, reserveDrive } from "../server/repo";
import { accessToken, currentLocation, disagreement, driveApi, folderFor, renew, restoreLocation, verifyLocation } from "../server/drive";
import { enqueueVideoJobs } from "../server/jobs";
import { unstore } from "../server/library/previews";
import { noticeMissed, runAccount, type CareDeps } from "./engine";

const TICK_MS = 20_000;

async function send(userId: string, file: FileRow, bytes: Uint8Array, origin: string) {
  try {
    return await transfer(userId, file, bytes, origin);
  } finally {
    await releaseDrive(userId, file.id);
  }
}

async function transfer(userId: string, file: FileRow, bytes: Uint8Array, origin: string) {
  const db = repo(userId, { as: "server" });
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  // The row's size may be the browser's converted copy; the phone's bytes are the original.
  if (file.bytes !== bytes.length || file.sha256 !== sha256) {
    await db.update("media_files", { id: file.id }, { bytes: bytes.length, sha256 });
    file = { ...file, bytes: bytes.length, sha256 };
  }
  const driveId = await reserveDrive(userId, file.id, bytes.length);
  if (!driveId) return "no_room" as const;
  const drive = (await db.get("media_drives", { id: driveId }))!;
  const folder = await folderFor(drive, file);
  const token = await accessToken(driveId);
  const url = await driveApi().startUpload(token, { name: file.name, mime: file.mime, bytes: bytes.length, parent: folder.id, appProperties: { ivMedia: file.id, ivRole: "original" } }, origin);
  const sent = await driveApi().putPiece(url, bytes, 0, bytes.length);
  if (sent.state !== "done") return "failed" as const;
  const found = await driveApi().get(token, sent.file.id);
  if (!found || disagreement(found, { bytes: bytes.length, sha256, md5: null })) return "failed" as const;
  const now = new Date().toISOString();
  const old = await currentLocation(userId, file.id);
  if (old) await db.update("media_locations", { id: old.id }, { state: "superseded" });
  await db.insert("media_locations", [{
    media_id: file.id, drive_id: driveId, role: "original", drive_file_id: found.id, folder_id: folder.id, folder_path: folder.path,
    bytes: found.size, sha256: found.sha256, md5: found.md5, state: "verified", verified_at: now, last_checked_at: now,
  }]);
  await db.update("media_drives", { id: driveId }, { used_bytes: (drive.used_bytes ?? 0) + found.size });
  await enqueueVideoJobs(file);
  return "verified" as const;
}

const waiting = async (userId: string, ref: string) => (await pending(userId)).find((e) => e.deviceId === ref);

export function careDeps(origin: string): CareDeps {
  return {
    repo: (userId) => repo(userId, { as: "server" }),
    now: () => Date.now(),
    drive: { renew, verify: verifyLocation, restore: restoreLocation, send: (u, f, b) => send(u, f, b, origin) },
    inbox: {
      has: async (userId, ref) => Boolean(await waiting(userId, ref)),
      async take(userId, ref) {
        const entry = await waiting(userId, ref);
        if (!entry) return null;
        const [photo] = await claim(userId, [entry.id], { keep: true });
        const data = photo?.dataUrl?.split(",")[1];
        return data ? { id: entry.id, bytes: new Uint8Array(Buffer.from(data, "base64")) } : null;
      },
      done: async (userId, id) => void (await done(userId, [id])),
    },
    deletePreview: unstore,
    report: (e, where) => reportServer(e, where),
  };
}

/** Every account with a Drive or a shoebox, as far as one tick allows. */
export async function tick(origin: string): Promise<{ done: boolean; checked: number; problems: number }> {
  const deps = careDeps(origin);
  const [accounts, drives] = await Promise.all([across("media_accounts", {}), across("media_drives", { state: { neq: "disconnected" } })]);
  const off = new Set(accounts.filter((a) => a.caretaker_on === false).map((a) => a.user_id));
  const ids = [...new Set([...accounts.map((a) => a.user_id), ...drives.map((d) => d.user_id)])].filter((u) => !off.has(u)).sort();
  const deadline = Date.now() + TICK_MS;
  const total = { done: true, checked: 0, problems: 0 };
  let broke: unknown = null;
  for (const userId of ids) {
    if (Date.now() >= deadline) { total.done = false; break; }
    try {
      await noticeMissed(deps, userId);
      const r = await runAccount(deps, userId, { deadline });
      total.done &&= r.done;
      total.checked += r.checked;
      total.problems += r.problems;
    } catch (e) {
      // The others still get their round; the tick then fails so the timer says so.
      await deps.report(e, "images-videos/caretaker/round");
      broke = e;
    }
  }
  if (broke) throw broke;
  return total;
}
