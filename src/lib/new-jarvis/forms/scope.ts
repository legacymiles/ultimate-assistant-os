// ---------------------------------------------------------------------------
// Whose form is this — yours, or one of your businesses'?
//
// The Profiles board holds the owner, the people around them and every business
// they run, all in one web. A form filler reading that web without being told
// which half of it to use is how a business registration ends up carrying a home
// address, and how a job application ends up carrying an EIN. `resolve.ts`
// already keeps the two apart row by row — a business row says so, and a
// personal box will not take it. What was missing is the step BEFORE that: the
// owner saying, in one press, "this one is for Northside Prints", so every box
// is answered from the right side of the web instead of whichever side happened
// to have a row with a matching label.
//
// So this file is two things and nothing else:
//
//   · the CARDS — the owner's own profile and each business, with enough on
//     them to be recognised and checked at a glance before anything is filled.
//   · the SCOPE — a chosen card turned into the set of profile ids a fill may
//     read from, and the test a resolved row is held to.
//
// Pure, so the page, the fill and the tests read the board the same way.
// ---------------------------------------------------------------------------

import { childrenOf, descendants } from "@/lib/profiles/tree";
import { ROOT } from "@/lib/profiles/seed";
import type { ProfileNode, ProfilesData } from "@/lib/profiles/types";
import type { Origin } from "./types";

/** What a card is for. "person" covers the owner; "business" covers a company. */
export type ScopeKind = "person" | "business";

/** Words a profile's own label uses when it is a business rather than a person. */
const BUSINESS_LABEL =
  /\b(business|businesses|company|companies|llc|inc|corp|shop|store|brand|studio|agency|vendor|supplier|client|job|work|employer)\b/i;

export interface ProfileCard {
  id: string;
  name: string;
  kind: ScopeKind;
  /** The small label over the name: "You", "Business", "Job". */
  label: string;
  /** The second line: "T-shirt printing · since 2024". */
  sub: string;
  icon?: string;
  hue?: number;
  /** How many real rows are on it, and inside it. A card with none says so. */
  facts: number;
  /** The section titles, so the owner can see what it can answer. */
  sections: string[];
  /** A few rows as "label — value", for the glance that confirms it is the right one. */
  sample: { k: string; v: string }[];
  /** Seeded example, not the owner's own. Shown, but never pre-picked. */
  example?: boolean;
  /** The profiles a fill scoped to this card may read: the card and what is inside it. */
  reach: string[];
}

/** Rows that never leave the board, wherever they are read from. */
function readable(n: ProfileNode): { k: string; v: string }[] {
  const out: { k: string; v: string }[] = [];
  for (const s of n.sections) {
    for (const i of s.items) {
      if (i.secret || i.noAi) continue;
      const v = i.v?.trim();
      if (!v || !i.k?.trim()) continue;
      out.push({ k: i.k.trim(), v });
    }
  }
  return out;
}

function alive(n: ProfileNode | undefined): n is ProfileNode {
  return Boolean(n && !n.archived && !n.hidden);
}

/** A business, or a person? Read off the profile's own label, then its kind. */
export function scopeKindOf(n: ProfileNode): ScopeKind {
  if (BUSINESS_LABEL.test(`${n.label} ${n.sub ?? ""}`)) return "business";
  return n.kind === "person" ? "person" : "business";
}

/**
 * One card for a profile, counting everything inside it.
 *
 * The count and the reach both walk the descendants on purpose: a business's
 * answers are rarely on the business itself. Its EIN is on the business, but its
 * machine serial numbers are on Equipment and its supplier's account number is
 * on the vendor inside it — and a form asking for any of those is still that
 * business's form.
 */
export function cardFor(data: ProfilesData, id: string): ProfileCard | null {
  const node = data.nodes[id];
  if (!alive(node)) return null;

  const inside = descendants(data, id).filter(alive);
  const own = readable(node);
  const facts = own.length + inside.reduce((n, c) => n + readable(c).length, 0);

  return {
    id: node.id,
    name: node.name,
    kind: scopeKindOf(node),
    label: node.label || (node.kind === "person" ? "Person" : "Profile"),
    sub: node.sub ?? "",
    icon: node.icon,
    hue: node.hue,
    facts,
    sections: node.sections.filter((s) => s.items.length).map((s) => s.title),
    sample: own.slice(0, 4),
    ...(node.example ? { example: true as const } : {}),
    reach: [node.id, ...inside.map((c) => c.id)],
  };
}

/**
 * The owner's own profile, and every business they run.
 *
 * Nothing here is invented: a board with no business returns an empty list and
 * the page says so, rather than offering a card that answers nothing.
 *
 * `personal` is the profile that IS the owner. It is found by the alias they
 * gave it ("me", "myself") before its position in the tree, because the tree
 * can be rearranged and the alias is what they typed.
 */
export interface ScopeBoard {
  personal: ProfileCard | null;
  businesses: ProfileCard[];
  /** Other people on the board — a partner, a child. Never auto-picked. */
  people: ProfileCard[];
}

const ME = new Set(["me", "myself", "my", "i"]);

export function isOwner(n: ProfileNode): boolean {
  if (n.kind !== "person") return false;
  if ((n.aliases ?? []).some((a) => ME.has(a.trim().toLowerCase()))) return true;
  return /^(you|me|owner)$/i.test(n.label?.trim() ?? "");
}

export function scopeBoard(data: ProfilesData | null | undefined): ScopeBoard {
  const empty: ScopeBoard = { personal: null, businesses: [], people: [] };
  if (!data?.nodes) return empty;

  // Top level first, then one level down: a business usually lives inside a
  // "My Businesses" folder, which is a container and not a profile anybody
  // fills a form as.
  const top = childrenOf(data, ROOT).filter(alive);
  const candidates: ProfileNode[] = [];
  for (const n of top) {
    candidates.push(n);
    for (const c of childrenOf(data, n.id).filter(alive)) candidates.push(c);
  }

  const seen = new Set<string>();
  const out: ScopeBoard = { personal: null, businesses: [], people: [] };

  for (const n of candidates) {
    if (seen.has(n.id)) continue;
    seen.add(n.id);
    const card = cardFor(data, n.id);
    if (!card) continue;

    if (!out.personal && isOwner(n)) {
      out.personal = card;
      continue;
    }
    // A container ("My Businesses", "My Jobs") is not itself a profile to fill
    // a form as — its children are, and they are in `candidates` already.
    const container = childrenOf(data, n.id).filter(alive).length > 0 && !card.sections.length;
    if (container) continue;

    if (card.kind === "business") out.businesses.push(card);
    else out.people.push(card);
  }

  return out;
}

/** Every card a fill may be scoped to, the owner's own first. */
export function scopeChoices(board: ScopeBoard): ProfileCard[] {
  return [...(board.personal ? [board.personal] : []), ...board.businesses, ...board.people];
}

// --- holding a fill to the chosen profile ----------------------------------

/**
 * The profile ids a fill scoped to `cardId` may read from.
 *
 * Empty means "no scope chosen", which is the old behaviour: read the whole
 * board and let each row say whose it is. That is the right default for a
 * personal form and the wrong one for a business form, which is why the page
 * asks before it fills.
 */
export function reachOf(board: ScopeBoard, cardId: string): string[] {
  for (const c of scopeChoices(board)) if (c.id === cardId) return c.reach;
  return [];
}

/**
 * Whether a resolved row may stand, given the chosen scope.
 *
 * Only rows that came off the Profiles BOARD are judged: a Life Record field is
 * the owner's own by construction, and so is a prior answer they confirmed. A
 * board row belonging to some other profile is dropped rather than demoted —
 * "the wrong business's trading name, in amber" is still the wrong answer in the
 * box, and this is the one mix-up the owner asked never to happen.
 */
export function inScope(origin: Origin | null | undefined, reach: string[]): boolean {
  if (!reach.length) return true;
  if (!origin || origin.kind !== "profiles") return true;
  return reach.includes(origin.nodeId);
}

/** The one line the panel shows above the rows: what it is filling this form as. */
export function scopeLine(card: ProfileCard | null): string {
  if (!card) return "Answering from everything on file — your own details and every profile.";
  return card.kind === "business"
    ? `Answering as ${card.name} — its own details first, and nothing from another business.`
    : `Answering as ${card.name} — your own details, and nothing from a business.`;
}

// --- opening a card -------------------------------------------------------
//
// A card says "12 saved details" and shows four of them. That is enough to pick
// the right profile and not enough to trust it: the owner asked to be able to
// OPEN a profile and see what is actually inside, because a card that only
// counts its facts is a promise, and a form filled from a promise is how a
// wrong address reaches a government portal.
//
// So this is the same reading `cardFor` counts with, kept whole instead of
// summarised: every profile the card reaches, its sections, and its rows. What
// is held back is COUNTED and said, never silently dropped — "4 kept back"
// tells the owner their secrets are on the board and are not going anywhere,
// which is a different and better sentence than showing nothing.

/** One profile's worth of detail: the card itself, or something inside it. */
export interface DetailGroup {
  id: string;
  name: string;
  /** True for the card itself, false for a profile nested inside it. */
  self: boolean;
  sections: { title: string; rows: { k: string; v: string }[] }[];
  /** Rows on this profile that are secret or marked keep-from-AI. */
  hidden: number;
  /** Pictures filed on this profile. Not a form answer, but it is something. */
  photos: number;
}

export interface CardDetail {
  id: string;
  name: string;
  /**
   * The card, then everything that lives inside it — INCLUDING the ones with
   * nothing readable on them.
   *
   * They used to be dropped, which read as a bug the moment a card was empty:
   * the owner pressed a card holding four photos and a child profile and got
   * an empty panel, or no way in at all. A profile that is there is listed,
   * and says what it has.
   */
  groups: DetailGroup[];
  /** Readable rows, card and everything inside it. Matches ProfileCard.facts. */
  facts: number;
  /** Rows kept back, card and everything inside it. */
  hidden: number;
  /** Pictures, card and everything inside it. */
  photos: number;
  /** Profiles that live inside this one, by name, for "Inside it: Car, My Son". */
  inside: string[];
}

/** Rows a profile holds but will not hand out. Counted so the page can say so. */
function heldBack(n: ProfileNode): number {
  let count = 0;
  for (const s of n.sections) {
    for (const i of s.items) {
      if (!i.k?.trim() || !i.v?.trim()) continue;
      if (i.secret || i.noAi) count += 1;
    }
  }
  return count;
}

function groupFor(n: ProfileNode, self: boolean): DetailGroup {
  const sections: DetailGroup["sections"] = [];
  for (const s of n.sections) {
    const rows: { k: string; v: string }[] = [];
    for (const i of s.items) {
      if (i.secret || i.noAi) continue;
      const v = i.v?.trim();
      const k = i.k?.trim();
      if (!v || !k) continue;
      rows.push({ k, v });
    }
    if (rows.length) sections.push({ title: s.title, rows });
  }
  return {
    id: n.id,
    name: n.name,
    self,
    sections,
    hidden: heldBack(n),
    photos: n.media?.length ?? 0,
  };
}

/**
 * Everything a card can answer with, grouped the way the board holds it.
 *
 * Profiles inside the card come after it and keep their own name, because
 * "Plate 8KTR 214" means one thing under Car and another under Van, and a flat
 * list of rows would lose exactly the distinction the owner opened the card to
 * check.
 *
 * Every live profile is listed, empty ones included. Leaving them out was the
 * tidier answer and the wrong one: on the owner's real board most profiles
 * carry photos and children but no form rows yet, so the tidy version had
 * nothing to show and the card could not be opened at all. "Nothing a form can
 * use, 4 photos, 1 inside" is an answer; a card that does not respond is not.
 */
export function cardDetail(data: ProfilesData | null | undefined, id: string): CardDetail | null {
  if (!data) return null;
  const node = data.nodes[id];
  if (!alive(node)) return null;

  const groups: DetailGroup[] = [];
  let hidden = 0;

  const own = groupFor(node, true);
  hidden += own.hidden;
  groups.push(own);

  const inside: string[] = [];
  for (const child of descendants(data, id).filter(alive)) {
    const g = groupFor(child, false);
    hidden += g.hidden;
    groups.push(g);
    inside.push(child.name);
  }

  const facts = groups.reduce(
    (n, g) => n + g.sections.reduce((m, s) => m + s.rows.length, 0),
    0,
  );
  const photos = groups.reduce((n, g) => n + g.photos, 0);

  return { id: node.id, name: node.name, groups, facts, hidden, photos, inside };
}

// --- the address the owner typed ------------------------------------------

/**
 * Turn what someone typed into an address worth opening, or nothing.
 *
 * People paste "dmv.ca.gov/apply", type "example.com", and sometimes paste a
 * whole sentence. Prepending https:// to anything with a dot would happily open
 * "my ein is 88-1234567" as a website, so the test is a real hostname with a
 * dot and no spaces. A `javascript:` or `data:` address is refused outright:
 * this value reaches a browser the agent drives.
 */
export function normalUrl(raw: string): string {
  const text = (raw ?? "").trim();
  if (!text || /\s/.test(text)) return "";

  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : `https://${text}`;
  let url: URL;
  try {
    url = new URL(withScheme);
  } catch {
    return "";
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return "";
  // A bare word ("apply") parses as a hostname and is not an address.
  if (!url.hostname.includes(".") && url.hostname !== "localhost") return "";
  return url.toString();
}
