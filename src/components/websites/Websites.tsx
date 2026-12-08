"use client";

// ---------------------------------------------------------------------------
// Websites — the library, as a console.
//
// The owner picked this composition over two others: a hero that says what the
// page is at full size, and then the filters STOP HIDING — a column that is
// always open beside the results, instead of nine chips and a sheet. Their
// words for the version before it were "ugly, basic and scary", and the three
// things that made it so are fixed here by rule, not by taste:
//
//   * the scale floor — nothing on this page is under 15px, nothing tappable
//     under 44px, and the headline is the size of a headline;
//   * nothing hidden — every way to narrow the library is visible on arrival
//     in the left column (`data-rail`), and the only icon-only control left is
//     the sheet's close button;
//   * one primary action — the Ask bar in the hero, `data-primary`, the single
//     filled accent element on the screen.
//
// The owner never adds a website here. Every count is derived from folders,
// lists, the profile and memory on each open (see useWebsites), so the only
// buttons on this page are ways to LOOK at what is already saved.
// ---------------------------------------------------------------------------

import { useEffect, useMemo, useState } from "react";
import { Icon } from "../icons";
import { BorderBeam } from "../magicui/border-beam";
import { BentoCard, BentoGrid } from "../magicui/bento-grid";
import { HoverEffectGrid } from "../aceternity/card-hover-effect";
import { Drawer, DrawerClose, DrawerContent, DrawerDescription, DrawerTitle } from "../ui/drawer";
import { Spotlight } from "../aceternity/spotlight";
import { SiteCard } from "./SiteCard";
import { WebsitesChat } from "./WebsitesChat";
import { useWebsites } from "@/lib/websites/useWebsites";
import type { InboxSourceItem } from "@/lib/websites/collect";
import { categoryTree, domainCounts, placeCounts, tagCounts } from "@/lib/websites/merge";
import { searchWebsites, type SortKey, type WebsiteFilter } from "@/lib/websites/rank";
import type { Website } from "@/lib/websites/types";
import { domainOf } from "@/lib/websites/urlKey";

type ViewId = "all" | "categories" | "favorites" | "recent" | "visited" | "ask";

const SORTS: { id: SortKey; label: string }[] = [
  { id: "relevance", label: "Relevance" },
  { id: "added", label: "Date added" },
  { id: "alpha", label: "A–Z" },
  { id: "visited", label: "Most opened" },
];

const EMPTY: WebsiteFilter = {};

const VIEW_TITLE: Record<ViewId, string> = {
  all: "All websites",
  categories: "The category wall",
  favorites: "Favourites",
  recent: "Recently added",
  visited: "Recently visited",
  ask: "Ask Jarvis",
};

/** A category's tile size in the bento wall — the biggest shelf reads first. */
function bentoSpan(index: number, count: number): string {
  if (count <= 2) return "sm:col-span-1 xl:col-span-3";
  if (index === 0) return "sm:col-span-2 xl:col-span-2";
  if (index === 3) return "sm:col-span-2 xl:col-span-2";
  return "sm:col-span-1 xl:col-span-1";
}

export function Websites({ inbox }: { inbox?: InboxSourceItem[] }) {
  // A fresh array identity on every render would re-derive the whole library
  // on every keystroke, so the caller's inbox is pinned here.
  const inboxRef = useMemo(() => inbox ?? [], [inbox]);
  const lib = useWebsites(inboxRef);

  const [view, setView] = useState<ViewId>("all");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<SortKey>("relevance");
  const [filter, setFilter] = useState<WebsiteFilter>(EMPTY);
  /** On a phone the left column becomes a sheet pulled up from the bottom. */
  const [sheetOpen, setSheetOpen] = useState(false);
  const narrowScreen = useNarrowScreen();

  /**
   * The library proper. A URL that is only MENTIONED inside a note is derived
   * like any other, but it is not something the owner saved — so it is kept
   * out of every count as well as out of the list. The first version counted
   * mentions in the header and hid them in the results, which read as "2
   * websites · 0 of 2" and is exactly the kind of thing that makes a page feel
   * untrustworthy.
   */
  const sites = useMemo(
    () => (filter.showMentioned ? lib.sites : lib.sites.filter((s) => s.saved)),
    [lib.sites, filter.showMentioned],
  );
  const categories = useMemo(
    () => categoryTree(sites, lib.data.customCategories),
    [sites, lib.data.customCategories],
  );
  const tags = useMemo(() => tagCounts(sites), [sites]);
  const domains = useMemo(() => domainCounts(sites), [sites]);
  const places = useMemo(() => placeCounts(sites), [sites]);

  const favorites = useMemo(() => sites.filter((s) => s.favorite).length, [sites]);
  const visited = useMemo(() => sites.filter((s) => s.visits > 0).length, [sites]);
  const dead = useMemo(() => sites.filter((s) => s.status === "dead").length, [sites]);
  /** Addresses that live only inside somebody's prose, counted whether shown or not. */
  const mentioned = useMemo(() => lib.records.filter((r) => !r.saved).length, [lib.records]);

  const effective: WebsiteFilter = useMemo(
    () => ({
      ...filter,
      query,
      favoritesOnly: filter.favoritesOnly || view === "favorites",
      visitedOnly: filter.visitedOnly || view === "visited",
    }),
    [filter, query, view],
  );

  const effectiveSort: SortKey = view === "recent" ? "added" : view === "visited" ? "visited" : sort;
  const results = useMemo(() => searchWebsites(sites, effective, effectiveSort), [sites, effective, effectiveSort]);

  const chips = [
    filter.category && {
      label: `Category: ${filter.category}`,
      clear: () => setFilter((f) => ({ ...f, category: null, subcategory: null })),
    },
    filter.subcategory && {
      label: `Sub: ${filter.subcategory}`,
      clear: () => setFilter((f) => ({ ...f, subcategory: null })),
    },
    ...(filter.tags ?? []).map((t) => ({
      label: `Tag: ${t}`,
      clear: () => setFilter((f) => ({ ...f, tags: (f.tags ?? []).filter((x) => x !== t) })),
    })),
    filter.domain && { label: `Domain: ${filter.domain}`, clear: () => setFilter((f) => ({ ...f, domain: null })) },
    filter.place && { label: `Saved in: ${filter.place}`, clear: () => setFilter((f) => ({ ...f, place: null })) },
    filter.deadOnly && { label: "Dead links only", clear: () => setFilter((f) => ({ ...f, deadOnly: false })) },
    filter.showMentioned && {
      label: "Including mentions",
      clear: () => setFilter((f) => ({ ...f, showMentioned: false })),
    },
  ].filter(Boolean) as { label: string; clear: () => void }[];

  function go(next: ViewId, patch?: WebsiteFilter) {
    setView(next);
    if (patch) setFilter((f) => ({ ...f, ...patch }));
    setSheetOpen(false);
  }

  function addTag(tag: string) {
    setFilter((f) => ({
      ...f,
      tags: (f.tags ?? []).some((t) => t.toLowerCase() === tag.toLowerCase()) ? f.tags : [...(f.tags ?? []), tag],
    }));
    setView("all");
    setSheetOpen(false);
  }

  function showInLibrary(site: Website) {
    setFilter(EMPTY);
    setQuery(site.title);
    setView("all");
  }

  const narrowProps = {
    view,
    filter,
    counts: { all: sites.length, favorites, visited, dead, mentioned, categories: categories.length },
    categories,
    places,
    tags,
    domains,
    notes: lib.notes,
    ready: lib.ready,
    chips: chips.length,
    onGo: go,
    onTag: addTag,
    onFilter: (patch: WebsiteFilter) => {
      setFilter((f) => ({ ...f, ...patch }));
      setView("all");
      setSheetOpen(false);
    },
    onClear: () => {
      setFilter(EMPTY);
      setQuery("");
      setSheetOpen(false);
    },
  };

  return (
    /* The repo's faint ink (#6b7385) measures 3.7–4.0:1 on these surfaces, under
       the 4.5:1 the house standard asks for, and this page leans on faint text
       for the one line under every rail row. Lifted to #7f8799 (4.8–5.3:1) for
       this subtree only, so the other 47 apps are not restyled from here. */
    <div className="relative [--color-ink-faint:#7f8799]">
      <Hero
        lib={lib}
        sites={sites}
        dead={dead}
        onAsk={() => go("ask")}
        onShowDead={() => go("all", { ...EMPTY, deadOnly: true })}
      />

      <div className="grid lg:grid-cols-[19rem_minmax(0,1fr)]">
        {/* The rail, always open: every way to narrow the library, on arrival. */}
        <aside aria-label="Narrow it down" className="hidden border-r border-line bg-white/[0.015] px-6 pb-28 pt-10 lg:block">
          <NarrowPanel {...narrowProps} />
        </aside>

        <section className="min-w-0 px-5 pb-28 pt-10 sm:px-8">
          <div className="flex flex-wrap items-center gap-4">
            {/* Title and count take the phone's first row together, so the two
                narrowing controls can share the second one instead of stacking.
                Four full-width controls used to sit between the heading and the
                first result. */}
            <div className="flex items-center gap-4 max-sm:w-full">
              <h2 className="text-[clamp(2rem,3.4vw,2.6rem)] font-extralight leading-none tracking-[-0.03em] text-ink">
                {VIEW_TITLE[view]}
              </h2>
              {view !== "ask" && (
                <span className="text-[16px] text-ink-faint">
                  {results.length} of {sites.length}
                </span>
              )}
            </div>
            {/* Hidden on a phone: the reading desk above already carries this
                chip, and two copies of it pushed the first result off screen. */}
            {dead > 0 && view !== "ask" && (
              <button
                onClick={() => go("all", { ...EMPTY, deadOnly: true })}
                className="hidden h-12 items-center gap-2 rounded-2xl border border-red-400/40 bg-red-400/10 px-5 text-[16px] font-medium text-red-300 transition hover:bg-red-400/20 sm:flex"
              >
                <Icon.Unlock width={15} height={15} />
                {dead} dead link{dead === 1 ? "" : "s"}
              </button>
            )}
            <button
              onClick={() => setSheetOpen(true)}
              className={
                "flex h-12 flex-1 items-center justify-center gap-2 rounded-2xl border px-5 text-[16px] font-medium transition sm:flex-none sm:justify-start lg:hidden " +
                (chips.length ? "border-brand bg-brand/15 text-ink" : "border-line bg-white/[0.045] text-ink-muted")
              }
            >
              <Icon.Sidebar width={15} height={15} />
              Narrow it down
              {chips.length > 0 && <span className="font-mono text-[15px] text-ink-faint">{chips.length}</span>}
            </button>
            {view !== "ask" && (
              <label className="flex h-12 flex-1 items-center justify-center gap-3 rounded-2xl border border-line bg-white/[0.045] px-5 sm:flex-none sm:justify-start sm:ml-auto">
                <span className="text-[15px] uppercase tracking-wider text-ink-faint">Sort</span>
                <select
                  value={effectiveSort}
                  onChange={(e) => {
                    setSort(e.target.value as SortKey);
                    if (view === "recent" || view === "visited") setView("all");
                  }}
                  /* Stretched to the label's own height: the select IS the control a
                     thumb aims at, and a 23px-tall native select fails the 44px floor
                     however tall the box around it is. */
                  className="h-full cursor-pointer self-stretch bg-transparent text-[16px] text-ink outline-none"
                >
                  {SORTS.map((s) => (
                    <option key={s.id} value={s.id} className="bg-panel">
                      {s.label}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>

          {view !== "ask" && (
            <label className="relative mt-7 block">
              <span className="sr-only">Search your websites</span>
              <Icon.Search
                width={20}
                height={20}
                className="pointer-events-none absolute left-6 top-1/2 -translate-y-1/2 text-ink-faint"
              />
              {/* The long placeholder was cut mid-word at 390, so the field never
                  finished saying what it takes. Short string on a phone, full one
                  wherever it fits. */}
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={
                  narrowScreen
                    ? "Search your websites"
                    : "Search by name, product, tag, domain or anything the site covers"
                }
                className="h-[4.25rem] w-full rounded-3xl border border-line bg-white/[0.045] pl-16 pr-6 text-[18px] text-ink shadow-[inset_0_1px_0_rgba(255,255,255,.1)] outline-none backdrop-blur-xl placeholder:text-ink-faint focus:border-brand"
              />
            </label>
          )}

          {chips.length > 0 && (
            <div className="mt-5 flex flex-wrap items-center gap-2.5">
              {chips.map((c) => (
                <button
                  key={c.label}
                  onClick={c.clear}
                  className="flex h-11 items-center gap-2 rounded-full border border-brand/45 bg-brand/10 px-4 text-[15px] font-medium text-ink transition hover:bg-brand/20"
                >
                  {c.label}
                  <Icon.Close width={13} height={13} />
                </button>
              ))}
              <button
                onClick={() => {
                  setFilter(EMPTY);
                  setQuery("");
                }}
                className="h-11 rounded-full border border-line px-4 text-[15px] text-ink-muted transition hover:text-ink"
              >
                Clear all filters
              </button>
            </div>
          )}


          <div className="mt-8">
            {view === "ask" ? (
              <WebsitesChat sites={sites} onOpen={lib.visit} onShowInLibrary={showInLibrary} />
            ) : view === "categories" ? (
              categories.length === 0 ? (
                <Empty
                  ready={lib.ready}
                  libraryEmpty={sites.length === 0}
                  mentioned={mentioned}
                  onShowMentioned={() => setFilter((f) => ({ ...f, showMentioned: true }))}
                />
              ) : (
                /* The bento wall: tiles of different sizes, so the shelf you
                   have most of reads first instead of forty identical cards. */
                <BentoGrid
                  data-component="@magicui/bento-grid"
                  className="auto-rows-[16rem] grid-cols-1 sm:grid-cols-2 xl:grid-cols-3"
                >
                  {categories.map((c, i) => (
                    <BentoCard
                      key={c.name}
                      name={c.name}
                      className={"col-span-1 " + bentoSpan(i, categories.length)}
                      Icon={Icon.Folder}
                      description={
                        c.subs.length ? c.subs.slice(0, 3).map((x) => x.name).join(" · ") : "No sub-categories yet"
                      }
                      cta={`Browse all ${c.count}`}
                      ctaClassName="text-brand"
                      onOpen={() => go("all", { category: c.name, subcategory: null })}
                      background={
                        // onOpen lays a full-card button over the tile at z-20,
                        // which would swallow the sub-category chips below. They
                        // sit above it instead, and only they take the pointer —
                        // the rest of the tile falls through to the button, so a
                        // sub-category is still one click, not two.
                        <div className="pointer-events-none relative z-30 p-6">
                          <div className="flex items-baseline gap-2.5">
                            <span className="font-mono text-[40px] font-light leading-none text-ink">{c.count}</span>
                            <span className="text-[16px] text-ink-faint">website{c.count === 1 ? "" : "s"}</span>
                          </div>
                          {c.subs.length > 0 && (
                            <div className="mt-4 flex flex-wrap gap-2">
                              {c.subs.slice(0, 5).map((sub) => (
                                <button
                                  key={sub.name}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    e.preventDefault();
                                    go("all", { category: c.name, subcategory: sub.name });
                                  }}
                                  className="pointer-events-auto flex h-11 items-center gap-1.5 rounded-full border border-line bg-elevated/80 px-4 text-[15px] text-ink-muted transition hover:border-brand/60 hover:text-ink"
                                >
                                  {sub.name} <span className="text-ink-faint">{sub.count}</span>
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      }
                    />
                  ))}
                </BentoGrid>
              )
            ) : results.length === 0 ? (
              <Empty
                ready={lib.ready}
                query={query}
                view={view}
                filtered={chips.length > 0}
                libraryEmpty={sites.length === 0}
                mentioned={mentioned}
                onShowMentioned={() => setFilter((f) => ({ ...f, showMentioned: true }))}
                onClear={() => {
                  setFilter(EMPTY);
                  setQuery("");
                }}
              />
            ) : (
              <HoverEffectGrid
                items={results}
                keyOf={(site) => site.key}
                /* One slab per row — the console reads as a list, not a wall. */
                className="grid-cols-1"
                render={(site, hovered) => (
                  <SiteCard
                    site={site}
                    hovered={hovered}
                    onOpen={lib.visit}
                    onFavorite={lib.favorite}
                    onSave={lib.override}
                    onReindex={lib.reindex}
                    onTag={addTag}
                    onCategory={(category) => go("all", { category, subcategory: null })}
                    categories={lib.data.customCategories}
                  />
                )}
              />
            )}
          </div>
        </section>
      </div>

      {/* Phone only: the same column, pulled up from the bottom, so choosing a
          category never pushes the results off screen. */}
      <Drawer open={sheetOpen} onOpenChange={setSheetOpen}>
        {/* The sheet is portalled to <body>, outside the subtree that lifts the
            faint ink, so it carries the same override itself. */}
        <DrawerContent className="max-h-[86vh] lg:hidden [--color-ink-faint:#7f8799]">
          <div className="flex items-start justify-between gap-3 px-6 pb-2 pt-5">
            <div>
              <DrawerTitle>Narrow it down</DrawerTitle>
              <DrawerDescription>
                {sites.length} website{sites.length === 1 ? "" : "s"} · nothing hidden
              </DrawerDescription>
            </div>
            <DrawerClose aria-label="Close" title="Close" className="rounded-xl border border-line p-3 text-ink-muted">
              <Icon.Close width={16} height={16} />
            </DrawerClose>
          </div>
          <div className="overflow-y-auto px-6 pb-10 pt-2">
            <NarrowPanel {...narrowProps} showHeading={false} />
          </div>
        </DrawerContent>
      </Drawer>
    </div>
  );
}

/* ------------------------------------------------------------------------- */
/*  The hero                                                                  */
/* ------------------------------------------------------------------------- */

/**
 * What the page is, at the size of a headline, with the indexing state said
 * out loud above it and the one primary action inside it.
 *
 * The light is `@aceternity/spotlight`, which carries its own
 * `data-component` — it is
 * what stops the glass below reading as grey plastic, because glass over a
 * flat fill has nothing to refract.
 */
function Hero({
  lib,
  sites,
  dead,
  onAsk,
  onShowDead,
}: {
  lib: ReturnType<typeof useWebsites>;
  /**
   * The list the owner is looking at, not everything the collector derived.
   * The desk used to count the derived set and the list counted the library,
   * so the hero said "Reading 6 more" above a list headed "5 of 5".
   */
  sites: Website[];
  dead: number;
  onAsk: () => void;
  onShowDead: () => void;
}) {
  const { done, running, paused, engine } = lib.indexing;
  const total = sites.length;
  /** The sites on this page the reading desk is still working through. */
  const waiting = sites.filter((w) => w.status === "pending").map((w) => domainOf(w.url));
  const pending = waiting.length;
  const indexed = Math.max(0, total - pending);

  const state =
    pending === 0
      ? total === 0
        ? "Nothing to read yet"
        : `All ${total} website${total === 1 ? "" : "s"} are indexed`
      : running
        ? `Reading ${pending} website${pending === 1 ? "" : "s"}…`
        : paused
          ? `${pending} still to read — paused`
          : `${pending} waiting to be read`;

  return (
    <header
      data-standout="A swept spotlight that lights the library's name on arrival, over the one question bar that searches it"
      className="relative overflow-hidden border-b border-line px-5 pb-12 pt-12 sm:px-8 sm:pb-14 sm:pt-16"
    >
      <Spotlight className="-top-40 left-0 md:-top-20 md:left-60" fill="#8a89ff" />
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(70%_60%_at_10%_120%,rgba(99,102,241,.14),transparent_70%)]"
      />

      <div className="relative grid gap-10 lg:grid-cols-[minmax(0,1fr)_23rem] lg:items-end lg:gap-14">
        <div className="order-1 min-w-0">
          <h1 className="text-[clamp(3.25rem,7vw,5.75rem)] font-extralight leading-[0.95] tracking-[-0.045em] text-ink">
            Websites
          </h1>
          <p className="mt-5 max-w-[60ch] text-[19px] leading-relaxed text-ink-muted">
            Every web address you saved anywhere in Jarvis — your folders, your lists, your profile and your memory —
            gathered here by itself. You never add one twice.
          </p>
        </div>

        {/* The reading desk. This used to be three pills ABOVE the title, which made
            secondary controls the first thing read on the page and left the right
            half of a 1440 hero empty. Here it is the live half of the hero: what the
            AI is doing, to which sites, with the two controls that change it. */}
        {/* On a phone the one question bar comes before the reading desk:
            the desk is a status report, and a status report should not be the
            second thing on the first screen. */}
        <aside aria-label="Reading desk" className="order-3 rounded-[1.4rem] border border-white/10 bg-white/[0.04] p-6 backdrop-blur-2xl lg:order-2 lg:w-[23rem] lg:justify-self-end">
          <div className="flex items-center gap-3">
            <span
              className={
                "h-2.5 w-2.5 shrink-0 rounded-full " +
                (running ? "animate-pulse bg-brand shadow-[0_0_12px_var(--color-brand)]" : "bg-brand/70")
              }
            />
            <span className="text-[15px] uppercase tracking-wider text-ink-faint">Reading desk</span>
          </div>

          <p className="mt-4 text-[20px] leading-snug text-ink">{state}</p>
          <p className="mt-1.5 text-[15px] text-ink-faint">
            {indexed} of {total} read by AI
            {done > 0 ? ` · ${done} this visit` : ""}
          </p>
          {engine === "heuristic" && (
            <p className="mt-2 text-[15px] text-ink-faint">
              No AI key is set, so these are guesses from the address.
            </p>
          )}

          {waiting.length > 0 && (
            <ul className="mt-4 space-y-1.5">
              {waiting.slice(0, 4).map((d) => (
                <li key={d} className="truncate font-mono text-[15px] text-ink-faint">
                  {d}
                </li>
              ))}
              {waiting.length > 4 && (
                <li className="text-[15px] text-ink-faint">and {waiting.length - 4} more</li>
              )}
            </ul>
          )}

          <div className="mt-5 flex flex-wrap gap-2.5">
            {pending > 0 && (
              <button
                onClick={() => lib.pauseIndexing(!paused)}
                className="flex h-11 items-center gap-2 rounded-full border border-line bg-white/[0.045] px-5 text-[15px] text-ink-muted transition hover:text-ink"
              >
                {paused ? <Icon.Play width={14} height={14} /> : <Icon.Pause width={14} height={14} />}
                {paused ? "Carry on" : "Pause"}
              </button>
            )}
            <button
              onClick={lib.refresh}
              className="flex h-11 items-center gap-2 rounded-full border border-line bg-white/[0.045] px-5 text-[15px] text-ink-muted transition hover:text-ink"
            >
              <Icon.Refresh width={14} height={14} />
              Check for new
            </button>
            {dead > 0 && (
              <button
                onClick={onShowDead}
                className="flex h-11 items-center gap-2 rounded-full border border-red-400/40 bg-red-400/10 px-5 text-[15px] text-red-300 transition hover:bg-red-400/20"
              >
                <Icon.Unlock width={14} height={14} />
                {dead} dead link{dead === 1 ? "" : "s"}
              </button>
            )}
          </div>
        </aside>

        <button
          data-primary
          onClick={onAsk}
          className="group relative order-2 flex w-full flex-wrap items-center gap-4 overflow-hidden rounded-[1.4rem] border border-brand/45 bg-brand/[0.1] p-3 pl-6 text-left backdrop-blur-2xl transition hover:bg-brand/[0.16] lg:order-3 lg:col-span-2"
        >
          {running && <BorderBeam size={120} duration={6} colorFrom="#6366f1" colorTo="#00cae0" borderWidth={2} />}
          <Icon.Bot width={22} height={22} className="shrink-0 text-ink-muted" />
          {/* Two strings, not one truncated one: at 390 the long example was cut
              mid-word, so the field never said what it takes. */}
          {/* Its own row on a phone: sharing one line with the button squeezed
              the prompt into three wrapped words. */}
          <span className="w-[calc(100%-3rem)] text-[18px] text-ink-faint sm:w-auto sm:min-w-0 sm:flex-1">
            <span className="hidden sm:inline">Ask Jarvis — “the site where I found wholesale picture frames”</span>
            <span className="sm:hidden">Describe a site you saved</span>
          </span>
          {/* A deeper violet than the shared --color-brand, for two reasons: white on
              #6366f1 measures 4.47:1, a hair under AA, and #6366f1 is Tailwind's
              stock indigo-500 — the filled button every AI site ships. #5b5bd6 reads
              at 5.4:1 and is this page's own accent. The lighter brand stays for
              everything drawn as a tint or an outline. */}
          <span className="flex h-14 w-full shrink-0 items-center justify-center gap-3 rounded-2xl bg-[#5b5bd6] px-7 sm:w-auto sm:justify-start text-[17px] font-medium text-white shadow-[0_16px_36px_-18px_#5b5bd6] transition group-hover:bg-[#4f4bc4]">
            Ask Jarvis
            <Icon.ArrowRight width={16} height={16} />
          </span>
        </button>
      </div>
    </header>
  );
}

/**
 * True on a phone-width screen. Starts false so the server's HTML and the first
 * client render agree — it flips after mount, which is a repaint, not a
 * hydration mismatch.
 */
function useNarrowScreen(query = "(max-width: 640px)") {
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const read = () => setNarrow(mq.matches);
    read();
    mq.addEventListener("change", read);
    return () => mq.removeEventListener("change", read);
  }, [query]);
  return narrow;
}

/* ------------------------------------------------------------------------- */
/*  The rail: every way to narrow the library, always open                    */
/* ------------------------------------------------------------------------- */

function NarrowPanel({
  view,
  filter,
  counts,
  categories,
  places,
  tags,
  domains,
  notes,
  ready,
  chips,
  onGo,
  onTag,
  onFilter,
  onClear,
  showHeading = true,
}: {
  view: ViewId;
  filter: WebsiteFilter;
  counts: { all: number; favorites: number; visited: number; dead: number; mentioned: number; categories: number };
  categories: { name: string; count: number; subs: { name: string; count: number }[] }[];
  places: { name: string; count: number }[];
  tags: { name: string; count: number }[];
  domains: { name: string; count: number }[];
  /** Sources that could not be read this visit, in the owner's words. */
  notes: string[];
  ready: boolean;
  chips: number;
  onGo: (view: ViewId, patch?: WebsiteFilter) => void;
  onTag: (tag: string) => void;
  onFilter: (patch: WebsiteFilter) => void;
  onClear: () => void;
  /** The phone sheet already carries this title, so it is hidden there. */
  showHeading?: boolean;
}) {
  const views: { id: ViewId; label: string; line: string; icon: keyof typeof Icon; count?: number }[] = [
    { id: "all", label: "All websites", line: "Everything you saved, newest first.", icon: "Globe", count: counts.all },
    {
      id: "categories",
      label: "Category wall",
      line: "Browse by what the sites are for.",
      icon: "Grid",
      count: counts.categories,
    },
    {
      id: "favorites",
      label: "Favourites",
      line: "The ones you starred to keep close.",
      icon: "Star",
      count: counts.favorites,
    },
    { id: "recent", label: "Recently added", line: "What arrived in the library last.", icon: "Clock", count: counts.all },
    {
      id: "visited",
      label: "Recently visited",
      line: "Sites you opened from here.",
      icon: "Launch",
      count: counts.visited,
    },
    { id: "ask", label: "Ask Jarvis", line: "Describe a site and he finds it.", icon: "Bot" },
  ];

  return (
    <div data-rail="websites" className="space-y-9">
      {(showHeading || chips > 0) && (
        <div>
          {showHeading && (
            <>
              <h2 className="text-[22px] font-medium tracking-[-0.01em] text-ink">Narrow it down</h2>
              <p className="mt-1.5 text-[15px] text-ink-faint">Nothing hidden — every filter is on this page.</p>
            </>
          )}
          {chips > 0 && (
            <button
              onClick={onClear}
              className="mt-4 h-12 w-full rounded-2xl border border-line bg-white/[0.045] px-4 text-[16px] font-medium text-ink-muted transition hover:text-ink"
            >
              Clear {chips} filter{chips === 1 ? "" : "s"}
            </button>
          )}
        </div>
      )}

      <Group title="Ways to look">
        {views.map((v) => {
          const Glyph = Icon[v.icon];
          const active = view === v.id;
          return (
            <button
              key={v.id}
              onClick={() => onGo(v.id)}
              aria-current={active ? "page" : undefined}
              className={
                "w-full rounded-2xl border px-4 py-3 text-left transition " +
                (active
                  ? "border-brand/55 bg-brand/[0.13] text-ink"
                  : "border-line bg-white/[0.04] text-ink-muted hover:border-ink-faint hover:text-ink")
              }
            >
              <span className="flex items-center gap-3">
                <Glyph width={16} height={16} className={active ? "text-brand" : ""} />
                <span className="text-[16px] font-medium">{v.label}</span>
                {typeof v.count === "number" && (
                  <span className="ml-auto font-mono text-[15px] text-ink-faint">{v.count}</span>
                )}
              </span>
              <span className="mt-1 block text-[15px] leading-snug text-ink-faint">{v.line}</span>
            </button>
          );
        })}
      </Group>

      {categories.length > 0 && (
        <Group title="Categories">
          {categories.map((c) => (
            <div key={c.name}>
              <Row
                label={c.name}
                count={c.count}
                active={filter.category === c.name}
                onClick={() => onFilter({ category: filter.category === c.name ? null : c.name, subcategory: null })}
              />
              {filter.category === c.name && c.subs.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-2 pl-3">
                  {c.subs.map((sub) => (
                    <button
                      key={sub.name}
                      onClick={() => onFilter({ category: c.name, subcategory: sub.name })}
                      className={
                        "flex h-11 items-center gap-2 rounded-full border px-3.5 text-[15px] transition " +
                        (filter.subcategory === sub.name
                          ? "border-brand/55 bg-brand/[0.13] text-ink"
                          : "border-line bg-white/[0.035] text-ink-muted hover:text-ink")
                      }
                    >
                      {sub.name}
                      <span className="font-mono text-[15px] text-ink-faint">{sub.count}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          ))}
        </Group>
      )}

      {(places.length > 0 || notes.length > 0) && (
        <Group title="Where it's saved">
          {places.map((p) => (
            <Row
              key={p.name}
              label={p.name}
              count={p.count}
              active={filter.place === p.name}
              onClick={() => onFilter({ place: filter.place === p.name ? null : p.name })}
            />
          ))}
          {/* A source that could not be read belongs in the list of sources, not
              in a banner above the results — there it read as an error about the
              results rather than as one missing place. */}
          {notes.map((n) => (
            <p
              key={n}
              className="flex items-start gap-2.5 rounded-2xl border border-amber-400/25 bg-amber-400/[0.06] px-4 py-3 text-[15px] leading-relaxed text-amber-200/90"
            >
              <Icon.Shield width={15} height={15} className="mt-1 shrink-0" />
              {n}
            </p>
          ))}
        </Group>
      )}

      {(counts.dead > 0 || counts.mentioned > 0) && (
        <Group title="Needs you">
          {counts.dead > 0 && (
            <Row
              label="Dead links"
              count={counts.dead}
              tone="warn"
              active={Boolean(filter.deadOnly)}
              onClick={() => onFilter({ deadOnly: !filter.deadOnly })}
            />
          )}
          {counts.mentioned > 0 && (
            <>
              <Row
                label="Also show links only mentioned in notes"
                count={counts.mentioned}
                active={Boolean(filter.showMentioned)}
                onClick={() => onFilter({ showMentioned: !filter.showMentioned })}
              />
              <p className="px-1 text-[15px] leading-snug text-ink-faint">
                These were written inside a note, a message or a memory rather than saved as a site — so they stay out
                of the library until you ask for them.
              </p>
            </>
          )}
        </Group>
      )}

      {tags.length > 0 && (
        <Group title="Tags">
          <div className="flex flex-wrap gap-2">
            {tags.slice(0, 36).map((t) => (
              <button
                key={t.name}
                onClick={() => onTag(t.name)}
                className="flex h-11 items-center gap-2 rounded-full border border-line bg-white/[0.035] px-3.5 text-[15px] text-ink-muted transition hover:border-ink-faint hover:text-ink"
              >
                {t.name}
                <span className="font-mono text-[15px] text-ink-faint">{t.count}</span>
              </button>
            ))}
          </div>
        </Group>
      )}

      {domains.length > 0 && (
        <Group title="Domains">
          <div className="flex flex-wrap gap-2">
            {domains.slice(0, 24).map((d) => (
              <button
                key={d.name}
                onClick={() => onFilter({ domain: filter.domain === d.name ? null : d.name })}
                className={
                  "flex h-11 items-center gap-2 rounded-full border px-3.5 font-mono text-[15px] transition " +
                  (filter.domain === d.name
                    ? "border-brand/55 bg-brand/[0.13] text-ink"
                    : "border-line bg-white/[0.035] text-ink-muted hover:text-ink")
                }
              >
                {d.name}
                <span className="text-ink-faint">{d.count}</span>
              </button>
            ))}
          </div>
        </Group>
      )}

      {!ready && <p className="text-[15px] text-ink-faint">Reading your folders, lists, profile and memory…</p>}
    </div>
  );
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h3 className="mb-3 text-[15px] uppercase tracking-[0.08em] text-ink-faint">{title}</h3>
      <div className="space-y-2">{children}</div>
    </section>
  );
}

function Row({
  label,
  count,
  active,
  tone,
  onClick,
}: {
  label: string;
  count: number;
  active: boolean;
  tone?: "warn";
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      aria-pressed={active}
      className={
        "flex min-h-[2.875rem] w-full items-center gap-3 rounded-2xl border px-4 py-2 text-left text-[16px] transition " +
        (active
          ? "border-brand/55 bg-brand/[0.13] text-ink"
          : tone === "warn"
            ? "border-red-400/35 bg-red-400/[0.07] text-red-300 hover:bg-red-400/[0.12]"
            : "border-line bg-white/[0.04] text-ink-muted hover:border-ink-faint hover:text-ink")
      }
    >
      <span className="min-w-0 flex-1 leading-snug">{label}</span>
      <span className="font-mono text-[15px] text-ink-faint">{count}</span>
    </button>
  );
}

/* ------------------------------------------------------------------------- */
/*  Empty states — each one names its feature and says what to do next        */
/* ------------------------------------------------------------------------- */

function Empty({
  ready,
  query,
  view,
  filtered,
  libraryEmpty,
  mentioned = 0,
  onClear,
  onShowMentioned,
}: {
  ready: boolean;
  query?: string;
  view?: ViewId;
  filtered?: boolean;
  libraryEmpty?: boolean;
  mentioned?: number;
  onClear?: () => void;
  onShowMentioned?: () => void;
}) {
  const shell =
    "rounded-3xl border border-line bg-white/[0.035] px-7 py-10 backdrop-blur-xl shadow-[inset_0_1px_0_rgba(255,255,255,.08)]";

  if (!ready) {
    return (
      <div className={shell}>
        <p className="text-[18px] text-ink-muted">Reading your folders, lists, profile and memory…</p>
      </div>
    );
  }

  if (libraryEmpty) {
    return (
      <div className={shell}>
        <h3 className="text-[26px] font-light tracking-[-0.02em] text-ink">No websites yet — and nothing to add</h3>
        <p className="mt-3 max-w-[64ch] text-[17px] leading-relaxed text-ink-muted">
          This library is never filled in by hand. Save a web address in any of these four places and it appears here
          by itself, read by AI, still owned by wherever you put it:
        </p>
        <ul className="mt-6 grid gap-3 sm:grid-cols-2">
          {[
            ["Folders", "A Websites entry, a link, or a saved login's address."],
            ["Lists", "A list item with a link on it."],
            ["Your profile", "A connection, a capability or a decision that cites a site."],
            ["Memory", "Anything remembered whose subject is a web address."],
          ].map(([where, how]) => (
            <li key={where} className="rounded-2xl border border-line bg-white/[0.03] px-5 py-4">
              <p className="text-[17px] font-medium text-ink">{where}</p>
              <p className="mt-1 text-[15px] leading-snug text-ink-faint">{how}</p>
            </li>
          ))}
        </ul>
        {mentioned > 0 && onShowMentioned && (
          <button
            onClick={onShowMentioned}
            className="mt-6 h-14 rounded-2xl border border-line bg-white/[0.045] px-6 text-[17px] text-ink-muted transition hover:text-ink"
          >
            Show the {mentioned} link{mentioned === 1 ? "" : "s"} only mentioned inside your notes
          </button>
        )}
      </div>
    );
  }

  if (view === "favorites") {
    return (
      <div className={shell}>
        <h3 className="text-[26px] font-light tracking-[-0.02em] text-ink">No favourites yet</h3>
        <p className="mt-3 max-w-[60ch] text-[17px] leading-relaxed text-ink-muted">
          Press <span className="text-ink">Favourite</span> on any website and it collects here, so the handful you use
          every week stay one click away.
        </p>
      </div>
    );
  }

  if (view === "visited") {
    return (
      <div className={shell}>
        <h3 className="text-[26px] font-light tracking-[-0.02em] text-ink">Nothing opened from here yet</h3>
        <p className="mt-3 max-w-[60ch] text-[17px] leading-relaxed text-ink-muted">
          Open a site with the <span className="text-ink">Open site</span> button and it appears in this view, newest
          first, with how many times you have been.
        </p>
      </div>
    );
  }

  return (
    <div className={shell}>
      <h3 className="text-[26px] font-light tracking-[-0.02em] text-ink">
        {query ? `Nothing matches “${query}”` : "Nothing matches those filters"}
      </h3>
      <p className="mt-3 max-w-[64ch] text-[17px] leading-relaxed text-ink-muted">
        {query
          ? "Try fewer words, or ask Jarvis in a sentence — he searches what each site offers, not just its name."
          : "The filters on the left have narrowed this to nothing. Clear them to see the whole library again."}
      </p>
      <div className="mt-6 flex flex-wrap gap-3">
        {(filtered || query) && onClear && (
          <button
            onClick={onClear}
            className="h-14 rounded-2xl border border-line bg-white/[0.045] px-6 text-[17px] font-medium text-ink-muted transition hover:text-ink"
          >
            Clear the search and filters
          </button>
        )}
        {mentioned > 0 && onShowMentioned && (
          <button
            onClick={onShowMentioned}
            className="h-14 rounded-2xl border border-line bg-white/[0.045] px-6 text-[17px] text-ink-muted transition hover:text-ink"
          >
            Also search the {mentioned} link{mentioned === 1 ? "" : "s"} only mentioned in notes
          </button>
        )}
      </div>
    </div>
  );
}
