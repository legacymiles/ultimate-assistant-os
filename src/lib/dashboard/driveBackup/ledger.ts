// ---------------------------------------------------------------------------
// One file, one drive.
//
// The owner keeps several Google accounts as storage: one already full of
// photos and files, the next one filling, another waiting. The rule they set
// (2026-12-30): "the same 1 image should not be in 2 drives. If it is in the
// first drive then … do not store that file in the next backup."
//
// Before this, a backup only asked the account it was writing to what it
// already had. Point the backup at a second account and every photo went up
// again. The ledger is the answer to "is this anywhere ALREADY?", across every
// connected account, matched two ways:
//
//   by item  — the Dashboard id each backed-up file carries (dashboardKey), so
//              the same photo item never gets a second home;
//   by bytes — Drive's own md5Checksum, so the same picture saved twice under
//              two names (or two items) is still recognised as one file.
//
// Pure. Reads the accounts registry; never calls Google.
// ---------------------------------------------------------------------------

export interface LedgerFile {
  id: string;
  name: string;
  path: string;
  mime: string;
  size?: number;
  /** Drive's md5Checksum. Google Docs have none. */
  md5?: string;
  /** "item:<id>" etc, as the backup wrote it. */
  key?: string;
  /** dashboardVersion, so a change can be routed to the drive that holds it. */
  version?: string;
  modified?: string;
}

export interface LedgerAccount {
  email: string;
  inventory?: { files: LedgerFile[]; truncated: boolean };
}

export interface Holder extends LedgerFile {
  email: string;
}

export interface Ledger {
  byKey: Map<string, Holder[]>;
  byMd5: Map<string, Holder[]>;
  /** Accounts whose listing was cut short, so "not found" is not proof. */
  partial: string[];
  /** Accounts never read at all. */
  unread: string[];
}

const older = (a: Holder, b: Holder) =>
  (a.modified ?? "9999").localeCompare(b.modified ?? "9999") || a.email.localeCompare(b.email) || a.id.localeCompare(b.id);

export function buildLedger(accounts: readonly LedgerAccount[]): Ledger {
  const byKey = new Map<string, Holder[]>();
  const byMd5 = new Map<string, Holder[]>();
  const partial: string[] = [];
  const unread: string[] = [];
  for (const a of accounts) {
    const email = a.email.toLowerCase();
    if (!a.inventory) {
      unread.push(email);
      continue;
    }
    if (a.inventory.truncated) partial.push(email);
    for (const f of a.inventory.files) {
      const h: Holder = { ...f, email };
      if (f.key) byKey.set(f.key, [...(byKey.get(f.key) ?? []), h]);
      if (f.md5) byMd5.set(f.md5, [...(byMd5.get(f.md5) ?? []), h]);
    }
  }
  for (const m of [byKey, byMd5]) for (const list of m.values()) list.sort(older);
  return { byKey, byMd5, partial, unread };
}

/** The drive a file belongs to: the first one that got it. */
export function homeOf(ledger: Ledger, key: string): Holder | undefined {
  return ledger.byKey.get(key)?.[0];
}

/** Held by some account OTHER than `email`, by item id. */
export function elsewhere(ledger: Ledger, key: string, email: string | null): Holder | undefined {
  const me = email?.toLowerCase();
  const list = ledger.byKey.get(key) ?? [];
  if (me && list.some((h) => h.email === me)) return undefined;
  return list[0];
}

/** The same bytes already on any drive (including this one, under another item). */
export function sameBytes(ledger: Ledger, md5: string | undefined, notKey?: string): Holder | undefined {
  if (!md5) return undefined;
  return (ledger.byMd5.get(md5) ?? []).find((h) => !notKey || h.key !== notKey);
}

export type Placement =
  | { action: "upload" }
  | { action: "here" }
  | { action: "skip"; why: "same-item" | "same-bytes"; in: Holder };

/**
 * Where one file goes on the next backup into `target`.
 * `here` = the target already holds it (update in place as usual);
 * `skip` = another drive has it — leave a note, upload nothing.
 */
export function place(ledger: Ledger, file: { key: string; md5?: string }, target: string | null): Placement {
  const me = target?.toLowerCase() ?? null;
  const mine = (ledger.byKey.get(file.key) ?? []).some((h) => h.email === me);
  if (mine) return { action: "here" };
  const other = elsewhere(ledger, file.key, me);
  if (other) return { action: "skip", why: "same-item", in: other };
  const twin = sameBytes(ledger, file.md5, file.key);
  if (twin) return { action: "skip", why: "same-bytes", in: twin };
  return { action: "upload" };
}

export interface Duplicate {
  why: "same-item" | "same-bytes";
  /** First = the one to keep. */
  holders: Holder[];
  /** Bytes spent on the extra copies. */
  wasted: number;
}

/**
 * Files stored in MORE THAN ONE drive, biggest waste first. Copies inside one
 * account under one item cannot happen (the backup matches by id), so only
 * cross-account copies are listed — those are what the owner asked to stop.
 */
export function duplicates(ledger: Ledger): Duplicate[] {
  const out: Duplicate[] = [];
  const seen = new Set<string>();
  const add = (why: Duplicate["why"], list: Holder[]) => {
    const emails = new Set(list.map((h) => h.email));
    if (emails.size < 2) return;
    const id = list.map((h) => `${h.email}/${h.id}`).sort().join("|");
    if (seen.has(id)) return;
    seen.add(id);
    // One copy per extra account (several in the same account count once).
    const firstPerAccount = [...new Map(list.map((h) => [h.email, h])).values()];
    out.push({ why, holders: firstPerAccount, wasted: firstPerAccount.slice(1).reduce((n, h) => n + (h.size ?? 0), 0) });
  };
  for (const list of ledger.byKey.values()) add("same-item", list);
  for (const list of ledger.byMd5.values()) add("same-bytes", list);
  return out.sort((a, b) => b.wasted - a.wasted);
}

export interface LedgerTotals {
  files: number;
  duplicates: number;
  wasted: number;
}

export function totals(ledger: Ledger): LedgerTotals {
  const ids = new Set<string>();
  for (const m of [ledger.byKey, ledger.byMd5]) for (const list of m.values()) for (const h of list) ids.add(`${h.email}/${h.id}`);
  const d = duplicates(ledger);
  return { files: ids.size, duplicates: d.length, wasted: d.reduce((n, x) => n + x.wasted, 0) };
}
