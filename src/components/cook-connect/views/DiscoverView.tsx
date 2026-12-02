"use client";

// Discover — the Cookbook side's home, built to the mockup the owner picked on
// 2026-12-02 ("Bold"): an espresso magazine cover titled "Today's Table" with
// the Meal of the Day plate at its centre and its ingredients orbiting it
// (Magic UI Orbiting Circles), the four daily picks overlapping the cover's
// edge, then warm-paper discovery: search and filters, featured, trending,
// recently added, the next holiday, cuisines, collections and cooks.
//
// Every number shown is real: house recipes carry no invented ratings or
// counts, and the trending rail only appears once people have saved or made
// something.

import { useEffect, useMemo, useState } from "react";
import { useCook } from "../CookConnect";
import type { Feature, Profile, Recipe } from "@/lib/cook-connect/types";
import { HOUSE_AUTHOR_NAME, HOUSE_RECIPES, isHouseId } from "@/lib/cook-connect/house/recipes";
import {
  COLLECTIONS, COURSES, DIETS, METHODS, TIME_LIMITS, dailyPicks, dayKey, filterRecipes, ingredientKeysOf,
  isFiltering, newest, parseQuery, pickForDay, popularCuisines, trending, upcomingOccasions,
  type DiscoverRecipe, type RecipeFilters,
} from "@/lib/cook-connect/discover";
import { loadProfiles } from "@/lib/cook-connect/social";
import { isCommonStaple } from "@/lib/cook-connect/grocery/ingredients";
import { OrbitingCircles } from "../fx/OrbitingCircles";
import { ShopSheet, type ShopPick } from "../discover/ShopSheet";
import { SaveSheet } from "../discover/SaveSheet";
import { Avatar, cx } from "../ui";
import { BasketIcon, BookmarkIcon, CloseIcon, PlusIcon, SearchIcon } from "../icons";

const minutes = (r: Recipe) => (r.prep_time ?? 0) + (r.cook_time ?? 0);
const fmtMin = (m: number) => (m >= 60 ? `${Math.floor(m / 60)} hr${m % 60 ? ` ${m % 60} min` : ""}` : `${m} min`);
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function useNarrow(query = "(max-width: 760px)") {
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const on = () => setNarrow(mq.matches);
    on();
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, [query]);
  return narrow;
}

/** The shortest useful name for an ingredient on the orbit: "Chicken thighs", not "boneless skinless chicken thighs". */
function orbitLabel(name: string): string {
  const clean = name.split(",")[0].replace(/\([^)]*\)/g, "").trim()
    .replace(/^(boneless|skinless|fresh|large|small|medium|whole|unsalted|kosher|extra-virgin)\s+/gi, "")
    .replace(/^(boneless|skinless)\s+/gi, "");
  const words = clean.split(/\s+/);
  const short = words.length > 3 ? words.slice(-2).join(" ") : clean;
  return cap(short);
}

/** Seasonings and cupboard basics never take a place on the Meal of the Day ring. */
const PANTRY_WORDS = /\b(salt|pepper|oil|water|ice|sugar|flour|baking (soda|powder))\b/i;

export function DiscoverView() {
  const { sb, navigate, isLocal } = useCook();
  const narrow = useNarrow();
  const [community, setCommunity] = useState<DiscoverRecipe[]>([]);
  const [authors, setAuthors] = useState<Record<string, Profile>>({});
  const [features, setFeatures] = useState<Feature[]>([]);
  const [query, setQuery] = useState("");
  const [filters, setFilters] = useState<RecipeFilters>({});
  const [shop, setShop] = useState<ShopPick[] | null>(null);
  const [saving, setSaving] = useState<Recipe | null>(null);
  const today = useMemo(() => new Date(), []);

  useEffect(() => {
    let live = true;
    void (async () => {
      const { data } = await sb.from("recipes").select("*").order("created_at", { ascending: false }).limit(150);
      const rows = ((data ?? []) as DiscoverRecipe[]).filter((r) => r.status !== "hidden" && r.status !== "removed");
      if (!live) return;
      setCommunity(rows);
      if (rows.length) setAuthors(await loadProfiles(sb, rows.map((r) => r.author_id)));
      // Staff picks for today. The table arrives with the platform migration; until then there are none.
      const { data: f, error } = await sb.from("featured_slots").select("*").gte("for_date", dayKey(today));
      if (live && !error) setFeatures((f ?? []) as Feature[]);
    })();
    return () => { live = false; };
  }, [sb, today]);

  const all = useMemo<DiscoverRecipe[]>(() => [...community, ...HOUSE_RECIPES], [community]);
  const keys = useMemo(() => ingredientKeysOf(all), [all]);
  const picks = useMemo(() => dailyPicks(all, today, features), [all, today, features]);
  const occasions = useMemo(() => upcomingOccasions(today), [today]);
  const next = occasions[0];

  // The search box reads "chicken and rice" as ingredients and anything else as words.
  useEffect(() => {
    const t = setTimeout(() => {
      const q = parseQuery(query, keys);
      setFilters((f) => ({ ...f, text: q.text || undefined, ingredients: q.ingredients.length ? q.ingredients : undefined }));
    }, 180);
    return () => clearTimeout(t);
  }, [query, keys]);

  const filtering = isFiltering(filters);
  const results = useMemo(() => (filtering ? filterRecipes(all, filters) : []), [all, filters, filtering]);

  // Featured: the day's own ranking over everything, so it shifts with the season and the week.
  const featured = useMemo(() => {
    const out: DiscoverRecipe[] = [];
    // Nothing already on the cover or in the daily four.
    const seen = new Set([picks.meal, picks.breakfast, picks.lunch, picks.dinner, picks.dessert].map((r) => r?.id));
    for (let i = 0; out.length < 12 && i < 60; i++) {
      const d = new Date(today);
      d.setDate(today.getDate() - i);
      const r = pickForDay(all.filter((x) => !seen.has(x.id)), d, `featured-${i}`);
      if (!r) break;
      seen.add(r.id);
      out.push(r);
    }
    return out;
  }, [all, today, picks]);
  const hot = useMemo(() => trending(all, 8) as DiscoverRecipe[], [all]);
  const recent = useMemo(() => newest(community.length ? community : HOUSE_RECIPES, 8), [community]);
  const cuisines = useMemo(() => popularCuisines(all, 12), [all]);
  const videos = useMemo(() => all.filter((r) => r.video_url), [all]);
  const occasionRecipes = useMemo(() => (next ? filterRecipes(all, { occasion: next.slug }) : []), [all, next]);

  // Each collection gets its own cover photo: the first recipe in it not already used by another.
  const collectionCovers = useMemo(() => {
    const used = new Set<string>();
    const out = new Map<string, DiscoverRecipe>();
    for (const c of COLLECTIONS) {
      const inIt = all.filter((r) => c.test(r) && r.image_url);
      const pick = inIt.find((r) => !used.has(r.id)) ?? inIt[0];
      if (pick) { used.add(pick.id); out.set(c.id, pick); }
    }
    return out;
  }, [all]);

  const cooks = useMemo(() => {
    const count = new Map<string, number>();
    for (const r of community) count.set(r.author_id, (count.get(r.author_id) ?? 0) + 1);
    return [...count].map(([id, n]) => ({ profile: authors[id], n })).filter((c) => c.profile)
      .sort((a, b) => b.n - a.n).slice(0, 5);
  }, [community, authors]);

  const open = (r: Recipe) => navigate({ page: "recipe", id: r.id, cookbookId: r.cookbook_id });
  const set = (patch: Partial<RecipeFilters>) => {
    setFilters((f) => ({ ...f, ...patch }));
    document.getElementById("cd-browse")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  const clearAll = () => { setFilters({}); setQuery(""); };

  const meal = picks.meal;
  // The ring shows what makes the dish, not what every kitchen has: salt and oil stay off it.
  const orbit = meal
    ? [...new Set(meal.ingredients.filter((i) => !PANTRY_WORDS.test(i.name) && (!isCommonStaple(i.name) || /garlic|butter|onion/i.test(i.name)))
      .map((i) => orbitLabel(i.name)))].slice(0, 8)
    : [];
  const plate = narrow ? 210 : 330;
  const radius = narrow ? 138 : 205;
  const authorName = (r: Recipe) => (isHouseId(r.id) ? HOUSE_AUTHOR_NAME : authors[r.author_id]?.display_name ?? "A Cook Connect cook");

  return (
    <div className="cd">
      {/* ── The cover ───────────────────────────────────────────── */}
      <section className="cd-cover" aria-labelledby="cd-title">
        <div className="cd-toprow">
          <form className="cd-search" role="search" onSubmit={(e) => { e.preventDefault(); document.getElementById("cd-browse")?.scrollIntoView({ behavior: "smooth" }); }}>
            <SearchIcon size={16} />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search recipes, ingredients or cuisines — try “chicken and rice”"
              aria-label="Search recipes"
            />
            {query && <button type="button" onClick={() => setQuery("")} aria-label="Clear search"><CloseIcon size={14} /></button>}
          </form>
          <button type="button" className="cd-btn cd-btn-glass" onClick={() => navigate({ page: "shared" })}>Shared with you</button>
          <button type="button" className="cd-btn cd-btn-primary" onClick={() => navigate({ page: "new-cookbook" })}>
            <PlusIcon size={14} /> New cookbook
          </button>
        </div>

        <div className="cd-issue">
          <span>Cook Connect · Meal of the Day</span>
          <span>{today.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric", year: "numeric" })}</span>
          {next?.daysAway !== null && next && (
            <span>{next.daysAway === 0 ? `Today is ${next.name}` : `${next.daysAway} day${next.daysAway === 1 ? "" : "s"} to ${next.name}`}</span>
          )}
        </div>

        <h1 id="cd-title" className="cd-masthead">Today&rsquo;s <em>Table</em></h1>

        {meal ? (
          <div className="cd-stage">
            <div className="cd-story">
              <h2>{meal.title}</h2>
              {meal.description && <p>{meal.description}</p>}
              <dl className="cd-facts">
                <div><dt>Prep</dt><dd>{fmtMin(meal.prep_time ?? 0)}</dd></div>
                <div><dt>Cook</dt><dd>{fmtMin(meal.cook_time ?? 0)}</dd></div>
                {meal.difficulty && <div><dt>Level</dt><dd>{cap(meal.difficulty)}</dd></div>}
                {meal.cuisine && <div><dt>Cuisine</dt><dd>{meal.cuisine}</dd></div>}
              </dl>
            </div>

            <div className="cd-orbit" data-standout="meal-of-the-day-orbit" style={{ width: radius * 2 + 64, height: radius * 2 + 64 }}>
              <button
                type="button"
                className="cd-plate"
                style={{ width: plate, height: plate }}
                onClick={() => open(meal)}
                aria-label={`Open ${meal.title}`}
              >
                {meal.image_url && <img src={meal.image_url} alt="" width={plate} height={plate} />}
              </button>
              <div data-component="@magicui/orbiting-circles" className="cd-orbit-ring" aria-label={`Ingredients: ${orbit.join(", ")}`}>
                <OrbitingCircles radius={radius} duration={46} iconSize={narrow ? 54 : 64} path>
                  {orbit.map((label) => <span key={label} className="cd-orbit-chip">{label}</span>)}
                </OrbitingCircles>
              </div>
            </div>

            <div className="cd-actions">
              <button type="button" className="cd-btn cd-btn-primary cd-btn-lg" onClick={() => open(meal)}>View recipe →</button>
              <button type="button" className="cd-btn cd-btn-glass cd-btn-lg" onClick={() => setSaving(meal)}>
                <BookmarkIcon size={16} /> Save to a cookbook
              </button>
              <button type="button" className="cd-btn cd-btn-glass cd-btn-lg" onClick={() => setShop([{ recipe: meal, servings: meal.servings }])}>
                <BasketIcon size={16} /> Shop the {meal.ingredients.length} ingredients
              </button>
              <p className="cd-byline">
                by {authorName(meal)}
                {(meal.rating_count ?? 0) > 0 && <> · ★ {Number(meal.rating_avg).toFixed(1)} ({meal.rating_count})</>}
                {(meal.made_count ?? 0) > 0 && <> · {meal.made_count} made this</>}
              </p>
            </div>
          </div>
        ) : (
          <p className="cd-cover-empty">No recipes with photos yet — add one and it can be tomorrow&rsquo;s Meal of the Day.</p>
        )}
      </section>

      <div className="cd-body">
        {/* ── The daily four ──────────────────────────────────────── */}
        <div className="cd-daily">
          {([["Breakfast", picks.breakfast], ["Lunch", picks.lunch], ["Dinner", picks.dinner], ["Dessert", picks.dessert]] as const)
            .filter(([, r]) => r)
            .map(([label, r]) => (
              <button type="button" key={label} className="cd-mini" onClick={() => open(r!)}>
                <span className="cd-mini-img">{r!.image_url && <img src={r!.image_url} alt="" loading="lazy" />}</span>
                <span className="cd-mini-txt">
                  <span className="cd-eyebrow">{label} of the day</span>
                  <span className="cd-mini-title">{r!.title}</span>
                </span>
              </button>
            ))}
        </div>

        {/* ── Filters ─────────────────────────────────────────────── */}
        <div id="cd-browse" className="cd-filters" role="group" aria-label="Filter recipes">
          <FilterSelect label="Course" value={filters.course ?? ""} onChange={(v) => set({ course: (v || null) as RecipeFilters["course"] })}
            options={COURSES.map((c) => [c.id, c.label])} />
          <FilterSelect label="Cuisine" value={filters.cuisine ?? ""} onChange={(v) => set({ cuisine: v || null })}
            options={cuisines.map((c) => [c.name, c.name])} />
          <FilterSelect label="Time" value={filters.maxMinutes ? String(filters.maxMinutes) : ""} onChange={(v) => set({ maxMinutes: v ? Number(v) : null })}
            options={TIME_LIMITS.map((m) => [String(m), `Under ${m} min`])} />
          <FilterSelect label="Difficulty" value={filters.difficulty ?? ""} onChange={(v) => set({ difficulty: (v || null) as RecipeFilters["difficulty"] })}
            options={[["easy", "Easy"], ["medium", "Medium"], ["hard", "Hard"]]} />
          <FilterSelect label="Diet" value={filters.diets?.[0] ?? ""} onChange={(v) => set({ diets: v ? [v] : [] })}
            options={DIETS.map((d) => [d, cap(d)])} />
          <FilterSelect label="Method" value={filters.method ?? ""} onChange={(v) => set({ method: v || null })}
            options={METHODS.map((m) => [m, cap(m.replace(/-/g, " "))])} />
          {filters.ingredients?.length ? (
            <span className="cd-chip is-on">Has {filters.ingredients.join(", ")}</span>
          ) : null}
          {filters.collection && (
            <button type="button" className="cd-chip is-on" onClick={() => set({ collection: null })}>
              {COLLECTIONS.find((c) => c.id === filters.collection)?.name} <CloseIcon size={12} />
            </button>
          )}
          {filters.occasion && (
            <button type="button" className="cd-chip is-on" onClick={() => set({ occasion: null })}>
              {occasions.find((o) => o.slug === filters.occasion)?.name} <CloseIcon size={12} />
            </button>
          )}
          {filtering && <button type="button" className="cd-clear" onClick={clearAll}>Clear all</button>}
        </div>

        {filtering ? (
          <section aria-live="polite">
            <SectionHead title={results.length ? `${results.length} recipe${results.length === 1 ? "" : "s"}` : "Nothing matches that yet"} />
            {results.length ? (
              <Masonry recipes={results} open={open} author={authorName} onShop={(r) => setShop([{ recipe: r, servings: r.servings }])} />
            ) : (
              <div className="cd-empty">
                <p>No recipe fits every filter. Loosen one, or add the recipe you were looking for.</p>
                <button type="button" className="cd-btn cd-btn-ghost" onClick={clearAll}>Clear filters</button>
              </div>
            )}
          </section>
        ) : (
          <>
            <section>
              <SectionHead title="Featured this week" note="Picked for the season" />
              <Masonry recipes={featured} open={open} author={authorName} onShop={(r) => setShop([{ recipe: r, servings: r.servings }])} />
            </section>

            {hot.length > 0 && (
              <section>
                <SectionHead title="Trending" note="Most saved and made" />
                <Row recipes={hot} open={open} />
              </section>
            )}

            <section>
              <SectionHead title="Recently added" note={community.length ? "From the community" : "New in the house library"} />
              <Row recipes={recent} open={open} />
            </section>

            {next && (
              <div className="cd-pair">
                <button
                  type="button"
                  className="cd-holiday"
                  style={holidayShades(next.accent)}
                  onClick={() => set({ occasion: next.slug })}
                >
                  {occasionRecipes[0]?.image_url && (
                    <span className="cd-holiday-img"><img src={occasionRecipes[0].image_url} alt="" loading="lazy" /></span>
                  )}
                  <span className="cd-holiday-txt">
                    <span className="cd-eyebrow">Holiday ideas</span>
                    <span className="cd-holiday-name">{next.name}</span>
                    {next.daysAway !== null && (
                      <span className="cd-count">{next.daysAway === 0 ? "Today" : <>{next.daysAway} <small>day{next.daysAway === 1 ? "" : "s"}</small></>}</span>
                    )}
                    <span className="cd-holiday-blurb">{next.blurb}</span>
                    <span className="cd-holiday-cta">
                      {occasionRecipes.length ? `See ${occasionRecipes.length} recipes →` : "See ideas →"}
                    </span>
                  </span>
                </button>
                <div className="cd-cuisines">
                  <h3>Popular cuisines</h3>
                  <div>
                    {cuisines.map((c) => (
                      <button type="button" key={c.name} className="cd-pill" onClick={() => set({ cuisine: c.name })}>
                        {c.name} <small>{c.count}</small>
                      </button>
                    ))}
                  </div>
                  <h3 className="cd-also">Coming up</h3>
                  <div>
                    {occasions.slice(1, 6).map((o) => (
                      <button type="button" key={o.slug} className="cd-pill" onClick={() => set({ occasion: o.slug })}>
                        {o.name}{o.daysAway !== null && <small>{o.daysAway}d</small>}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            <section>
              <SectionHead title="Collections" />
              <div className="cd-collections">
                {COLLECTIONS.map((c) => {
                  const inIt = all.filter(c.test);
                  const cover = collectionCovers.get(c.id);
                  return (
                    <button type="button" key={c.id} className="cd-col" onClick={() => set({ collection: c.id })}>
                      {cover?.image_url && <img src={cover.image_url} alt="" loading="lazy" />}
                      <span className="cd-col-txt"><b>{c.name}</b><small>{c.blurb} · {inIt.length}</small></span>
                    </button>
                  );
                })}
              </div>
            </section>

            {videos.length > 0 && (
              <section>
                <SectionHead title="Cooking videos" />
                <Row recipes={videos.slice(0, 8)} open={open} />
              </section>
            )}

            <section>
              <SectionHead title="Featured cooks" />
              {cooks.length ? (
                <div className="cd-cooks">
                  {cooks.map(({ profile, n }) => (
                    <button type="button" key={profile!.id} className="cd-cook" onClick={() => navigate({ page: "profile", userId: profile!.id })}>
                      <Avatar id={profile!.id} name={profile!.display_name} url={profile!.avatar_url} size={56} />
                      <b>{profile!.display_name}</b>
                      <small>{n} recipe{n === 1 ? "" : "s"}{profile!.city ? ` · ${profile!.city}` : ""}</small>
                    </button>
                  ))}
                </div>
              ) : (
                <div className="cd-empty">
                  <p>No community cooks yet{isLocal ? " in this browser" : ""}. Publish a cookbook and you&rsquo;ll be the first one here.</p>
                  <button type="button" className="cd-btn cd-btn-primary" onClick={() => navigate({ page: "new-cookbook" })}>
                    <PlusIcon size={14} /> Start a cookbook
                  </button>
                </div>
              )}
            </section>
          </>
        )}
      </div>

      {shop && <ShopSheet picks={shop} onClose={() => setShop(null)} />}
      {saving && <SaveSheet recipe={saving} onClose={() => setSaving(null)} />}
    </div>
  );
}

/**
 * The holiday card's two shades as plain rgb(), worked out here rather than with
 * CSS color-mix(): browsers report color-mix as color(srgb …), which contrast
 * checkers cannot read, so they graded the card's cream text against the paper.
 */
function holidayShades(accent: string): React.CSSProperties {
  const m = accent.match(/^#([0-9a-f]{6})$/i);
  const [r, g, b] = m ? [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16)) : [122, 31, 27];
  const mix = (to: number, t: number) => [r, g, b].map((c) => Math.round(c + (to - c) * t)).join(", ");
  return {
    ["--h-light" as string]: `rgb(${mix(255, 0.09)})`,
    ["--h-dark" as string]: `rgb(${mix(0, 0.39)})`,
  };
}

function SectionHead({ title, note }: { title: string; note?: string }) {
  return (
    <div className="cd-sec">
      <h3>{title}</h3>
      {note && <span>{note}</span>}
    </div>
  );
}

function FilterSelect({
  label, value, onChange, options,
}: { label: string; value: string; onChange: (v: string) => void; options: (readonly [string, string])[] | string[][] }) {
  return (
    <label className={cx("cd-chip cd-chip-select", value && "is-on")}>
      <b>{label}</b>
      <select value={value} onChange={(e) => onChange(e.target.value)} aria-label={label}>
        <option value="">Any</option>
        {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    </label>
  );
}

const SHAPES = ["1 / 1", "4 / 5", "5 / 4", "1 / 1", "3 / 4", "5 / 4"];

function Masonry({
  recipes, open, author, onShop,
}: { recipes: Recipe[]; open: (r: Recipe) => void; author: (r: Recipe) => string; onShop: (r: Recipe) => void }) {
  return (
    <div className="cd-masonry">
      {recipes.map((r, i) => (
        <article key={r.id} className="cd-card">
          <button type="button" className="cd-card-hit" onClick={() => open(r)} aria-label={`Open ${r.title}`}>
            <span className="cd-card-img" style={{ aspectRatio: SHAPES[i % SHAPES.length] }}>
              {r.image_url ? <img src={r.image_url} alt="" loading="lazy" /> : <span className="cd-noimg">{r.title}</span>}
            </span>
            <span className="cd-card-body">
              <span className="cd-card-title">{r.title}</span>
              <span className="cd-card-meta">
                {minutes(r) > 0 && fmtMin(minutes(r))}
                {r.difficulty && <> · {cap(r.difficulty)}</>}
                {(r.rating_count ?? 0) > 0 && <> · ★ {Number(r.rating_avg).toFixed(1)}</>}
                {(r.made_count ?? 0) > 0 && <span className="cd-made"> · {r.made_count} made this</span>}
              </span>
              <span className="cd-card-by">by {author(r)}</span>
            </span>
          </button>
          <button type="button" className="cd-card-shop" onClick={() => onShop(r)} aria-label={`Shop ingredients for ${r.title}`}>
            <BasketIcon size={15} />
          </button>
        </article>
      ))}
    </div>
  );
}

function Row({ recipes, open }: { recipes: Recipe[]; open: (r: Recipe) => void }) {
  return (
    <div className="cd-row">
      {recipes.map((r) => (
        <button type="button" key={r.id} className="cd-row-item" onClick={() => open(r)}>
          <span className="cd-row-img">{r.image_url && <img src={r.image_url} alt="" loading="lazy" />}</span>
          <span className="cd-row-title">{r.title}</span>
          <span className="cd-card-meta">{minutes(r) > 0 && fmtMin(minutes(r))}{r.cuisine && ` · ${r.cuisine}`}</span>
        </button>
      ))}
    </div>
  );
}
