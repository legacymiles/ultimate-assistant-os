"use client";

// Explore — the discovery wall. Shelves first, then the whole library with the
// filters and the sort. A search typed in the top bar narrows it live.

import { useMemo, useState } from "react";
import { CATEGORIES, type Category } from "@/lib/image-studio/styleprint/types";
import { filterStyles, SORTS, type SortId } from "@/lib/image-studio/styleprint/explore";
import type { StyleprintApi } from "@/lib/image-studio/styleprint/useStyleprint";
import type { Screen } from "./StyleprintApp";
import { Count, Empty, FeatureRail, Lit, LoraTruth, ProviderNotice, StyleCard } from "./parts";
import { Icon } from "./icons";
import { lookFor, seedOf, Swatch } from "./Swatch";

const SORT_LABEL: Record<SortId, string> = {
  trending: "Trending now",
  newest: "Recently added",
  popular: "Most used",
  favorites: "Most favorited",
  name: "A to Z",
};

export function ExploreView({ api, query, go }: { api: StyleprintApi; query: string; go: (s: Screen) => void }) {
  const [category, setCategory] = useState<Category | "">("");
  const [sort, setSort] = useState<SortId>("trending");
  const data = api.explore;
  const favorites = useMemo(() => new Set(data?.favorites ?? []), [data]);

  const list = useMemo(() => (data ? filterStyles(data.styles, { q: query, category, sort }) : []), [data, query, category, sort]);
  const searching = Boolean(query.trim()) || Boolean(category);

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
              <div className="grid">
                {shelf.styles.map((s, i) => {
                  const card = (
                    <StyleCard
                      style={s}
                      favorited={favorites.has(s.id)}
                      onOpen={(id) => go({ at: "style", id })}
                      onFavorite={onFavorite}
                      wide={shelf.id === "featured"}
                    />
                  );
                  // The page's one lit thing: the style being featured right now.
                  return shelf.id === "featured" && i === 0 ? (
                    <Lit key={`${shelf.id}-${s.id}`} label="featured-style">
                      {card}
                    </Lit>
                  ) : (
                    <div key={`${shelf.id}-${s.id}`} style={{ display: "contents" }}>
                      {card}
                    </div>
                  );
                })}
              </div>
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
                  <button key={c.id} type="button" className="creator" onClick={() => go({ at: "creator", id: c.id })} aria-label={`Open ${c.handle}'s profile`}>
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
            <div className="grid">
              {list.map((s) => (
                <StyleCard key={`all-${s.id}`} style={s} favorited={favorites.has(s.id)} onOpen={(id) => go({ at: "style", id })} onFavorite={onFavorite} />
              ))}
            </div>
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
