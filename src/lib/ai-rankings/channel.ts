// ---------------------------------------------------------------------------
// AI Rankings — the AI News feed.
//
// One YouTube channel (AI Search) publishes a weekly round-up of everything
// that shipped, and puts every model it mentions in the description as a
// chapter and a link. That description is the single best weekly index of new
// AI models anywhere, and reading it by hand is the chore this replaces.
//
// It is read from YouTube's own RSS feed:
//
//   https://www.youtube.com/feeds/videos.xml?channel_id=<id>
//
// No API key, no quota, no OAuth, and — the part that makes this work at all —
// <media:description> carries the FULL description, links included. The Data
// API would cost a key and a quota to return the same text.
//
// A description has a fixed shape, and all three parts are parsed here:
//
//   HUGE AI NEWS: …intro prose… sponsor link
//
//   00:00 AI news intro          ← the chapter block: timestamp, then a title
//   01:17 Humanoit
//   …
//
//   Humanoit https://humanoit.dev/     ← the link block: a name, then a URL
//   Gemini Helium https://blog.google/…
//   …
//
//   #ai #ainews …                ← hashtags, then the channel's boilerplate:
//   See my X for more AI updates …     socials, newsletter, affiliate gear
//
// The link block is what the owner wants, so it is found by position — after
// the last chapter line — which is also what keeps the sponsor link out
// without having to name the sponsor. Everything in this file is pure; the
// fetching and the board writes live in channelServer.ts.
// ---------------------------------------------------------------------------

/** AI Search — https://www.youtube.com/@theAIsearch */
export const CHANNEL_ID = "UCIgnGlGkVRhd4qNFcEwLL4A";
export const CHANNEL_NAME = "AI Search";
export const CHANNEL_URL = "https://www.youtube.com/@theAIsearch";
export const CHANNEL_FEED_URL = `https://www.youtube.com/feeds/videos.xml?channel_id=${CHANNEL_ID}`;

/** How long a cached read of the feed stays fresh. A weekly channel. */
export const FEED_TTL_MS = 6 * 60 * 60 * 1000;

// ----- the feed --------------------------------------------------------------

/** One video as the RSS feed gives it, before the description is parsed. */
export interface FeedEntry {
  videoId: string;
  title: string;
  publishedAt: string;
  thumbnail: string;
  description: string;
}

const unescapeXml = (s: string): string =>
  s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#(\d+);/g, (_, d: string) => String.fromCharCode(Number(d)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, h: string) => String.fromCharCode(parseInt(h, 16)))
    .replace(/&apos;/g, "'")
    // Last, so an escaped "&amp;lt;" doesn't become a tag.
    .replace(/&amp;/g, "&");

const tag = (xml: string, name: string): string => {
  const m = new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`).exec(xml);
  return m ? unescapeXml(m[1]!).trim() : "";
};

/**
 * Parse a YouTube channel feed into its videos, newest first.
 *
 * Defensive on purpose: this parses someone else's XML, and a feed that has
 * gained a field or lost one must degrade to "fewer videos" rather than throw
 * on the page.
 */
export function parseChannelFeed(xml: string): FeedEntry[] {
  const out: FeedEntry[] = [];
  for (const m of xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)) {
    const entry = m[1]!;
    const videoId = tag(entry, "yt:videoId");
    if (!videoId || !/^[\w-]{6,20}$/.test(videoId)) continue;
    const title = tag(entry, "media:title") || tag(entry, "title");
    const thumb = /<media:thumbnail[^>]*url="([^"]+)"/.exec(entry)?.[1] ?? "";
    out.push({
      videoId,
      title,
      publishedAt: tag(entry, "published"),
      thumbnail: thumb || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
      description: tag(entry, "media:description"),
    });
  }
  return out;
}

// ----- chapters ---------------------------------------------------------------

export interface Chapter {
  /** "01:17" as written. */
  at: string;
  seconds: number;
  title: string;
}

const CHAPTER_RE = /^[ \t]*(\d{1,2}:\d{2}(?::\d{2})?)[ \t]+(\S.*?)[ \t]*$/;

function toSeconds(at: string): number {
  const parts = at.split(":").map(Number);
  if (parts.length === 3) return parts[0]! * 3600 + parts[1]! * 60 + parts[2]!;
  return parts[0]! * 60 + parts[1]!;
}

export function parseChapters(description: string): Chapter[] {
  const out: Chapter[] = [];
  for (const line of description.split(/\r?\n/)) {
    const m = CHAPTER_RE.exec(line);
    if (!m) continue;
    const title = m[2]!.trim();
    // A link line can also start with digits and a colon; a chapter title
    // never carries a URL.
    if (/https?:\/\//.test(title)) continue;
    out.push({ at: m[1]!, seconds: toSeconds(m[1]!), title });
  }
  return out;
}

// ----- links --------------------------------------------------------------------

export interface NamedLink {
  name: string;
  url: string;
}

/**
 * Hosts and paths that are the channel's own business, not a model.
 *
 * Affiliate gear, socials, the newsletter, the sponsor. These appear in every
 * description and would otherwise arrive as fourteen "models" a week.
 */
const BOILERPLATE = [
  /(^|\.)amzn\.to$/i,
  /(^|\.)amazon\./i,
  /(^|\.)nvda\.ws$/i,
  /(^|\.)geni\.us$/i,
  /(^|\.)ko-fi\.com$/i,
  /(^|\.)patreon\.com$/i,
  /(^|\.)substack\.com$/i,
  /(^|\.)buymeacoffee\.com$/i,
  /(^|\.)linktr\.ee$/i,
  /(^|\.)discord\.(gg|com)$/i,
  /(^|\.)dell\.com$/i,
  /(^|\.)bhphotovideo\.com$/i,
  /(^|\.)sweetwater\.com$/i,
  /(^|\.)ai-search\.io$/i,
  /(^|\.)youtube\.com$/i,
  /(^|\.)youtu\.be$/i,
  /(^|\.)abacus\.ai$/i,
];

/** The channel's own accounts, wherever they are hosted. */
const OWN_ACCOUNT = /(aisearch|aisearchio|theaisearch)/i;

function isBoilerplateUrl(url: string): boolean {
  let host: string;
  try {
    host = new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return true;
  }
  if (BOILERPLATE.some((re) => re.test(host))) return true;
  return OWN_ACCOUNT.test(url);
}

/** Names that are a section heading or a plug, never a model. */
const NOT_A_MODEL_NAME =
  /^(see my|my |newsletter|support|find ai|here'?s my|sponsor|thanks|try it|follow|subscribe|join|check out|gpu|mic|laptop|camera|keyboard|monitor|audio interface|equipment|links?|sources?|timestamps?|chapters?)\b/i;

const LINK_RE = /^[ \t]*(\S.*?)[ \t]+(https?:\/\/\S+?)[ \t]*$/;

/** A trailing ")" or "," belongs to the sentence, not the address. */
function cleanUrl(raw: string): string {
  let url = raw.replace(/[.,;:]+$/, "");
  const closers = (url.match(/\)/g) ?? []).length - (url.match(/\(/g) ?? []).length;
  for (let i = 0; i < closers; i++) url = url.replace(/\)$/, "");
  return url;
}

/**
 * The description's link block: every "Name https://…" line that names a thing.
 *
 * Taken from after the last chapter when there is a chapter block, which is
 * what excludes the sponsor link in the intro prose without naming sponsors.
 * With no chapters, every line in the description is considered and the
 * boilerplate rules do the whole job.
 */
export function parseLinks(description: string): NamedLink[] {
  const lines = description.split(/\r?\n/);
  let start = 0;
  for (let i = lines.length - 1; i >= 0; i--) {
    const m = CHAPTER_RE.exec(lines[i]!);
    if (m && !/https?:\/\//.test(m[2]!)) {
      start = i + 1;
      break;
    }
  }

  const out: NamedLink[] = [];
  const seen = new Set<string>();
  for (const line of lines.slice(start)) {
    const m = LINK_RE.exec(line);
    if (!m) continue;
    const name = m[1]!.replace(/[-–—:]\s*$/, "").trim();
    const url = cleanUrl(m[2]!);
    // A name is a label, not a sentence. Anything longer is prose that
    // happens to end in a link.
    if (!name || name.length > 70 || name.split(/\s+/).length > 9) continue;
    if (NOT_A_MODEL_NAME.test(name)) continue;
    if (isBoilerplateUrl(url)) continue;
    if (seen.has(url)) continue;
    seen.add(url);
    out.push({ name, url });
  }
  return out;
}

/**
 * "Mistral 5 Nano and Flash" → ["Mistral 5 Nano", "Mistral 5 Flash"].
 *
 * The channel names sibling releases on one line. Split so each is matched
 * against the catalogue on its own, and carry the stem onto the short half:
 * "Flash" alone matches nothing, "Mistral 5 Flash" matches exactly.
 *
 * "Muse Video 2 and Muse Image 2" needs no stem — both halves are already
 * whole names — so the stem is only borrowed when the tail is shorter than
 * the head and shares none of its words.
 */
export function splitNames(name: string): string[] {
  const parts = name.split(/\s+(?:and|&|\+)\s+/i).map((p) => p.trim()).filter(Boolean);
  if (parts.length < 2 || parts.length > 3) return [name];

  const head = parts[0]!;
  const headWords = head.split(/\s+/);
  const out = [head];
  for (const tail of parts.slice(1)) {
    const tailWords = tail.split(/\s+/);
    const sharesAWord = tailWords.some((w) =>
      headWords.some((h) => h.toLowerCase() === w.toLowerCase()),
    );
    if (tailWords.length < headWords.length && !sharesAWord) {
      const stem = headWords.slice(0, headWords.length - tailWords.length).join(" ");
      out.push(`${stem} ${tail}`.trim());
    } else {
      out.push(tail);
    }
  }
  return out;
}

// ----- what kind of thing is it -------------------------------------------------

/**
 * What a mentioned thing appears to be.
 *
 * This is for the reader: a row that says "video model" is far easier to
 * triage than a bare name. It is NOT what decides an auto-add — that rests
 * only on the OpenRouter catalogue's output modalities (see openrouter.ts),
 * because a name is exactly the thing that lies. "Lyria 4" reads like a chat
 * model and makes music; "Gemini Titanium" reads like one and is a cyber
 * defence model; "Dust 9B" has a parameter count and is a world model.
 */
export type ItemKind =
  | "llm"
  | "image"
  | "video"
  | "music"
  | "voice"
  | "3d"
  | "world"
  | "robotics"
  | "research"
  | "tool"
  | "unknown";

export const KIND_LABEL: Record<ItemKind, string> = {
  llm: "Language model",
  image: "Image",
  video: "Video",
  music: "Music / audio",
  voice: "Voice",
  "3d": "3D",
  world: "World model",
  robotics: "Robotics",
  research: "Research",
  tool: "Tool",
  unknown: "Unclassified",
};

const KIND_WORDS: [ItemKind, RegExp][] = [
  ["robotics", /\b(robot|humanoid|walker|unitree|ubtech|engineai|figure \d|atlas|tesla bot|gr00t|manipulat)/i],
  ["voice", /\b(tts|text[- ]to[- ]speech|speech|voice|vocal|realtime\d|asr|transcri|whisper|dia\b)/i],
  ["music", /\b(music|song|lyria|suno|udio|ace[- ]?music|audio|soundtrack|mubert|riffusion)/i],
  ["video", /\b(video|veo|kling|seedance|pixverse|sora|runway|hailuo|vidu|wan ?\d|mochi|ltx|i2v|t2v|film|cinema|lipsync|avatar)/i],
  ["image", /\b(image|flux|nano ?banana|imagen|midjourney|t2i|photo|edit|inpaint|upscal|sdxl|stable diffusion|qwen[- ]image)/i],
  ["3d", /\b(3d|mesh|gaussian|splat|seed3d|hunyuan3d|trellis|nerf|point ?cloud)/i],
  ["world", /\b(world ?model|world ?bind|jepa|genie|interactive world|simulat)/i],
  ["llm", /\b(gpt|claude|gemini|llama|qwen|mistral|deepseek|grok|kimi|glm|minimax|phi|command|nemotron|reason|thinking|moe|instruct|\d+\s?b\b)/i],
];

const RESEARCH_HOST = /(arxiv\.org|github\.io|\.github\.io|papers?\.|openreview|semanticscholar)/i;
const RESEARCH_PATH = /(preprint|paper|conjecture|theorem|hypothesis|proof)/i;

export interface KindGuess {
  kind: ItemKind;
  /** One plain line for the row, saying what the guess rests on. */
  why: string;
}

/** The best guess at what a named link is, from its name and its address. */
export function guessKind(name: string, url: string): KindGuess {
  const hay = `${name} ${url}`;

  for (const [kind, re] of KIND_WORDS) {
    const hit = re.exec(name);
    if (hit) return { kind, why: `named “${hit[0]}”` };
  }

  if (RESEARCH_HOST.test(url) || RESEARCH_PATH.test(url)) {
    return { kind: "research", why: "a paper or project page" };
  }
  for (const [kind, re] of KIND_WORDS) {
    const hit = re.exec(hay);
    if (hit) return { kind, why: `the link mentions “${hit[0]}”` };
  }
  if (/huggingface\.co/i.test(url)) return { kind: "unknown", why: "a Hugging Face repo" };
  return { kind: "unknown", why: "nothing in the name says what it is" };
}

// ----- an item on the feed ---------------------------------------------------------

/**
 * How a mentioned model stands with the board. The owner's one question of
 * every row — "is this on my rankings?" — answered in one word.
 */
export type ItemState = "added-auto" | "added" | "on-board" | "skipped" | "open";

export interface FeedItem {
  /** Stable within its video, so a decision survives a re-read of the feed. */
  key: string;
  name: string;
  url: string;
  kind: ItemKind;
  why: string;
  /** The chapter this link belongs to, when one matched. */
  at?: string;
  seconds?: number;
  /** The OpenRouter id, when the catalogue claims this exact model. */
  orId?: string;
  /** What that OpenRouter entry outputs — the auto-add gate's evidence. */
  orOutputs?: string[];
  /** "owner/repo" when the link is a Hugging Face model page. */
  hfId?: string;
  /** True only on hard evidence: a text-only model in the OpenRouter catalogue. */
  isLlm: boolean;
  /** The sentence the row shows under the name. */
  verdict: string;
}

export interface FeedVideo {
  videoId: string;
  title: string;
  url: string;
  publishedAt: string;
  thumbnail: string;
  /** The description's first line — the week in one sentence. */
  headline: string;
  chapters: Chapter[];
  items: FeedItem[];
}

const slug = (s: string): string =>
  s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);

/**
 * The week in one sentence, taken from the description's first line.
 *
 * That line ends with the channel's sponsor plug and its affiliate address —
 * "… MOSS Live. Thanks to our sponsor ChatLLM by Abacus AI. Try it today
 * http://chatllm.abacus.ai/?token=aisearch" — which is an advert, not news,
 * and reads as sloppy under the video's title. Everything from the plug (or
 * from the first bare address, whichever comes first) is dropped.
 */
export function headlineOf(description: string): string {
  const first = description.split(/\r?\n/)[0] ?? "";
  const cut = [
    /\bthanks?\s+to\s+(?:our|this\s+video.s|today.s)?\s*sponsors?\b/i,
    /\bsponsored\s+by\b/i,
    /\bbrought\s+to\s+you\s+by\b/i,
    /\btry\s+it\s+(?:today|free|now)\b/i,
    /https?:\/\//i,
  ].reduce((at, re) => {
    const m = re.exec(first);
    return m && m.index < at ? m.index : at;
  }, first.length);
  return first
    .slice(0, cut)
    .replace(/[\s.,;:\-–—|]+$/, "")
    .trim()
    .slice(0, 280);
}

/** The video URL at the moment a chapter starts. */
export function videoUrlAt(videoId: string, seconds?: number): string {
  const base = `https://www.youtube.com/watch?v=${videoId}`;
  return seconds && seconds > 0 ? `${base}&t=${seconds}s` : base;
}

/**
 * Pair each link with its chapter.
 *
 * The two blocks list the same things in the same order but not always under
 * the same words — chapter "Kling 4.5" against link "Kling 4.5 Preview",
 * chapter "Beal's Conjecture" against link "OpenAI Beal's Conjecture" — so
 * the match is on normalised containment either way round, and the search
 * starts where the last match left off so an early near-collision cannot drag
 * every later row onto the wrong timestamp.
 */
export function joinChapters(links: NamedLink[], chapters: Chapter[]): (NamedLink & { at?: string; seconds?: number })[] {
  const keys = chapters.map((c) => ({ c, key: slug(c.title).replace(/-/g, "") }));
  let from = 0;
  return links.map((link) => {
    const key = slug(link.name).replace(/-/g, "");
    if (key.length < 3) return link;
    for (let i = from; i < keys.length; i++) {
      const { c, key: ck } = keys[i]!;
      if (ck.length < 3) continue;
      const shorter = Math.min(ck.length, key.length);
      const longer = Math.max(ck.length, key.length);
      if ((ck.includes(key) || key.includes(ck)) && shorter / longer >= 0.5) {
        from = i + 1;
        return { ...link, at: c.at, seconds: c.seconds };
      }
    }
    return link;
  });
}

/**
 * What a row's badge should say.
 *
 * A name guess of "llm" that the catalogue never confirmed must NOT read
 * "Language model". Three rows of the 19 Dec round-up did exactly that —
 * Gemini Titanium (a cyber-defence model), Gemini Decision 2 and Dust 9B (a
 * world model) — each badged "Language model" directly above a sentence
 * saying nothing proved it was one. The badge was contradicting the line
 * under it, and the badge is what gets read first.
 */
export function kindLabel(item: Pick<FeedItem, "kind" | "isLlm">): string {
  if (item.kind === "llm" && !item.isLlm) return "Unconfirmed LLM";
  return KIND_LABEL[item.kind];
}

/** "owner/repo" when a URL is a Hugging Face model page. */
export function hfIdFrom(url: string): string | undefined {
  const m = /^https?:\/\/(?:www\.)?huggingface\.co\/([^/\s?#]+)\/([^/\s?#]+)/i.exec(url);
  if (!m) return undefined;
  if (["datasets", "spaces", "models", "collections", "papers", "blog"].includes(m[1]!.toLowerCase())) {
    return undefined;
  }
  return `${m[1]}/${m[2]}`;
}
