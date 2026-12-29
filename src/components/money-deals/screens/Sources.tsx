"use client";

// ---------------------------------------------------------------------------
// Deal Scout › Sources — the frequency board (approved mockup sources.html).
// The owner's ask: "a page that shows all the places u are looking for both of
// these so i can always add more or better sites." Every source both apps
// search (the researched seed + the owner's edits), as one spectrum band over a
// ledger: filter, rate, pause, note, remove and restore, and add a site with a
// search link that is filled live from the current place before it is saved.
// Every count on this page is counted from the list, never typed.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  cleanZip,
  editSource,
  removeSource,
  restoreSource,
  type SearchTerms,
  type Source,
  type SourceApp,
} from "@/lib/money-deals/sources";
import { SEED_SOURCES } from "@/lib/money-deals/sourcesSeed";
import {
  ALL_SOURCES,
  isDefaultFilter,
  kindLabel,
  matchSource,
  opensLine,
  sortSources,
  sourceTotals,
  type SourceFilter,
} from "@/lib/money-deals/sourcelist";
import { useScout } from "../scout";
import { SourcesAddDrawer } from "./SourcesAddDrawer";
import { SourcesKindMenu } from "./SourcesKindMenu";
import { SourcesRow, type SourceRowActions } from "./SourcesRow";
import { SourcesSpectrum } from "./SourcesSpectrum";
import "./Sources.css";

export function Sources() {
  const s = useScout();
  const { board, change, say, place } = s;
  const [filter, setFilter] = useState<SourceFilter>(ALL_SOURCES);
  const [word, setWord] = useState("");
  const [zipText, setZipText] = useState(s.zip ?? "");
  const [openId, setOpenId] = useState<string | null>(null);
  const [freshId, setFreshId] = useState<string | null>(null);
  const [showRemoved, setShowRemoved] = useState(false);
  const [adding, setAdding] = useState(false);
  const boardRef = useRef(board);
  boardRef.current = board;

  useEffect(() => {
    if (s.zip) setZipText(s.zip);
  }, [s.zip]);

  const terms = useMemo<SearchTerms>(
    () => ({
      zip: s.zip ?? undefined,
      city: place?.city,
      state: place?.state,
      stateName: place?.stateName,
      county: place?.county,
      q: word.trim() || undefined,
    }),
    [s.zip, place, word],
  );
  const sorted = useMemo(() => sortSources(s.sources), [s.sources]);
  const number = useMemo(
    () => new Map(sorted.map((x, i) => [x.id, i + 1])),
    [sorted],
  );
  const opens = useMemo(
    () => new Map(sorted.map((x) => [x.id, opensLine(x, terms)])),
    [sorted, terms],
  );
  const shown = useMemo(
    () => sorted.filter((x) => matchSource(x, filter, place?.stateName)),
    [sorted, filter, place?.stateName],
  );
  const matchIds = useMemo(() => new Set(shown.map((x) => x.id)), [shown]);
  const t = useMemo(() => sourceTotals(s.sources, terms), [s.sources, terms]);
  const edited = useMemo(
    () =>
      new Set(
        Object.entries(board.sources.changed)
          .filter(([, v]) => v && Object.keys(v).length)
          .map(([k]) => k),
      ),
    [board.sources.changed],
  );
  const removed = useMemo(() => {
    const gone = new Set(board.sources.removed);
    return SEED_SOURCES.filter((x) => gone.has(x.id));
  }, [board.sources.removed]);
  const kindGroups = useMemo(() => {
    const groups: {
      app: SourceApp;
      kinds: { kind: string; count: number }[];
    }[] = [
      { app: "property", kinds: [] },
      { app: "deals", kinds: [] },
    ];
    for (const x of sorted) {
      const g = groups[x.app === "property" ? 0 : 1];
      const k = g.kinds.find((y) => y.kind === x.category);
      if (k) k.count++;
      else g.kinds.push({ kind: x.category, count: 1 });
    }
    return groups;
  }, [sorted]);

  const set = useCallback(
    <K extends keyof SourceFilter>(k: K, v: SourceFilter[K]) =>
      setFilter((f) => ({ ...f, [k]: v })),
    [],
  );
  const setKind = useCallback(
    (kind: string, app: "all" | SourceApp) =>
      setFilter((f) => ({ ...f, kind, app: kind === "all" ? f.app : app })),
    [],
  );

  const flashRow = useCallback((id: string) => {
    setFreshId(id);
    window.setTimeout(() => {
      document.getElementById(`sr-r-${id}`)?.scrollIntoView({
        block: "nearest",
        behavior: window.matchMedia?.("(prefers-reduced-motion: reduce)")
          .matches
          ? "auto"
          : "smooth",
      });
    }, 40);
    window.setTimeout(() => setFreshId((x) => (x === id ? null : x)), 1700);
  }, []);

  const edit = useCallback(
    (id: string, patch: Partial<Source>) =>
      change((b) => ({ ...b, sources: editSource(b.sources, id, patch) })),
    [change],
  );

  const actions = useMemo<SourceRowActions>(
    () => ({
      onRate: (x, rating) => {
        const was = x.rating ?? 0;
        edit(x.id, { rating: rating || undefined });
        say(
          rating
            ? `${x.name} — rated ${rating} of 5.`
            : `${x.name} — rating cleared.`,
          {
            action: {
              label: "Undo",
              run: () => edit(x.id, { rating: was || undefined }),
            },
          },
        );
      },
      onPause: (x) => {
        const was = !!x.paused;
        edit(x.id, { paused: !was });
        say(
          was
            ? `${x.name} is searched again.`
            : `${x.name} is paused — skipped on every search until you resume it.`,
          { action: { label: "Undo", run: () => edit(x.id, { paused: was }) } },
        );
      },
      onToggle: (id) => setOpenId((o) => (o === id ? null : id)),
      onNote: (x, note) => {
        const was = x.note ?? "";
        edit(x.id, { note: note || undefined });
        say(note ? `Note saved on ${x.name}.` : `Note cleared on ${x.name}.`, {
          action: {
            label: "Undo",
            run: () => edit(x.id, { note: was || undefined }),
          },
        });
      },
      onRemove: (x) => {
        setOpenId(null);
        change((b) => ({ ...b, sources: removeSource(b.sources, x.id) }));
        if (x.origin === "owner") {
          say(`Deleted ${x.name}.`, {
            action: {
              label: "Undo",
              run: () =>
                change((b) => ({
                  ...b,
                  sources: {
                    ...b.sources,
                    added: b.sources.added.some((y) => y.id === x.id)
                      ? b.sources.added
                      : [...b.sources.added, x],
                  },
                })),
            },
          });
        } else {
          say(
            `Removed ${x.name}. It is under “Removed by you” to put back any time.`,
            {
              action: {
                label: "Undo",
                run: () =>
                  change((b) => ({
                    ...b,
                    sources: {
                      ...b.sources,
                      removed: b.sources.removed.filter((y) => y !== x.id),
                    },
                  })),
              },
            },
          );
        }
      },
      onReset: (x) => {
        const prior = boardRef.current.sources.changed[x.id];
        change((b) => ({ ...b, sources: restoreSource(b.sources, x.id) }));
        say(`${x.name} is back to how it was researched.`, {
          action: {
            label: "Undo",
            run: () =>
              change((b) => ({
                ...b,
                sources: {
                  ...b.sources,
                  changed: { ...b.sources.changed, [x.id]: prior },
                },
              })),
          },
        });
      },
    }),
    [change, edit, say],
  );

  const restore = (x: Source) => {
    change((b) => ({ ...b, sources: restoreSource(b.sources, x.id) }));
    say(`${x.name} is back on the list.`, {
      action: {
        label: "Undo",
        run: () =>
          change((b) => ({ ...b, sources: removeSource(b.sources, x.id) })),
      },
    });
    if (removed.length <= 1) setShowRemoved(false);
  };

  const addSource = (src: Source) => {
    change((b) => ({
      ...b,
      sources: { ...b.sources, added: [...b.sources.added, src] },
    }));
    setAdding(false);
    setShowRemoved(false);
    setFilter(ALL_SOURCES);
    flashRow(src.id);
    say(`${src.name} is on the list — searched for every zip from now on.`, {
      action: {
        label: "Undo",
        run: () =>
          change((b) => ({ ...b, sources: removeSource(b.sources, src.id) })),
      },
    });
  };

  const applyZip = async () => {
    const z = cleanZip(zipText);
    if (!z) {
      say("That is not a US zip code — type five digits, like 44105.", {
        tone: "warn",
      });
      return;
    }
    const p = await s.setZip(z);
    if (p) say(`Search links now fill in for ${p.city}, ${p.state} ${p.zip}.`);
  };

  const onTick = useCallback(
    (x: Source) => {
      setShowRemoved(false);
      setFilter((f) => ({ ...f, kind: x.category, app: x.app }));
      flashRow(x.id);
    },
    [flashRow],
  );

  const kindIdle =
    filter.kind === "all"
      ? "Point at a tick or a range · click to filter"
      : `${kindLabel(filter.kind)} · ${shown.length} shown · ${shown.filter((x) => x.searchUrl).length} by place`;
  const placeLabel = place
    ? `${place.zip} · ${place.city}`
    : s.zip
      ? s.zip
      : "no zip yet";
  const zipBad = zipText.trim() !== "" && !cleanZip(zipText);

  return (
    <>
      <div className="sr-wrap">
        <div className="sr-page">
          {/* BAND */}
          <section
            className="sr-band glass brk"
            aria-label="All sources at a glance"
          >
            <div className="sr-tally">
              <b className="num">{t.total}</b>
              <p>
                <em>free sources</em> searched
                <br />
                <em className="num">{t.property}</em> property ·{" "}
                <em className="num">{t.deals}</em> deals
                <br />
                {place ? (
                  <>
                    <em className="num">{t.searchedNow}</em> open already
                    searched for {place.city}
                  </>
                ) : (
                  <>
                    <em className="num">{t.byPlace}</em> take a search link —
                    set a zip to use them
                  </>
                )}
              </p>
            </div>
            <SourcesSpectrum
              sorted={sorted}
              matches={matchIds}
              kind={filter.kind}
              app={filter.app}
              idleText={kindIdle}
              onKind={setKind}
              onTick={onTick}
            />
            <div className="sr-addcol">
              <p>
                Know a better site? Add it with a search link and it is searched
                for every zip from now on.
              </p>
              <button
                type="button"
                className="btn primary"
                onClick={() => setAdding(true)}
              >
                + Add a source
              </button>
            </div>
          </section>

          {/* RAIL */}
          <aside className="sr-rail glass brk" aria-label="Filter sources">
            <div className="phead">
              <h2>
                <i>01</i>Filter
              </h2>
              <button
                type="button"
                onClick={() => setFilter(ALL_SOURCES)}
                aria-label="Reset every filter"
              >
                Reset
              </button>
            </div>
            <div className="sr-grp">
              <span className="mono" id="sr-app-lbl">
                Which app
              </span>
              <div
                className="sr-tg"
                role="group"
                aria-labelledby="sr-app-lbl"
                data-component="toggle-group"
              >
                {(
                  [
                    ["all", "All", t.total],
                    ["property", "Property", t.property],
                    ["deals", "Deals", t.deals],
                  ] as const
                ).map(([id, label, n]) => (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={filter.app === id}
                    onClick={() =>
                      setFilter((f) => {
                        const keepKind =
                          f.kind === "all" ||
                          id === "all" ||
                          sorted.some(
                            (x) => x.app === id && x.category === f.kind,
                          );
                        return {
                          ...f,
                          app: id,
                          kind: keepKind ? f.kind : "all",
                        };
                      })
                    }
                  >
                    {label} <span className="num">{n}</span>
                  </button>
                ))}
              </div>
            </div>
            <div className="sr-grp">
              <span className="mono" id="sr-kind-lbl">
                Kind of source
              </span>
              <SourcesKindMenu
                app={filter.app}
                kind={filter.kind}
                onChange={setKind}
                groups={kindGroups}
                total={t.total}
              />
            </div>
            <div className="sr-grp">
              <span className="mono">Search links fill in with</span>
              <div className="sr-inp" data-bad={zipBad}>
                <b>ZIP</b>
                <input
                  value={zipText}
                  inputMode="numeric"
                  maxLength={10}
                  aria-label="Zip for search links"
                  onChange={(e) => setZipText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      void applyZip();
                    }
                  }}
                />
                <button
                  type="button"
                  onClick={() => void applyZip()}
                  disabled={s.placeState === "loading"}
                >
                  {s.placeState === "loading" ? "Finding…" : "Use"}
                </button>
              </div>
              <div className="sr-inp">
                <b>LOOK FOR</b>
                <input
                  value={word}
                  placeholder="e.g. trailer"
                  aria-label="Word to search for on deal sites"
                  onChange={(e) => setWord(e.target.value)}
                />
              </div>
              {s.placeState === "error" && s.placeError ? (
                <p className="sr-note warn">
                  {s.placeError}{" "}
                  <button
                    type="button"
                    className="sr-sm"
                    onClick={() => void applyZip()}
                    style={{ marginTop: 6 }}
                  >
                    Try again
                  </button>
                </p>
              ) : place ? (
                <p className="sr-note">
                  {place.city} · {place.state}
                  {place.county ? ` · ${place.county}` : ""} fill{" "}
                  <code>{"{city}"}</code> <code>{"{state}"}</code>{" "}
                  <code>{"{county}"}</code>. A link that needs a word you have
                  not typed opens the home page instead — never a link with{" "}
                  <code>{"{q}"}</code> left in it.
                </p>
              ) : (
                <p className="sr-note">
                  Type your zip and press Use — then {t.byPlace} sources open
                  already searched for your place.
                </p>
              )}
            </div>
            <div className="sr-grp">
              <button
                type="button"
                className="sr-sw"
                role="switch"
                aria-checked={filter.onlySearch}
                onClick={() => set("onlySearch", !filter.onlySearch)}
              >
                <span>
                  Only ones searched by zip / place
                  <small className="num">{t.byPlace}</small>
                </span>
                <span className="t" />
              </button>
              {place && t.otherState > 0 && (
                <button
                  type="button"
                  className="sr-sw"
                  role="switch"
                  aria-checked={filter.myState}
                  onClick={() => set("myState", !filter.myState)}
                >
                  <span>
                    Hide other states&apos; sites
                    <small className="num">{t.otherState}</small>
                  </span>
                  <span className="t" />
                </button>
              )}
              <span className="mono" id="sr-acct-lbl">
                Account
              </span>
              <div
                className="sr-tg"
                role="group"
                aria-labelledby="sr-acct-lbl"
                data-component="toggle-group"
              >
                {(
                  [
                    ["any", "Any"],
                    ["none", "None needed"],
                    ["needs", `Sign-in ${t.needsAccount}`],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={filter.account === id}
                    onClick={() => set("account", id)}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <span className="mono" id="sr-status-lbl">
                Status
              </span>
              <div
                className="sr-tg"
                role="group"
                aria-labelledby="sr-status-lbl"
                data-component="toggle-group"
              >
                {(
                  [
                    ["all", "All"],
                    ["active", "Searched"],
                    ["paused", `Paused ${t.paused}`],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={filter.status === id}
                    onClick={() => set("status", id)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
            <div className="sr-grp">
              <span className="mono" id="sr-org-lbl">
                Where it came from
              </span>
              <div
                className="sr-tg"
                role="group"
                aria-labelledby="sr-org-lbl"
                data-component="toggle-group"
              >
                {(
                  [
                    ["all", "All"],
                    ["seed", "Researched"],
                    ["owner", `Yours ${t.owner}`],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={filter.origin === id}
                    onClick={() => set("origin", id)}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <p className="sr-note">
                Researched = the {SEED_SOURCES.length} found and fetched on
                2026-12-27. Your ratings, pauses and notes survive a re-seed.
              </p>
            </div>
            <div className="sr-grp">
              <span className="mono">Removed by you</span>
              {removed.length ? (
                <button
                  type="button"
                  className="btn"
                  aria-pressed={showRemoved}
                  onClick={() => setShowRemoved((x) => !x)}
                >
                  {showRemoved
                    ? "Back to the list"
                    : `Show removed · ${removed.length}`}
                </button>
              ) : (
                <p className="sr-note">
                  Nothing removed. A built-in source you remove waits here to be
                  put back.
                </p>
              )}
            </div>
          </aside>

          {/* LEDGER */}
          <section className="sr-ledger glass brk" aria-label="Source ledger">
            <div className="phead">
              <h2>
                <i>02</i>
                {showRemoved ? "Removed by you" : "Ledger"}
              </h2>
              <span className="mono" aria-live="polite">
                {showRemoved ? (
                  <>
                    <b className="num">{removed.length}</b> removed
                  </>
                ) : (
                  <>
                    Showing <b className="num">{shown.length}</b> of {t.total}
                  </>
                )}
              </span>
            </div>
            {showRemoved ? (
              <ul className="sr-rows">
                {removed.map((x) => (
                  <li key={x.id} className="sr-item">
                    <div
                      className="sr-row"
                      style={{ gridTemplateColumns: "minmax(0,1fr) auto" }}
                    >
                      <div className="nm">
                        <b>
                          <span>{x.name}</span>
                        </b>
                        <p>
                          {kindLabel(x.category)} ·{" "}
                          {x.app === "property" ? "Property" : "Deals"} —{" "}
                          {x.why}
                        </p>
                      </div>
                      <span className="sr-rowacts">
                        <button
                          type="button"
                          className="sr-sm"
                          onClick={() => restore(x)}
                        >
                          Put it back
                        </button>
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <>
                <div className="sr-lsearch">
                  <div className="sr-inp">
                    <b>FIND</b>
                    <input
                      type="search"
                      value={filter.find}
                      placeholder="Name, site or what it gives — e.g. land bank, gsa, pallets"
                      aria-label="Find a source"
                      onChange={(e) => set("find", e.target.value)}
                    />
                  </div>
                  {!isDefaultFilter(filter) && (
                    <button
                      type="button"
                      className="btn"
                      onClick={() => setFilter(ALL_SOURCES)}
                    >
                      Clear filters
                    </button>
                  )}
                </div>
                <div className="sr-colh" aria-hidden="true">
                  <span>#</span>
                  <span>Source · what it gives</span>
                  <span>Kind</span>
                  <span className="c-r">Reach</span>
                  <span>Login</span>
                  <span>Opens</span>
                  <span>Rating</span>
                  <span />
                </div>
                {shown.length ? (
                  <ul className="sr-rows">
                    {shown.map((x) => (
                      <SourcesRow
                        key={x.id}
                        source={x}
                        n={number.get(x.id) ?? 0}
                        opens={opens.get(x.id) ?? opensLine(x, terms)}
                        open={openId === x.id}
                        fresh={freshId === x.id}
                        edited={x.origin === "seed" && edited.has(x.id)}
                        actions={actions}
                      />
                    ))}
                  </ul>
                ) : (
                  <div className="sr-empty">
                    <h3>No source matches those filters</h3>
                    <p>
                      {filter.find.trim()
                        ? `Nothing on the list mentions “${filter.find.trim()}”. Add the site you were thinking of.`
                        : "Loosen a filter, or add the site you want searched."}
                    </p>
                    <div
                      style={{
                        display: "flex",
                        gap: 8,
                        flexWrap: "wrap",
                        justifyContent: "center",
                      }}
                    >
                      <button
                        type="button"
                        className="btn primary"
                        onClick={() => setFilter(ALL_SOURCES)}
                      >
                        Clear the filters
                      </button>
                      <button
                        type="button"
                        className="btn"
                        onClick={() => setAdding(true)}
                      >
                        + Add a source
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}
          </section>
        </div>
      </div>

      {adding && (
        <SourcesAddDrawer
          existing={s.sources}
          terms={terms}
          placeLabel={placeLabel}
          startApp={filter.app === "deals" ? "deals" : "property"}
          startKind={filter.kind === "all" ? null : filter.kind}
          onSave={addSource}
          onClose={() => setAdding(false)}
        />
      )}
    </>
  );
}
