// ---------------------------------------------------------------------------
// Social Personas — posting agents, filed under a nickname.
//
// A NICKNAME is the job ("Trolling agent", "Fitness influencer"); under it sit
// one or more PERSONAS, each a character with its own username, profile
// picture and about-me document. The about-me is not decoration: it is injected
// verbatim into every generation call, which is what keeps a character in
// character across months of posts, and every generated artefact records which
// version of it was in force — so a change in voice can be traced to the edit
// that caused it.
//
// The whole board is one JSON blob (see store.ts) synced through app_state.
// OAuth tokens are NOT in here: they live server-side in server_docs, keyed by
// `Account.connectionId`, so a copy of this blob never carries a credential.
// ---------------------------------------------------------------------------

export type SocialPlatform = "tiktok" | "instagram" | "facebook";

export const SOCIAL_PLATFORMS: SocialPlatform[] = ["tiktok", "instagram", "facebook"];

export const PLATFORM_NAME: Record<SocialPlatform, string> = {
  tiktok: "TikTok",
  instagram: "Instagram",
  facebook: "Facebook",
};

export interface Account {
  id: string;
  platform: SocialPlatform;
  handle: string;
  url: string;
  /** Set once the account is connected through the platform's own login. */
  connectionId?: string;
  displayName?: string;
  followers?: number | null;
  lastSyncAt?: string;
}

export interface PostStats {
  /** Facebook: post_impressions_unique — the people who actually saw it. */
  views?: number | null;
  likes?: number | null;
  comments?: number | null;
  shares?: number | null;
}

/** One piece of content the persona has posted, and what the AI read from it. */
export interface Post {
  id: string;
  platform: SocialPlatform | "youtube" | "other";
  url: string;
  /** The platform's own id, used to de-duplicate re-syncs. */
  externalId?: string;
  caption: string;
  thumbnail?: string | null;
  postedAt?: string | null;
  addedAt: string;
  stats?: PostStats;
  /** How it got here. */
  source: "sync" | "link" | "manual" | "agent";
  /** Filled by the analyzer. */
  title?: string;
  format?: string;
  topic?: string;
  hook?: string;
  summary?: string;
  /** True when a model actually watched the video, not just read the caption. */
  watched?: boolean;
  analyzedAt?: string;
  /** Set when the agent wrote this post — closes the loop, so a result can be
   *  attributed to the exact creative decision that was being tested. */
  fromIdeaId?: string;
  leverKeys?: string[];
  basedOnLessonVersion?: number;
  aboutMeVersion?: number;
}

/** What the AI knows about the persona, built from the profile + posts. */
export interface Brain {
  summary: string;
  pillars: string[];
  whatWorks: string[];
  voice: string;
  gaps: string[];
  updatedAt: string;
  postCount: number;
  /** "ai" = written by a model; "heuristic" = offline keyword pass. */
  by: "ai" | "heuristic";
}

export type IdeaStatus = "new" | "saved" | "made" | "skipped";

/** Why this idea is in today's batch. The split is enforced, not suggested. */
export type IdeaRole = "exploit" | "explore" | "wildcard";

export interface Idea {
  id: string;
  title: string;
  hook: string;
  format: string;
  outline: string[];
  why: string;
  platform: SocialPlatform | "any";
  status: IdeaStatus;
  /** The ready-to-post caption, for a text or image post. */
  caption?: string;
  /** The agent's own first comment — a lever in its own right. */
  firstComment?: string;
  /** Which levers this idea is testing, so the review can attribute it. */
  leverKeys?: string[];
  role?: IdeaRole;
  /** The lesson set and character version in force when it was written. */
  basedOnLessonVersion?: number;
  aboutMeVersion?: number;
  /** Set when the policy guard refused it. Shown with the reason, never
   *  silently dropped — a silent filter looks like the agent going quiet. */
  blockedReason?: string;
}

export interface IdeaDay {
  /** Local calendar day, YYYY-MM-DD. */
  date: string;
  ideas: Idea[];
  by: "ai" | "heuristic";
}

export interface ChatMsg {
  role: "user" | "assistant";
  content: string;
  at: string;
}

// --- the self-improvement loop ---------------------------------------------

/**
 * The dimensions a post can be sliced on — closed, so the taxonomy cannot
 * fragment into free text and stay groupable. A lever is `dim:value`.
 */
export type LeverDim =
  | "format"
  | "hookType"
  | "topic"
  | "media"
  | "postSlot"
  | "captionLen"
  | "ctaStyle"
  | "firstComment"
  | "emoji";

export const LEVER_DIMS: LeverDim[] = [
  "format",
  "hookType",
  "topic",
  "media",
  "postSlot",
  "captionLen",
  "ctaStyle",
  "firstComment",
  "emoji",
];

export const LEVER_DIM_NAME: Record<LeverDim, string> = {
  format: "Format",
  hookType: "Hook type",
  topic: "Topic",
  media: "Media",
  postSlot: "Post time",
  captionLen: "Caption length",
  ctaStyle: "How it closes",
  firstComment: "Seeded first comment",
  emoji: "Emoji",
};

/** Closed value sets. `format` and `topic` come from the library and the
 *  analyzer, so they are open by design and validated as slugs instead. */
export const LEVER_VALUES: Partial<Record<LeverDim, string[]>> = {
  hookType: ["question", "false-claim", "command", "list", "confession", "challenge"],
  media: ["plain-text", "text-on-image", "photo", "bad-photoshop", "carousel", "reel", "link"],
  postSlot: [
    "early-weekday",
    "mid-weekday",
    "evening-weekday",
    "late-weekday",
    "early-weekend",
    "mid-weekend",
    "evening-weekend",
    "late-weekend",
  ],
  captionLen: ["to-12w", "13-30w", "31-60w", "over-60w"],
  ctaStyle: ["none", "implicit-disagreement", "open-question", "deliberate-error"],
  firstComment: ["yes", "no"],
  emoji: ["0", "1", "2-plus"],
};

/**
 * How much the data has earned the right to be believed.
 *
 * `prior` is the format library's stated assumption with no data behind it, and
 * it is shown as an assumption so the owner can tell a belief from a finding.
 */
export type LeverTier = "prior" | "unproven" | "emerging" | "proven" | "proven-loser";

export const TIER_NAME: Record<LeverTier, string> = {
  prior: "assumed",
  unproven: "too early",
  emerging: "emerging",
  proven: "proven",
  "proven-loser": "proven loser",
};

/** One lever's measured effect, after deconfounding and shrinkage. */
export interface LeverEffect {
  /** "format:deliberately-wrong-fact" — stable across runs. */
  key: string;
  dim: LeverDim;
  value: string;
  label: string;
  /** Matured posts carrying this lever. */
  n: number;
  /** Shrunk, deconfounded effect in score units (baseline 0). */
  effect: number;
  /** 90% interval on that effect. Ranking uses ciLo, never the mean. */
  ciLo: number;
  ciHi: number;
  tier: LeverTier;
  evidencePostIds: string[];
}

/** One thing the agent believes, in a sentence, with its proof attached. */
export interface Lesson {
  id: string;
  key: string;
  dim: LeverDim;
  value: string;
  label: string;
  effect: number;
  n: number;
  ciLo: number;
  ciHi: number;
  tier: LeverTier;
  /** Plain English, one sentence. This is what the owner reads. */
  statement: string;
  evidencePostIds: string[];
  source: "data" | "prior" | "owner";
  /** The lesson this one replaced, so a change of mind is traceable. */
  supersedesId?: string;
  createdAt: string;
}

/**
 * One immutable snapshot of everything the agent believes.
 *
 * Append-only: nothing is overwritten, and the DIFF between two versions is the
 * visible self-improvement. Without that the loop is a black box claiming to
 * have learned something.
 */
export interface LessonSet {
  version: number;
  generatedAt: string;
  day: string;
  lessons: Lesson[];
  postsConsidered: number;
  postsScored: number;
  /** Too young or too little reach to score yet — shown, never hidden. */
  postsMaturing: number;
  /** Median engagement rate as a percentage, for the owner's eyes. */
  baselineRate: number;
  /** Median composite score, the series behind the "is it improving?" chart. */
  medianScore: number;
  diff: {
    learned: string[];
    changedMind: string[];
    promoted: string[];
    retired: string[];
  };
  note: string;
}

/** A post the agent has written and wants to publish. */
export type QueueStatus = "draft" | "approved" | "posted" | "failed";

export interface QueuedPost {
  id: string;
  platform: SocialPlatform;
  /** The caption exactly as it will go out. */
  message: string;
  /** Posted as the Page's own first comment once the post is live. */
  firstComment?: string;
  linkUrl?: string;
  imageUrl?: string;
  /** ISO. The slot the agent picked from what the time lever says. */
  scheduledFor: string;
  status: QueueStatus;
  fromIdeaId?: string;
  leverKeys: string[];
  basedOnLessonVersion?: number;
  aboutMeVersion?: number;
  createdAt: string;
  /** Filled once it is live. */
  externalId?: string;
  permalink?: string;
  postedAt?: string;
  /** Plain English, never a Graph API code. */
  error?: string;
}

/** The objective and the gates. Per persona, because a trolling agent wants
 *  comments and a fitness influencer wants saves and shares. */
export interface LearnSettings {
  wComments: number;
  wShares: number;
  wLikes: number;
  /** A post is not scored until it has had this long to be seen. */
  minAgeHours: number;
  /** Nor until this many people have seen it. */
  reachFloor: number;
  /** Idea slots per batch that must test something untested. Never 0. */
  exploreFloor: number;
}

export const DEFAULT_LEARN: LearnSettings = {
  wComments: 0.5,
  wShares: 0.35,
  wLikes: 0.15,
  minAgeHours: 48,
  reachFloor: 300,
  exploreFloor: 1,
};

/** What the agent is allowed to do on its own.
 *
 *  `autoPublish` ships OFF and stays off until the owner turns it on: posting
 *  is an effect outside the app, and the house rule is that those are confirmed
 *  first (checklist S7). Everything else here reads and drafts, which is safe. */
export interface Autopilot {
  /** Write a fresh idea set once per local day. */
  dailyIdeas: boolean;
  /** Re-score engagement and re-derive the lessons on every open and sync. */
  learnFromEngagement: boolean;
  /** Turn the day's best ideas into ready-to-post drafts. */
  draftPosts: boolean;
  /** Publish an approved draft when its slot arrives, without asking again. */
  autoPublish: boolean;
  postsPerDay: number;
  /** Local HH:MM slots the agent aims for. */
  slots: string[];
  /** Local day the daily run last completed, so it runs once, not per load. */
  lastRunDay?: string;
}

export const DEFAULT_AUTOPILOT: Autopilot = {
  dailyIdeas: true,
  learnFromEngagement: true,
  draftPosts: true,
  autoPublish: false,
  postsPerDay: 2,
  slots: ["08:30", "19:00"],
};

/** One saved state of the character document. */
export interface AboutMeVersion {
  version: number;
  at: string;
  markdown: string;
}

export interface Persona {
  id: string;
  /** The job this persona does, and the shelf it is filed under. Several
   *  personas can share one nickname. */
  nickname: string;
  /** The character's display name, as it reads on the profile. */
  name: string;
  /** The handle shown beside the picture, without the @. */
  username: string;
  /** Profile picture: a data URL, or a path under /public. */
  avatar: string | null;
  /** One line: "Confidently incorrect facts about cars and the 1990s". */
  niche: string;
  contentTypes: string[];
  audience: string;
  tone: string;
  goals: string;
  /** Things the AI must never suggest. Enforced on the server, not a hint. */
  avoid: string;
  hue: number;
  /** The character document, in markdown. Injected verbatim into every
   *  generation call — voice, vocabulary, catchphrases, never-says, content
   *  ideas, purpose, goals. */
  aboutMe: string;
  aboutMeVersion: number;
  /** Newest first. */
  aboutMeHistory: AboutMeVersion[];
  accounts: Account[];
  posts: Post[];
  brain: Brain | null;
  ideaDays: IdeaDay[];
  chat: ChatMsg[];
  /** Newest first. The head is what the agent currently believes. */
  lessonLog: LessonSet[];
  queue: QueuedPost[];
  autopilot: Autopilot;
  learn: LearnSettings;
  createdAt: string;
  updatedAt: string;
}

export interface Board {
  version: 2;
  personas: Persona[];
  /** Display order of the nicknames on the shelf. Nicknames themselves are
   *  derived from the personas, so this only remembers the arrangement. */
  nicknameOrder: string[];
}

/** The current lesson set, or null before the first review. */
export function currentLessons(p: Persona): LessonSet | null {
  return p.lessonLog[0] ?? null;
}

/** Starting points offered when creating a persona, grouped by the nickname
 *  they belong under. The nickname is the shelf; the preset fills the rest. */
export interface PersonaPreset {
  nickname: string;
  niche: string;
  contentTypes: string[];
  audience: string;
  tone: string;
  platform: SocialPlatform;
}

export const PRESETS: PersonaPreset[] = [
  {
    nickname: "Trolling agent",
    niche: "Confidently incorrect facts that hijack the comments",
    contentTypes: ["deliberately wrong fact", "impossible choice", "wrong nostalgia", "trick riddle", "mild food take"],
    audience: "Facebook feed, 35-65, who cannot let a wrong answer stand",
    tone: "Flat, certain, never explains the joke, never argues — doubles down",
    platform: "facebook",
  },
  {
    nickname: "Fitness influencer",
    niche: "Training that fits a real week",
    contentTypes: ["workout", "form check", "transformation", "meal prep"],
    audience: "Beginners to intermediates",
    tone: "Motivating, no-nonsense",
    platform: "instagram",
  },
  {
    nickname: "Street interviewer",
    niche: "One question, strangers, honest answers",
    contentTypes: ["street interview", "vox pop", "guess their answer", "rapid fire"],
    audience: "Broad, 18-35",
    tone: "Curious, quick, lets people talk",
    platform: "tiktok",
  },
  {
    nickname: "Funny story guy",
    niche: "Things that actually happened, told properly",
    contentTypes: ["story time", "the thing my family said", "work story", "childhood bit"],
    audience: "Broad, 25-45",
    tone: "Warm, dry, builds to a punchline",
    platform: "facebook",
  },
  {
    nickname: "Explainer",
    niche: "Explainer videos",
    contentTypes: ["explainer", "myth vs fact", "how it works", "quick tip"],
    audience: "Curious people who want it simple",
    tone: "Clear, friendly, fast",
    platform: "instagram",
  },
];
