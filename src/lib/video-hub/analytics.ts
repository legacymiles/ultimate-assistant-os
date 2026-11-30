// ---------------------------------------------------------------------------
// Video Analytics across every channel.
//
// Every number is read off posts a platform sync, a pasted link or the owner
// put there. The sample persona Personas Studio ships with carries invented
// posts so its learning loop has something to demonstrate; those are left out
// here, because this page's one promise is that nothing on it is made up.
// ---------------------------------------------------------------------------

import { currentLessons, type Account, type Board, type Persona, type Post } from "@/lib/social-personas/types";
import { byFormat, dailyViews, engagementRate, gainedSince, median, momentum, reach, type Momentum } from "@/lib/social-personas/studio";
import { itemById } from "./catalog";
import type { ImportedItem, VideoRecord } from "./types";

const DAY = 86_400_000;

/** The shipped sample persona's invented posts (social-personas/seed.ts writes externalId as platform:id). */
export function isSamplePost(p: Persona, post: Post): boolean {
  return p.id === "p_barry" && post.externalId === `facebook:${post.id}`;
}

/** The sample persona's account carries an invented follower count until a real sync replaces it. */
export const followersOf = (p: Persona, a: Account): number | null => (p.id === "p_barry" && !a.lastSyncAt ? null : (a.followers ?? null));

export const realPosts = (p: Persona): Post[] => p.posts.filter((x) => !isSamplePost(p, x));

export interface ChannelRow {
  persona: Persona;
  posts: number;
  views: number;
  views7d: number;
  engagement: number | null;
  followers: number | null;
  daily: number[];
  connected: Account[];
  lastSyncAt: string | null;
  best: Post | null;
}

export interface TypeRow {
  name: string;
  posts: number;
  medianReach: number;
  engagement: number | null;
}

export interface PostRow {
  persona: Persona;
  post: Post;
  reach: number;
  engagement: number | null;
  momentum: Momentum;
  gained7d: number | null;
}

export interface HubAnalytics {
  posts: number;
  views: number;
  views7d: number;
  engagement: number | null;
  followers: number | null;
  daily: number[];
  channels: ChannelRow[];
  /** How posts labelled with each format did. */
  formats: TypeRow[];
  /** How videos made with each workflow did: only posts that trace back to one. */
  workflows: TypeRow[];
  top: PostRow[];
  accounts: number;
  connected: number;
  lastSyncAt: string | null;
}

function channelRow(p: Persona, days: number, now: number): ChannelRow {
  const posts = realPosts(p);
  const rates = posts.map(engagementRate).filter((x): x is number => x != null);
  let views7d = 0;
  for (const x of posts) {
    const at = Date.parse(x.postedAt || x.addedAt);
    views7d += at >= now - 7 * DAY ? (x.stats?.views ?? 0) : Math.max(0, gainedSince(x, 168, now) ?? 0);
  }
  const known = p.accounts.map((a) => followersOf(p, a)).filter((n): n is number => n != null);
  const connected = p.accounts.filter((a) => a.connectionId);
  const syncs = p.accounts.map((a) => a.lastSyncAt).filter((x): x is string => Boolean(x)).sort();
  return {
    persona: p,
    posts: posts.length,
    views: posts.reduce((s, x) => s + (x.stats?.views ?? 0), 0),
    views7d,
    engagement: rates.length ? median(rates) : null,
    followers: known.length ? known.reduce((s, n) => s + n, 0) : null,
    daily: dailyViews(posts, days, now),
    connected,
    lastSyncAt: syncs[syncs.length - 1] ?? null,
    best: [...posts].sort((a, b) => reach(b) - reach(a))[0] ?? null,
  };
}

/** Posts joined to the workflow that made them, through the plan they were posted from. */
export function postsByWorkflow(personas: Persona[], videos: VideoRecord[]): Map<string, Post[]> {
  const byVideo = new Map(videos.map((v) => [v.id, v]));
  const out = new Map<string, Post[]>();
  for (const p of personas) {
    const drafts = new Map(p.drafts.map((d) => [d.id, d]));
    for (const post of realPosts(p)) {
      const d = post.draftId ? drafts.get(post.draftId) : undefined;
      const wf = d?.recipe?.workflow ?? (d?.videoId ? byVideo.get(d.videoId)?.recipe.workflow : undefined);
      if (wf) out.set(wf, [...(out.get(wf) ?? []), post]);
    }
  }
  return out;
}

export function hubAnalytics(board: Board, videos: VideoRecord[], opts: { channelId?: string | null; days?: number; now?: number; imported?: ImportedItem[] } = {}): HubAnalytics {
  const { channelId, days = 28, now = Date.now(), imported = [] } = opts;
  const personas = board.personas.filter((p) => !channelId || p.id === channelId);
  const channels = personas.map((p) => channelRow(p, days, now)).filter((r) => r.posts > 0 || r.persona.accounts.length > 0);
  const posts = personas.flatMap((p) => realPosts(p).map((post) => ({ persona: p, post })));
  const rates = posts.map((x) => engagementRate(x.post)).filter((x): x is number => x != null);
  const knownFollowers = channels.filter((c) => c.followers != null);
  const daily = new Array<number>(days).fill(0);
  for (const c of channels) c.daily.forEach((n, i) => (daily[i] += n));
  const typeRow = (name: string, xs: Post[]): TypeRow => {
    const e = xs.map(engagementRate).filter((x): x is number => x != null);
    return { name, posts: xs.length, medianReach: median(xs.map(reach)), engagement: e.length ? median(e) : null };
  };
  const accounts = personas.flatMap((p) => p.accounts);
  const syncs = channels.map((c) => c.lastSyncAt).filter((x): x is string => Boolean(x)).sort();
  return {
    posts: posts.length,
    views: channels.reduce((s, c) => s + c.views, 0),
    views7d: channels.reduce((s, c) => s + c.views7d, 0),
    engagement: rates.length ? median(rates) : null,
    followers: knownFollowers.length ? knownFollowers.reduce((s, c) => s + (c.followers ?? 0), 0) : null,
    daily,
    channels: channels.sort((a, b) => b.views7d - a.views7d),
    formats: byFormat(posts.map((x) => x.post)).slice(0, 10).map((f) => typeRow(f.format, posts.map((x) => x.post).filter((x) => (x.format ?? "").trim().toLowerCase() === f.format))),
    workflows: [...postsByWorkflow(personas, videos)].map(([id, xs]) => typeRow(itemById(id, imported)?.name ?? id, xs)).sort((a, b) => b.medianReach - a.medianReach),
    top: posts
      .filter((x) => reach(x.post) > 0)
      .sort((a, b) => reach(b.post) - reach(a.post))
      .slice(0, 12)
      .map(({ persona, post }) => ({ persona, post, reach: reach(post), engagement: engagementRate(post), momentum: momentum(post, realPosts(persona), now).kind, gained7d: gainedSince(post, 168, now) })),
    accounts: accounts.length,
    connected: accounts.filter((a) => a.connectionId).length,
    lastSyncAt: syncs[syncs.length - 1] ?? null,
  };
}

/**
 * What this channel's own numbers say, as lines an idea prompt can use.
 *
 * Sample sizes travel with every claim, and a claim from a single post is not
 * made at all. No posts, no lines: the generator is then told nothing has been
 * learned yet rather than being handed a guess.
 */
export function insightLines(p: Persona, videos: VideoRecord[] = []): string[] {
  const posts = realPosts(p);
  if (posts.length < 3) return [];
  const out: string[] = [];
  const typical = median(posts.map(reach).filter((n) => n > 0));
  for (const f of byFormat(posts).filter((x) => x.posts >= 2).slice(0, 3)) {
    if (typical > 0) out.push(`${f.format}: median reach ${Math.round(f.median)} over ${f.posts} posts, ${(f.median / typical).toFixed(1)}x this channel's normal.`);
  }
  const weak = byFormat(posts).filter((x) => x.posts >= 2 && typical > 0 && x.median < typical * 0.6).slice(-2);
  for (const f of weak) out.push(`Underperforms: ${f.format} (median reach ${Math.round(f.median)} over ${f.posts} posts).`);
  for (const [id, xs] of postsByWorkflow([p], videos)) {
    if (xs.length >= 2) out.push(`Made with ${itemById(id)?.name ?? id}: median reach ${Math.round(median(xs.map(reach)))} over ${xs.length} posts.`);
  }
  const best = [...posts].sort((a, b) => reach(b) - reach(a))[0];
  if (best && reach(best) > 0) out.push(`Best post so far: "${(best.title || best.hook || best.caption).slice(0, 90)}" (reach ${reach(best)}).`);
  // The learning loop's lessons, unless they were learned from the sample posts.
  if (posts.length === p.posts.length) {
    for (const l of currentLessons(p)?.lessons.filter((x) => x.source === "data" && (x.tier === "proven" || x.tier === "emerging" || x.tier === "proven-loser")).slice(0, 5) ?? []) out.push(l.statement);
  }
  return out.slice(0, 12);
}
