// ---------------------------------------------------------------------------
// The owner's email addresses, as things with a JOB.
//
// The owner's ask (Dec 30 2026): "i have like 15 emails and they all have a ton
// of spam … i need them to have purpose … spam email, businesss email, personal,
// banking emails, stoarge email, trading email, food channel email … some
// profiles and some content creator channels will have there own email for easy
// organization, logins etc. … it needs to be organized so my claude and agents
// md knows what the email is used for and who it belongs to and what should be
// going there."
//
// So a mailbox is not a row of text. It is four answers an agent can act on:
//
//   PURPOSE  — what this address is FOR
//   OWNER    — whose it is (a profile in the web, or a channel by name)
//   TAKES    — what SHOULD arrive here, so anything can be routed to it
//   AVOID    — what must never arrive here, so nothing is routed wrongly
//
// They live inside ProfilesData (`mail`), not in a store of their own, so the
// chat's propose-then-Save flow, Undo, cross-device sync and the agent view all
// work on them the day they are added, without a second set of machinery.
//
// Nothing here ever holds a password. `logins` names the SERVICE signed in with
// an address; the secret stays in the vault where it belongs.
// ---------------------------------------------------------------------------

/** What an address is for. `unsorted` is the honest state of a new one. */
export type PurposeId =
  | "personal"
  | "business"
  | "banking"
  | "trading"
  | "channel"
  | "storage"
  | "shopping"
  | "logins"
  | "social"
  | "legal"
  | "dev"
  | "spam"
  | "unsorted";

export interface PurposeDef {
  id: PurposeId;
  /** The owner's words for it. */
  title: string;
  /** One line: what this kind of address is for. */
  blurb: string;
  /** Lucide icon name. */
  icon: string;
  hue: number;
  /** What a box of this kind usually takes, offered when a new one is filed. */
  takes: string[];
  /** What must never land in a box of this kind. */
  avoid: string[];
  /** Words in an address, a label or a question that point here. */
  words: string[];
  /**
   * Money, identity or anything whose loss is not recoverable by asking for a
   * new password. A critical box is held to stricter rules: no signups, no
   * newsletters, a recovery path, and spam kept at zero.
   */
  critical?: boolean;
}

/**
 * The purposes, in the order they are shown. The owner named spam, business,
 * personal, banking, storage, trading and a channel email; the rest are the
 * ones that always turn up once fifteen addresses are laid out.
 */
export const PURPOSES: PurposeDef[] = [
  {
    id: "personal",
    title: "Personal",
    blurb: "Real people who know you. Family, friends, doctors, school.",
    icon: "heart",
    hue: 340,
    takes: ["Family and friends", "Doctors, school, appointments", "Anything a real person writes to you"],
    avoid: ["Signups and newsletters", "Anything you'd call marketing"],
    words: ["me", "personal", "home", "family", "private", "gmail", "mail"],
  },
  {
    id: "business",
    title: "Business",
    blurb: "A company's front door. Clients, suppliers, invoices, quotes.",
    icon: "briefcase",
    hue: 210,
    takes: ["Clients and customers", "Suppliers and quotes", "Invoices and orders", "Anything with the business name on it"],
    avoid: ["Personal mail", "Signups you made for yourself"],
    words: ["info", "contact", "hello", "sales", "support", "admin", "orders", "office", "shop", "studio", "prints", "printing", "co", "llc", "inc", "biz", "business", "work"],
  },
  {
    id: "banking",
    title: "Banking & money",
    blurb: "Banks, cards, tax, payouts. The address nobody else should know.",
    icon: "landmark",
    hue: 150,
    takes: ["Bank and card statements", "Tax and government money letters", "Payouts and payment processors"],
    avoid: ["Any signup at all", "Shopping", "Newsletters", "Anything you'd give to a website"],
    words: ["bank", "banking", "money", "finance", "financial", "pay", "payments", "payout", "tax", "irs", "invoice", "billing", "secure", "vault"],
    critical: true,
  },
  {
    id: "trading",
    title: "Trading",
    blurb: "Brokers, exchanges, prop firms, platform alerts.",
    icon: "trending-up",
    hue: 45,
    takes: ["Broker and exchange accounts", "Prop firm and funding letters", "Platform and withdrawal alerts"],
    avoid: ["Signups for anything that is not a broker", "Newsletters and signal groups", "Shopping"],
    words: ["trade", "trading", "trader", "fx", "forex", "broker", "mt4", "mt5", "crypto", "exchange", "prop", "funded", "markets", "invest"],
    critical: true,
  },
  {
    id: "channel",
    title: "Channel / creator",
    blurb: "One address per channel or persona, so a channel's mail stays its own.",
    icon: "video",
    hue: 280,
    takes: ["Platform mail for this channel", "Brand deals and sponsors", "Comments, strikes and policy notices", "Tools signed in as this channel"],
    avoid: ["Personal mail", "Another channel's mail", "Banking"],
    words: ["channel", "yt", "youtube", "tiktok", "ig", "instagram", "food", "cooking", "recipes", "gaming", "clips", "media", "creator", "content", "tv", "studio", "official"],
  },
  {
    id: "storage",
    title: "Storage & backups",
    blurb: "Drive and cloud space held under its own address, for the quota.",
    icon: "hard-drive",
    hue: 195,
    takes: ["Drive, iCloud, Dropbox and backup space", "Big file shares", "Quota and storage-full warnings"],
    avoid: ["Anything that needs answering", "Banking", "A channel's mail"],
    words: ["storage", "store", "backup", "backups", "drive", "files", "cloud", "archive", "photos", "dump", "space"],
  },
  {
    id: "shopping",
    title: "Shopping & deliveries",
    blurb: "Orders, tracking and the receipts you actually want to keep.",
    icon: "package",
    hue: 25,
    takes: ["Orders and receipts", "Delivery tracking", "Returns and warranties"],
    avoid: ["Banking", "Anything a real person writes to you"],
    words: ["shop", "shopping", "orders", "buy", "amazon", "ebay", "deliveries", "receipts", "deals"],
  },
  {
    id: "logins",
    title: "Logins & signups",
    blurb: "The address every website gets, so the important ones stay clean.",
    icon: "key-round",
    hue: 260,
    takes: ["Signups for apps, tools and websites", "Verification codes", "Password resets for non-critical accounts"],
    avoid: ["Banking", "Trading", "Anything a real person writes to you"],
    words: ["login", "logins", "signup", "signups", "accounts", "apps", "tools", "register", "verify", "noreply"],
  },
  {
    id: "social",
    title: "Social & dating",
    blurb: "Social and dating accounts, kept away from your name and your money.",
    icon: "users",
    hue: 320,
    takes: ["Social and dating accounts", "Notifications from them"],
    avoid: ["Banking", "Business", "Anything a client could see"],
    words: ["social", "dating", "tinder", "hinge", "bumble", "snap", "snapchat", "fb", "facebook", "x", "twitter"],
  },
  {
    id: "legal",
    title: "Legal & official",
    blurb: "Licences, registrations, insurance, court and landlord mail.",
    icon: "scale",
    hue: 220,
    takes: ["Licences and registrations", "Insurance", "Landlord, council and court letters", "Anything with a deadline on it"],
    avoid: ["Signups", "Newsletters", "Shopping"],
    words: ["legal", "official", "docs", "documents", "licence", "license", "insurance", "registration", "gov", "court", "landlord"],
    critical: true,
  },
  {
    id: "dev",
    title: "Dev & builds",
    blurb: "GitHub, hosting, API keys, deploy and error mail.",
    icon: "terminal",
    hue: 170,
    takes: ["GitHub, hosting and deploy mail", "API and key notices", "Error and uptime alerts"],
    avoid: ["Personal mail", "Banking"],
    words: ["dev", "developer", "build", "builds", "code", "git", "github", "api", "deploy", "server", "hosting", "tech", "admin"],
  },
  {
    id: "spam",
    title: "Spam catcher",
    blurb: "Deliberate junk drawer. Nothing in here ever needs reading.",
    icon: "trash-2",
    hue: 0,
    takes: ["Anything you must type an address into once", "Free trials and downloads", "Store loyalty signups"],
    avoid: ["Anything you would miss", "Anything with a code in it you need", "Any account you want to keep"],
    words: ["spam", "junk", "burner", "trash", "throwaway", "temp", "fake", "test", "newsletter", "newsletters", "promos"],
  },
  {
    id: "unsorted",
    title: "Not sorted yet",
    blurb: "A real address with no job yet. Give it one and it stops being a mess.",
    icon: "circle-help",
    hue: 220,
    takes: [],
    avoid: [],
    words: [],
  },
];

export const PURPOSE_BY_ID: Record<PurposeId, PurposeDef> = Object.fromEntries(PURPOSES.map((p) => [p.id, p])) as Record<PurposeId, PurposeDef>;

/** How buried a box is. The owner's "a ton of spam", as something countable. */
export type SpamLoad = "clean" | "some" | "heavy" | "drowning";

export const SPAM_LOADS: { id: SpamLoad; title: string; blurb: string }[] = [
  { id: "clean", title: "Clean", blurb: "Almost everything in here is wanted." },
  { id: "some", title: "Some junk", blurb: "A handful a day you scroll past." },
  { id: "heavy", title: "Heavy", blurb: "Most of what arrives is junk." },
  { id: "drowning", title: "Drowning", blurb: "You cannot find a real message in here." },
];

export interface SpamState {
  load: SpamLoad;
  /** Senders to unsubscribe from, in the owner's words. */
  unsubscribe: string[];
  /** Senders that must always get through, however aggressive the filters get. */
  allow: string[];
  /** Filters already set up, so the same one is not built twice. */
  filters: string[];
  /** ISO day the junk was last dealt with. */
  sweptAt?: string;
}

/** A service signed in with this address. NEVER a password — only the name. */
export interface Login {
  id: string;
  /** "Chase", "YouTube (Food channel)", "Vercel". */
  service: string;
  /**
   * Losing this account costs money or identity, so the box it is on has to be
   * treated as critical whatever its purpose says.
   */
  critical?: boolean;
  /** "the business card is on this one" — one short line. */
  note?: string;
}

export type MailboxRole = "primary" | "alias" | "retired";

// ----- storage drives ---------------------------------------------------------
//
// Some addresses exist only for their Google Drive: one already full of photos
// and files, the next one filling, another waiting its turn. Each such box
// carries a drive card — a name and a category the owner chose, where it sits
// in the fill order, and when it was last backed up. Live numbers (space used,
// the real backup date) come from the website's Drive backup when that account
// is connected there; what is typed here is the fallback and the owner's words.

export type DriveCategory = "photos" | "videos" | "files" | "documents" | "mixed" | "backups" | "channel";
export const DRIVE_CATEGORIES: { id: DriveCategory; title: string }[] = [
  { id: "photos", title: "Photos" },
  { id: "videos", title: "Videos" },
  { id: "files", title: "Files" },
  { id: "documents", title: "Documents" },
  { id: "mixed", title: "Photos, videos & files" },
  { id: "backups", title: "Website backups" },
  { id: "channel", title: "Channel footage" },
];

/** filling = new backups go here · full = keep, add nothing · standby = next in line · archive = old, kept to look at */
export type DriveState = "filling" | "full" | "standby" | "archive";
export const DRIVE_STATES: { id: DriveState; title: string; blurb: string }[] = [
  { id: "filling", title: "Filling", blurb: "New backups go here." },
  { id: "full", title: "Full", blurb: "Kept as it is. Nothing new goes in." },
  { id: "standby", title: "Next up", blurb: "Takes over when the filling drive is full." },
  { id: "archive", title: "Archive", blurb: "Old files kept to look through." },
];

export interface StorageDrive {
  /** The owner's name for it: "Overflow 02 · Videos". */
  name: string;
  category: DriveCategory;
  state: DriveState;
  /** Fill order: 1 is the oldest drive. */
  order?: number;
  /** What is in it, in words: "phone photos 2019–2023", "food channel raw footage". */
  holds: string[];
  /** Typed by hand when the account is not connected to the backup. GB. */
  usedGb?: number;
  limitGb?: number;
  /** YYYY-MM-DD, typed by hand. The backup's own date wins when it has one. */
  lastBackupAt?: string;
  /** The website's Drive backup writes to this account. */
  site?: boolean;
  note?: string;
}

export interface Mailbox {
  id: string;
  /** As the owner wrote it. Compared case-insensitively everywhere. */
  address: string;
  /** The owner's name for it: "Food channel email". Falls back to the address. */
  label: string;
  purpose: PurposeId;
  /** The profile in the web this belongs to (`#id`), when it is one of theirs. */
  ownerId?: string;
  /** Whose it is, in words, when there is no profile for it yet: "Food channel". */
  ownerName?: string;
  role: MailboxRole;
  /** What SHOULD arrive here. The routing rule an agent reads before sending. */
  takes: string[];
  /** What must never arrive here. */
  avoid: string[];
  logins: Login[];
  spam: SpamState;
  /** A box this one forwards into, so a chain is visible rather than guessed. */
  forwardsTo?: string;
  /** Boxes whose password reset lands here. */
  recovers?: string[];
  /** One line of anything else. */
  note?: string;
  status: "active" | "retired" | "compromised";
  /** Present when this address is used for its Google Drive storage. */
  drive?: StorageDrive;
  /** ISO day it was added here. */
  addedAt: string;
  /** ISO day the owner last confirmed it is still right. */
  checkedAt?: string;
}

/** A thing that is wrong with a box, in words the owner can act on. */
export interface MailIssue {
  /** Stable code so a fix can be tested: M1…M12. */
  code: string;
  /** How much it matters. `risk` is money or identity; `mess` is noise. */
  level: "risk" | "gap" | "mess";
  /** What is wrong, in one line. */
  text: string;
  /** The button's words, when there is one thing to press. */
  fix?: string;
}

/** Every change the chat or the page can make to the mail desk. */
export type MailChange =
  | {
      op: "add_mail";
      ref?: string;
      address: string;
      label?: string;
      purpose?: PurposeId;
      ownerId?: string;
      ownerName?: string;
      role?: MailboxRole;
      takes?: string[];
      avoid?: string[];
      note?: string;
      spamLoad?: SpamLoad;
    }
  | {
      op: "set_mail";
      mail: string;
      label?: string;
      purpose?: PurposeId;
      ownerId?: string;
      ownerName?: string;
      role?: MailboxRole;
      note?: string;
      address?: string;
      status?: Mailbox["status"];
      spamLoad?: SpamLoad;
      checkedAt?: string;
      forwardsTo?: string;
    }
  | { op: "mail_rule"; mail: string; list: "takes" | "avoid" | "unsubscribe" | "allow" | "filters"; add?: string[]; remove?: string[] }
  | { op: "mail_login"; mail: string; add?: { service: string; critical?: boolean; note?: string }[]; remove?: string[] }
  | { op: "remove_mail"; mail: string }
  /** Fill in or change a box's drive card. `clear` takes the card off. */
  | { op: "set_drive"; mail: string; drive?: Partial<StorageDrive>; clear?: boolean }
  // Internal: the exact drive card to put back on undo (null = none).
  | { op: "restore_drive"; mail: string; drive: StorageDrive | null }
  // Internal: only ever produced as the inverse of something above.
  | { op: "restore_mail"; index: number; mail: Mailbox };
