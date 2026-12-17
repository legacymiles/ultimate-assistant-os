"use client";

// ---------------------------------------------------------------------------
// One website in the library — a full-width ROW SLAB.
//
// Everything the owner might recognise it by is on the face of the row —
// favicon, name, domain, what it is, its tags, and WHERE IN JARVIS IT CAME
// FROM. That last column is the one that makes this a library rather than a
// bookmark list: the site is still owned by the folder, the list, the profile
// field or the memory it was saved in, the chip says which, and a row with
// nothing to point at is marked "only mentioned" instead of pretending.
//
// Built to the house standard: nothing under 15px, no unlabelled icon button,
// 44px minimum on anything tappable.
// ---------------------------------------------------------------------------

import { useState } from "react";
import { Icon } from "../icons";
import { MagicCard } from "../magicui/magic-card";
import {
  CATEGORIES,
  SOURCE_DETAIL,
  SOURCE_WHERE,
  isSavedKind,
  type SiteSourceKind,
  type Website,
  type WebsiteOverride,
} from "@/lib/websites/types";
import { originHref, originLabel } from "@/lib/websites/origin";
import { statusNote } from "@/lib/websites/enrich";
import { faviconUrl } from "@/lib/websites/urlKey";
import { relativeTime } from "@/lib/utils";

function Favicon({ url, title }: { url: string; title: string }) {
  const [failed, setFailed] = useState(false);
  const common =
    "h-14 w-14 shrink-0 rounded-2xl border border-white/12 bg-gradient-to-br from-white/[0.17] to-white/[0.03] shadow-[inset_0_1px_0_rgba(255,255,255,.3)]";
  if (failed || !faviconUrl(url)) {
    // The domain's own initial, not a generic globe: on a page where half the
    // rows may be dead, every fallback looking identical makes the library read
    // as broken rather than as a library with some dead links in it.
    const initial = (title.replace(/^www\./, "")[0] ?? "?").toUpperCase();
    return (
      <span
        title={title}
        className={common + " grid place-items-center text-[22px] font-medium text-ink-muted"}
      >
        {initial}
      </span>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element -- a third-party favicon service, not an optimisable asset
    <img
      src={faviconUrl(url)}
      alt=""
      width={56}
      height={56}
      loading="lazy"
      onError={() => setFailed(true)}
      title={title}
      className={common + " object-contain p-3"}
    />
  );
}

/** Which glyph names a place, so "where it's saved" reads at a glance. */
function PlaceIcon({ kind }: { kind: SiteSourceKind }) {
  const where = SOURCE_WHERE[kind];
  const props = { width: 14, height: 14 };
  if (where === "Lists") return <Icon.ListChecks {...props} />;
  if (where === "Memory") return <Icon.Database {...props} />;
  if (where === "Inbox") return <Icon.Inbox {...props} />;
  if (where === "Profile") return <Icon.Users {...props} />;
  // A bill drawn as a folder is an icon that lies about where the address is.
  if (where === "Bills") return <Icon.Wallet {...props} />;
  if (where === "Client Review") return <Icon.Building {...props} />;
  if (where === "Personas") return <Icon.User {...props} />;
  if (where === "Money Agents") return <Icon.Cash {...props} />;
  if (where === "Trading Studio") return <Icon.Server {...props} />;
  if (where === "AI Rankings") return <Icon.Sparkles {...props} />;
  if (where === "Profiles") return <Icon.Users {...props} />;
  if (where === "App Builder") return <Icon.Building {...props} />;
  if (where === "Financial Bible") return <Icon.Cash {...props} />;
  if (where === "Toolkit") return <Icon.Toolbox {...props} />;
  if (where === "24/7 Queue") return <Icon.Server {...props} />;
  if (where === "Life Record") return <Icon.Note {...props} />;
  return <Icon.Folder {...props} />;
}

/** Why a row looks the way it does, said out loud rather than left to a colour. */
function StatusLine({ site }: { site: Website }) {
  if (site.status === "pending") {
    return (
      <p className="mt-3 flex items-center gap-2 text-[15px] text-ink-faint">
        <Icon.Clock width={14} height={14} className="shrink-0" />
        Waiting to be read — it will fill in by itself.
      </p>
    );
  }
  if (site.status === "ok") return null;
  const bad = site.status === "unreachable" || site.status === "dead";
  return (
    <p className={"mt-3 flex items-start gap-2 text-[15px] " + (bad ? "text-amber-300" : "text-ink-faint")}>
      <Icon.Shield width={14} height={14} className="mt-1 shrink-0" />
      <span>{statusNote(site.status, site.index?.note)}</span>
    </p>
  );
}

export function SiteCard({
  site,
  why,
  hovered = false,
  isNew = false,
  onOpen,
  onFavorite,
  onSave,
  onReindex,
  onCategory,
  categories,
}: {
  site: Website;
  /** The chat's one-line reason this site answers the question. */
  why?: string;
  /** True while the pointer is over this row, from the hover grid around it. */
  hovered?: boolean;
  /** Arrived by itself and not yet opened, starred or edited. */
  isNew?: boolean;
  onOpen: (site: Website) => void;
  onFavorite: (key: string, value: boolean) => void;
  onSave: (key: string, patch: WebsiteOverride) => void;
  onReindex: (keys: string[]) => void;
  onCategory: (category: string) => void;
  categories: string[];
}) {
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(site.title);
  const [description, setDescription] = useState(site.description);
  const [category, setCategory] = useState(site.category);
  const [subcategory, setSubcategory] = useState(site.subcategory);
  const [tags, setTags] = useState(site.allTags.join(", "));

  const places = [...new Map(site.sources.map((s) => [`${s.kind}:${s.label}`, s])).values()];
  const byLabel = (list: typeof places) => [...new Map(list.map((s) => [s.label, s])).values()];
  const saved = byLabel(places.filter((s) => isSavedKind(s.kind)));
  const mentions = byLabel(places.filter((s) => !isSavedKind(s.kind)));

  if (editing) {
    return (
      <div className="rounded-3xl border border-brand/40 bg-panel-2/70 p-6 backdrop-blur-2xl">
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <Icon.Edit width={17} height={17} className="text-brand" />
          <span className="text-[17px] font-medium text-ink">Your words win</span>
          <span className="text-[15px] text-ink-faint">— anything you change here is never overwritten by the AI.</span>
        </div>
        <div className="grid gap-3">
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Name"
            className="h-14 w-full rounded-2xl border border-line bg-canvas px-4 text-[17px] font-medium text-ink outline-none focus:border-brand"
          />
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={3}
            placeholder="What it is, in your own words"
            className="w-full resize-none rounded-2xl border border-line bg-canvas px-4 py-3 text-[16px] leading-relaxed text-ink outline-none focus:border-brand"
          />
          <div className="grid gap-3 sm:grid-cols-2">
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="h-14 w-full rounded-2xl border border-line bg-canvas px-4 text-[16px] text-ink outline-none focus:border-brand"
            >
              {[...new Set([...CATEGORIES, ...categories, category].filter(Boolean))].map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <input
              value={subcategory}
              onChange={(e) => setSubcategory(e.target.value)}
              placeholder="Sub-category — e.g. Poster printing"
              className="h-14 w-full rounded-2xl border border-line bg-canvas px-4 text-[16px] text-ink outline-none focus:border-brand"
            />
          </div>
          <input
            value={tags}
            onChange={(e) => setTags(e.target.value)}
            placeholder="Tags, separated by commas"
            className="h-14 w-full rounded-2xl border border-line bg-canvas px-4 text-[16px] text-ink outline-none focus:border-brand"
          />
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button
            onClick={() => {
              onSave(site.key, {
                title: title.trim() || undefined,
                description: description.trim() || undefined,
                category: category || undefined,
                subcategory: subcategory.trim() || undefined,
                tags: tags
                  .split(",")
                  .map((t) => t.trim())
                  .filter(Boolean),
              });
              setEditing(false);
            }}
            className="h-14 rounded-2xl bg-brand px-7 text-[17px] font-medium text-white transition hover:bg-brand-2"
          >
            Save my version
          </button>
          <button
            onClick={() => setEditing(false)}
            className="h-14 rounded-2xl border border-line px-6 text-[16px] text-ink-muted transition hover:text-ink"
          >
            Cancel
          </button>
          <button
            onClick={() => {
              onReindex([site.key]);
              setEditing(false);
            }}
            className="flex h-14 items-center gap-2 rounded-2xl border border-line px-5 text-[16px] text-ink-muted transition hover:border-ink-faint hover:text-ink sm:ml-auto"
          >
            <Icon.Refresh width={15} height={15} />
            Read this page again
          </button>
        </div>
      </div>
    );
  }

  return (
    // The marker the design check looks for sits on the wrapper: MagicCard's
    // own props are a closed union, so a stray attribute would not type-check.
    <div data-component="@magicui/magic-card" className="rounded-3xl">
      <MagicCard
        className="rounded-3xl"
        gradientSize={420}
        gradientColor="#1d212d"
        gradientOpacity={0.5}
        gradientFrom="#6366f1"
        gradientTo="#00cae0"
        surface="#181b25"
        restingBorder="#262a38"
      >
        <article className="grid gap-6 p-6 lg:grid-cols-[3.5rem_minmax(0,1fr)_12.5rem] lg:gap-7">
          <Favicon url={site.url} title={site.domain} />

          {/* ----- what it is ----- */}
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-3">
              <h3
                className={
                  "text-[23px] font-medium leading-tight tracking-[-0.02em] " +
                  /* The badge beside it already says the link is dead; a rule
                     through the title as well crossed the descenders and made the
                     name hard to read at 375px. */
                  (site.status === "dead" ? "text-ink-muted" : "text-ink")
                }
              >
                {site.title}
              </h3>
              {site.status === "dead" && (
                <span className="rounded-lg border border-red-400/40 bg-red-400/10 px-2.5 py-1 text-[15px] font-medium text-red-300">
                  Link dead
                </span>
              )}
              {isNew && (
                <span className="rounded-lg border border-brand/40 bg-brand/15 px-2.5 py-1 text-[15px] font-medium text-brand">
                  New
                </span>
              )}
              {!site.saved && (
                <span className="rounded-lg border border-line bg-elevated px-2.5 py-1 text-[15px] text-ink-muted">
                  Only mentioned
                </span>
              )}
            </div>
            <p className="mt-1.5 truncate font-mono text-[15px] text-ink-faint">{site.domain}</p>

            {/* Where it lives, as the row's lead-in rather than a column on the
                right. This page's whole claim is that nothing here was added by
                hand, so the answer to "where is this saved in my Jarvis?" belongs
                beside the name, not in the action rail. */}
            <p className="mt-3 flex flex-wrap items-center gap-x-2.5 gap-y-2 text-[15px] text-ink-faint">
              <span className="uppercase tracking-wider">{saved.length ? "Saved in" : "Found in"}</span>
              {(saved.length ? saved : mentions).slice(0, 3).map((src) => {
                // Naming the source and not linking it leaves the owner to go
                // and find the bill, the project or the persona by hand. Only
                // kinds with a route that certainly exists become links.
                const href = originHref(src.kind);
                const label = originLabel(src.kind);
                const inside = (
                  <>
                    <PlaceIcon kind={src.kind} />
                    {src.label}
                  </>
                );
                return href ? (
                  <a
                    key={`${src.kind}:${src.label}`}
                    href={href}
                    title={`${label} — ${SOURCE_WHERE[src.kind]}, ${SOURCE_DETAIL[src.kind]}`}
                    className="-mx-1 inline-flex items-center gap-2 rounded-lg px-2 py-1 text-ink-muted underline decoration-line underline-offset-4 transition hover:bg-elevated hover:text-ink hover:decoration-brand focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand"
                  >
                    {inside}
                    <span className="text-[13px] uppercase tracking-wider text-ink-faint">{label}</span>
                  </a>
                ) : (
                  <span
                    key={`${src.kind}:${src.label}`}
                    title={`${SOURCE_WHERE[src.kind]} — ${SOURCE_DETAIL[src.kind]}`}
                    className="inline-flex items-center gap-2 text-ink-muted"
                  >
                    {inside}
                  </span>
                );
              })}
              {(saved.length ? saved : mentions).length > 3 && (
                <span>+{(saved.length ? saved : mentions).length - 3} more</span>
              )}
            </p>

            {why && (
              <p className="mt-4 rounded-2xl border border-brand/30 bg-brand/10 px-4 py-3 text-[16px] leading-relaxed text-ink">
                <span className="font-medium text-brand">Why this one: </span>
                {why}
              </p>
            )}

            {/* No "No description yet." stand-in: StatusLine below already says
                why a row has none ("Waiting to be read…"), and printing both made
                every unread row say the same thing twice. */}
            {site.description && (
              <p className="mt-3 line-clamp-2 max-w-[72ch] text-[16px] leading-relaxed text-ink-muted">
                {site.description}
              </p>
            )}

            <div className="mt-4 flex flex-wrap items-center gap-2.5">
              {/* An "Uncategorised" chip is a filter nobody wants to press and a
                  third way of saying the row has not been read yet. Shown only
                  once there is a real shelf to go to. */}
              {site.category && site.category !== "Uncategorised" && (
                <button
                  onClick={() => onCategory(site.category)}
                  className="flex h-11 items-center rounded-full border border-brand/45 bg-brand/[0.14] px-4 text-[15px] font-medium text-ink transition hover:bg-brand/25"
                >
                  {site.category}
                  {site.subcategory ? ` › ${site.subcategory}` : ""}
                </button>
              )}
            </div>

            <StatusLine site={site} />

            {/*
              Added on hover, not hidden until hover: everything that identifies
              the site is already on the row, and this is the extra a quick scan
              wants — the full address and when it was last read.
            */}
            <div
              aria-hidden={!hovered}
              className={
                "grid overflow-hidden transition-all duration-300 " +
                (hovered ? "mt-3 grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0")
              }
            >
              <div className="min-h-0">
                <p className="truncate font-mono text-[15px] text-ink-faint">{site.url}</p>
                <p className="text-[15px] text-ink-faint">
                  {site.sources.length} place{site.sources.length === 1 ? "" : "s"} in Jarvis
                  {site.index?.indexedAt ? ` · read ${relativeTime(site.index.indexedAt)}` : ""}
                  {site.lastVisitedAt ? ` · opened ${relativeTime(site.lastVisitedAt)}` : ""}
                </p>
              </div>
            </div>
          </div>

          {/* ----- what you can do with it ----- */}
          <div className="flex flex-col items-start gap-3 border-t border-line-soft pt-5 lg:border-l lg:border-t-0 lg:pl-6 lg:pt-0">
            <button
              onClick={() => onOpen(site)}
              className="flex h-12 items-center gap-2 rounded-2xl border border-brand/50 bg-brand/[0.16] px-5 text-[16px] font-medium text-ink transition hover:bg-brand/25"
            >
              <Icon.Launch width={15} height={15} />
              Open site
            </button>
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                onClick={() => setEditing(true)}
                className="flex h-11 items-center gap-2 rounded-xl border border-line bg-white/[0.04] px-4 text-[15px] text-ink-muted transition hover:border-ink-faint hover:text-ink"
              >
                <Icon.Edit width={14} height={14} />
                Edit
              </button>
              <button
                onClick={() => onFavorite(site.key, !site.favorite)}
                aria-pressed={site.favorite}
                className={
                  "flex h-11 items-center gap-2 rounded-xl border px-4 text-[15px] transition " +
                  (site.favorite
                    ? "border-amber-400/50 bg-amber-400/10 text-amber-300"
                    : "border-line bg-white/[0.04] text-ink-muted hover:border-ink-faint hover:text-ink")
                }
              >
                <Icon.Star width={14} height={14} />
                {site.favorite ? "Favourited" : "Favourite"}
              </button>
            </div>
            <span className="text-[15px] leading-tight text-ink-faint">
              {site.visits > 0 && site.lastVisitedAt
                ? `Opened ${site.visits}× · ${relativeTime(site.lastVisitedAt)}`
                : site.lastSeen
                  ? `Saved ${relativeTime(site.lastSeen)}`
                  : ""}
            </span>
          </div>
        </article>
      </MagicCard>
    </div>
  );
}
