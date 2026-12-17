"use client";

// Video Analytics: every channel's real numbers, what they say, and the button
// that reads fresh ones. Anything not read yet says so; nothing is shown as 0.

import Link from "next/link";
import { useMemo, useState } from "react";
import { relativeTime } from "@/lib/utils";
import { mergePosts } from "@/lib/social-personas/logic";
import { compact, gainedSince, historyOf, reach, withFollowerPoint } from "@/lib/social-personas/studio";
import { isConnectable, PLATFORM_NAME, type Account, type Board, type Persona, type Post } from "@/lib/social-personas/types";
import { hubAnalytics, insightLines, isSamplePost, realPosts, type PostRow, type TypeRow } from "@/lib/video-hub/analytics";
import { itemById } from "@/lib/video-hub/catalog";
import { saveChannel, useHub } from "@/lib/video-hub/client";
import { api } from "../social-personas/api";
import { mutatePersona, useBoardState } from "../social-personas/useBoard";
import { Icon } from "../icons";
import { DailyChart, dayIndex, postName, Spark } from "./AnalyticsChart";
import { Btn, Chips, Empty, hueStyle, Seg, type PageProps } from "./ui";
import "./analytics.css";

const WEEK = 7 * 86_400_000;
const STUDIO = "/apps/personas-studio";

const pct = (x: number | null) => (x == null ? "-" : `${(x * 100).toFixed(1)}%`);
const accountName = (a: Account) => `${PLATFORM_NAME[a.platform]}${a.handle ? ` @${a.handle.replace(/^@/, "")}` : ""}`;
const posted = (p: Post) => Date.parse(p.postedAt || p.addedAt);
const webLink = (u: string) => (/^https?:\/\//i.test(u) ? u : null);

/** Enough was read in the last 7 days to state a 7-day number at all. */
function weekKnown(posts: Post[], accounts: Account[], now: number): boolean {
  if (posts.some((p) => p.stats?.views != null && posted(p) >= now - WEEK)) return true;
  const fresh =
    accounts.some((a) => a.lastSyncAt && Date.parse(a.lastSyncAt) >= now - WEEK) ||
    posts.some((p) => {
      const h = historyOf(p);
      return h.length > 0 && Date.parse(h[h.length - 1].at) >= now - WEEK;
    });
  return fresh && posts.some((p) => gainedSince(p, 168, now) != null);
}

/** The sample channel ships with a made-up follower count. Until a real sync replaces it, it isn't known. */
function withoutSampleFollowers(board: Board): Board {
  const made = (a: Account) => a.id === "a_barry_fb" && !a.connectionId && !a.lastSyncAt && a.followers != null;
  if (!board.personas.some((p) => p.accounts.some(made))) return board;
  return { ...board, personas: board.personas.map((p) => ({ ...p, accounts: p.accounts.map((a) => (made(a) ? { ...a, followers: null } : a)) })) };
}

type SyncLine = { ok: boolean; text: string };

/** Read one connected account and fold what came back into its channel, the same way Content Creator Studio does. */
async function pullAccount(personaId: string, a: Account): Promise<SyncLine> {
  if (!a.connectionId) return { ok: false, text: "Not connected." };
  const r = await api.sync(a.connectionId);
  if (!r.ok) {
    if (r.extra?.reconnect) {
      mutatePersona(personaId, (p) => ({ ...p, accounts: p.accounts.map((x) => (x.id === a.id ? { ...x, connectionId: undefined } : x)) }));
      return { ok: false, text: `${r.error} Reconnect it in Content Creator Studio.` };
    }
    return { ok: false, text: r.error };
  }
  const d = r.data;
  const at = new Date().toISOString();
  mutatePersona(personaId, (p) => ({
    ...p,
    accounts: p.accounts.map((x) => (x.id === a.id ? withFollowerPoint({ ...x, handle: d.handle || x.handle, url: d.url || x.url, displayName: d.displayName, lastSyncAt: at }, d.followers, at) : x)),
    posts: mergePosts(
      p.posts,
      d.posts.map((x) => ({ ...x, addedAt: at })),
    ),
  }));
  return { ok: true, text: `Read ${d.posts.length} ${d.posts.length === 1 ? "post" : "posts"}.` };
}

type Range = "7" | "28" | "90";

export function AnalyticsPage({ flash }: PageProps) {
  const { board: raw, loaded } = useBoardState();
  const board = useMemo(() => withoutSampleFollowers(raw), [raw]);
  const videos = useHub((s) => s.videos);
  const imported = useHub((s) => s.registry.imported);
  const hubLoaded = useHub((s) => s.loaded);
  const hubError = useHub((s) => s.error);
  const [channel, setChannel] = useState("all");
  const [range, setRange] = useState<Range>("28");
  const [progress, setProgress] = useState<string | null>(null);
  const [lines, setLines] = useState<Record<string, SyncLine>>({});

  const days = Number(range);
  const channelId = board.personas.some((p) => p.id === channel) ? channel : null;
  const personas = useMemo(() => board.personas.filter((p) => !channelId || p.id === channelId), [board, channelId]);
  // One clock per recalculation, so the chart, the list behind it and the table agree.
  const now = useMemo(() => Date.now(), [board, videos, channelId, days]);
  const h = useMemo(() => hubAnalytics(board, videos, { channelId, days, now, imported }), [board, videos, channelId, days, now, imported]);
  const posts = useMemo(() => personas.flatMap((persona) => realPosts(persona).map((post) => ({ persona, post }))), [personas]);
  const accounts = useMemo(() => personas.flatMap((p) => p.accounts), [personas]);

  const read = useMemo(() => {
    const out = new Set<number>();
    const add = (iso: string | null | undefined) => {
      const i = iso ? dayIndex(iso, days, now) : null;
      if (i !== null) out.add(i);
    };
    for (const { post } of posts) for (const s of historyOf(post)) if (s.views != null) add(s.at);
    for (const a of accounts) {
      add(a.lastSyncAt);
      for (const f of a.followerHistory ?? []) add(f.at);
    }
    return out;
  }, [posts, accounts, days, now]);

  const targets = useMemo(() => personas.flatMap((persona) => persona.accounts.filter((a) => a.connectionId).map((account) => ({ persona, account }))), [personas]);
  const barry = board.personas.find((p) => p.id === "p_barry");
  const samples = barry ? barry.posts.filter((x) => isSamplePost(barry, x)).length : 0;

  const sync = async () => {
    const todo = targets;
    setLines({});
    let bad = 0;
    const touched = new Set<string>();
    for (let i = 0; i < todo.length; i++) {
      const { persona, account } = todo[i];
      setProgress(`Reading ${accountName(account)} (${i + 1} of ${todo.length})`);
      const line = await pullAccount(persona.id, account);
      if (line.ok) touched.add(persona.id);
      else bad += 1;
      setLines((l) => ({ ...l, [account.id]: line }));
    }
    // The idea timer runs on the server with the browser closed, so it is handed the fresh lessons now.
    const timers = useHub.getState().channels;
    for (const id of touched) if (timers.some((c) => c.id === id)) await saveChannel(id, {});
    setProgress(null);
    flash(bad ? `${todo.length - bad} of ${todo.length} accounts synced. The rest say why below.` : `${todo.length} ${todo.length === 1 ? "account" : "accounts"} synced.`, bad > 0);
  };

  if (!loaded) {
    return (
      <div className="vh-page an-page" aria-label="Loading analytics">
        <div className="vh-skel an-sk1" />
        <div className="vh-skel an-sk2" />
        <div className="vh-skel an-sk3" />
      </div>
    );
  }

  const nothing = h.connected === 0 && h.posts === 0;
  const withViews = posts.filter((x) => x.post.stats?.views != null).length;
  const followersKnown = accounts.filter((a) => a.followers != null).length;
  const needSync = h.connected > 0 ? "Press Sync now." : "Connect an account to read it.";
  const week = weekKnown(
    posts.map((x) => x.post),
    accounts,
    now,
  );

  return (
    <div className="vh-page an-page">
      <div className="vh-head">
        <div className="an-title">
          <h1>What people actually watched</h1>
          <p className="vh-sub">{h.lastSyncAt ? `Last read ${relativeTime(h.lastSyncAt)}. ` : ""}Every number comes from a synced account, a pasted link or a post you logged.</p>
        </div>
        <div className="an-sync vh-end">
          {progress && (
            <span className="vh-mut" aria-live="polite">
              {progress}
            </span>
          )}
          <Btn tone={targets.length ? "hot" : "plain"} disabled={!targets.length || progress !== null} title={targets.length ? undefined : "No connected account on the channels shown"} onClick={() => void sync()}>
            {progress ? <i className="vh-spin an-spin" aria-hidden /> : <Icon.Refresh width={14} height={14} />}
            {progress ? "Syncing" : "Sync now"}
          </Btn>
        </div>
      </div>

      {board.personas.length === 0 ? (
        <Empty
          title="No channels yet"
          action={
            <Link className="vh-btn is-hot is-md" href={STUDIO}>
              Make a channel in Content Creator Studio
            </Link>
          }
        >
          A channel is a persona with the accounts it posts to. Make one and its numbers show here.
        </Empty>
      ) : (
        <>
          <div className="an-filters">
            <Seg<Range>
              label="How many days the daily views cover"
              value={range}
              onChange={setRange}
              options={[
                { id: "7", label: "7 days" },
                { id: "28", label: "28 days" },
                { id: "90", label: "90 days" },
              ]}
            />
            <Chips label="Channel" value={channelId ?? "all"} onChange={setChannel} options={[{ id: "all", label: "All channels" }, ...board.personas.map((p) => ({ id: p.id, label: p.name, hue: p.hue }))]} />
          </div>
          {samples > 0 && (!channelId || channelId === "p_barry") && (
            <p className="an-foot">
              {barry!.name} came with {samples} example {samples === 1 ? "post" : "posts"}. They&apos;re left out of everything here, and so is its example follower count.
            </p>
          )}

          {nothing ? (
            <Empty
              title="Nothing to measure yet"
              action={
                <Link className="vh-btn is-hot is-md" href={STUDIO}>
                  Connect an account
                </Link>
              }
            >
              No account is connected and no posts are logged{channelId ? " for this channel" : ""}. Connecting TikTok, Instagram, Facebook or YouTube reads your posts, views, engagement and followers, and lets every idea run learn from what worked.
            </Empty>
          ) : (
            <>
              <dl className="an-stats">
                <Stat lead label="Views, last 7 days" value={week ? compact(h.views7d) : null} why={h.posts === 0 ? `No posts have been read yet. ${needSync}` : `It takes two readings of a post, with one this week. ${needSync}`} note="Read in that time, across the channels shown" />
                <Stat label="Total views" value={withViews ? compact(h.views) : null} why={`No post has a view count yet. ${needSync}`} note={withViews < h.posts ? `${withViews} of ${h.posts} posts have a view count` : "All time"} />
                <Stat label="Median engagement" value={h.engagement == null ? null : pct(h.engagement)} why="It needs a post with a view count." note="Likes, comments and shares per view" />
                <Stat label="Followers" value={h.followers == null ? null : compact(h.followers)} why={`No account has reported its followers. ${needSync}`} note={followersKnown < accounts.length ? `${followersKnown} of ${accounts.length} accounts` : "All accounts"} />
                <Stat label="Posts" value={h.posts ? h.posts.toLocaleString() : null} why={`None have been read. ${needSync}`} note="Read or logged here" />
              </dl>

              <div className="vh-sec an-first">
                {h.daily.some((n) => n > 0) ? (
                  <DailyChart key={`${channelId}:${days}`} daily={h.daily} posts={posts} read={read} now={now} />
                ) : (
                  <section data-standout aria-label="Daily views">
                    <div className="vh-h2">
                      <h2>Daily views</h2>
                    </div>
                    <Empty title={`No views were read in the last ${days} days`}>{h.posts ? `Try a longer range${h.connected ? ", or press Sync now to read the latest" : ""}.` : needSync}</Empty>
                  </section>
                )}
              </div>

              <section className="vh-sec" aria-label="Channels">
                <div className="vh-h2">
                  <h2>Channels</h2>
                  <span className="vh-mut">The line covers the last {days} days</span>
                </div>
                <table className="an-table">
                  <thead>
                    <tr>
                      <th scope="col">Channel</th>
                      <th scope="col">Daily views</th>
                      <th scope="col">Views, 7 days</th>
                      <th scope="col">Engagement</th>
                      <th scope="col">Followers</th>
                      <th scope="col">Connected</th>
                      <th scope="col">Last sync</th>
                    </tr>
                  </thead>
                  <tbody>
                    {h.channels.map((c) => (
                      <tr key={c.persona.id}>
                        <th scope="row" style={hueStyle(c.persona.hue)}>
                          <i className="an-dot" aria-hidden />
                          <button type="button" onClick={() => setChannel(c.persona.id)} aria-label={`Show only ${c.persona.name}`}>
                            {c.persona.name}
                          </button>
                          <span className="vh-mut">{c.posts === 1 ? "1 post" : c.posts ? `${c.posts} posts` : "No posts read"}</span>
                        </th>
                        <td data-l="Daily views">
                          <Spark daily={c.daily} hue={c.persona.hue} />
                        </td>
                        <td data-l="Views, 7 days" className="vh-num">
                          {weekKnown(realPosts(c.persona), c.persona.accounts, now) ? compact(c.views7d) : <span title="Needs a reading this week">-</span>}
                        </td>
                        <td data-l="Engagement" className="vh-num">
                          {pct(c.engagement)}
                        </td>
                        <td data-l="Followers" className="vh-num">
                          {c.followers == null ? "-" : compact(c.followers)}
                        </td>
                        <td data-l="Connected" className="vh-num">
                          {c.persona.accounts.length ? `${c.connected.length} of ${c.persona.accounts.length}` : "No accounts"}
                        </td>
                        <td data-l="Last sync">{c.lastSyncAt ? relativeTime(c.lastSyncAt) : "Never"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>

              <div className="vh-sec an-two">
                <Ranked title="Top formats" rows={h.formats.map((r) => ({ ...r, name: r.name.charAt(0).toUpperCase() + r.name.slice(1) }))} empty="No post has a format label yet. Content Creator Studio adds one when it analyses a post." />
                <Ranked
                  title="Top workflows"
                  rows={h.workflows.map((r) => ({ ...r, name: itemById(r.name, imported)?.name ?? r.name }))}
                  empty={!hubLoaded ? "Reading the library." : hubError ? `The library couldn't be read, so posts can't be traced to a workflow. ${hubError}` : "No post traces back to a workflow yet. One does when its plan was made here and it went out through the planner."}
                />
              </div>
              <p className="an-foot">Typical reach is the median, all time. Reach is views; where a platform gives no view count it is estimated as ten times the likes.</p>

              <section className="vh-sec" aria-label="Top posts">
                <div className="vh-h2">
                  <h2>Top posts</h2>
                  <span className="vh-mut">By reach, all time</span>
                </div>
                {h.top.length === 0 ? (
                  <Empty title="No post has any reach yet">{needSync}</Empty>
                ) : (
                  <ol className="an-posts">
                    {h.top.map((row) => (
                      <TopPost key={`${row.persona.id}:${row.post.id}`} row={row} now={now} />
                    ))}
                  </ol>
                )}
              </section>
            </>
          )}

          <section className="vh-sec an-learned" aria-label="What Jarvis has learned">
            <div className="vh-h2">
              <h2>What Jarvis has learned</h2>
              <span className="vh-mut">These lines go into every idea run for the channel</span>
            </div>
            {personas.map((p) => {
              const n = realPosts(p).length;
              const out = insightLines(p, videos);
              return (
                <div key={p.id} className="an-learn" style={hueStyle(p.hue)}>
                  <h3>
                    <i className="an-dot" aria-hidden />
                    {p.name}
                  </h3>
                  {out.length ? (
                    <ul>
                      {out.map((l) => (
                        <li key={l}>{l}</li>
                      ))}
                    </ul>
                  ) : (
                    <p className="vh-mut">{n < 3 ? "Not enough posts yet (needs at least 3)" : `${n} posts read, and nothing in them is strong enough to state yet.`}</p>
                  )}
                </div>
              );
            })}
          </section>

          <Accounts personas={personas} lines={lines} />
        </>
      )}
    </div>
  );
}

// --- pieces ------------------------------------------------------------------------

function Stat({ label, value, why, note, lead }: { label: string; value: string | null; why: string; note: string; lead?: boolean }) {
  return (
    <div className={`an-stat ${lead ? "is-lead" : ""}`}>
      <dt>{label}</dt>
      <dd className={value === null ? "is-unknown" : ""}>{value ?? "Not known yet"}</dd>
      <dd className="an-stat-n">{value === null ? why : note}</dd>
    </div>
  );
}

function Ranked({ title, rows, empty }: { title: string; rows: TypeRow[]; empty: string }) {
  const max = Math.max(1, ...rows.map((r) => r.medianReach));
  return (
    <section aria-label={title}>
      <div className="vh-h2">
        <h2>{title}</h2>
      </div>
      {rows.length === 0 ? (
        <p className="vh-mut an-none">{empty}</p>
      ) : (
        <ol className="an-ranked">
          {rows.map((r) => (
            <li key={r.name}>
              <span className="an-rname">{r.name}</span>
              <b className="vh-num">{r.medianReach ? compact(r.medianReach) : "-"}</b>
              <span className="an-track" aria-hidden>
                <i style={{ width: `${Math.max(r.medianReach ? 1.5 : 0, (r.medianReach / max) * 100)}%` }} />
              </span>
              <span className="an-rnote">
                {r.posts === 1 ? "1 post, too few to trust" : `${r.posts} posts`}
                {r.engagement != null && `, ${pct(r.engagement)} engagement`}
              </span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

function momentumWords(row: PostRow, now: number): string {
  if (row.momentum === "new") return "Too new to call";
  // With no other post on that platform there is no normal to be above or below.
  const peers = realPosts(row.persona).some((p) => p.id !== row.post.id && p.platform === row.post.platform && reach(p) > 0);
  if (!peers) return "Nothing to compare it with yet";
  const said = { breakout: "Breaking out", above: "Above its normal", normal: "About normal", below: "Below its normal" }[row.momentum];
  return now - posted(row.post) > 30 * 86_400_000 && row.momentum === "breakout" ? "A breakout" : said;
}

function TopPost({ row, now }: { row: PostRow; now: number }) {
  const { persona, post } = row;
  const [noThumb, setNoThumb] = useState(false);
  const url = webLink(post.url);
  const estimated = post.stats?.views == null;
  const title = postName(post);
  const when = new Date(post.postedAt || post.addedAt);
  return (
    <li className="an-post" style={hueStyle(persona.hue)}>
      <span className="an-thumb" aria-hidden>
        {post.thumbnail && !noThumb ? <img src={post.thumbnail} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={() => setNoThumb(true)} /> : <Icon.Film width={18} height={18} />}
      </span>
      <span className="an-ptitle">
        <b>{title}</b>
        <em>
          <i className="an-dot" aria-hidden />
          {persona.name}, {post.platform === "other" ? "another site" : PLATFORM_NAME[post.platform]}
          {Number.isFinite(when.getTime()) && `, ${when.toLocaleDateString([], { month: "short", day: "numeric", year: "numeric" })}`}
        </em>
      </span>
      <span className="an-cell" data-l="Reach">
        <b className="vh-num">
          {estimated && "about "}
          {compact(row.reach)}
        </b>
        <em>{estimated ? "estimated from likes" : "views"}</em>
      </span>
      <span className="an-cell" data-l="Engagement">
        <b className="vh-num">{pct(row.engagement)}</b>
        <em>{row.engagement == null ? "no view count" : "engagement"}</em>
      </span>
      <span className="an-cell" data-l="Last 7 days">
        <b className="vh-num">{row.gained7d == null ? "-" : `${row.gained7d > 0 ? "+" : ""}${compact(row.gained7d)}`}</b>
        <em>{row.gained7d == null ? "needs two readings" : "in 7 days"}</em>
      </span>
      <span className="an-mom">{momentumWords(row, now)}</span>
      {url ? (
        <a className="vh-icon" href={url} target="_blank" rel="noreferrer" aria-label={`Open ${title}`} title="Open the post">
          <Icon.Launch width={14} height={14} />
        </a>
      ) : (
        <span />
      )}
    </li>
  );
}

function Accounts({ personas, lines }: { personas: Persona[]; lines: Record<string, SyncLine> }) {
  const all = personas.flatMap((persona) => persona.accounts.map((account) => ({ persona, account })));
  const on = all.filter((x) => x.account.connectionId).length;
  return (
    <section className="vh-sec" aria-label="Accounts">
      <div className="vh-h2">
        <h2>Accounts</h2>
        <span className="vh-mut">{all.length ? `${on} connected, ${all.length - on} listed only` : "None listed"}</span>
        <Link className="vh-btn is-plain is-sm vh-end an-link" href={STUDIO}>
          <Icon.Link width={13} height={13} /> Connect in Content Creator Studio
        </Link>
      </div>
      {all.length === 0 ? (
        <p className="vh-mut an-none">No account is listed on {personas.length === 1 ? personas[0].name : "any channel"} yet.</p>
      ) : (
        <ul className="an-accounts">
          {all.map(({ persona, account: a }) => {
            const line = lines[a.id];
            return (
              <li key={a.id} style={hueStyle(persona.hue)}>
                <span className={`an-live ${a.connectionId ? "is-on" : ""}`} aria-hidden />
                <span className="an-acc">
                  <b>{accountName(a)}</b>
                  <em>
                    <i className="an-dot" aria-hidden />
                    {persona.name}
                  </em>
                </span>
                <span className="an-accs">
                  {a.connectionId ? `Connected, ${a.lastSyncAt ? `synced ${relativeTime(a.lastSyncAt)}` : "not synced yet"}` : isConnectable(a.platform) ? "Listed only, not connected" : `Listed only. ${PLATFORM_NAME[a.platform]} can't be synced here`}
                </span>
                <span className={`an-said ${line && !line.ok ? "is-bad" : ""}`} aria-live="polite">
                  {line?.text ?? ""}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
