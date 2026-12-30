"use client";

// ---------------------------------------------------------------------------
// DTF Studio › Explore — the style library as a print shop's flash wall
// (owner's pick, direction 1, 29 Dec 2026). Every style pinned at its own
// tilt; search, sort, the owner's 20 categories plus Favourites and Mine; open
// one in a drawer to read all 14 traits, rename, duplicate, delete, favourite —
// and "Use this style", which opens Create with it already picked.
// Starter styles are read-only (duplicate one to make it yours).
// ---------------------------------------------------------------------------

import { nudge } from "./nudge";
import { useEffect, useMemo, useState } from "react";
import { assetUrl } from "@/lib/dtf/create/client";
import { categoriesWithStyles, exploreList, filledTraits, type ExploreSort } from "@/lib/dtf/create/styles";
import { STYLE_CATEGORIES, TRAIT_IDS, TRAIT_LABELS, type ShirtStyle, type StyleCategory } from "@/lib/dtf/create/types";
import { useStyles } from "@/lib/dtf/create/useCreateData";
import { Shell, useShell } from "./Shell";

type Cat = StyleCategory | "All" | "Favourites" | "Mine";

const tilt = (id: string) => {
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) | 0;
  return ((Math.abs(h) % 7) - 3) * 0.7;
};

/** A starter or never-previewed style shows its inks as a swatch until something is drawn in it. */
export function StyleArt({ s, big = false }: { s: ShirtStyle; big?: boolean }) {
  if (s.previewAssetId) return <img src={assetUrl(s.previewAssetId)} alt={`Artwork drawn in ${s.name}`} loading="lazy" />;
  const inks = s.colors.length ? s.colors : ["#5ee1ff", "#a796ff", "#f5c56b"];
  return (
    <svg viewBox="0 0 200 200" width="86%" height="86%" role="img" aria-label={`${s.name} colour swatch`} style={{ display: "block" }}>
      {inks.slice(0, 6).map((c, i) => {
        const r = 92 - i * 14;
        return <circle key={c + i} cx="100" cy="100" r={r} fill={c} stroke="#1b1c20" strokeWidth={big ? 3 : 4} />;
      })}
      <text x="100" y="108" textAnchor="middle" fontFamily="Georgia, serif" fontStyle="italic" fontSize="26" fill="#1b1c20" stroke="#fbfaf7" strokeWidth="5" paintOrder="stroke">
        {s.name.split(" ")[0]}
      </text>
    </svg>
  );
}

export default function ExploreApp() {
  return (
    <Shell tab="explore">
      <ExploreInner />
    </Shell>
  );
}

function ExploreInner() {
  const { toast } = useShell();
  const { styles, loading, error, reload, act, signedIn } = useStyles();
  const [q, setQ] = useState("");
  const [cat, setCat] = useState<Cat>("All");
  const [sort, setSort] = useState<ExploreSort>("featured");
  const [openId, setOpenId] = useState<string | null>(null);

  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("open");
    if (id) setOpenId(id);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "/" && !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement)) {
        e.preventDefault();
        document.getElementById("explore-search")?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const list = useMemo(() => exploreList(styles, { q, category: cat, sort }), [styles, q, cat, sort]);
  const featured = useMemo(() => (cat === "All" && !q ? exploreList(styles, { sort: "popular" }).slice(0, 2) : []), [styles, cat, q]);
  const have = useMemo(() => new Set(categoriesWithStyles(styles)), [styles]);
  const count = (c: Cat) => exploreList(styles, { category: c }).length;
  const open = styles.find((s) => s.id === openId) ?? null;

  const fav = async (s: ShirtStyle) => {
    if (!signedIn) return toast("Sign in to keep favourites.", "err");
    try {
      await act({ action: "favorite", id: s.id, on: !s.favorite });
    } catch (err) {
      toast(err instanceof Error ? err.message : "That didn't save.", "err");
    }
  };

  const use = (s: ShirtStyle) => {
    window.location.href = `/apps/dtf-studio?tool=ai&mode=design&style=${encodeURIComponent(s.id)}`;
  };

  const pin = (s: ShirtStyle, size: "big" | "normal" = "normal") => (
    <article key={s.id} className="pin" style={{ ["--rot" as string]: `${tilt(s.id)}deg` }}>
      {s.origin === "starter" && !s.previewAssetId && <span className="badge">Starter · swatch until you draw in it</span>}
      {s.origin !== "starter" && <span className="badge">Mine</span>}
      <button type="button" className="heart" aria-pressed={!!s.favorite} aria-label={s.favorite ? `Unfavourite ${s.name}` : `Favourite ${s.name}`} onClick={() => void fav(s)}>
        {s.favorite ? "♥" : "♡"}
      </button>
      <button type="button" onClick={() => setOpenId(s.id)} style={{ all: "unset", cursor: "pointer", display: "block", width: "100%" }} aria-label={`Open ${s.name}`}>
        <div className="art checker" style={{ ["--ar" as string]: size === "big" ? "4/3" : "1" }}>
          <StyleArt s={s} />
        </div>
        <h3>{s.name}</h3>
      </button>
      <div className="meta">
        <span>{s.category}</span>
        <span className="dots">
          {s.colors.slice(0, 5).map((c) => (
            <i key={c} style={{ ["--c" as string]: c }} />
          ))}
        </span>
        <span>{s.uses} use{s.uses === 1 ? "" : "s"}</span>
      </div>
      <div className="acts">
        <button type="button" className="cbtn go" onClick={() => use(s)}>
          Use
        </button>
        <button type="button" className="cbtn lite" onClick={() => setOpenId(s.id)}>
          Open
        </button>
      </div>
    </article>
  );

  return (
    <main className="wide">
      <div className="wall-h">
        <div>
          <h1>Explore styles</h1>
          <p>Every look you've saved, plus the shop's starters. Pick one and it rides along on every design you make with it.</p>
        </div>
        <a className="cbtn go" href="/apps/dtf-studio?tool=ai&mode=style" style={{ color: "#05232c" }}>
          Read a new style
        </a>
      </div>

      <div className="filters">
        <input id="explore-search" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search styles — try “drip” or “gold”  ( / )" aria-label="Search styles" />
        <label className="sr-only" htmlFor="explore-sort">
          Sort
        </label>
        <select id="explore-sort" value={sort} onChange={(e) => setSort(e.target.value as ExploreSort)} data-component="originui-select">
          <option value="featured">Featured</option>
          <option value="recent">Recent</option>
          <option value="popular">Popular</option>
          <option value="name">A–Z</option>
        </select>
        <div className="cats" role="group" aria-label="Category" data-component="shadcn-toggle-group">
          {(["All", "Favourites", "Mine", ...STYLE_CATEGORIES] as Cat[]).map((c) => {
            const n = count(c);
            const dim = c !== "All" && c !== "Favourites" && c !== "Mine" && !have.has(c as StyleCategory);
            return (
              <button key={c} type="button" aria-pressed={cat === c} onClick={() => (cat === c ? nudge(document.querySelector(".dtfc .wall"), { scroll: true }) : setCat(c))} style={dim ? { opacity: 0.55 } : undefined}>
                {c} <span className="mono">{n}</span>
              </button>
            );
          })}
        </div>
      </div>

      {error && (
        <div className="banner warn" role="alert">
          <p>Your styles couldn't be loaded: {error}</p>
          <button className="cbtn sm" type="button" onClick={() => void reload()}>
            Try again
          </button>
        </div>
      )}
      {loading && !styles.length && <p className="mono" style={{ color: "#5a5f6a" }}>Loading the wall…</p>}

      {featured.length > 0 && (
        <section aria-label="Featured" style={{ marginBottom: 12 }}>
          <p className="mono" style={{ letterSpacing: ".12em", textTransform: "uppercase", color: "#5a5f6a", fontSize: 13 }}>
            Featured
          </p>
          <div className="wall" style={{ columns: "2 320px" }}>
            {featured.map((s) => pin(s, "big"))}
          </div>
        </section>
      )}

      {list.length ? (
        <div className="wall" data-standout="flash-wall">
          {list.map((s) => pin(s))}
        </div>
      ) : (
        !loading && (
          <div className="center-empty">
            <b>No style matches that</b>
            <p>Try fewer words, another category — or read a new style from a design you love.</p>
            <div className="acts" style={{ justifyContent: "center" }}>
              <button className="cbtn" type="button" style={{ color: "var(--ink)", background: "var(--dock)" }} onClick={() => { setQ(""); setCat("All"); }}>
                Clear search and filters
              </button>
            </div>
          </div>
        )
      )}

      {open && <StyleDrawer s={open} onClose={() => setOpenId(null)} onOpen={setOpenId} act={act} use={use} signedIn={signedIn} />}
    </main>
  );
}

function StyleDrawer({
  s,
  onClose,
  onOpen,
  act,
  use,
  signedIn,
}: {
  s: ShirtStyle;
  onClose: () => void;
  onOpen: (id: string) => void;
  act: (b: Record<string, unknown>) => Promise<ShirtStyle | null>;
  use: (s: ShirtStyle) => void;
  signedIn: boolean;
}) {
  const { toast } = useShell();
  const [name, setName] = useState(s.name);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [working, setWorking] = useState(false);
  const starter = s.origin === "starter";

  useEffect(() => setName(s.name), [s.name]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    document.getElementById("style-drawer")?.focus();
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);

  const run = async (label: string, body: Record<string, unknown>, after?: (r: ShirtStyle | null) => void) => {
    if (!signedIn) return toast("Sign in to change styles.", "err");
    setWorking(true);
    try {
      const r = await act(body);
      after?.(r);
    } catch (err) {
      toast(err instanceof Error ? `${label}: ${err.message}` : `${label} didn't work.`, "err");
    } finally {
      setWorking(false);
    }
  };

  return (
    <>
      <div className="scrim" onClick={onClose} aria-hidden />
      <aside id="style-drawer" className="drawer" role="dialog" aria-modal="true" aria-label={s.name} tabIndex={-1} data-component="vaul">
        <button className="cbtn xs close" type="button" onClick={onClose} aria-label="Close">
          ✕
        </button>
        <span className="mono" style={{ color: "var(--ink-2)", fontSize: 13, letterSpacing: ".1em", textTransform: "uppercase" }}>
          {s.category} · {starter ? "starter style" : "your style"} · {filledTraits(s).length}/14 traits
        </span>
        {starter ? (
          <h2>{s.name}</h2>
        ) : (
          <div className="row" style={{ alignItems: "center", margin: "8px 0" }}>
            <input aria-label="Rename" value={name} maxLength={48} onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && name.trim() && name.trim() !== s.name) void run("Rename", { action: "rename", id: s.id, name }, () => toast("Renamed."));
              }}
              className="serif" style={{ font: "italic 400 36px/1.1 var(--serif)", background: "transparent", border: "1px solid var(--line)", borderRadius: 12, color: "var(--ink)", padding: "4px 12px", minWidth: 0, flex: "1 1 240px" }} />
            {name.trim() && name !== s.name && (
              <button className="cbtn xs go" type="button" disabled={working} onClick={() => void run("Rename", { action: "rename", id: s.id, name }, () => toast("Renamed."))}>
                Save name
              </button>
            )}
          </div>
        )}
        <p style={{ color: "#d9dce3", fontSize: 17 }}>{s.description}</p>

        <div className="checker" style={{ borderRadius: 14, aspectRatio: "16/10", display: "grid", placeItems: "center", overflow: "hidden", margin: "6px 0 16px" }}>
          <StyleArt s={s} big />
        </div>

        <div className="acts" style={{ marginTop: 0, marginBottom: 18 }}>
          <button className="cbtn go" type="button" onClick={() => use(s)}>
            Use this style
          </button>
          <a className="cbtn" href={`/apps/dtf-studio?tool=ai&mode=style&edit=${encodeURIComponent(s.id)}`}>
            {starter ? "Make a copy in chat" : "Edit in chat"}
          </a>
          <button className="cbtn" type="button" disabled={working} onClick={() => void run("Duplicate", { action: "duplicate", id: s.id }, (r) => {
            if (!r) return;
            // Straight onto the copy, so it can be renamed or edited at once.
            onOpen(r.id);
            toast(`Made “${r.name}” — it's yours to change.`);
          })}>
            Duplicate
          </button>
          <button className="cbtn" type="button" aria-pressed={!!s.favorite} disabled={working} onClick={() => void run("Favourite", { action: "favorite", id: s.id, on: !s.favorite })}>
            {s.favorite ? "♥ Favourite" : "♡ Favourite"}
          </button>
        </div>

        {s.colors.length > 0 && (
          <div className="inks">
            {s.colors.map((c) => (
              <span key={c} style={{ ["--c" as string]: c }}>
                {c}
              </span>
            ))}
          </div>
        )}
        <div className="traits" data-component="shadcn-table">
          {TRAIT_IDS.map((id) => (
            <div key={id} style={{ display: "contents" }}>
              <div className="k">{TRAIT_LABELS[id]}</div>
              <div className="v">{s.traits[id] || <span style={{ color: "var(--ink-2)" }}>—</span>}</div>
            </div>
          ))}
        </div>
        {s.printNotes && (
          <>
            <p className="lbl" style={{ marginTop: 18 }}>
              Print notes
            </p>
            <p className="mono" style={{ fontSize: 14, color: "#d9dce3", margin: 0 }}>
              {s.printNotes}
            </p>
          </>
        )}
        {s.referenceAssetId && (
          <figure style={{ margin: "18px 0 0", display: "flex", gap: 12, alignItems: "center" }} data-standout="read-from">
            <img src={assetUrl(s.referenceAssetId)} alt="The picture this style was read from" style={{ width: 96, height: 96, objectFit: "cover", borderRadius: 12, transform: "rotate(-3deg)", border: "6px solid #fff" }} />
            <figcaption style={{ color: "var(--ink-2)" }}>
              <b style={{ color: "var(--ink)" }}>Read from — never copied.</b> Only the look was kept.
            </figcaption>
          </figure>
        )}
        <p className="mono" style={{ fontSize: 13, color: "var(--ink-2)", marginTop: 18 }}>
          created {s.createdAt.slice(0, 10)} · used {s.uses}×
        </p>
        {!starter && (
          <div style={{ marginTop: 18, borderTop: "1px solid var(--line)", paddingTop: 16 }}>
            {confirmDelete ? (
              <div className="row" style={{ alignItems: "center" }}>
                <span>Delete “{s.name}”? Designs already drawn in it stay.</span>
                <button
                  className="cbtn xs danger"
                  type="button"
                  disabled={working}
                  onClick={() =>
                    void run("Delete", { action: "delete", id: s.id }, () => {
                      onClose();
                      toast(`Deleted “${s.name}”.`);
                    })
                  }
                >
                  Yes, delete
                </button>
                <button className="cbtn xs" type="button" onClick={() => setConfirmDelete(false)}>
                  Keep it
                </button>
              </div>
            ) : (
              <button className="cbtn xs danger" type="button" onClick={() => setConfirmDelete(true)}>
                Delete style
              </button>
            )}
          </div>
        )}
      </aside>
    </>
  );
}
