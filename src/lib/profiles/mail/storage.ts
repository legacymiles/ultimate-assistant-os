// ---------------------------------------------------------------------------
// The storage drives on the desk.
//
// The owner (2026-12-30): "something to show the emails that have been used
// for storage overflow … categorized and named … a date on last back up … my
// website is connected to google drive for storage back up … the same 1 image
// should not be in 2 drives."
//
// A row per address that is used for its Drive, in fill order. Two sources,
// one row, never two copies of the facts:
//
//   the drive card on the box   — the owner's name, category, state, what it
//                                 holds, and hand-typed numbers as a fallback;
//   the website's Drive backup  — Google's own storage numbers, the real last
//                                 backup date and the file list, when that
//                                 account is connected (Dashboard › Drive
//                                 backup). Live numbers win over typed ones.
//
// Pure. The accounts are passed in, so the page, the chat and the connector all
// read the same rows.
// ---------------------------------------------------------------------------

import { buildLedger, duplicates, type Duplicate, type LedgerAccount } from "@/lib/dashboard/driveBackup/ledger";
import { dedupeKey, TODAY } from "./mail";
import { DRIVE_CATEGORIES, DRIVE_STATES, type Mailbox, type MailIssue, type StorageDrive } from "./types";

const GB = 1024 ** 3;

/** What the website's Drive backup knows about one Google account (structural: DriveAccount fits). */
export interface DriveFacts extends LedgerAccount {
  quota?: { limit: number | null; usage: number };
  checkedAt?: string;
  lastSuccessAt?: string;
  lastRun?: { finishedAt: string };
  lastError?: string;
}

export interface StorageRow {
  box: Mailbox;
  drive: StorageDrive;
  /** The connected backup account for this address, if any. */
  account?: DriveFacts;
  usedBytes?: number;
  limitBytes?: number | null;
  /** 0–100, when both numbers are known. */
  pct?: number;
  /** Where the numbers came from. */
  numbers: "google" | "typed" | "none";
  lastBackup?: string;
  lastBackupFrom?: "backup" | "typed";
  /** New backups are written here right now. */
  isTarget: boolean;
  files?: number;
  /** Files in this drive that are ALSO in another one. */
  dupes: number;
}

export interface StorageDesk {
  rows: StorageRow[];
  duplicates: Duplicate[];
  wastedBytes: number;
  /** Connected backup accounts that are on no box yet. */
  strays: DriveFacts[];
  issues: { box?: Mailbox; issue: MailIssue }[];
}

/** Boxes that are storage drives, by their card or by their purpose. */
export function storageBoxes(boxes: Mailbox[]): Mailbox[] {
  return boxes.filter((b) => b.drive || b.purpose === "storage");
}

/** A card for a storage box that has none yet, so it still shows. */
export function driveOf(box: Mailbox): StorageDrive {
  return box.drive ?? { name: box.label, category: "mixed", state: "standby", holds: [] };
}

const STATE_RANK: Record<StorageDrive["state"], number> = { filling: 0, standby: 1, full: 2, archive: 3 };

export function storageDesk(
  boxes: Mailbox[],
  accounts: readonly DriveFacts[] = [],
  target: string | null = null,
  today = TODAY(),
): StorageDesk {
  const byKey = new Map(accounts.map((a) => [dedupeKey(a.email), a]));
  const ledger = buildLedger(accounts);
  const dups = duplicates(ledger);
  const dupesIn = new Map<string, number>();
  for (const d of dups) for (const h of d.holders) dupesIn.set(h.email, (dupesIn.get(h.email) ?? 0) + 1);
  const tgt = target ? dedupeKey(target) : null;

  const rows: StorageRow[] = storageBoxes(boxes).map((box) => {
    const drive = driveOf(box);
    const account = byKey.get(dedupeKey(box.address));
    const g = account?.quota;
    const usedBytes = g ? g.usage : drive.usedGb !== undefined ? drive.usedGb * GB : undefined;
    const limitBytes = g ? g.limit : drive.limitGb !== undefined ? drive.limitGb * GB : undefined;
    const pct = usedBytes !== undefined && limitBytes ? Math.min(100, Math.round((usedBytes / limitBytes) * 100)) : undefined;
    const fromBackup = account?.lastSuccessAt ?? account?.lastRun?.finishedAt;
    return {
      box,
      drive,
      account,
      usedBytes,
      limitBytes,
      pct,
      numbers: g ? "google" : drive.usedGb !== undefined || drive.limitGb !== undefined ? "typed" : "none",
      lastBackup: fromBackup ?? drive.lastBackupAt,
      lastBackupFrom: fromBackup ? "backup" : drive.lastBackupAt ? "typed" : undefined,
      isTarget: Boolean(tgt && dedupeKey(box.address) === tgt),
      files: account?.inventory?.files.length,
      dupes: account ? (dupesIn.get(account.email.toLowerCase()) ?? 0) : 0,
    };
  });
  rows.sort(
    (a, b) =>
      (a.drive.order ?? 99) - (b.drive.order ?? 99) ||
      STATE_RANK[a.drive.state] - STATE_RANK[b.drive.state] ||
      a.box.address.localeCompare(b.box.address),
  );

  const onDesk = new Set(rows.map((r) => dedupeKey(r.box.address)));
  const known = new Set(boxes.map((b) => dedupeKey(b.address)));
  const strays = accounts.filter((a) => !known.has(dedupeKey(a.email)) || !onDesk.has(dedupeKey(a.email)));

  const desk: StorageDesk = { rows, duplicates: dups, wastedBytes: dups.reduce((n, d) => n + d.wasted, 0), strays, issues: [] };
  desk.issues = storageIssues(desk, today);
  return desk;
}

function days(a: string, b: string): number {
  return Math.floor((Date.parse(b.slice(0, 10)) - Date.parse(a.slice(0, 10))) / 86_400_000);
}

/** S1–S7: what is wrong with the storage drives, worst first. */
export function storageIssues(d: Pick<StorageDesk, "rows" | "duplicates" | "wastedBytes" | "strays">, today = TODAY()): { box?: Mailbox; issue: MailIssue }[] {
  const out: { box?: Mailbox; issue: MailIssue }[] = [];
  const filling = d.rows.filter((r) => r.drive.state === "filling");
  for (const r of d.rows) {
    const label = r.drive.name || r.box.label;
    if ((r.drive.state === "full" || r.drive.state === "archive") && r.isTarget) {
      out.push({ box: r.box, issue: { code: "S1", level: "risk", text: `${label} is marked ${r.drive.state}, but the website still backs up into it.`, fix: "Point the backup at the next drive" } });
    }
    if (r.pct !== undefined && r.pct >= 95 && r.drive.state === "filling") {
      const next = d.rows.find((x) => x.drive.state === "standby");
      out.push({
        box: r.box,
        issue: next
          ? { code: "S2", level: "gap", text: `${label} is ${r.pct}% full. ${next.drive.name || next.box.label} is next in line.`, fix: `Switch to ${next.drive.name || next.box.label}` }
          : { code: "S2", level: "risk", text: `${label} is ${r.pct}% full and no drive is lined up next.`, fix: "Add the next storage email" },
      });
    }
    if (r.drive.state === "filling" || r.isTarget) {
      if (!r.lastBackup) out.push({ box: r.box, issue: { code: "S3", level: "gap", text: `${label} takes new backups but has never recorded one.`, fix: "Run a backup" } });
      else if (days(r.lastBackup, today) > 14) out.push({ box: r.box, issue: { code: "S3", level: "gap", text: `Last backup into ${label} was ${days(r.lastBackup, today)} days ago (${r.lastBackup.slice(0, 10)}).`, fix: "Run a backup" } });
    }
    if (!r.box.drive) out.push({ box: r.box, issue: { code: "S4", level: "mess", text: `${r.box.address} is a storage email with no drive name or category yet.`, fix: "Name this drive" } });
    if (r.dupes) out.push({ box: r.box, issue: { code: "S5", level: "mess", text: `${r.dupes} file${r.dupes === 1 ? " is" : "s are"} in ${label} AND another drive.`, fix: "See the copies" } });
  }
  if (filling.length > 1) {
    out.push({ issue: { code: "S6", level: "gap", text: `${filling.length} drives are marked filling (${filling.map((r) => r.drive.name).join(", ")}). Only one should take new backups.`, fix: "Pick the one" } });
  }
  for (const a of d.strays) {
    out.push({ issue: { code: "S7", level: "mess", text: `${a.email} is connected to the website's Drive backup but is not a storage email on the desk.`, fix: "Add it to the desk" } });
  }
  const rank = { risk: 0, gap: 1, mess: 2 } as const;
  return out.sort((a, b) => rank[a.issue.level] - rank[b.issue.level]);
}

export function gb(bytes: number | null | undefined): string {
  if (bytes === null) return "unlimited";
  if (bytes === undefined) return "?";
  const g = bytes / GB;
  return `${g >= 100 ? g.toFixed(0) : g >= 10 ? g.toFixed(1) : g.toFixed(2)} GB`;
}

const title = <T extends string>(list: { id: T; title: string }[], id: T) => list.find((x) => x.id === id)?.title ?? id;

/** One drive as one line, for a prompt or the connector. */
export function driveLine(r: StorageRow): string {
  const space = r.usedBytes !== undefined ? `${gb(r.usedBytes)} of ${gb(r.limitBytes)}${r.pct !== undefined ? ` (${r.pct}%)` : ""}${r.numbers === "typed" ? " typed by hand" : ""}` : "space unknown";
  return [
    `${r.drive.order ? `#${r.drive.order} ` : ""}"${r.drive.name}"`,
    title(DRIVE_CATEGORIES, r.drive.category),
    title(DRIVE_STATES, r.drive.state).toUpperCase(),
    space,
    r.lastBackup ? `last backup ${r.lastBackup.slice(0, 10)}${r.lastBackupFrom === "typed" ? " (typed)" : ""}` : "no backup recorded",
    r.isTarget ? "← the website backs up HERE" : "",
    r.files !== undefined ? `${r.files} backed-up files` : "",
    r.dupes ? `${r.dupes} also in another drive` : "",
  ]
    .filter(Boolean)
    .join(" · ");
}

/** The STORAGE part of the agent block. */
export function storageBlock(d: StorageDesk): string {
  if (!d.rows.length) return "";
  const lines = ["STORAGE DRIVES (addresses used for their Google Drive, in fill order)"];
  for (const r of d.rows) {
    lines.push(`  ~${r.box.id} ${r.box.address} — ${driveLine(r)}`);
    if (r.drive.holds.length) lines.push(`    holds: ${r.drive.holds.join("; ")}`);
  }
  lines.push(
    "ONE FILE, ONE DRIVE (the owner's rule): a photo, video or file already in one drive is never stored in another.",
    "- Before saving or backing anything up to a Drive, check where it already is. If it is in a drive, leave it there and say which one.",
    "- New files go ONLY to the drive marked FILLING. FULL and ARCHIVE drives get nothing new.",
  );
  if (d.duplicates.length) lines.push(`- ${d.duplicates.length} file(s) are already in two drives, ${gb(d.wastedBytes)} wasted. Offer to show them; never delete one without the owner saying so.`);
  return lines.join("\n");
}

export function storageMarkdown(d: StorageDesk): string {
  if (!d.rows.length) return "";
  const out = [
    "",
    "## Storage drives",
    "",
    "Addresses kept for their Google Drive. **One file, one drive:** anything already in a drive is never",
    "stored in another. New files go only to the drive marked **Filling**.",
    "",
    "| # | Drive | Address | Holds | State | Space | Last backup |",
    "| --- | --- | --- | --- | --- | --- | --- |",
  ];
  for (const r of d.rows) {
    out.push(
      `| ${r.drive.order ?? "—"} | ${r.drive.name} (${title(DRIVE_CATEGORIES, r.drive.category)}) | \`${r.box.address}\` | ${r.drive.holds.join("; ") || "—"} | ${title(DRIVE_STATES, r.drive.state)}${r.isTarget ? " · backup target" : ""} | ${r.usedBytes !== undefined ? `${gb(r.usedBytes)} of ${gb(r.limitBytes)}` : "—"} | ${r.lastBackup?.slice(0, 10) ?? "—"} |`,
    );
  }
  return out.join("\n");
}
