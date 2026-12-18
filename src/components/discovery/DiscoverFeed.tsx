"use client";

// ---------------------------------------------------------------------------
// Discover — the photo-first feed, built from the named shelves.
//
// The brief: "Do not allow popularity alone to determine quality. Include
// freshness, relevance, verification and user preferences." That is done in
// src/lib/discovery/rank.ts, on the server, and this view's job is to SHOW the
// result of it: every card carries the reasons it is here, and every card can
// be turned down with a reason that changes the next one.
// ---------------------------------------------------------------------------

import { useState } from "react";

import { NumberTicker } from "../magicui/number-ticker";
import { Marquee } from "../magicui/marquee";
import { categoryHue } from "@/lib/discovery/categories";
import { checkedLine } from "@/lib/discovery/client";
import type { Discovery } from "@/lib/discovery/useDiscovery";
import type { ShelfItem } from "@/lib/discovery/server/shelves";
import type { CategoryId } from "@/lib/discovery/types";
import { Empty, Icon, ListingCard, Note, Reveal, Sheet } from "./parts";

function when(item: ShelfItem): string | undefined {
  if (item.scheduleNote) return item.scheduleNote;
  if (!item.startsAt) return undefined;
  const t = Date.parse(item.startsAt);
  if (!Number.isFinite(t)) return undefined;
  return new Date(t).toLocaleString(undefined, { weekday: "short", month: "short", day: "numeric", hour: "numeric" });
}

export function DiscoverFeed({ d, onAskAgent }: { d: Discovery; onAskAgent: (q: string) => void }) {
  const [turning, setTurning] = useState<ShelfItem | null>(null);
  const feed = d.feed;
  const shelves = feed?.shelves ?? [];
  const total = shelves.reduce((n, s) => n + s.items.length, 0);

  return (
    <div className="flex flex-col gap-7">
      {/* The standout: the count ticks up as the scope widens, with the same
          sentence the server wrote about what is being counted. */}
      <Reveal>
        <header className="dsc-glass relative overflow-hidden p-6 sm:p-9" data-standout="discover-hero">
          <div className="relative z-[1] flex flex-col gap-4">
            <p className="text-[12px] font-bold uppercase tracking-[0.14em]" style={{ color: "var(--dsc-accent)" }}>
              Discover
            </p>
            <h1 className="dsc-h1">
              <NumberTicker value={total} className="tabular-nums" data-component="magicui/number-ticker" /> things
              <br />
              worth leaving the house for
            </h1>
            <p className="dsc-lede">{feed?.summary ?? "Finding what's around you…"}</p>

            <div className="flex flex-wrap gap-2 pt-1">
              <button className="dsc-btn" onClick={() => onAskAgent("What should I do this weekend?")}>
                <Icon name="spark" size={18} />
                Ask what to do
              </button>
              {feed?.counts ? (
                <span className="dsc-chip" aria-label="What this feed is drawn from">
                  {feed.counts.places} places · {feed.counts.events} events · {feed.counts.deals} deals
                </span>
              ) : null}
            </div>
          </div>
        </header>
      </Reveal>

      {/* Where and when, as chips. Not a settings page. */}
      <div className="flex flex-col gap-2">
        <div className="dsc-scroll-x" role="group" aria-label="How far to look">
          {(feed?.scopes ?? []).map((s) => (
            <button key={s.id} className="dsc-chip" aria-pressed={d.scope === s.id} onClick={() => d.setScope(s.id)}>
              {s.label}
            </button>
          ))}
        </div>
        <div className="dsc-scroll-x" role="group" aria-label="When">
          <button className="dsc-chip" aria-pressed={d.time === ""} onClick={() => d.setTime("")}>
            Any time
          </button>
          {(feed?.timeScopes ?? []).map((t) => (
            <button key={t.id} className="dsc-chip" aria-pressed={d.time === t.id} onClick={() => d.setTime(t.id)}>
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {d.time === "past" ? (
        <Note>
          Past events stay here so you can find somewhere you went again — they are out of every upcoming list, not
          deleted.
        </Note>
      ) : null}

      {d.loading && shelves.length === 0 ? (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="dsc-card" style={{ aspectRatio: "16 / 19", opacity: 0.4 }} />
          ))}
        </div>
      ) : null}

      {!d.loading && total === 0 ? (
        <Empty
          title="Nothing here for this place and time yet"
          body="Widen how far you'll go, pick a different time, or import what OpenStreetMap already knows about your area from the Map tab."
          action={
            <button className="dsc-btn dsc-btn-quiet" onClick={() => d.setScope("mi100")}>
              Look further out
            </button>
          }
        />
      ) : null}

      {shelves.map((shelf, i) => (
        <Reveal key={shelf.id} delay={Math.min(i * 60, 240)}>
          <section className="flex flex-col gap-3">
            <div className="flex items-end justify-between gap-4">
              <div>
                <h2 className="dsc-h2">{shelf.title}</h2>
                <p className="mt-1 text-[13.5px]" style={{ color: "var(--dsc-dim)" }}>
                  {shelf.blurb}
                </p>
              </div>
              <span className="hidden text-[12.5px] sm:block" style={{ color: "var(--dsc-dim)" }}>
                {shelf.items.length}
              </span>
            </div>

            <div className="dsc-shelf">
              {shelf.items.map((item) => (
                <ListingCard
                  key={`${shelf.id}:${item.kind}:${item.id}`}
                  item={{
                    kind: item.kind,
                    id: item.id,
                    title: item.title,
                    category: item.category,
                    city: item.city,
                    photoUrl: item.photoUrl,
                    priceTier: item.priceTier,
                    distanceMi: item.distanceMi,
                    when: when(item),
                    adultOnly: item.adultOnly,
                    reasons: item.reasons,
                    saveCount: item.saveCount,
                    likeCount: item.likeCount,
                    commentCount: item.commentCount,
                    contributor: item.contributor,
                    sourceLine: checkedLine(item.source),
                  }}
                  onSave={() => void d.save(item.kind, item.id)}
                  onDismiss={() => setTurning(item)}
                  saving={d.busy === `save:${item.id}`}
                />
              ))}
            </div>
          </section>
        </Reveal>
      ))}

      {/* A quiet band of what people are saving. Motion with a job: it is the
          only thing on the page that says "this is alive". */}
      {total > 6 ? (
        <Reveal>
          <section className="dsc-glass overflow-hidden py-4">
            <p className="px-5 pb-3 text-[11.5px] font-bold uppercase tracking-[0.12em]" style={{ color: "var(--dsc-dim)" }}>
              Being saved around you
            </p>
            <Marquee pauseOnHover className="[--duration:42s]" data-component="magicui/marquee">
              {/* De-duplicated first. One listing can sit on several shelves —
                  COSI is Picked for you AND Family weekend — so a flat map of
                  every shelf repeats it, which React reported as duplicate keys
                  and a reader would have seen as the same name scrolling twice. */}
              {uniqueByTarget(shelves.flatMap((s) => s.items))
                .slice(0, 18)
                .map((item) => (
                  <span
                    key={`mq:${item.kind}:${item.id}`}
                    className="mx-1.5 inline-flex items-center gap-2 rounded-full border px-4 py-2 text-[13px] font-semibold"
                    style={{
                      borderColor: `hsl(${categoryHue(item.category as CategoryId)} 70% 60% / .28)`,
                      color: `hsl(${categoryHue(item.category as CategoryId)} 70% 80%)`,
                    }}
                  >
                    {item.title}
                    <span style={{ opacity: 0.6 }}>{item.city}</span>
                  </span>
                ))}
            </Marquee>
          </section>
        </Reveal>
      ) : null}

      {turning ? (
        <Sheet title={`Why not ${turning.title}?`} onClose={() => setTurning(null)}>
          <p className="dsc-lede mb-5">
            Pick a reason and the next list changes. &ldquo;Not interested in this kind of thing&rdquo; turns the whole
            category down; the rest only hide this one.
          </p>
          <div className="grid gap-2 sm:grid-cols-2">
            {(d.feed?.dismissReasons ?? []).map((r) => (
              <button
                key={r.id}
                className="dsc-btn dsc-btn-quiet justify-start"
                onClick={async () => {
                  await d.dismiss(turning.kind, turning.id, r.id, turning.category);
                  setTurning(null);
                }}
              >
                {r.label}
              </button>
            ))}
          </div>
        </Sheet>
      ) : null}
    </div>
  );
}

/** One row per listing, keeping the first time it appears. */
function uniqueByTarget<T extends { kind: string; id: string }>(items: T[]): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const item of items) {
    const key = `${item.kind}:${item.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  return out;
}
