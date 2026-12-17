// ---------------------------------------------------------------------------
// How one draft actually reads on each platform.
//
// The same caption is a different object on every app: TikTok shows about one
// line before "more", Facebook's feed plays silent to an audience that reads
// text-on-image, YouTube is the only one of the five with a TITLE, and X counts
// characters in a way that makes a hashtag block expensive. A studio that shows
// one caption box and calls it a preview is hiding exactly the differences the
// owner needs to see.
//
// Pure, and it keeps NO numbers of its own where the app already has them:
// captionMax comes from CAPTION_LIMIT in types.ts, which is what captionFor
// actually cuts the delivered caption to. Two copies of TikTok's limit is one
// copy that goes stale, and a preview that disagrees with what gets posted is
// worse than no preview.
//
// For the same reason the caption here is composed the way captionFor composes
// it — hashtags appended on every platform — but WITHOUT the cut, because the
// whole job of this module is to measure the overflow that cut would hide.
// ---------------------------------------------------------------------------

import { CAPTION_LIMIT, type Draft, type Persona, type SocialPlatform } from "./types";

export interface PlatformSpec {
  platform: SocialPlatform;
  label: string;
  /** Characters the caption may hold — from CAPTION_LIMIT, never a second copy. */
  captionMax: number;
  /** Roughly what shows before the reader has to tap "more". */
  firstLineChars: number;
  /** Does this platform show a separate title above the post? */
  showsTitle: boolean;
  titleMax: number | null;
  /** The shape the video is judged in. */
  aspect: "9:16" | "1:1" | "16:9";
  /** Does it play with sound on by default? */
  soundOn: boolean;
}

export const PLATFORM_SPECS: Record<SocialPlatform, PlatformSpec> = {
  tiktok: {
    platform: "tiktok",
    label: "TikTok",
    captionMax: CAPTION_LIMIT.tiktok,
    firstLineChars: 60,
    showsTitle: false,
    titleMax: null,
    aspect: "9:16",
    soundOn: true,
  },
  instagram: {
    platform: "instagram",
    label: "Instagram reel",
    captionMax: CAPTION_LIMIT.instagram,
    firstLineChars: 125,
    showsTitle: false,
    titleMax: null,
    aspect: "9:16",
    soundOn: true,
  },
  youtube: {
    platform: "youtube",
    label: "YouTube Short",
    captionMax: CAPTION_LIMIT.youtube,
    firstLineChars: 100,
    showsTitle: true,
    titleMax: 100,
    aspect: "9:16",
    soundOn: true,
  },
  facebook: {
    platform: "facebook",
    label: "Facebook",
    captionMax: CAPTION_LIMIT.facebook,
    firstLineChars: 80,
    showsTitle: false,
    titleMax: null,
    aspect: "1:1",
    // The feed autoplays muted to an audience that reads rather than listens.
    soundOn: false,
  },
  x: {
    platform: "x",
    label: "X post",
    // CAPTION_LIMIT.x is the free tier's 280. Assuming the paid 25,000 is how a
    // post gets cut in half.
    captionMax: CAPTION_LIMIT.x,
    firstLineChars: 140,
    showsTitle: false,
    titleMax: null,
    aspect: "16:9",
    soundOn: false,
  },
};

export interface Preview {
  spec: PlatformSpec;
  /** The persona's account on this platform, when it has one. */
  handle: string | null;
  connected: boolean;
  /** The caption as this platform would receive it, hashtags included. */
  caption: string;
  /** What shows before "more". */
  firstLine: string;
  /** Characters past the limit. 0 when it fits. */
  over: number;
  title: string | null;
  titleOver: number;
  /** Things worth fixing before this goes out, in plain words (R3). */
  warnings: string[];
}

/**
 * The caption as a platform receives it, UNCUT.
 *
 * captionFor() is what actually goes out, and it trims to the limit — so it
 * can never report an overflow. This composes the same text and leaves it
 * long, so previewFor can say "97 characters too long" instead of silently
 * showing the trimmed version as if it were the whole post.
 */
export function composeCaption(draft: Draft, _spec?: PlatformSpec): string {
  const body = (draft.caption || draft.title).trim();
  const tags = draft.hashtags.filter(Boolean).map((t) => `#${t.replace(/^#/, "")}`);
  if (!tags.length) return body;
  return body ? `${body}\n\n${tags.join(" ")}` : tags.join(" ");
}

/** Cut to a length without splitting a word, and without flattening the text. */
function head(text: string, max: number): string {
  const line = text.split("\n")[0] ?? "";
  if (line.length <= max) return line;
  const cut = line.slice(0, max);
  const space = cut.lastIndexOf(" ");
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

export function previewFor(draft: Draft, persona: Persona, platform: SocialPlatform): Preview {
  const spec = PLATFORM_SPECS[platform];
  const account = persona.accounts.find((a) => a.platform === platform) ?? null;
  const caption = composeCaption(draft, spec);
  const over = Math.max(0, caption.length - spec.captionMax);
  const title = spec.showsTitle ? draft.title.trim() : null;
  const titleOver = spec.titleMax && title ? Math.max(0, title.length - spec.titleMax) : 0;

  const warnings: string[] = [];
  if (!account) warnings.push(`${persona.name} has no ${spec.label} account connected yet.`);
  if (over) warnings.push(`The caption is ${over} character${over === 1 ? "" : "s"} too long for ${spec.label} — it will be cut.`);
  if (titleOver) warnings.push(`The title is ${titleOver} too long for ${spec.label}; only the first ${spec.titleMax} show.`);
  if (!caption) warnings.push("There is no caption yet.");
  if (spec.showsTitle && !title) warnings.push(`${spec.label} shows a title, and this post has none.`);
  if (!spec.soundOn && draft.hook.trim() && !draft.caption.trim()) {
    warnings.push(`${spec.label} plays silent, so a spoken hook is read by nobody — put it in the caption or on the video.`);
  }
  if (!draft.hashtags.length) warnings.push("No hashtags.");
  if (!draft.media) warnings.push("No video or picture attached yet.");

  return {
    spec,
    handle: account?.handle ?? null,
    connected: Boolean(account?.connectionId),
    caption,
    firstLine: head(caption, spec.firstLineChars),
    over,
    title,
    titleOver,
    warnings,
  };
}

/** Every platform the persona actually has an account on, in a stable order. */
export function platformsFor(persona: Persona): SocialPlatform[] {
  const order: SocialPlatform[] = ["tiktok", "instagram", "youtube", "facebook", "x"];
  const have = new Set(persona.accounts.map((a) => a.platform));
  return order.filter((p) => have.has(p));
}
