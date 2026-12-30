// ---------------------------------------------------------------------------
// Reading the mail desk: dedupe, guess, group, grade, route.
//
// Pure functions over Mailbox[]. The page, the chat's offline reader, the agent
// export and the tests all read the desk through this file, so "which box does
// this belong in" has exactly one answer everywhere.
//
// The two that earn their keep:
//
//   guessMail  — paste fifteen addresses and they file themselves. A label and
//                the local part of an address say more than any form can ask.
//   routeFor   — "where does a supplier invoice go?" answered from the owner's
//                OWN rules, with the reason, so an agent never has to guess.
// ---------------------------------------------------------------------------

import { PURPOSES, PURPOSE_BY_ID, type Login, type MailIssue, type Mailbox, type PurposeDef, type PurposeId, type SpamLoad } from "./types";

export const TODAY = (): string => new Date().toISOString().slice(0, 10);

const WORD = /[a-z0-9]+/g;

/** Lower-cased, trimmed, no angle brackets or display name. */
export function cleanAddress(raw: string): string {
  const s = String(raw ?? "").trim();
  const angled = s.match(/<([^>]+)>/);
  return (angled ? angled[1] : s).trim().toLowerCase().replace(/^mailto:/, "");
}

export function isAddress(raw: string): boolean {
  const a = cleanAddress(raw);
  return /^[^\s@,]+@[^\s@,.]+\.[^\s@,]{2,}$/.test(a);
}

export function localPart(raw: string): string {
  return cleanAddress(raw).split("@")[0] ?? "";
}

export function domainOf(raw: string): string {
  return cleanAddress(raw).split("@")[1] ?? "";
}

const PROVIDERS: { host: RegExp; name: string }[] = [
  { host: /^(gmail|googlemail)\./, name: "Gmail" },
  { host: /^(outlook|hotmail|live|msn)\./, name: "Outlook" },
  { host: /^(yahoo|ymail|rocketmail)\./, name: "Yahoo" },
  { host: /^(proton|protonmail|pm)\.me?$|^protonmail\./, name: "Proton" },
  { host: /^(icloud|me|mac)\.com$/, name: "iCloud" },
  { host: /^(aol)\./, name: "AOL" },
  { host: /^(zoho)\./, name: "Zoho" },
  { host: /^(gmx|mail)\./, name: "GMX" },
  { host: /^(duck)\.com$/, name: "DuckDuckGo" },
  { host: /^(simplelogin|anonaddy|addy)\./, name: "SimpleLogin" },
];

/** "Gmail", "Outlook", or the domain itself for a custom one. */
export function providerOf(raw: string): string {
  const host = domainOf(raw);
  if (!host) return "";
  for (const p of PROVIDERS) if (p.host.test(host)) return p.name;
  return host;
}

/** True when the address is on the owner's own domain rather than a free host. */
export function isCustomDomain(raw: string): boolean {
  const host = domainOf(raw);
  return Boolean(host) && !PROVIDERS.some((p) => p.host.test(host));
}

/**
 * The key two addresses are the SAME by.
 *
 * Gmail ignores dots and everything after a `+`, so `food.channel+yt@gmail.com`
 * and `foodchannel@gmail.com` are one inbox wearing two coats. Filing them as
 * two boxes is how a desk ends up claiming eighteen addresses for fifteen
 * inboxes — and how "no duplicates" quietly fails.
 */
export function dedupeKey(raw: string): string {
  const a = cleanAddress(raw);
  const [local = "", host = ""] = a.split("@");
  const bare = local.split("+")[0];
  const dotless = /^(gmail|googlemail)\./.test(host) ? bare.replace(/\./g, "") : bare;
  return `${dotless}@${host}`;
}

/** The box with this address, however it was typed. */
export function findMail(boxes: Mailbox[], address: string): Mailbox | undefined {
  const key = dedupeKey(address);
  return boxes.find((b) => dedupeKey(b.address) === key);
}

export function mailById(boxes: Mailbox[], id: string): Mailbox | undefined {
  const bare = String(id ?? "").replace(/^[#@~]/, "");
  return boxes.find((b) => b.id === bare);
}

/** By id, by address, or by the owner's label — whichever the owner said. */
export function resolveMail(boxes: Mailbox[], ref: string): Mailbox | undefined {
  const raw = String(ref ?? "").trim();
  if (!raw) return undefined;
  const byId = mailById(boxes, raw);
  if (byId) return byId;
  if (raw.includes("@")) {
    const byAddress = findMail(boxes, raw);
    if (byAddress) return byAddress;
  }
  const want = raw.toLowerCase();
  return (
    boxes.find((b) => b.label.toLowerCase() === want) ??
    boxes.find((b) => b.label.toLowerCase().includes(want)) ??
    boxes.find((b) => localPart(b.address) === want)
  );
}

function words(text: string): string[] {
  return (String(text ?? "").toLowerCase().match(WORD) ?? []).filter((w) => w.length > 1);
}

/**
 * Words that carry no meaning in a routing rule.
 *
 * Without this, "Suppliers and quotes" needs the owner to have written "and" in
 * their question before it can match, which is how a rule they wrote themselves
 * ends up never firing.
 */
const NOISE = new Set([
  "and", "the", "a", "an", "or", "of", "for", "to", "from", "with", "my", "your", "our", "its",
  "any", "all", "at", "on", "in", "is", "are", "be", "that", "this", "it", "anything", "something",
  "do", "does", "i", "we", "you", "me", "use", "used", "send", "sending", "go", "goes", "put",
]);

/** supplier/suppliers, invoice/invoices, quote/quotes — one key for both. */
function stem(w: string): string {
  if (w.length > 4 && w.endsWith("ies")) return `${w.slice(0, -3)}y`;
  if (w.length > 4 && (w.endsWith("ses") || w.endsWith("xes") || w.endsWith("ches") || w.endsWith("shes"))) return w.slice(0, -2);
  if (w.length > 3 && w.endsWith("s") && !w.endsWith("ss")) return w.slice(0, -1);
  return w;
}

/** The words of a phrase that actually decide what it is about. */
function keyWords(text: string): string[] {
  return words(text)
    .filter((w) => !NOISE.has(w))
    .map(stem);
}

/**
 * What an address looks like it is for, from its own words.
 *
 * Scored rather than first-match: "foodchanneltrading@…" should not become a
 * channel because `food` came earlier in the alphabet than `trading`. A tie, or
 * nothing at all, is `unsorted` — which is honest, and is the state the desk
 * asks the owner to fix.
 */
export function guessPurpose(address: string, label = ""): PurposeId {
  const hay = new Set([...words(localPart(address)), ...words(label), ...(isCustomDomain(address) ? words(domainOf(address).split(".")[0] ?? "") : [])]);
  // A local part is usually glued together ("foodchannel"), so substrings count too.
  const glued = `${localPart(address)} ${label.toLowerCase()}`.replace(/[^a-z0-9]/g, "");
  let best: { id: PurposeId; score: number } = { id: "unsorted", score: 0 };
  let tied = false;
  for (const p of PURPOSES) {
    if (p.id === "unsorted") continue;
    // Count each matched word once, then throw away any that is only a piece of
    // another match in the SAME purpose. Without this, "banking" scores twice
    // (once for "bank", once for "banking") and an address that names two
    // purposes equally is confidently filed under whichever one has the longer
    // word list — a guess wearing the clothes of a decision.
    const matched: { word: string; points: number }[] = [];
    for (const w of p.words) {
      if (hay.has(w)) matched.push({ word: w, points: 3 });
      else if (w.length > 3 && glued.includes(w)) matched.push({ word: w, points: 2 });
    }
    const score = matched
      .filter((m) => !matched.some((o) => o.word !== m.word && o.word.includes(m.word)))
      .reduce((n, m) => n + m.points, 0);
    if (score > best.score) {
      best = { id: p.id, score };
      tied = false;
    } else if (score === best.score && score > 0 && p.id !== best.id) tied = true;
  }
  return best.score > 0 && !tied ? best.id : "unsorted";
}

/** A new box, filled in as far as the address itself allows. */
export function draftMail(address: string, label = "", at = TODAY()): Omit<Mailbox, "id"> {
  const purpose = guessPurpose(address, label);
  const def = PURPOSE_BY_ID[purpose];
  return {
    address: cleanAddress(address),
    label: label.trim() || localPart(address),
    purpose,
    role: "primary",
    takes: [...def.takes],
    avoid: [...def.avoid],
    logins: [],
    spam: { load: "some", unsubscribe: [], allow: [], filters: [] },
    status: "active",
    addedAt: at,
  };
}

/** Every address in a blob of pasted text, deduped, in the order they appear. */
export function addressesIn(text: string): string[] {
  const hits = String(text ?? "").match(/[^\s<>,;"']+@[^\s<>,;"']+\.[a-z]{2,}/gi) ?? [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const h of hits) {
    const a = cleanAddress(h.replace(/[.,;:)]+$/, ""));
    if (!isAddress(a)) continue;
    const k = dedupeKey(a);
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(a);
  }
  return out;
}

// --- the desk ---------------------------------------------------------------

export interface DeskGroup {
  purpose: PurposeDef;
  boxes: Mailbox[];
}

/**
 * The boxes grouped by purpose, in PURPOSES order, empty groups left out.
 * `unsorted` is pulled to the FRONT when it has anything in it: an address with
 * no job is the thing the owner opened this page to fix.
 */
export function desk(boxes: Mailbox[]): DeskGroup[] {
  const live = [...boxes].sort((a, b) => Number(a.status !== "active") - Number(b.status !== "active") || a.label.localeCompare(b.label));
  const groups: DeskGroup[] = [];
  for (const p of PURPOSES) {
    const mine = live.filter((b) => b.purpose === p.id);
    if (mine.length) groups.push({ purpose: p, boxes: mine });
  }
  const i = groups.findIndex((g) => g.purpose.id === "unsorted");
  if (i > 0) groups.unshift(...groups.splice(i, 1));
  return groups;
}

/** Who a box belongs to, in words, for a screen or a prompt. */
export function ownerLabel(box: Mailbox, nameOf?: (id: string) => string | undefined): string {
  if (box.ownerId) {
    const n = nameOf?.(box.ownerId);
    if (n) return n;
  }
  return box.ownerName?.trim() || "";
}

export interface DeskCounts {
  boxes: number;
  active: number;
  unsorted: number;
  drowning: number;
  /** Boxes with no `takes`, so nothing can be routed to them. */
  unroutable: number;
  /** Boxes with no owner at all. */
  ownerless: number;
  risks: number;
}

export function deskCounts(boxes: Mailbox[]): DeskCounts {
  const issues = boxes.flatMap((b) => mailIssues(b, boxes));
  return {
    boxes: boxes.length,
    active: boxes.filter((b) => b.status === "active").length,
    unsorted: boxes.filter((b) => b.purpose === "unsorted").length,
    drowning: boxes.filter((b) => b.spam.load === "drowning" || b.spam.load === "heavy").length,
    unroutable: boxes.filter((b) => b.takes.length === 0).length,
    ownerless: boxes.filter((b) => !b.ownerId && !b.ownerName?.trim()).length,
    risks: issues.filter((i) => i.level === "risk").length,
  };
}

// --- is this box actually organised? ----------------------------------------

/** Words in a login or an unsubscribe line that mean money or identity. */
const MONEY_WORDS = /\b(bank|chase|wells|capital one|amex|visa|mastercard|paypal|stripe|cash ?app|venmo|zelle|coinbase|binance|kraken|broker|mt4|mt5|irs|tax|crypto|wallet|exchange|robinhood|fidelity|schwab)\b/i;

export function loginLooksCritical(l: Pick<Login, "service" | "critical">): boolean {
  return l.critical === true || MONEY_WORDS.test(l.service);
}

function daysBetween(a: string, b: string): number {
  const x = Date.parse(a);
  const y = Date.parse(b);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return 0;
  return Math.round((y - x) / 86_400_000);
}

/**
 * What is wrong with one box, worst first.
 *
 * These are the rules the owner would say out loud: an address with no job, a
 * bank address handed to websites, a critical login sitting on a burner, a box
 * drowning in junk with no plan, an address nobody owns. Each has a code so a
 * fix can be proved rather than claimed.
 */
export function mailIssues(box: Mailbox, all: Mailbox[] = [], today = TODAY()): MailIssue[] {
  const out: MailIssue[] = [];
  const def = PURPOSE_BY_ID[box.purpose];
  const critical = def.critical === true;
  const key = dedupeKey(box.address);

  if (!isAddress(box.address)) out.push({ code: "M1", level: "gap", text: "That is not a working email address.", fix: "Fix the address" });

  const twin = all.find((b) => b.id !== box.id && dedupeKey(b.address) === key);
  if (twin) out.push({ code: "M2", level: "mess", text: `Same inbox as "${twin.label}" — ${twin.address} reaches the same place.`, fix: "Merge them" });

  if (box.purpose === "unsorted") out.push({ code: "M3", level: "gap", text: "No purpose yet, so nothing can be filed here on purpose.", fix: "Give it a purpose" });

  if (!box.ownerId && !box.ownerName?.trim()) out.push({ code: "M4", level: "gap", text: "Nobody owns this one, so an agent cannot say whose it is.", fix: "Say whose it is" });

  if (box.status === "active" && box.takes.length === 0 && box.purpose !== "spam")
    out.push({ code: "M5", level: "gap", text: "Nothing is listed as belonging here, so it cannot be routed to.", fix: "Add what goes here" });

  if (critical) {
    const loose = box.logins.filter((l) => !loginLooksCritical(l));
    if (box.spam.load === "heavy" || box.spam.load === "drowning")
      out.push({ code: "M6", level: "risk", text: `A ${def.title.toLowerCase()} address should get almost no mail — this one is ${box.spam.load}, so a real alert will be missed.`, fix: "Clean it out" });
    if (loose.length >= 3)
      out.push({ code: "M7", level: "risk", text: `${loose.length} everyday signups (${loose.slice(0, 3).map((l) => l.service).join(", ")}…) are on your ${def.title.toLowerCase()} address.`, fix: "Move them to logins" });
    if (!box.recovers?.length && !all.some((b) => b.recovers?.includes(box.id)))
      out.push({ code: "M8", level: "gap", text: "No recovery address is recorded, so losing it locks you out.", fix: "Set a recovery address" });
  }

  if ((box.purpose === "spam" || box.role === "retired" || box.status === "retired") && box.logins.some(loginLooksCritical))
    out.push({
      code: "M9",
      level: "risk",
      text: `Money accounts (${box.logins.filter(loginLooksCritical).map((l) => l.service).slice(0, 3).join(", ")}) are signed in with an address you treat as junk.`,
      fix: "Move those logins",
    });

  if (box.status === "compromised") out.push({ code: "M10", level: "risk", text: "Marked compromised. Nothing new should be sent here until it is sorted.", fix: "Plan the move" });

  if (box.purpose !== "spam" && (box.spam.load === "drowning" || box.spam.load === "heavy") && !box.spam.unsubscribe.length && !box.spam.filters.length)
    out.push({ code: "M11", level: "mess", text: "Buried in junk with nothing to unsubscribe from or filter listed yet.", fix: "List the worst senders" });

  if (box.status === "active" && box.checkedAt && daysBetween(box.checkedAt, today) > 180)
    out.push({ code: "M12", level: "mess", text: `Not checked over in ${Math.floor(daysBetween(box.checkedAt, today) / 30)} months.`, fix: "Mark it checked" });

  const order = { risk: 0, gap: 1, mess: 2 } as const;
  return out.sort((a, b) => order[a.level] - order[b.level]);
}

/** 0–100. Honest rather than flattering: every risk costs real points. */
export function mailScore(box: Mailbox, all: Mailbox[] = [], today = TODAY()): number {
  const issues = mailIssues(box, all, today);
  const cost = issues.reduce((n, i) => n + (i.level === "risk" ? 30 : i.level === "gap" ? 14 : 6), 0);
  return Math.max(0, 100 - cost);
}

// --- routing: where does this go? -------------------------------------------

export interface RouteHit {
  box: Mailbox;
  score: number;
  /** Why, in the owner's own words — the rule line that matched. */
  why: string[];
}

function overlap(text: string, rule: string): number {
  const a = new Set(keyWords(text));
  const b = keyWords(rule);
  if (!b.length) return 0;
  let hit = 0;
  for (const w of b) if (a.has(w) || (w.length > 4 && text.toLowerCase().includes(w))) hit += 1;
  return hit / b.length;
}

/**
 * Which box something belongs in, from the owner's own rules first.
 *
 * `takes` outweighs the purpose keywords, because a rule the owner wrote is
 * worth more than a word that happens to be in an address, and anything matching
 * an `avoid` line is pushed DOWN rather than merely not boosted — "never here"
 * is the half that stops a bank statement landing in a channel inbox.
 */
export function routeFor(boxes: Mailbox[], text: string, limit = 3): RouteHit[] {
  const q = String(text ?? "").trim();
  if (!q) return [];
  const hits: RouteHit[] = [];
  for (const box of boxes) {
    if (box.status !== "active") continue;
    let score = 0;
    const why: string[] = [];
    for (const rule of box.takes) {
      const o = overlap(q, rule);
      if (o >= 0.5) {
        score += 10 * o;
        why.push(rule);
      }
    }
    for (const rule of box.avoid) {
      const o = overlap(q, rule);
      if (o >= 0.5) score -= 12 * o;
    }
    const def = PURPOSE_BY_ID[box.purpose];
    const qw = new Set(words(q));
    const named = def.words.filter((w) => qw.has(w));
    if (named.length) {
      score += 2 * named.length;
      if (!why.length) why.push(`it is your ${def.title.toLowerCase()} address`);
    }
    if (box.role === "primary" && score > 0) score += 0.5;
    if (score > 0) hits.push({ box, score: Math.round(score * 10) / 10, why });
  }
  return hits.sort((a, b) => b.score - a.score || a.box.label.localeCompare(b.box.label)).slice(0, limit);
}

/** The spam load as a plain word, for a prompt. */
export function loadWord(load: SpamLoad): string {
  return load === "clean" ? "clean" : load === "some" ? "some junk" : load === "heavy" ? "mostly junk" : "drowning in junk";
}
