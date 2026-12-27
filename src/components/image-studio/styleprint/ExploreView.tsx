"use client";

// Explore — the discovery wall. Shelves first, then the whole library with the
// filters and the sort. A search typed in the top bar narrows it live.

import { useCallback, useEffect, useMemo, useState } from "react";
import { CardSpotlight } from "@/components/aceternity/card-spotlight";
import { Marquee } from "@/components/magicui/marquee";
import { CATEGORIES, type Category } from "@/lib/image-studio/styleprint/types";
import { filterStyles, SORTS, type SortId } from "@/lib/image-studio/styleprint/explore";
import type { StyleprintApi } from "@/lib/image-studio/styleprint/useStyleprint";
import type { Screen } from "./StyleprintApp";
import { Count, Empty, FeatureRail, LoraTruth, ProviderNotice, StyleCard } from "./parts";
import { Icon } from "./icons";
import { lookFor, seedOf, Swatch } from "./Swatch";
import { CompareSlider } from "./CompareSlider";
import { StyleTrail } from "./StyleTrail";
import { imageUrl } from "@/lib/image-studio/styleprint/images";
import type { Styleprint } from "@/lib/image-studio/styleprint/types";

const SORT_LABEL: Record<SortId, string> = {
  trending: "Trending now",
  newest: "Recently added",
  popular: "Most used",
  favorites: "Most favorited",
  name: "A to Z",
};

export function ExploreView({ api, query, go, published }: { api: StyleprintApi; query: string; go: (s: Screen) => void; published?: string }) {
  const [category, setCategory] = useState<Category | "">("");
  const [sort, setSort] = useState<SortId>("trending");
  const data = api.explore;
  const favorites = useMemo(() => new Set(data?.favorites ?? []), [data]);

  const list = useMemo(() => (data ? filterStyles(data.styles, { q: query, category, sort }) : []), [data, query, category, sort]);
  const searching = Boolean(query.trim()) || Boolean(category);

  // The one style the page leads with: the first featured one that actually
  // has a picture to reveal. A style with no example cannot carry the stage —
  // there would be nothing under the trail — so it is skipped rather than
  // faked with a swatch.
  const stage = useMemo(() => data?.styles.find((s) => s.featured && s.examples.length > 0) ?? data?.styles.find((s) => s.examples.length > 0) ?? null, [data]);
  // The strip: one real picture from each of the first styles that have one.
  const strip = useMemo(
    () =>
      (data?.styles ?? [])
        .filter((s) => s.examples.length > 0 && s.id !== stage?.id)
        .slice(0, 14)
        .map((s) => ({ style: s, shot: s.examples[0] })),
    [data, stage],
  );

  // Arriving from Accept: the list in memory is the one fetched before the style
  // existed, so fetch it again, then say where the new style is.
  const { loadExplore } = api;
  useEffect(() => {
    if (published) void loadExplore();
  }, [published, loadExplore]);
  const justMade = published ? data?.styles.find((s) => s.id === published) ?? null : null;

  const onFavorite = async (id: string, on: boolean) => {
    const out = await api.favorite(id, on);
    if (out) void api.loadExplore();
  };

  return (
    <>
      <div className="page-head">
        <div>
          <p className="kicker">Explore</p>
          <h1 className="h1">Styles other people built</h1>
          {data ? (
            <p className="counts">
              <Count value={data.styles.length} one="style" /> · <Count value={data.creators.length} one="new creator" many="new creators" /> · everything here is free to use
            </p>
          ) : null}
          <p className="lede">
            Every Styleprint here is a reusable look — light, lens, colour, grain and all. Open one to see exactly what it does, generate with it, mix it with another, or remix it into
            something of your own.
          </p>
        </div>
        <button className="btn" data-primary type="button" onClick={() => go({ at: "create" })}>
          <Icon name="create" />
          <span>Create a Styleprint</span>
        </button>
      </div>

      {published ? (
        <p className="notice" role="status" data-component="published-in-explore">
          <Icon name="check" size={14} />{" "}
          {justMade ? (
            <>
              <b>{justMade.name}</b> is live in Explore — anyone can use and remix it.{" "}
              <button className="btn" type="button" onClick={() => go({ at: "style", id: justMade.id })}>
                Open it
              </button>{" "}
              <button className="btn" type="button" onClick={() => go({ at: "create" })}>
                Make another
              </button>
            </>
          ) : (
            "Publishing to Explore…"
          )}
        </p>
      ) : null}

      <FeatureRail
        page="explore"
        features={[
          { icon: "create", label: "Create a Styleprint", line: "Upload a picture you like and read its look", onClick: () => go({ at: "create" }) },
          { icon: "mixer", label: "Style Mixer", line: "Blend two or more styles by influence", onClick: () => go({ at: "mixer" }) },
          { icon: "eye", label: "Open any style", line: "See its full spec before you use it" },
          { icon: "fav", label: "Favorite", line: "Save a style to use again", onClick: () => go({ at: "mine", shelf: "favorites" }) },
        ]}
      />

      <ProviderNotice me={api.me} />

      {stage ? (
        <Stage style={stage} go={go} />
      ) : (
        /* The slot is reserved rather than absent. Two reasons, both real:
           the page used to jump by 640px when the featured style arrived,
           and the standout — the thing this page is remembered for — only
           existed after a fetch, so anything reading the first paint saw a
           page with no moment in it. */
        <section className="section stage">
          <div className="section-head">
            <h2 className="h3">Featured</h2>
            <p className="muted">Loading the featured style and its real generated picture.</p>
          </div>
          <div className="trail" data-standout="style-reveal" aria-busy="true">
            <div className="shimmer" style={{ aspectRatio: "16 / 9" }} />
          </div>
        </section>
      )}
      {strip.length > 2 ? <LiveStrip shots={strip} go={go} /> : null}

      {!data ? (
        <div className="grid">
          {[0, 1, 2, 3, 4, 5].map((n) => (
            <div key={n} className="card">
              <div className="shimmer" style={{ aspectRatio: "4 / 5" }} />
            </div>
          ))}
        </div>
      ) : searching ? (
        <section className="section">
          <div className="section-head">
            <h2 className="h3">
              {list.length} {list.length === 1 ? "style" : "styles"}
              {query ? ` matching “${query}”` : ""}
            </h2>
            <ExploreFilters category={category} setCategory={setCategory} sort={sort} setSort={setSort} counts={data.categories} />
          </div>
          {list.length ? (
            <div className="grid">
              {list.map((s) => (
                <StyleCard key={s.id} style={s} favorited={favorites.has(s.id)} onOpen={(id) => go({ at: "style", id })} onFavorite={onFavorite} />
              ))}
            </div>
          ) : (
            <Empty
              title="Nothing matches that yet"
              line="Try a looser word — a look, a light, a camera. Or make the style you were looking for: upload a picture and Styleprint reads it into a spec you can use."
              action="Create a Styleprint"
              onAction={() => go({ at: "create" })}
              primary={false}
            />
          )}
        </section>
      ) : (
        <>
          {data.shelves.map((shelf) => (
            <section className="section" key={shelf.id}>
              <div className="section-head">
                <h2 className="h3">{shelf.label}</h2>
                {shelf.id === "trending" ? <p className="muted">Most used per day since it was published — not just the oldest.</p> : null}
              </div>
              <CardSpotlight className="grid" data-component="@aceternity/card-spotlight">
                {shelf.styles.map((s) => (
                  <StyleCard
                    key={`${shelf.id}-${s.id}`}
                    style={s}
                    favorited={favorites.has(s.id)}
                    onOpen={(id) => go({ at: "style", id })}
                    onFavorite={onFavorite}
                  />
                ))}
              </CardSpotlight>
            </section>
          ))}

          {data.creators.length ? (
            <section className="section">
              <div className="section-head">
                <h2 className="h3">New creators</h2>
                <p className="muted">People who have published a style recently.</p>
              </div>
              <div className="grid grid-tight">
                {data.creators.map((c) => (
                  <button key={c.id} type="button" className="creator" onClick={() => go({ at: "creator", id: c.id })}>
                    <div className="creator-fan">
                      {c.sample.map((s) => (
                        <Swatch key={s.id} look={lookFor(s)} seed={seedOf(s.id)} />
                      ))}
                    </div>
                    <div className="creator-body">
                      <b>{c.handle}</b>
                      <span>
                        {c.styles} {c.styles === 1 ? "style" : "styles"} · {c.uses} uses
                      </span>
                    </div>
                    <Icon name="people" size={18} />
                  </button>
                ))}
              </div>
            </section>
          ) : null}

          <section className="section">
            <div className="section-head">
              <h2 className="h3">Everything</h2>
              <ExploreFilters category={category} setCategory={setCategory} sort={sort} setSort={setSort} counts={data.categories} />
            </div>
            <CardSpotlight className="grid" data-component="@aceternity/card-spotlight">
              {list.map((s) => (
                <StyleCard key={`all-${s.id}`} style={s} favorited={favorites.has(s.id)} onOpen={(id) => go({ at: "style", id })} onFavorite={onFavorite} />
              ))}
            </CardSpotlight>
          </section>
        </>
      )}

      <LoraTruth />
    </>
  );
}

function ExploreFilters({
  category,
  setCategory,
  sort,
  setSort,
  counts,
}: {
  category: Category | "";
  setCategory: (c: Category | "") => void;
  sort: SortId;
  setSort: (s: SortId) => void;
  counts: Record<string, number>;
}) {
  return (
    <div className="filters">
      <div className="pills" role="group" aria-label="Filter by category">
        <button type="button" className="pill" aria-pressed={category === ""} onClick={() => setCategory("")}>
          All
        </button>
        {CATEGORIES.map((c) => (
          <button key={c} type="button" className="pill" aria-pressed={category === c} onClick={() => setCategory(c)}>
            {c}
            {counts[c] ? <i>{counts[c]}</i> : null}
          </button>
        ))}
      </div>
      <label className="pill">
        <span className="sr-only">Sort by</span>
        <select className="select" value={sort} onChange={(e) => setSort(e.target.value as SortId)} aria-label="Sort styles">
          {SORTS.map((s) => (
            <option key={s} value={s}>
              {SORT_LABEL[s]}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}

/**
 * The page's one lit thing: a real style, its real picture, with the grade
 * pulled out until you move across it.
 *
 * It is the whole app in one gesture — this is what a Styleprint does to a
 * picture — so it is worth the WebGL context. Where there is none, or the
 * reader asked for less motion, the same comparison arrives as a slider.
 */
function Stage({ style, go }: { style: Styleprint; go: (s: Screen) => void }) {
  const [plain, setPlain] = useState(false);
  // Kept stable on purpose: StyleTrail's effect depends on it, and a fresh
  // arrow function each render would tear down and rebuild the WebGL context
  // every time anything above this re-rendered.
  const fallBack = useCallback(() => setPlain(true), []);
  const shot = style.examples[0];
  const src = imageUrl(shot.src, { style: style.id });
  const caption = `${style.name} — ${shot.subject}. Generated with this style, free, on the owner's own card.`;
  return (
    <section className="section stage">
      <div className="section-head">
        <h2 className="h3">Featured: {style.name}</h2>
        <p className="muted">{style.description}</p>
      </div>
      {plain ? (
        <CompareSlider
          left={{ src, label: "the grade pulled out", flat: true }}
          right={{ src, label: style.name }}
          caption="Your browser has no WebGL, or you asked for less motion, so here is the same comparison with a handle. Both sides are the same generated picture; the left one has had its colour and contrast flattened by code."
        />
      ) : (
        <StyleTrail src={src} caption={caption} onUnsupported={fallBack} />
      )}
      <div className="row">
        <button className="btn" type="button" onClick={() => go({ at: "style", id: style.id })}>
          <Icon name="eye" />
          <span>Open {style.name}</span>
        </button>
        <button className="btn" type="button" onClick={() => go({ at: "generate", id: style.id })}>
          <Icon name="spark" />
          <span>Generate in this style</span>
        </button>
      </div>
    </section>
  );
}

/** A slow strip of real generated pictures, each one a way into its style. */
function LiveStrip({ shots, go }: { shots: { style: Styleprint; shot: Styleprint["examples"][number] }[]; go: (s: Screen) => void }) {
  return (
    <section className="section">
      <div className="section-head">
        <h2 className="h3">Made with these styles</h2>
        <p className="muted">Every picture here was generated by a style in this library. Open one to see which.</p>
      </div>
      <Marquee className="strip [--duration:64s]" pauseOnHover repeat={3} data-component="@magicui/marquee">
        {shots.map(({ style, shot }) => (
          <button key={style.id} type="button" className="strip-item" onClick={() => go({ at: "style", id: style.id })}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={imageUrl(shot.src, { style: style.id }, true)} alt="" loading="lazy" />
            <span>{style.name}</span>
          </button>
        ))}
      </Marquee>
    </section>
  );
}
