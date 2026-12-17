// ---------------------------------------------------------------------------
// Websites — the centralised library of every URL saved anywhere in Jarvis.
//
// THE ONE IDEA: a website record is DERIVED, never a second copy. Nothing in
// this app is the home of a URL — folders, lists, memory and the inbox are.
// The library re-reads those on every open and rebuilds itself, which is what
// makes "moved, edited or deleted in its original location" free rather than a
// synchronisation problem nobody would ever get right.
//
// Two things ARE stored here, both keyed by the canonical URL and both
// surviving the record that produced them:
//   * `WebsiteEnrichment` — what the AI worked out about the page. Expensive,
//     so it is cached; re-derivable, so losing it costs only a re-index.
//   * `WebsiteOverride` — what the owner changed by hand, plus favourites and
//     visit counts. An AI tag the owner fixed must never be overwritten by the
//     next index pass, so the override wins at read time (see `merge.ts`).
// ---------------------------------------------------------------------------

/** Where in Jarvis a URL was found. The record keeps every one of them. */
export type SiteSourceKind =
  | "folder-website" // a Websites-section record in a folder
  | "folder-link" // Links & Resources
  | "folder-login" // the url field of a saved login
  | "folder-note" // a URL written inside a note's body
  | "list" // a list item's link
  | "list-note" // a URL written inside a list item's words
  | "memory" // a Jarvis memory whose subject IS this address
  | "memory-text" // a URL written inside a remembered note
  | "profile" // a URL in the owner's profile
  | "bill" // the website a bill is paid on
  | "client-site" // a client's website: live, preview or its repo
  | "persona" // a social account belonging to one of the owner's personas
  | "money" // a campaign or clip source on a money agent
  | "trading" // a tool Trading Studio runs
  | "ai-ranking"
  | "profile-app"
  | "built-app"
  | "supplier"
  | "toolkit"
  | "queue-app"
  | "record"
  | "inbox"; // a message link

/**
 * SAVED versus MENTIONED — the distinction the first version got wrong.
 *
 * A record whose JOB is to hold an address (a Websites-section entry, a link,
 * a login, a list item's link, a profile field, a memory about a site) is a
 * website the owner SAVED. A URL that merely appears inside somebody's prose —
 * a note's body, a message, a long memory — is MENTIONED.
 *
 * The library showed both, identically, and the owner's question was the right
 * one: "framesdirect.com — where is that saved in my Jarvis?" Nowhere. It was
 * one word inside a note. Mentions are now off by default and labelled when
 * shown, so every card on the page is one the owner can point at.
 */
export const SAVED_KINDS: SiteSourceKind[] = [
  "folder-website",
  "folder-link",
  "folder-login",
  "list",
  "memory",
  "profile",
  // A bill's website is as deliberate as a saved login: the owner typed it in
  // so they could go back to it every month.
  "bill",
  // A client's website and a persona's account are the owner's working sites.
  // Nobody typed them by accident and both are gone back to constantly.
  "client-site",
  "persona",
  "money",
  "trading",
  "ai-ranking",
  "profile-app",
  "built-app",
  "supplier",
  "toolkit",
  "queue-app",
  "record",
];

export function isSavedKind(kind: SiteSourceKind): boolean {
  return SAVED_KINDS.includes(kind);
}

export const SOURCE_WHERE: Record<SiteSourceKind, string> = {
  "folder-website": "Folders",
  "folder-link": "Folders",
  "folder-login": "Folders",
  "folder-note": "Folders",
  list: "Lists",
  "list-note": "Lists",
  memory: "Memory",
  "memory-text": "Memory",
  profile: "Profile",
  bill: "Bills",
  "client-site": "Client Review",
  persona: "Personas",
  money: "Money Agents",
  trading: "Trading Studio",
  "ai-ranking": "AI Rankings",
  "profile-app": "Profiles",
  "built-app": "App Builder",
  supplier: "Financial Bible",
  toolkit: "Toolkit",
  "queue-app": "24/7 Queue",
  record: "Life Record",
  inbox: "Inbox",
};

export const SOURCE_DETAIL: Record<SiteSourceKind, string> = {
  "folder-website": "Websites section",
  "folder-link": "Links & resources",
  "folder-login": "Logins",
  "folder-note": "Mentioned in a note",
  list: "List item",
  "list-note": "Mentioned in a list",
  memory: "Remembered",
  "memory-text": "Mentioned in a memory",
  profile: "Your profile",
  bill: "Where you pay a bill",
  "client-site": "A client's website",
  persona: "A persona's account",
  money: "A money agent's campaign or source",
  trading: "A trading tool",
  "ai-ranking": "A ranked tool or model",
  "profile-app": "A profile page",
  "built-app": "An app you built",
  supplier: "A supplier",
  toolkit: "A tool in your Toolkit",
  "queue-app": "A connected app",
  record: "Your Life Record",
  inbox: "Message link",
};

/** One back-reference to the place that holds this URL. */
export interface SiteSource {
  kind: SiteSourceKind;
  /** The original record's id — this is the link back, so nothing is orphaned. */
  id: string;
  /** Where it sits, in the owner's words: "Suppliers › Printing", "Shopping". */
  label: string;
  /** The title the source gave it, used when nothing better exists. */
  title?: string;
  /** Anything the source said about it — a note, a summary, a list note. */
  note?: string;
  at?: string;
}

/** A website in the library: one row per canonical URL, however many places hold it. */
export interface WebsiteRecord {
  /** Canonical dedupe key. Same key = same website, wherever it was saved. */
  key: string;
  /** The best URL to actually open. */
  url: string;
  domain: string;
  /** Best title across the sources, or the domain. */
  title: string;
  /**
   * True when no source actually NAMED the site, so the title is read off the
   * domain. A note called "Frame sourcing notes" is the name of the note, not
   * of the shop it links to — so the page's own <title> is allowed to replace
   * a guess, and is never allowed to replace a name the owner typed.
   */
  titleIsGuess: boolean;
  /** Best human description across the sources (before the AI writes one). */
  description: string;
  /** Tags inherited from the source records. */
  tags: string[];
  /** Every place in Jarvis that holds this URL, newest first. */
  sources: SiteSource[];
  /**
   * True when at least one of those places actually SAVED the address, rather
   * than merely writing it down inside something else. False means every
   * source is a mention, and the library hides it unless the owner asks.
   */
  saved: boolean;
  firstSeen: string;
  lastSeen: string;
}

/**
 * `unreachable` and `dead` are deliberately different. A site that refused the
 * indexer (403, a bot wall, a timeout) is still a site worth opening; a site
 * that answered 404/410 or whose domain no longer resolves is gone, and a card
 * that looks the same in both cases wastes a click every time.
 */
export type IndexStatus = "ok" | "unreachable" | "dead" | "failed" | "heuristic";

/** What the AI worked out about a page. Cached, re-derivable, never authored. */
export interface WebsiteEnrichment {
  key: string;
  status: IndexStatus;
  /** One of CATEGORIES, or whatever the model chose if it went off-list. */
  category: string;
  subcategory: string;
  tags: string[];
  /** What you can buy or hire there. */
  products: string[];
  /** What it is about. */
  topics: string[];
  /** What it is FOR, in one line. */
  purpose: string;
  /** Two or three sentences. */
  summary: string;
  /** The words someone might half-remember and search for. */
  searchTerms: string[];
  /** The <title> the page actually served, when it was reachable. */
  pageTitle?: string;
  /** Why it failed, in plain words — shown on the card. */
  note?: string;
  engine: "ai" | "heuristic";
  indexedAt: string;
}

/** The owner's own edits. These outrank the AI, always. */
export interface WebsiteOverride {
  title?: string;
  description?: string;
  category?: string;
  subcategory?: string;
  /** Replaces the generated tags entirely once the owner has edited them. */
  tags?: string[];
  favorite?: boolean;
  /** Dropped from every view but never deleted — the source still owns it. */
  hidden?: boolean;
  visits?: number;
  lastVisitedAt?: string;
}

/** The only thing this app persists. Synced as one blob, like the folders are. */
export interface WebsitesData {
  enrichment: Record<string, WebsiteEnrichment>;
  overrides: Record<string, WebsiteOverride>;
  /** Categories the owner made up, kept so an empty one does not vanish. */
  customCategories: string[];
}

export function emptyWebsitesData(): WebsitesData {
  return { enrichment: {}, overrides: {}, customCategories: [] };
}

/**
 * A record with everything folded in: derived membership, cached AI metadata,
 * the owner's edits. This is what every view and the chat actually read.
 */
export interface Website extends WebsiteRecord {
  category: string;
  subcategory: string;
  /** Tags the owner sees: their edit, else AI + inherited, de-duped. */
  allTags: string[];
  products: string[];
  topics: string[];
  purpose: string;
  summary: string;
  searchTerms: string[];
  favorite: boolean;
  visits: number;
  lastVisitedAt?: string;
  /** null until it has been through the AI pass. */
  index: WebsiteEnrichment | null;
  status: IndexStatus | "pending";
}

/**
 * The browsing vocabulary. A fixed top level is what keeps a 500-site library
 * navigable; the subcategory underneath it is free text, so nothing has to be
 * forced into a box that does not fit.
 */
export const CATEGORIES = [
  "Suppliers & wholesale",
  "Printing & production",
  "Shopping & retail",
  "AI & automation",
  "Video & film",
  "Music & audio",
  "Design & creative",
  "Development & hosting",
  "Business & finance",
  "Marketing & social",
  "Learning & reference",
  "News & reading",
  "Tools & utilities",
  "Travel & places",
  "Health & home",
  "Personal & accounts",
  "Uncategorised",
] as const;

export const UNCATEGORISED = "Uncategorised";

/**
 * Snap a category onto the fixed vocabulary, forgivingly.
 *
 * Models do not reproduce a list exactly. One run came back with "AI
 * &automation" — one missing space — and an exact match put it beside "AI &
 * automation" as a SECOND category with one site in it, which is precisely the
 * mess a fixed top level exists to prevent. Comparison therefore ignores case,
 * spacing and punctuation. A genuinely new category the model invented is kept
 * as typed: the vocabulary is a strong default, not a cage.
 */
const loose = (v: string) => v.toLowerCase().replace(/[^a-z0-9]+/g, "");

export function canonicalCategory(value: string | undefined): string {
  const typed = (value ?? "").trim().replace(/\s+/g, " ");
  if (!typed) return UNCATEGORISED;
  const key = loose(typed);
  return CATEGORIES.find((c) => loose(c) === key) ?? typed;
}
