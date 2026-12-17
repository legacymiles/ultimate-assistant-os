// ---------------------------------------------------------------------------
// Websites — the derivation.
//
// Every place in Jarvis that can hold a web address, read in one pass and
// folded into one row per website:
//
//   Folders (the recall store — localStorage, synced)
//     · a Websites-section record     → item.url, item.fields.url
//     · Links & resources             → item.url on a link/drive/file item
//     · Logins & passwords            → item.fields.url
//     · a note, a to-do, any body     → URLs written inside the text
//   Lists        → a list item's link
//   Memory       → jarvis_memories rows whose content or meta carry a URL
//   Bills        → the website a bill is paid on (typed here or in a profile)
//   Client Review → a client's live site, its preview and its repo
//   Personas     → each persona's account on each platform
//   Inbox        → a message's link
//
// It is a pure function of its inputs, so the whole thing is unit tested with
// no browser, no database and no key — and so "stays synchronised" is not a
// feature that can rot: there is nothing to synchronise, the library is a
// projection and every open recomputes it.
// ---------------------------------------------------------------------------

import type { Folder, Item, RecallData } from "@/lib/recall/types";
import { SECTION_OF } from "@/lib/recall/types";
import type { SiteSource, SiteSourceKind, WebsiteRecord } from "./types";
import { isSavedKind } from "./types";
import { canonicalUrl, domainOf, nameFromDomain, parseWebUrl, urlKey, urlsInText } from "./urlKey";

export interface ListSourceItem {
  id: string;
  text: string;
  url?: string | null;
  note?: string | null;
  listName: string;
  createdAt?: string;
}

export interface MemorySourceItem {
  id: string;
  title: string;
  content: string;
  tags?: string[];
  capturedAt?: string;
  source?: string;
}

/**
 * A bill that carries the website the owner pays it on.
 *
 * It is a SAVED website, not a mentioned one: the owner typed that address in
 * so they could go back to it every month. It was missing from this list until
 * the owner saved one on a bill, opened the library, and did not find it.
 */
export interface BillSourceItem {
  id: string;
  /** The bill's name — "Electric", "Rent". */
  name: string;
  url: string;
  /** Who it is paid to, when the bill says. */
  payee?: string | null;
  /** "Monthly", so the row can say how often you go there. */
  cadence?: string | null;
  at?: string;
}

/**
 * A website belonging to a client's project: where it is live, the preview the
 * client is shown, or its repo. The owner set these by hand, once per client.
 *
 * Per-VERSION preview URLs are deliberately left out. They are build output —
 * one per build, superseded within the hour — and a library that filled up
 * with them would bury the handful of addresses that matter.
 */
export interface ClientSiteSourceItem {
  id: string;
  url: string;
  /** The project's name — "Rosa's Bakery". */
  project: string;
  clientName?: string | null;
  /** "Live", "Preview", "Code" — which of the project's addresses this is. */
  which: string;
  at?: string;
}

/** One social account of one of the owner's personas. */
export interface PersonaSourceItem {
  id: string;
  url: string;
  /** The persona's name — "Alex". */
  persona: string;
  platform: string;
  handle?: string | null;
  at?: string;
}

/** An address typed into a money agent. */
export interface MoneySourceItem {
  id: string;
  url: string;
  /** The agent's name. */
  agent: string;
  /** "Campaign", "Campaign content", "Clips from". */
  what: string;
  at?: string;
}

/** A tool Trading Studio runs. */
export interface TradingSourceItem {
  id: string;
  url: string;
  name: string;
}

/** One saved address from any of the stores read in saved.ts. */
export interface SavedSourceItem {
  id: string;
  kind: SiteSourceKind;
  url: string;
  title: string;
  /** Where it sits, in the owner's words. */
  label: string;
  note?: string;
  at?: string;
  /** Set when the source already describes the site. */
  about?: { category: string; subcategory?: string; summary: string };
}

export interface InboxSourceItem {
  id: string;
  app: string;
  subject: string;
  link?: string | null;
  /** The message text. A link someone emailed is a link the owner has. */
  body?: string | null;
  at?: string;
}

/**
 * A field of the owner's profile that carries a web address: the tool behind a
 * connection, a link written into an intake answer, a decision that cites one.
 * The profile is a place the owner curates by hand, so a URL there is saved.
 */
export interface ProfileSourceItem {
  id: string;
  /** Which part of the profile: "Connections", "Decisions", "About you". */
  section: string;
  title: string;
  text: string;
  at?: string;
}

export interface CollectInput {
  recall?: RecallData | null;
  lists?: ListSourceItem[];
  memories?: MemorySourceItem[];
  profile?: ProfileSourceItem[];
  bills?: BillSourceItem[];
  clientSites?: ClientSiteSourceItem[];
  personas?: PersonaSourceItem[];
  money?: MoneySourceItem[];
  trading?: TradingSourceItem[];
  saved?: SavedSourceItem[];
  inbox?: InboxSourceItem[];
}

/** "Suppliers › Printing" for a folder id; "Inbox" for a loose item. */
export function folderLabels(folders: Folder[]): Map<string, string> {
  const byId = new Map(folders.map((f) => [f.id, f]));
  const out = new Map<string, string>();
  for (const f of folders) {
    const parts: string[] = [];
    let cur: Folder | undefined = f;
    const guard = new Set<string>();
    while (cur && !guard.has(cur.id)) {
      guard.add(cur.id);
      parts.unshift(cur.name);
      cur = cur.parentId ? byId.get(cur.parentId) : undefined;
    }
    out.set(f.id, parts.join(" › "));
  }
  return out;
}

/** Which source kind a recall item's URL counts as. */
function kindOfItem(item: Item, fromBody: boolean): SiteSourceKind {
  if (fromBody) return "folder-note";
  if (item.kind === "website") return "folder-website";
  if (item.kind === "credential") return "folder-login";
  return SECTION_OF[item.kind] === "links" ? "folder-link" : "folder-note";
}

/** A candidate URL plus where it came from, before de-duplication. */
interface Found {
  url: string;
  source: SiteSource;
  tags: string[];
}

function fromRecall(data: RecallData): Found[] {
  const labels = folderLabels(data.folders);
  const out: Found[] = [];

  for (const item of data.items) {
    const label = item.folderId ? labels.get(item.folderId) ?? "Folders" : "Inbox";
    const at = item.updatedAt || item.createdAt;

    const add = (raw: string | null | undefined, fromBody: boolean, note?: string) => {
      if (!raw) return;
      if (!parseWebUrl(raw)) return;
      out.push({
        url: raw,
        tags: item.tags ?? [],
        source: {
          kind: kindOfItem(item, fromBody),
          id: item.id,
          label,
          title: item.title,
          note: note ?? (item.summary || undefined),
          at,
        },
      });
    };

    // The URL the record is ABOUT.
    add(item.url, false);
    // Structured link fields: a website record's url, a login's url.
    add(item.fields?.url, false);

    // A data URL thumbnail is not a website, and neither is an uploaded file's
    // blob key — only `url` and `fields.url` are addresses the owner saved.
    // Everything else comes out of the prose.
    // A URL inside a note takes the note's WORDS as its description, not the
    // note's title: "Frame sourcing notes" says nothing, while "best wholesale
    // picture frames so far" is the phrase the owner will search for.
    const prose = [item.body, item.fields?.notes].filter(Boolean).join("\n");
    const context = (item.summary || prose).trim().slice(0, 400);
    for (const found of urlsInText(prose)) add(found, true, context || item.title);
  }

  return out;
}

function fromLists(items: ListSourceItem[]): Found[] {
  const out: Found[] = [];
  for (const it of items) {
    const push = (raw: string, fromBody: boolean) => {
      if (!parseWebUrl(raw)) return;
      out.push({
        url: raw,
        tags: [],
        source: {
          // A list item's own link is a site the owner put there; one written
          // into the item's words is only a mention of it.
          kind: fromBody ? "list-note" : "list",
          id: it.id,
          label: it.listName,
          title: it.text,
          note: it.note || undefined,
          at: it.createdAt,
        },
      });
    };
    if (it.url) push(it.url, false);
    for (const found of urlsInText([it.text, it.note ?? ""].join("\n"))) push(found, true);
  }
  return out;
}

/**
 * A memory counts as a SAVED website only when the row is about the address
 * itself: a `website`-source row, or one whose whole content is the link. A
 * URL inside a paragraph the owner wrote about something else is a mention.
 */
function memoryKind(m: MemorySourceItem, url: string): SiteSourceKind {
  if (m.source === "website") return "memory";
  const body = m.content.trim();
  if (body === url || body.length <= url.length + 24) return "memory";
  return "memory-text";
}

function fromMemories(items: MemorySourceItem[]): Found[] {
  const out: Found[] = [];
  for (const m of items) {
    for (const found of urlsInText([m.title, m.content].join("\n"))) {
      out.push({
        url: found,
        tags: m.tags ?? [],
        source: {
          kind: memoryKind(m, found),
          id: m.id,
          label: m.source ? `Memory · ${m.source}` : "Memory",
          title: m.title,
          note: m.content.slice(0, 240) || undefined,
          at: m.capturedAt,
        },
      });
    }
  }
  return out;
}

function fromProfile(items: ProfileSourceItem[]): Found[] {
  const out: Found[] = [];
  for (const p of items) {
    for (const url of urlsInText([p.title, p.text].join(" "))) {
      out.push({
        url,
        tags: [],
        source: {
          kind: "profile",
          id: p.id,
          label: p.section,
          title: p.title,
          note: p.text.slice(0, 240) || undefined,
          at: p.at,
        },
      });
    }
  }
  return out;
}

function fromBills(items: BillSourceItem[]): Found[] {
  const out: Found[] = [];
  for (const b of items) {
    // Only the address field, never prose: a bill has no body to scan, and a
    // guessed link is what must never reach a page about paying rent.
    if (!parseWebUrl(b.url)) continue;
    out.push({
      url: b.url,
      tags: ["bill"],
      source: {
        kind: "bill",
        id: b.id,
        label: "Bills",
        title: b.name,
        note: [b.payee, b.cadence].filter(Boolean).join(" · ") || undefined,
        at: b.at,
      },
    });
  }
  return out;
}

function fromClientSites(items: ClientSiteSourceItem[]): Found[] {
  const out: Found[] = [];
  for (const c of items) {
    if (!parseWebUrl(c.url)) continue;
    out.push({
      url: c.url,
      tags: ["client site"],
      source: {
        kind: "client-site",
        id: c.id,
        label: c.clientName ? `${c.clientName} › ${c.project}` : c.project,
        title: `${c.project} — ${c.which}`,
        note: c.clientName ? `${c.which} site for ${c.clientName}` : undefined,
        at: c.at,
      },
    });
  }
  return out;
}

function fromPersonas(items: PersonaSourceItem[]): Found[] {
  const out: Found[] = [];
  for (const p of items) {
    if (!parseWebUrl(p.url)) continue;
    out.push({
      url: p.url,
      tags: ["persona", p.platform].filter(Boolean),
      source: {
        kind: "persona",
        id: p.id,
        label: p.persona,
        title: `${p.persona} on ${p.platform}`,
        note: p.handle ? `${p.handle}` : undefined,
        at: p.at,
      },
    });
  }
  return out;
}

function fromMoney(items: MoneySourceItem[]): Found[] {
  const out: Found[] = [];
  for (const m of items) {
    if (!parseWebUrl(m.url)) continue;
    out.push({
      url: m.url,
      tags: ["money agent"],
      source: { kind: "money", id: m.id, label: m.agent, title: `${m.agent} — ${m.what}`, note: m.what, at: m.at },
    });
  }
  return out;
}

function fromTrading(items: TradingSourceItem[]): Found[] {
  const out: Found[] = [];
  for (const t of items) {
    if (!parseWebUrl(t.url)) continue;
    out.push({
      url: t.url,
      tags: ["trading"],
      source: { kind: "trading", id: t.id, label: "Trading Studio", title: t.name },
    });
  }
  return out;
}

function fromSaved(items: SavedSourceItem[]): Found[] {
  const out: Found[] = [];
  for (const s of items) {
    if (!parseWebUrl(s.url)) continue;
    out.push({
      url: s.url,
      tags: [],
      source: { kind: s.kind, id: s.id, label: s.label, title: s.title, note: s.note, at: s.at },
    });
  }
  return out;
}

function fromInbox(items: InboxSourceItem[]): Found[] {
  const out: Found[] = [];
  for (const msg of items) {
    const found = [
      ...(msg.link && parseWebUrl(msg.link) ? [msg.link] : []),
      ...urlsInText(msg.body ?? ""),
    ];
    for (const url of found) {
      out.push({
        url,
        tags: [],
        source: {
          kind: "inbox",
          id: msg.id,
          label: msg.app || "Inbox",
          title: msg.subject,
          at: msg.at,
        },
      });
    }
  }
  return out;
}

/**
 * Pick the title a human would recognise out of everything the sources gave.
 *
 * Only sources whose title names THE SITE are considered. A note's title names
 * the note and a message's subject names the message — "Frame sourcing notes"
 * and "Your quote for poster frames" are both useless as the name of a shop,
 * and both were what the first version showed. Those fall through to the
 * domain, and `titleIsGuess` lets the page's own <title> replace it later.
 */
function bestTitle(url: string, sources: SiteSource[]): { title: string; guess: boolean } {
  const ranked: SiteSourceKind[] = [
    "folder-website",
    "folder-link",
    "folder-login",
    "profile",
    "list",
    "memory",
  ];
  for (const kind of ranked) {
    for (const s of sources) {
      if (s.kind !== kind) continue;
      const t = (s.title ?? "").trim();
      // A title that is just the address tells you nothing the domain does not.
      if (t && urlKey(t) !== urlKey(url) && !/^https?:\/\//i.test(t)) return { title: t, guess: false };
    }
  }
  return { title: nameFromDomain(url), guess: true };
}

function bestNote(sources: SiteSource[]): string {
  let best = "";
  for (const s of sources) {
    const n = (s.note ?? "").trim();
    if (n.length > best.length) best = n;
  }
  return best.slice(0, 600);
}

/**
 * Build the library. One row per canonical URL, each carrying every place that
 * holds it, newest source first.
 */
export function collectWebsites(input: CollectInput): WebsiteRecord[] {
  const found: Found[] = [
    ...(input.recall ? fromRecall(input.recall) : []),
    ...fromLists(input.lists ?? []),
    ...fromMemories(input.memories ?? []),
    ...fromProfile(input.profile ?? []),
    ...fromBills(input.bills ?? []),
    ...fromClientSites(input.clientSites ?? []),
    ...fromPersonas(input.personas ?? []),
    ...fromMoney(input.money ?? []),
    ...fromTrading(input.trading ?? []),
    ...fromSaved(input.saved ?? []),
    ...fromInbox(input.inbox ?? []),
  ];

  const byKey = new Map<string, { key: string; url: string; sources: SiteSource[]; tags: Set<string> }>();
  for (const f of found) {
    const key = urlKey(f.url);
    if (!key) continue;
    let row = byKey.get(key);
    if (!row) {
      row = { key, url: canonicalUrl(f.url) || f.url, sources: [], tags: new Set() };
      byKey.set(key, row);
    }
    // The same record can mention the same URL twice (a field and the note).
    // One place is one source, and the explicit field wins over the prose.
    const dupe = row.sources.findIndex((s) => s.id === f.source.id && s.kind === f.source.kind);
    if (dupe >= 0) continue;
    const prose = row.sources.findIndex(
      (s) => s.id === f.source.id && s.kind === "folder-note" && f.source.kind !== "folder-note",
    );
    if (prose >= 0) row.sources.splice(prose, 1);
    else if (
      f.source.kind === "folder-note" &&
      row.sources.some((s) => s.id === f.source.id)
    ) {
      continue;
    }
    row.sources.push(f.source);
    for (const t of f.tags) if (t.trim()) row.tags.add(t.trim());
  }

  const records: WebsiteRecord[] = [];
  for (const row of byKey.values()) {
    const times = row.sources
      .map((s) => s.at)
      .filter((t): t is string => Boolean(t) && Number.isFinite(Date.parse(t as string)))
      .sort();
    const sources = [...row.sources].sort((a, b) => (b.at ?? "").localeCompare(a.at ?? ""));
    const named = bestTitle(row.url, sources);
    records.push({
      key: row.key,
      url: row.url,
      domain: domainOf(row.url),
      title: named.title,
      titleIsGuess: named.guess,
      description: bestNote(sources),
      tags: [...row.tags].sort(),
      sources,
      saved: sources.some((src) => isSavedKind(src.kind)),
      firstSeen: times[0] ?? "",
      lastSeen: times[times.length - 1] ?? "",
    });
  }

  return records.sort(
    (a, b) => (b.lastSeen || "").localeCompare(a.lastSeen || "") || a.key.localeCompare(b.key),
  );
}
