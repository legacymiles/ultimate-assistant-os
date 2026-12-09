// ---------------------------------------------------------------------------
// Recall — domain types.
// A personal RAG "second brain": capture anything, it auto-files + tags itself,
// then you find it by searching or by asking the agent (which can also act).
// Local-first (localStorage) now, structured so a Supabase + pgvector backend
// and a multi-user flip are a later switch, not a rewrite.
//
// A folder is a WORKSPACE, not just a filter: it holds typed sections
// (sub-folders, notes, to-dos, links, logins, servers & sites) that stay
// collapsed to one quiet line each until you put something in them.
// ---------------------------------------------------------------------------

export type ItemKind =
  | "note"
  | "link"
  | "image"
  | "file"
  | "drive"
  | "todo"
  | "credential"
  | "website";

export type ItemSource = "manual" | "drive" | "web";

/** Which section of a folder workspace an item belongs to. */
export type SectionId = "subfolders" | "notes" | "todos" | "links" | "logins" | "websites";

/**
 * Kind → section. Files (images, video, PDFs, docs) live in Links & Resources
 * alongside URLs, because "a thing I saved to refer back to" is one idea.
 */
export const SECTION_OF: Record<ItemKind, Exclude<SectionId, "subfolders">> = {
  note: "notes",
  todo: "todos",
  link: "links",
  image: "links",
  file: "links",
  drive: "links",
  credential: "logins",
  website: "websites",
};

export interface Attachment {
  name: string;
  /** MIME type or a friendly category. */
  type: string;
  size: number;
  /**
   * Small inline preview only (image thumbnail data URL). The full file lives
   * in IndexedDB under `fileId` — localStorage would blow its ~5MB quota on the
   * first PDF, let alone a video.
   */
  url?: string;
  /** IndexedDB key for the full blob. */
  fileId?: string;
  /**
   * Set once this device's copy has been freed because storage was filling up
   * and Drive was verified to hold the bytes (lib/dashboard/driveBackup/
   * offload.ts). `url` — the small inline preview — is deliberately kept, so a
   * gallery of offloaded photos still looks like a gallery; the full file is
   * fetched back from Drive on demand and never silently lost.
   */
  offloadedAt?: string;
  /** The Drive file holding the original once it has been offloaded. */
  driveFileId?: string;
  /** Opens that file in Drive in a browser. */
  driveUrl?: string;
  /** "image" | "video" | "pdf" | "doc" | "file" — drives the icon and whether we read it. */
  category?: string;
}

/**
 * AES-GCM ciphertext, both halves base64.
 * LEGACY: passwords used to be sealed under a master password. Nothing writes
 * this any more -- existing ones are imported into `password` from Settings.
 */
export interface Cipher {
  iv: string;
  ct: string;
}

export interface Item {
  id: string;
  title: string;
  /** The full captured text / notes (markdown or plain). */
  body: string;
  /** One-line AI/heuristic summary shown on cards. */
  summary: string;
  kind: ItemKind;
  source: ItemSource;
  /** For links + Drive files: the canonical URL. */
  url?: string | null;
  /** Owning folder, or null for the loose Inbox. */
  folderId: string | null;
  tags: string[];
  attachment?: Attachment | null;
  /** Drive file id (dedupe) when source === "drive". */
  driveId?: string | null;
  /** To-do completion. */
  done?: boolean;
  /**
   * Structured, searchable, PLAINTEXT fields — server host/ssh/provider,
   * site registrar/renewal, credential username/url. Never a password.
   */
  fields?: Record<string, string>;
  /**
   * The saved password on a credential, in the clear.
   * Deliberately readable: the whole point is that you can recover it later,
   * from the card or from Settings, without a second password to remember.
   * Never indexed by search (see `search.ts`) and never sent anywhere.
   */
  password?: string | null;
  /** LEGACY ciphertext, kept only so it can be imported into `password`. */
  secret?: Cipher | null;
  /**
   * Text read out of the thing itself — a PDF's contents, a .docx, a page's
   * readable body, a described image. This is what makes the RAG work: the
   * agent and the search index read this, not just the title you typed.
   * Video is stored but never extracted (see `extractStatus`).
   */
  extract?: string;
  /** "ok" | "pending" | "unsupported" | "failed" — surfaced on the row. */
  extractStatus?: "ok" | "pending" | "unsupported" | "failed";
  /** Person ids the vision pass recognised in a photo. */
  people?: string[];
  /**
   * The Jarvis identities (Profiles person ids) this picture is of — set when a
   * profile photo is copied into the library, and when Camera Autopilot files a
   * photo of someone it recognised. This is what ties a library picture to the
   * same person everywhere; it never makes the picture part of their profile.
   */
  identityIds?: string[];
  /** Set on the note that mirrors a profile into the folder tree. */
  profileId?: string | null;
  /** The photo category rule that filed it, when one did. */
  photoCategoryId?: string | null;
  /** Look-alike fingerprint of an image item; syncs, so duplicates are caught on every device. */
  fingerprint?: string;
  /**
   * True when this picture was built here from several uploads (a collage).
   * Kept so the duplicate check never measures a collage against a plain photo
   * — see findDuplicate in lib/recall/photos/fingerprint.ts.
   */
  composite?: boolean;
  /** Set once this photo has been copied to the Google Drive backup. */
  driveBackupId?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Folder {
  id: string;
  name: string;
  parentId: string | null;
  description?: string;
  /** True when created by the classifier rather than by hand. */
  autoGenerated: boolean;
  /** Optional accent for the folder tile, e.g. "brand" | "core" | "support". */
  accent?: string;
  /** Icon key from the folder icon set — chosen when the folder is created. */
  icon?: string;
  /**
   * Marks a folder the app itself manages. "photos" is the camera-roll root:
   * it keeps its own warm palette everywhere it appears and opens the Photos
   * surface instead of the ordinary workspace, so renaming it does not quietly
   * turn it back into a normal folder.
   */
  role?: "photos";
  /** The Jarvis identity (Profiles id) this folder belongs to, when it is a person's folder. */
  identityId?: string;
  /**
   * Which sections this folder shows. Undefined on older folders, which is why
   * `visibleSections` also forces on any section that actually holds something —
   * turning a section off must never hide data.
   */
  sections?: SectionId[];
  createdAt: string;
}

/** Canonical order for the section stack and the add-section menu. */
export const SECTION_ORDER: SectionId[] = ["subfolders", "notes", "todos", "links", "logins", "websites"];

// ----- Profiles ------------------------------------------------------------
// A profile is a first-class subject — a person or a business — that owns a
// folder, a memory node, its own structured fields, and any number of accounts.
// The folder is where the durable record lives; the profile is how you read it
// at a glance. Both are written together so they can never disagree.

export type ProfileKind = "person" | "business";

export type ProfileRole =
  | "self"
  | "child"
  | "partner"
  | "relative"
  | "friend"
  | "client"
  | "vendor"
  | "other";

/** Kept deliberately small: each type gets a different input + display. */
export type ProfileFieldType =
  | "text"
  | "email"
  | "phone"
  | "date"
  | "ssn"
  | "number"
  | "money"
  | "url"
  | "login"
  | "secret"
  | "note";

export interface ProfileField {
  id: string;
  label: string;
  /** Empty string is meaningful — it is a placeholder waiting to be filled. */
  value: string;
  type: ProfileFieldType;
  /** Masked in the UI and never copied into the searchable folder note. */
  sensitive?: boolean;
  /** One line explaining why it matters or where to find it. */
  hint?: string;
}

export type ProfileAccountKind =
  | "account"
  | "brokerage"
  | "retirement"
  | "crypto"
  | "domain"
  | "hosting"
  | "saas"
  | "subscription"
  | "other";

/**
 * How a balance/renewal number gets refreshed.
 *
 * "manual" is the honest default: you type the number. "json" points at a
 * read-only endpoint that returns JSON, and the server proxies it (no CORS,
 * no key in the browser). Plaid-style connectors are a later addition behind
 * this same field rather than a different data model.
 */
export type ProfileLiveProvider = "manual" | "json";

export interface ProfileAccountLive {
  provider: ProfileLiveProvider;
  /** Read-only JSON URL, fetched through /api/recall stage "live". */
  endpoint?: string;
  /** Dot path into the JSON, e.g. "data.balance". Empty = first number found. */
  jsonPath?: string;
  /** Display currency for the number. */
  currency?: string;
  status?: "connected" | "manual" | "error";
  syncedAt?: string;
  note?: string;
}

export interface ProfileAccount {
  id: string;
  label: string;
  /** Bank, broker, registrar, host, SaaS vendor… */
  provider?: string;
  kind: ProfileAccountKind;
  openedDate?: string;
  renewalDate?: string;
  /**
   * Set when the account stopped being live. A cancelled subscription is not
   * deleted — the owner still needs to know they HAD it, what it cost and
   * when it ended — so it is closed in place and the UI greys it instead.
   */
  closedDate?: string;
  login?: string;
  /** Stored in the browser, like a Dashboard login. Never indexed or synced to AI. */
  password?: string;
  url?: string;
  accountNumber?: string;
  /** Most recent balance / amount, as typed or pulled. */
  value?: string;
  currency?: string;
  live?: ProfileAccountLive;
  notes?: string;
  /** Optional Dashboard credential item created alongside this account. */
  itemId?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Profile {
  id: string;
  kind: ProfileKind;
  /** People only (owner, son, partner…). Businesses leave this undefined. */
  role?: ProfileRole;
  displayName: string;
  legalName?: string;
  /** A person's one-liner or a business's tagline. */
  headline?: string;
  /** Square, compressed data URL. Kept small enough for localStorage. */
  avatar?: string;
  accent?: string;
  /** The folder that owns this record. Always set on creation. */
  folderId: string | null;
  /** The searchable note that mirrors the profile into the folder tree. */
  itemId?: string | null;
  fields: ProfileField[];
  accounts: ProfileAccount[];
  tags: string[];
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface RecallData {
  folders: Folder[];
  items: Item[];
  profiles: Profile[];
}

/** What the classifier proposes for a freshly captured item. */
export interface Classification {
  title: string;
  summary: string;
  /** Folder path from root, e.g. ["Game Dev", "Engines"]. Created if missing. */
  folderPath: string[];
  tags: string[];
  engine: "ai" | "heuristic";
}

export interface ScoredItem {
  item: Item;
  score: number;
}

export interface SearchResult {
  items: ScoredItem[];
  folders: Folder[];
  tags: string[];
  profiles: Profile[];
}

// ----- Agent -------------------------------------------------------------

/** A mutating action the agent proposes; executed client-side after confirm. */
export type AgentAction =
  | { type: "create_folder"; path: string[] }
  | { type: "move_item"; itemId: string; path: string[] }
  /** Bulk move — "put these five bots in FX Bots" is one action, one confirm. */
  | { type: "move_items"; itemIds: string[]; path: string[] }
  | { type: "add_tags"; itemId: string; tags: string[] }
  | { type: "remove_tags"; itemId: string; tags: string[] }
  | { type: "create_note"; title: string; body: string; path: string[]; tags: string[]; reason?: string }
  | { type: "rename_item"; itemId: string; title: string }
  | { type: "edit_note"; itemId: string; body: string }
  | { type: "rename_folder"; folderId: string; name: string }
  /** Move a whole folder (and everything under it) under another path. */
  | { type: "move_folder"; folderId: string; path: string[] }
  /** Fold one folder's contents into another, then remove the empty source. */
  | { type: "merge_folders"; sourceId: string; targetPath: string[] }
  | { type: "delete_item"; itemId: string }
  /** Folder delete removes its subfolders and their items too. */
  | { type: "delete_folder"; folderId: string }
  // ----- calendar ---------------------------------------------------------
  // The assistant reads the calendar as context and writes to it the same way
  // it writes to the knowledge base: as a proposal the user confirms.
  | {
      type: "create_event";
      title: string;
      /** Local day, "YYYY-MM-DD". */
      date: string;
      /** Local "HH:MM", or null for all-day. */
      time?: string | null;
      endTime?: string | null;
      location?: string;
      notes?: string;
      /** Minutes before the start. */
      reminders?: number[];
    }
  | {
      type: "update_event";
      eventId: string;
      title?: string;
      date?: string;
      time?: string | null;
      location?: string;
      notes?: string;
      reminders?: number[];
    }
  | { type: "delete_event"; eventId: string }
  // ----- photos -----------------------------------------------------------
  /** Register someone so their photos can be recognised and filed. */
  | { type: "add_person"; name: string; role: string }
  // ----- profiles ---------------------------------------------------------
  /**
   * A profile is created with its folder and folder-note in one step. Fields
   * the model does not know are written as empty placeholders rather than
   * invented, and the UI shows exactly which ones are still missing.
   */
  | {
      type: "create_profile";
      kind: ProfileKind;
      displayName: string;
      role?: string;
      fields?: { label: string; value: string; type?: ProfileFieldType }[];
      accounts?: {
        label: string;
        provider?: string;
        kind?: string;
        openedDate?: string;
        renewalDate?: string;
        login?: string;
        value?: string;
        currency?: string;
        url?: string;
      }[];
      tags?: string[];
    }
  | { type: "update_profile_field"; profileId: string; label: string; value: string }
  | {
      type: "add_profile_account";
      profileId: string;
      label: string;
      provider?: string;
      kind?: string;
      openedDate?: string;
      renewalDate?: string;
      login?: string;
      value?: string;
      currency?: string;
      url?: string;
      notes?: string;
    }
  /**
   * Correct an account already on file. Without this the capture layer could
   * only ever ADD, so a changed price or a corrected renewal date would have
   * to arrive as a second account beside the first.
   */
  | {
      type: "update_profile_account";
      profileId: string;
      accountId: string;
      patch: {
        label?: string;
        provider?: string;
        openedDate?: string;
        renewalDate?: string;
        url?: string;
        value?: string;
        currency?: string;
        notes?: string;
      };
    }
  /**
   * Close an account without deleting it. "I cancelled that" is the case a
   * record system has to get right: adding a second truth beside the first
   * leaves the owner with two, and deleting it loses what they used to pay.
   */
  | { type: "close_profile_account"; profileId: string; accountId: string; closedDate: string }
  | { type: "delete_profile"; profileId: string };

/** Actions that remove or overwrite something get a louder confirmation. */
export const DESTRUCTIVE_ACTIONS: ReadonlySet<AgentAction["type"]> = new Set([
  "delete_item",
  "delete_folder",
  "merge_folders",
  "edit_note",
  "delete_event",
  "delete_profile",
]);

export interface AgentReply {
  answer: string;
  /** Item ids the answer draws from — rendered as source chips. */
  citations: string[];
  actions: AgentAction[];
  /** ai = a model answered; heuristic = no AI configured; error = the AI call failed. */
  engine: "ai" | "heuristic" | "error";
  /** Which model answered, e.g. "claude-subscription:claude-opus-5-5". */
  model?: string;
  /** Which half of the shared harness answered. */
  brain?: "subscription" | "cloud";
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  citations?: string[];
  actions?: AgentAction[];
  /** Marks actions the user already confirmed/dismissed so chips settle. */
  actionState?: "pending" | "applied" | "dismissed";
  engine?: "ai" | "heuristic" | "error";
  model?: string;
  brain?: "subscription" | "cloud";
}
