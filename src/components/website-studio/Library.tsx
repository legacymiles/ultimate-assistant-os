"use client";

// ---------------------------------------------------------------------------
// My Websites — every site the owner can open, in one place.
//
// Three sources folded into one list by ../../lib/website-studio/library.ts:
// client websites, the hub's own apps, and builds that have not produced a
// site yet. Each appears exactly once, and clicking one opens it in the
// workspace — the same workspace, whichever kind it is.
//
// The cards lead with a picture where one exists (a real screenshot of the
// version on screen, or a mockup lane), because the owner recognises their
// client's site by how it looks long before they read its name.
//
// "Client sites" is read differently from the rest: a client is a person with
// a folder, not a tile, so that filter draws one wide drawer per client —
// their name, their site, and what their folder already holds — and opening
// one lands on that folder rather than on the chat.
// ---------------------------------------------------------------------------

import { ago, LIBRARY_FILTERS, type LibraryFilter, type SiteCard } from "@/lib/website-studio/library";
import { BorderBeam } from "../magicui/border-beam";

interface Props {
  cards: SiteCard[];
  counts: Record<LibraryFilter, number>;
  query: string;
  onQuery: (q: string) => void;
  filter: LibraryFilter;
  onFilter: (f: LibraryFilter) => void;
  onOpen: (c: SiteCard) => void;
  loading: boolean;
}

export function Library({ cards, counts, query, onQuery, filter, onFilter, onOpen, loading }: Props) {
  return (
    <section className="ws-lib" aria-labelledby="ws-lib-h">
      <header className="ws-lib-head">
        <h2 id="ws-lib-h">My websites</h2>
        <div className="ws-lib-tools">
          <label className="ws-search">
            <SearchIcon />
            <input
              value={query}
              onChange={(e) => onQuery(e.target.value)}
              placeholder="Search by name, client or address"
              aria-label="Search your websites"
              spellCheck={false}
            />
            {query && (
              <button type="button" onClick={() => onQuery("")} aria-label="Clear search">
                ×
              </button>
            )}
          </label>
          <div className="ws-filters" role="tablist" aria-label="Filter websites">
            {LIBRARY_FILTERS.map((f) => (
              <button
                key={f.id}
                role="tab"
                aria-selected={filter === f.id}
                className={filter === f.id ? "on" : ""}
                onClick={() => onFilter(f.id)}
                disabled={!counts[f.id] && f.id !== "all"}
              >
                {f.label}
                <em>{counts[f.id]}</em>
              </button>
            ))}
          </div>
        </div>
      </header>

      {filter === "client" && (
        <p className="ws-lib-say">
          One folder per client — everything you keep on them, and the button that pushes their site to GitHub and takes it
          live. Open one and it lands on their folder.
        </p>
      )}

      {loading && !cards.length ? (
        <ul className="ws-grid" aria-hidden>
          {[0, 1, 2, 3].map((i) => (
            <li key={i} className="ws-card skeleton" />
          ))}
        </ul>
      ) : cards.length && filter === "client" ? (
        <ul className="ws-clients">
          {cards.map((c) => (
            <li key={c.key}>
              <button type="button" className={`ws-client state-${c.state}`} onClick={() => onOpen(c)}>
                <span className="ws-client-mark" aria-hidden>
                  {c.thumb ? (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img src={c.thumb} alt="" loading="lazy" />
                  ) : (
                    (c.client || c.title).slice(0, 2).toUpperCase()
                  )}
                </span>
                <span className="ws-client-body">
                  <span className="ws-client-name">{c.client || c.title}</span>
                  <span className="ws-client-site">
                    {c.client ? c.title : "Their website"}
                    <i>{c.host || "no address yet"}</i>
                  </span>
                  <span className="ws-client-marks">
                    <b>On record</b>
                    <Mark on={!!c.marks?.repo} label="Repo" />
                    <Mark on={!!c.marks?.hosting} label="Hosting" />
                    <Mark on={!!c.marks?.domain} label="Domain" />
                  </span>
                </span>
                <span className="ws-client-right">
                  <span className="ws-client-state">
                    <span className={`ws-dot state-${c.state}`} aria-hidden />
                    {c.stateLabel}
                  </span>
                  {c.pending > 0 && <span className="ws-client-pending">{c.pending} waiting on you</span>}
                  {c.version && <span className="ws-client-ver">{c.version}</span>}
                  {c.updatedAt && <span className="ws-client-ago">{ago(c.updatedAt)}</span>}
                  <span className="ws-client-go">Open folder →</span>
                </span>
                {(c.state === "waiting" || c.state === "building" || c.state === "being-created") && (
                  <BorderBeam size={120} duration={8} colorFrom="#f0a431" colorTo="#30d158" borderWidth={1.5} dataComponent="@magicui/border-beam" />
                )}
              </button>
            </li>
          ))}
        </ul>
      ) : cards.length ? (
        <ul className="ws-grid">
          {cards.map((c) => (
            <li key={c.key}>
              <button type="button" className={`ws-card state-${c.state}`} onClick={() => onOpen(c)}>
                <span className="ws-card-shot">
                  {c.thumb ? (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img src={c.thumb} alt="" loading="lazy" />
                  ) : (
                    <span className="ws-card-blank" aria-hidden>
                      {c.title.slice(0, 2).toUpperCase()}
                    </span>
                  )}
                  {c.pending > 0 && (
                    <span className="ws-card-pending" title={`${c.pending} batch of edits waiting on you`}>
                      {c.pending}
                    </span>
                  )}
                </span>
                <span className="ws-card-body">
                  <span className="ws-card-top">
                    <b>{c.title}</b>
                    {c.version && <i className="ws-card-ver">{c.version}</i>}
                  </span>
                  <span className="ws-card-host">{c.host || "No address yet"}</span>
                  <span className="ws-card-foot">
                    <span className={`ws-dot state-${c.state}`} aria-hidden />
                    {c.stateLabel}
                    {c.client && <em>· {c.client}</em>}
                    {c.updatedAt && <em className="ws-card-ago">· {ago(c.updatedAt)}</em>}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="ws-lib-empty">
          {query
            ? `Nothing matches “${query}”.`
            : filter === "client"
              ? "No client websites yet. Start one above, or open a build in Client Review — it gets a folder here the moment it has a client."
              : "Nothing here yet — start one above and it appears in this list."}
        </p>
      )}
    </section>
  );
}

/** On record or not, said in a word — never an icon on its own (house rule). */
function Mark({ on, label }: { on: boolean; label: string }) {
  return (
    <span className={on ? "ws-rec on" : "ws-rec"} title={on ? `${label} is written down` : `No ${label.toLowerCase()} yet`}>
      <i aria-hidden />
      {label}
    </span>
  );
}

function SearchIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden>
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" />
    </svg>
  );
}
