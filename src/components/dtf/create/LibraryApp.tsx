"use client";

// ---------------------------------------------------------------------------
// DTF Studio › My designs — every design the person has drawn, kept apart from
// styles (owner's spec). Newest first; search, filter by mode or favourites,
// sort; open one back into Create with all its versions, rename, duplicate,
// favourite, delete (asked first), download the current version, or put it
// straight on a shirt. Each card shows the artwork on the checkerboard, so
// what is transparent is plain to see.
// ---------------------------------------------------------------------------

import { nudge } from "./nudge";
import { useEffect, useMemo, useState } from "react";
import { assetUrl } from "@/lib/dtf/create/client";
import { currentVersion, libraryList, type LibraryQuery, type LibrarySort } from "@/lib/dtf/create/library";
import { MODES, type Design } from "@/lib/dtf/create/types";
import { useDesigns } from "@/lib/dtf/create/useCreateData";
import { Shell, useShell } from "./Shell";

type Filter = NonNullable<LibraryQuery["filter"]>;

const when = (iso: string) => {
  const d = new Date(iso);
  const mins = Math.round((Date.now() - d.getTime()) / 60000);
  if (mins < 2) return "just now";
  if (mins < 60) return `${mins} min ago`;
  if (mins < 60 * 24) return `${Math.round(mins / 60)} h ago`;
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
};

export default function LibraryApp() {
  return (
    <Shell tab="designs">
      <LibraryInner />
    </Shell>
  );
}

function LibraryInner() {
  const { toast, caps } = useShell();
  const { designs, loading, error, reload, act } = useDesigns();
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [sort, setSort] = useState<LibrarySort>("recent");
  const [renaming, setRenaming] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [deleting, setDeleting] = useState<string | null>(null);

  useEffect(() => {
    const closeMenus = (except?: Element | null) =>
      document.querySelectorAll("details.more[open]").forEach((d) => d !== except && d.removeAttribute("open"));
    // A "More" menu closes on a click anywhere else, or Escape — like a real dropdown.
    const onDown = (e: PointerEvent) => closeMenus((e.target as Element | null)?.closest?.("details.more") ?? null);
    window.addEventListener("pointerdown", onDown);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeMenus();
      if (e.key === "/" && !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement)) {
        e.preventDefault();
        document.getElementById("designs-search")?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pointerdown", onDown);
    };
  }, []);

  const list = useMemo(() => libraryList(designs, { q, filter, sort }), [designs, q, filter, sort]);
  const recent = useMemo(() => (filter === "all" && !q ? libraryList(designs, { sort: "recent" }).slice(0, 4) : []), [designs, filter, q]);

  const run = async (label: string, body: Record<string, unknown>, done?: string) => {
    try {
      await act(body);
      if (done) toast(done);
    } catch (err) {
      toast(err instanceof Error ? `${label}: ${err.message}` : `${label} didn't work.`, "err", { label: "Try again", run: () => void run(label, body, done) });
    }
  };

  const card = (d: Design) => {
    const v = currentVersion(d);
    const mode = MODES.find((m) => m.id === d.mode)?.label ?? d.mode;
    return (
      <article key={d.id} className="pin" style={{ ["--rot" as string]: "0deg" }}>
        <span className="badge">{mode}</span>
        <button type="button" className="heart" aria-pressed={!!d.favorite} aria-label={d.favorite ? `Unfavourite ${d.name}` : `Favourite ${d.name}`} onClick={() => void run("Favourite", { action: "favorite", id: d.id, on: !d.favorite })}>
          {d.favorite ? "♥" : "♡"}
        </button>
        <a href={`/apps/dtf-studio?tool=ai&design=${encodeURIComponent(d.id)}`} style={{ display: "block", color: "inherit", textDecoration: "none" }} aria-label={`Open ${d.name}`}>
          <div className="art checker" style={{ ["--ar" as string]: v ? `${v.width}/${v.height}` : "1" }}>
            {v ? <img src={assetUrl(v.assetId)} alt={d.name} loading="lazy" /> : <span>no artwork</span>}
          </div>
        </a>
        {renaming === d.id ? (
          <form
            className="row"
            style={{ margin: "10px 0 4px" }}
            onSubmit={(e) => {
              e.preventDefault();
              if (!name.trim()) return;
              setRenaming(null);
              void run("Rename", { action: "rename", id: d.id, name }, "Renamed.");
            }}
          >
            <input autoFocus aria-label="New name" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} style={{ flex: "1 1 120px", minHeight: 44, borderRadius: 10, border: "1px solid #c9c5bb", padding: "0 10px", font: "500 16px var(--sans)" }} />
            <button className="cbtn xs go" type="submit">
              Save
            </button>
            <button className="cbtn xs lite" type="button" onClick={() => setRenaming(null)}>
              Cancel
            </button>
          </form>
        ) : (
          <h3>{d.name}</h3>
        )}
        <div className="meta">
          <span>
            {d.versions.length} version{d.versions.length === 1 ? "" : "s"}
          </span>
          <span className="dots">
            {d.brief.palette.slice(0, 5).map((c) => (
              <i key={c} style={{ ["--c" as string]: c }} />
            ))}
          </span>
          <span>{when(d.updatedAt)}</span>
        </div>
        {deleting === d.id ? (
          <div className="acts" role="alert">
            <span style={{ fontSize: 15 }}>Delete “{d.name}” and all {d.versions.length} versions?</span>
            <button
              className="cbtn xs danger"
              type="button"
              onClick={() => {
                setDeleting(null);
                void run("Delete", { action: "delete", id: d.id }, `Deleted “${d.name}”.`);
              }}
            >
              Yes, delete
            </button>
            <button className="cbtn xs lite" type="button" onClick={() => setDeleting(null)}>
              Keep it
            </button>
          </div>
        ) : (
          <div className="acts">
            <a className="cbtn go" href={`/apps/dtf-studio?tool=ai&design=${encodeURIComponent(d.id)}`}>
              Open
            </a>
            {v && (
              <a className="cbtn lite" href={`/apps/dtf-studio?artwork=${encodeURIComponent(v.assetId)}&w=${v.width}&h=${v.height}&name=${encodeURIComponent(d.name)}`}>
                On a shirt
              </a>
            )}
            <details className="more" data-component="radix-dropdown-menu">
              <summary className="cbtn lite" aria-label={`More for ${d.name}`}>
                More ▾
              </summary>
              {/* Any pick closes the menu, so it never sits over the rename box. */}
              <div className="menu" role="menu" onClick={(e) => e.currentTarget.closest("details")?.removeAttribute("open")}>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setName(d.name);
                    setRenaming(d.id);
                  }}
                >
                  Rename
                </button>
                <button type="button" role="menuitem" onClick={() => void run("Duplicate", { action: "duplicate", id: d.id }, `Made a copy of “${d.name}”.`)}>
                  Duplicate
                </button>
                {v && (
                  <a role="menuitem" href={assetUrl(v.assetId)} download={`${d.name.replace(/[^\w-]+/g, "-")}.png`}>
                    Download PNG
                  </a>
                )}
                <button type="button" role="menuitem" className="danger" onClick={() => setDeleting(d.id)}>
                  Delete
                </button>
              </div>
            </details>
          </div>
        )}
      </article>
    );
  };

  return (
    <main className="wide">
      <div className="wall-h">
        <div>
          <h1>My designs</h1>
          <p>Everything you've drawn, every version kept. Open one to keep changing it — the original is never lost.</p>
        </div>
        <a className="cbtn go" href="/apps/dtf-studio?tool=ai" style={{ color: "#05232c" }}>
          New design
        </a>
      </div>

      <div className="filters">
        <input id="designs-search" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search your designs — name, words on it  ( / )" aria-label="Search designs" />
        <label className="sr-only" htmlFor="designs-sort">
          Sort
        </label>
        <select id="designs-sort" value={sort} onChange={(e) => setSort(e.target.value as LibrarySort)} data-component="originui-select">
          <option value="recent">Recently changed</option>
          <option value="oldest">Oldest first</option>
          <option value="name">A–Z</option>
        </select>
        <div className="cats" role="group" aria-label="Show">
          {(["all", "favourites", "design", "portrait", "meme"] as Filter[]).map((f) => (
            <button key={f} type="button" aria-pressed={filter === f} onClick={() => (filter === f ? nudge(document.querySelector(".dtfc .wall"), { scroll: true }) : setFilter(f))}>
              {f === "all" ? "All" : f === "favourites" ? "Favourites" : (MODES.find((m) => m.id === f)?.label ?? f)} <span className="mono">{libraryList(designs, { filter: f }).length}</span>
            </button>
          ))}
        </div>
      </div>

      {caps && !caps.signedIn && (
        <div className="center-empty">
          <b>Sign in to see your designs</b>
          <p>They're kept with your account so they're on every device.</p>
          <a className="cbtn go" href="/login?next=/apps/dtf-studio/designs">
            Sign in
          </a>
        </div>
      )}
      {error && (
        <div className="banner warn" role="alert">
          <p>Your designs couldn't be loaded: {error}</p>
          <button className="cbtn sm" type="button" onClick={() => void reload()}>
            Try again
          </button>
        </div>
      )}
      {loading && !designs.length && <p className="mono" style={{ color: "#5a5f6a" }}>Opening the cabinet…</p>}

      {recent.length > 1 && (
        <section aria-label="Recent" style={{ marginBottom: 18 }}>
          <p className="mono" style={{ letterSpacing: ".12em", textTransform: "uppercase", color: "#5a5f6a", fontSize: 13 }}>
            Recent
          </p>
          <div className="recent-strip" data-standout="recent-strip">
            {recent.map((d) => {
              const v = currentVersion(d);
              return (
                <a key={d.id} href={`/apps/dtf-studio?tool=ai&design=${encodeURIComponent(d.id)}`} className="checker">
                  {v && <img src={assetUrl(v.assetId)} alt={d.name} loading="lazy" />}
                  <span>{d.name}</span>
                </a>
              );
            })}
          </div>
        </section>
      )}

      {list.length ? (
        <div className="wall">{list.map(card)}</div>
      ) : (
        !loading &&
        caps?.signedIn !== false && (
          <div className="center-empty">
            <b>{designs.length ? "Nothing matches that" : "No designs yet"}</b>
            <p>{designs.length ? "Try fewer words or another filter." : "Talk to the shop artist, say yes to the plan, and your first design lands here by itself."}</p>
            <div className="acts" style={{ justifyContent: "center" }}>
              {designs.length ? (
                <button className="cbtn" type="button" style={{ color: "var(--ink)", background: "var(--dock)" }} onClick={() => { setQ(""); setFilter("all"); }}>
                  Clear search and filters
                </button>
              ) : (
                <a className="cbtn go" href="/apps/dtf-studio?tool=ai">
                  Make your first design
                </a>
              )}
            </div>
          </div>
        )
      )}
    </main>
  );
}
