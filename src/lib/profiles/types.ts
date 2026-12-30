// ---------------------------------------------------------------------------
// Profiles — the shape of the owner's web of people, businesses and jobs.
//
// A profile has ONE home (the parent whose `children` lists it, which decides
// its path) and may be LINKED inside any other profile (`links`). That is what
// "webbed folders" means: My Son lives on the home screen and also shows up
// inside My Profile, without being two copies.
//
// A profile holds four kinds of thing and nothing else: profiles inside it,
// sections of label/value rows, photos and videos, and links. Sections exist
// only when they have rows — there are no empty placeholders anywhere.
// ---------------------------------------------------------------------------

import type { MailChange, Mailbox } from "./mail/types";

/** People are round, everything else is square. */
export type NodeKind = "person" | "thing";

export interface Item {
  id: string;
  /** The label: "Gas code", "Supplier email". */
  k: string;
  /** The value, always as the owner would read it. */
  v: string;
  /** Codes, serials, account numbers: hidden until tapped. */
  secret?: boolean;
  /**
   * Never put in any prompt — not the harness, not the cloud. Set on what the
   * Life record marks sensitive (SSN and the like) and on imported passwords.
   * The owner can still see and copy it here.
   */
  noAi?: boolean;
  /** ISO yyyy-mm-dd when the row is a date, so "next up" can be worked out. */
  date?: string;
  /** Dollars, when the row is a purchase or an expense. */
  money?: number;
  /** A short second line ("Oct 30", "from Blank Supply Co."). */
  meta?: string;
}

export interface Section {
  id: string;
  title: string;
  /** A lucide icon name (kebab-case) — see components/profiles/icons. */
  icon?: string;
  items: Item[];
}

export interface Media {
  id: string;
  kind: "photo" | "video";
  /** A data: URL for the owner's own uploads. Absent on the examples. */
  src?: string;
  /** Example media only: a palette key the placeholder art is painted from. */
  scene?: string;
  caption: string;
  date?: string;
  /** "0:24" for a video. */
  dur?: string;
  /** The Dashboard (Recall) image item this upload was mirrored into. */
  recallItemId?: string;
  /** Read live from the Dashboard's Photos/Folders, not stored here. */
  fromRecall?: boolean;
  /**
   * How it got into this profile. "upload" (the default) was added here;
   * "library" was explicitly picked from the Images library inside this
   * profile. Both are the owner's choice made IN the profile, which is what
   * makes them eligible to be a profile picture or a face reference — a
   * picture that only sits in the Images library never is.
   */
  origin?: "upload" | "library";
  /**
   * Authorized face reference for recognition (Camera Autopilot, identifying a
   * dropped photo). Only ever set from inside the profile, and only counts
   * while the person's `faceConsent` is granted.
   */
  ref?: boolean;
  /**
   * Where this photo got to on its way to face recognition. Absent on a photo
   * nobody has been asked about yet, which is exactly what makes it a
   * candidate — see lib/identity/enroll.
   */
  faceAsk?: FaceAsk;
}

/**
 * A profile photo offered to face recognition, and what came of it.
 *
 * Every photo added to a person's profile is offered: a picture of them is no
 * use to Camera Autopilot while it sits in the gallery unflagged. But a profile
 * also collects logos, screenshots, school letters and the dog, so the owner
 * confirms before anything becomes biometric data. Vision reads each picture
 * first and pre-ticks the clear faces, so confirming is a glance, not a chore.
 */
export interface FaceAsk {
  /** "pending" is waiting on the owner; "declined" is a no, never asked again. */
  state: "pending" | "declined";
  /** What vision made of it: one clear face, several faces, or not a face at all. */
  read?: "face" | "group" | "notface" | "unknown";
  /** The one line shown with the picture ("a company logo, no face"). */
  why?: string;
  at: string;
}

/**
 * Permission to use this person's face for recognition. Nothing is enrolled
 * without it; revoking it deletes the face data derived from their photos.
 */
export interface FaceConsent {
  granted: boolean;
  /** When it was last switched on or off (ISO). */
  at: string;
  /** "owner" — switched on in Profiles; "carried" — brought over from the Photos tab's own reference faces. */
  by: "owner" | "carried";
}

/**
 * Where a profile lives in the Dashboard (Recall) — the Folders, Memory and
 * Photos tabs. Profiles writes its own folder, a searchable note mirroring its
 * details, and a Photos sub-folder for what is uploaded here, so those tabs
 * always show the same profile.
 */
export interface RecallLink {
  folderId?: string;
  noteId?: string;
  photosFolderId?: string;
  /** The Dashboard profile this one was imported from, when it was. */
  profileId?: string;
}

/**
 * How somebody sounds and how they write — the other half of a profile's
 * identity, next to the photo.
 *
 * Both start EMPTY, on purpose. An empty voice slot and an empty writing slot
 * are the whole point: they are the two things Jarvis cannot guess and must be
 * given. Nothing here is ever invented — no read exists until there is a real
 * sample, and the read says which sample it came from.
 */
export interface VoiceSample {
  /** A data: URL of the recording made in the profile. The owner's own audio. */
  src: string;
  /** "audio/webm;codecs=opus" — whatever the browser recorded in. */
  mime: string;
  /** Seconds, measured from the recording, not asked for. */
  secs: number;
  /**
   * What was said, from the browser's own speech recognition (free, on-device,
   * the same engine as talk-to-type). Absent when the browser has none — then
   * the sample is audio with no read, and the screen says so rather than
   * inventing one.
   */
  said?: string;
  at: string;
  read?: StyleRead;
}

/** Something the person actually wrote, in their own words. */
export interface WritingSample {
  /** The text. Theirs, pasted or typed in the profile. */
  text: string;
  /** Where it came from, in their words: "an email to my supplier". */
  from?: string;
  at: string;
  read?: StyleRead;
}

/**
 * What was read out of a sample. `measured` is arithmetic over the words and
 * is always true; `says` is prose a model wrote about it and may be absent.
 * `of` ties the read to the sample it came from, so a replaced sample cannot
 * keep an old read alive.
 */
export interface StyleRead {
  /** The one line a prompt carries: "short sentences, no exclamation marks". */
  line: string;
  /** Longer prose from a model. Absent with no key — the line still works. */
  says?: string;
  /** The arithmetic, so the screen can show its working. */
  measured: StyleMetrics;
  /** Fingerprint of the sample this read is of. */
  of: string;
  at: string;
}

/** Arithmetic over a sample. No model, no guessing, always available. */
export interface StyleMetrics {
  words: number;
  sentences: number;
  /** Words per sentence, one decimal. */
  perSentence: number;
  /** Per 100 words, rounded. */
  contractions: number;
  exclamations: number;
  questions: number;
  emoji: number;
  /** SHOUTED words per 100. */
  shouted: number;
  /** "I", "me", "my" per 100 words. */
  firstPerson: number;
  /** "maybe", "I think", "sort of" per 100 words. */
  hedges: number;
  /** Words per second — spoken samples only. */
  pace?: number;
}

/**
 * Permission to make a synthetic copy of this voice at a provider.
 *
 * OFF until the owner switches it on, and switching it on is the only thing
 * that lets a recording leave this machine. Granting it names the provider, so
 * "I agreed to this" is never a question about which company has the audio.
 */
export interface CloneConsent {
  granted: boolean;
  /** The provider the owner agreed to, e.g. "ElevenLabs". Empty while off. */
  provider?: string;
  /** When it was last switched on or off (ISO). */
  at: string;
  /** The sample they agreed to send, so a new recording needs a new yes. */
  of?: string;
}

export interface ProfileNode {
  id: string;
  name: string;
  kind: NodeKind;
  /** "Person", "Business", "Teacher" — the small word over the name. */
  label: string;
  /** The one line under the name. */
  sub: string;
  icon?: string;
  initials?: string;
  /** Only top-level profiles usually set this; everything inside inherits. */
  hue?: number;
  /** Profiles that live here (their home). */
  children: string[];
  /** Profiles that live elsewhere but are shown here too. */
  links: string[];
  sections: Section[];
  media: Media[];
  /** Other words the owner uses for it: "teacher", "the shop", "work". */
  aliases?: string[];
  /** When true, Jarvis never searches or edits it. */
  hidden?: boolean;
  archived?: boolean;
  /** Seeded example, not the owner's own. */
  example?: boolean;
  /** Questions this page suggests in the bar. */
  asks?: string[];
  /** A small square photo (data URL), shown in place of initials. */
  avatar?: string;
  /** The profile media chosen as the primary profile picture; `avatar` is cut from it. */
  primaryMediaId?: string;
  /** Face recognition permission (people only). */
  faceConsent?: FaceConsent;
  /** How they sound. Empty until they record something here. */
  voice?: VoiceSample;
  /** How they write. Empty until they give a sample of their own words. */
  writing?: WritingSample;
  /** Permission to clone the voice at a provider. Off unless explicitly granted. */
  voiceClone?: CloneConsent;
  recall?: RecallLink;
  /** Life record field key → the row it lives in here (My Profile only). */
  recordKeys?: Record<string, string>;
}

/** A fact Jarvis remembered that does not belong in a section yet. */
export interface MemoryNote {
  id: string;
  about: string;
  k: string;
  v: string;
}

/** One saved change set, with what undoes it. */
export interface LogEntry {
  id: string;
  at: number;
  text: string;
  /** "MY SON › SCHOOL" */
  where: string;
  hue: number;
  undo: Change[];
  undone?: boolean;
  /**
   * What to put back in the Life record if this is undone.
   *
   * A row that came from the Life record is removed from BOTH, or the record
   * puts it straight back on the next page load (see recordLink.ts). Undo has
   * to carry the record half too, or "Undo" would restore the row and leave
   * the detail missing from the record it was filling forms from.
   */
  record?: RecordUndo;
}

/** The Life record values a removal took out, and where they came from. */
export interface RecordUndo {
  /** field key → the value it held. */
  fields?: Record<string, string>;
  /** group id → the whole entry, as it was. */
  entries?: { group: string; entry: unknown }[];
}

export interface ProfilesData {
  version: 1;
  nodes: Record<string, ProfileNode>;
  memory: MemoryNote[];
  log: LogEntry[];
  /**
   * The owner's email addresses, each with a job (see mail/types.ts). Optional
   * because every blob saved before Dec 30 2026 has none; an absent list reads
   * as an empty desk everywhere.
   */
  mail?: Mailbox[];
  /** True while the seeded examples are still in. */
  examples: boolean;
  /** Sources already imported once ("recall:<id>"), so they never import twice. */
  imported?: string[];
  settings: {
    /** Hide `secret` values until tapped. */
    mask: boolean;
    /** Which brain answers: the PC harness first, then the cloud, then offline. */
    brain: "auto" | "harness" | "cloud" | "offline";
  };
}

// --- changes ---------------------------------------------------------------

/**
 * Everything Jarvis (or the owner) can do to the profiles. A change set is an
 * ordered list of these; `add_node` may carry a `ref` such as "new:1" that
 * later changes in the same set use in place of an id that does not exist yet.
 */
export type Change =
  | { op: "add_node"; ref?: string; parent: string; name: string; kind?: NodeKind; label?: string; sub?: string; icon?: string; initials?: string }
  | { op: "add_item"; node: string; section: string; k: string; v: string; secret?: boolean; date?: string; money?: number; meta?: string }
  | { op: "set_item"; item: string; v: string; date?: string }
  | { op: "remove_item"; item: string }
  // The owner's own privacy flip on one row. Never from a brain: a model
  // must not be able to un-hold the number it is being kept away from.
  | { op: "hold_item"; item: string; secret?: boolean; noAi?: boolean }
  | { op: "move_node"; node: string; parent: string }
  | { op: "link_node"; node: string; into: string }
  | { op: "rename_node"; node: string; name?: string; sub?: string }
  | { op: "archive_node"; node: string }
  | { op: "add_media"; node: string; media: Media[] }
  | { op: "remember"; about: string; k: string; v: string }
  // Internal: only ever produced as the inverse of something above.
  | { op: "delete_node"; node: string }
  | { op: "restore_node"; node: string }
  | { op: "unlink_node"; node: string; into: string }
  | { op: "restore_item"; node: string; section: string; sectionIndex: number; index: number; item: Item; sectionTitle: string; sectionIcon?: string; recordKey?: string }
  | { op: "remove_media"; node: string; ids: string[] }
  | { op: "forget"; id: string }
  // The page's own settings edits (colour, icon, privacy) — never from a brain.
  | { op: "patch_node"; node: string; patch: Partial<Pick<ProfileNode, "hue" | "icon" | "initials" | "hidden" | "aliases" | "avatar" | "primaryMediaId" | "faceConsent" | "voice" | "writing" | "voiceClone">> }
  // Flags on one photo the owner set inside the profile (face reference).
  | { op: "patch_media"; node: string; media: string; patch: Partial<Pick<Media, "ref" | "caption" | "faceAsk">> }
  // The email desk. Same proposal-then-Save flow as everything above.
  | MailChange;

/** What a brain hands back: words, plus anything it wants the page to do. */
export interface AgentActions {
  changes?: Change[];
  /** Item or node ids the answer came from. */
  sources?: string[];
  /**
   * Web pages a researched answer came from. Separate from `sources` because
   * these are not the owner's own records: they are shown as links, and are
   * never written into a profile unless the owner asks for that.
   */
  links?: { title: string; url: string }[];
  /** Show photos of this node. */
  media?: string;
  /** Fly the page to this node. */
  open?: string;
  /** Quick replies. */
  chips?: string[];
}

export interface AgentReply {
  text: string;
  actions: AgentActions;
  /** Which brain answered, for the small label under the message. */
  by: "harness" | "cloud" | "offline";
}
