// ---------------------------------------------------------------------------
// EA Lab — reading the owner's MT4 / MT5 Expert Advisor groups.
//
// These groups are a firehose of claims. The job here is not to find the most
// exciting post; it is to separate the three things a message can actually
// contain:
//
//   a runnable file       — the only thing the bench can measure
//   a verifiable link     — a third party publishing the account (myfxbook,
//                           fxblue, an MQL5 signal); worth something
//   a picture and a claim — worth essentially nothing, and counted separately
//                           so it can never be mistaken for the other two
//
// Nothing here downloads, posts or joins anything. It reads messages that have
// already been fetched and turns them into candidates for the scout, which is
// where the judgement happens.
//
// Pure: no network, no clock of its own.
// ---------------------------------------------------------------------------

import type { Evidence } from "./scout";

export interface RawMessage {
  id: string;
  group: string;
  /** Stable per person, so "three people agree" can be counted honestly. */
  authorId: string;
  text: string;
  at: number;
  files?: { name: string; bytes?: number }[];
  /** URLs as the client found them. */
  links?: string[];
  /** How many images came with the message. */
  photos?: number;
}

/**
 * Hosts that publish an account rather than a picture of one. A link to one of
 * these is the difference between evidence and advertising.
 */
const VERIFIED_HOSTS = [
  "myfxbook.com",
  "fxblue.com",
  "mql5.com",
  "fxstat.com",
  "darwinex.com",
];

const EA_EXT = /\.(ex4|ex5|mq4|mq5)$/i;
const ARCHIVE_EXT = /\.(zip|rar|7z)$/i;

export function isEaFile(name: string): boolean {
  return EA_EXT.test(name.trim());
}

export function isArchive(name: string): boolean {
  return ARCHIVE_EXT.test(name.trim());
}

export function isVerifiedLink(url: string): boolean {
  try {
    const host = new URL(url.startsWith("http") ? url : `https://${url}`).hostname.toLowerCase();
    return VERIFIED_HOSTS.some((h) => host === h || host.endsWith(`.${h}`));
  } catch {
    return false;
  }
}

/**
 * The biggest percentage the message claims in words.
 *
 * Deliberately generous about what counts: "+412%", "412 %", "412 percent",
 * "4x" and "400% gain" all land. A claim the parser misses is a claim that
 * cannot be held against the post, and in this file a claim is a liability.
 */
export function claimedReturnPct(text: string): number | null {
  let best: number | null = null;
  const take = (n: number) => {
    if (Number.isFinite(n) && n > 0 && n < 1_000_000) best = best === null ? n : Math.max(best, n);
  };
  for (const m of text.matchAll(/([\d]{1,6}(?:[.,]\d+)?)\s*(?:%|percent\b)/gi)) {
    take(parseFloat(m[1].replace(",", ".")));
  }
  // "turned 1k into 10k" style multipliers: 4x means 300% gained.
  for (const m of text.matchAll(/\b(\d{1,4}(?:\.\d+)?)\s*x\b/gi)) {
    const mult = parseFloat(m[1]);
    if (mult > 1) take((mult - 1) * 100);
  }
  return best;
}

/**
 * The EA's name, from the attachment if there is one and from the text if not.
 * An attachment name is the only naming that is ever reliable, so it wins.
 */
export function eaNameOf(msg: RawMessage): string | null {
  const file = (msg.files ?? []).find((f) => isEaFile(f.name));
  if (file) return file.name.replace(EA_EXT, "").replace(/[_]+/g, " ").trim();
  const archive = (msg.files ?? []).find((f) => isArchive(f.name));
  if (archive) return archive.name.replace(ARCHIVE_EXT, "").replace(/[_]+/g, " ").trim();
  // A bare "EA name v3" in the text, only when it looks like a product name.
  const m = msg.text.match(/\b([A-Z][\w-]*(?:[ _][A-Z0-9][\w-]*){0,4}[ _]?v?\d+(?:\.\d+)?)\b/);
  return m ? m[1].replace(/[_]+/g, " ").trim() : null;
}

/** A name reduced to its identity, so "ScalperX_v9" and "Scalper X v9" merge. */
export function nameKey(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, "");
}

export interface ParsedMessage {
  message: RawMessage;
  name: string;
  key: string;
  hasFile: boolean;
  verifiedLinks: number;
  screenshots: number;
  claimedReturnPct: number | null;
}

export function parseMessage(msg: RawMessage): ParsedMessage | null {
  const name = eaNameOf(msg);
  if (!name) return null;
  const links = msg.links ?? [];
  return {
    message: msg,
    name,
    key: nameKey(name),
    hasFile: (msg.files ?? []).some((f) => isEaFile(f.name)),
    verifiedLinks: links.filter(isVerifiedLink).length,
    screenshots: msg.photos ?? 0,
    claimedReturnPct: claimedReturnPct(msg.text),
  };
}

export interface GroupCandidate {
  key: string;
  name: string;
  evidence: Evidence;
  /** The message that actually carried a file, when one did. */
  fileMessageId: string | null;
  messageIds: string[];
}

/**
 * Fold many messages about the same EA into one candidate.
 *
 * Posters are counted by distinct author, not by message, because one person
 * posting the same screenshot five times is one person's opinion, and a feed
 * that counted it as five would systematically promote whoever spams hardest.
 */
export function foldCandidates(messages: readonly RawMessage[]): GroupCandidate[] {
  const byKey = new Map<string, {
    name: string;
    authors: Set<string>;
    groups: Set<string>;
    verifiedLinks: number;
    screenshots: number;
    claims: number[];
    hasFile: boolean;
    fileMessageId: string | null;
    postedAt: number;
    ids: string[];
  }>();

  for (const msg of messages) {
    const p = parseMessage(msg);
    if (!p) continue;
    const got = byKey.get(p.key) ?? {
      name: p.name, authors: new Set<string>(), groups: new Set<string>(),
      verifiedLinks: 0, screenshots: 0, claims: [] as number[],
      hasFile: false, fileMessageId: null, postedAt: 0, ids: [] as string[],
    };
    got.authors.add(msg.authorId);
    got.groups.add(msg.group);
    got.verifiedLinks += p.verifiedLinks;
    got.screenshots += p.screenshots;
    if (p.claimedReturnPct !== null) got.claims.push(p.claimedReturnPct);
    if (p.hasFile && !got.hasFile) { got.hasFile = true; got.fileMessageId = msg.id; }
    got.postedAt = Math.max(got.postedAt, msg.at);
    got.ids.push(msg.id);
    // Prefer the name that came off a file, since text names drift.
    if (p.hasFile) got.name = p.name;
    byKey.set(p.key, got);
  }

  return [...byKey.entries()].map(([key, g]): GroupCandidate => ({
    key,
    name: g.name,
    fileMessageId: g.fileMessageId,
    messageIds: g.ids,
    evidence: {
      group: [...g.groups].join(", "),
      verifiedLinks: g.verifiedLinks,
      screenshots: g.screenshots,
      posters: g.authors.size,
      // The LOUDEST claim, not the average: it is the one being used to sell.
      claimedReturnPct: g.claims.length ? Math.max(...g.claims) : null,
      hasFile: g.hasFile,
      postedAt: g.postedAt,
    },
  })).sort((a, b) => b.evidence.postedAt - a.evidence.postedAt);
}
