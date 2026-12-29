"use client";

// ---------------------------------------------------------------------------
// Property scan — the Property app's home (approved mockup: property-scan.html).
// Reconnaissance from altitude: instruments on the left (zip command, cash
// detent dial, strategy dropdown), the scan table in the middle (the owner's
// saved deals locked onto a contour map of the zip, or the same deals as a
// ledger), the listing pages the sweep found on the right, the sweep log, then
// every free source for the zip with its links already filled in.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { saveSearch } from "@/lib/money-deals/board";
import {
  PROPERTY_CATEGORIES,
  categoryById,
} from "@/lib/money-deals/categories";
import {
  milesBetween,
  type DataLayer,
  type ZipPlace,
} from "@/lib/money-deals/feeds";
import type { Listing } from "@/lib/money-deals/analyze";
import { belowMarketPct, usd } from "@/lib/money-deals/math";
import { cleanAddress, sweepParams } from "@/lib/money-deals/scan";
import { cleanZip } from "@/lib/money-deals/sources";
import { rowCategory, type SweepRow } from "@/lib/money-deals/sweep";
import { reportCaught } from "@/lib/site-errors/client";
import { feed, post, useScout, type Draft } from "../scout";
import { PropertyScanDial } from "./PropertyScanDial";
import {
  PropertyScanFound,
  type ReadState,
  type SweepState,
} from "./PropertyScanFound";
import { PropertyScanMap, type ScanTarget } from "./PropertyScanMap";
import { PropertyScanSources, type LayersState } from "./PropertyScanSources";
import { PropertyScanStrategy } from "./PropertyScanStrategy";
import "./PropertyScan.css";

type SweepAnswer = { rows: SweepRow[]; searched: number; partial: boolean };

// Kept while the app is open, so going to a dossier and back does not search again.
const sweepCache = new Map<string, SweepAnswer>();
const layerCache = new Map<string, DataLayer[]>();

const PROPERTY_IDS = new Set<string>(PROPERTY_CATEGORIES.map((c) => c.id));

export function PropertyScan() {
  const s = useScout();
  const [input, setInput] = useState(s.zip ?? "");
  const [inputErr, setInputErr] = useState<string | null>(null);
  const [strategy, setStrategy] = useState<string>("all");
  const [view, setView] = useState<"map" | "ledger">("map");
  const [sweep, setSweep] = useState<SweepState>({ status: "idle" });
  const [selected, setSelected] = useState<string | null>(null);
  const [reading, setReading] = useState<ReadState | null>(null);
  const [layers, setLayers] = useState<LayersState>({ status: "idle" });
  const zipRef = useRef<HTMLInputElement>(null);
  const sourcesRef = useRef<HTMLElement>(null);
  const sweepAbort = useRef<AbortController | null>(null);

  const place = s.place;
  const zip = place?.zip ?? s.zip;

  // The field follows the zip when it arrives from the board (the last zip searched).
  useEffect(() => {
    if (s.zip && !input) setInput(s.zip);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s.zip]);

  // Ctrl/⌘ K jumps to the zip.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        zipRef.current?.focus();
        zipRef.current?.select();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  const propertySources = useMemo(
    () => s.sources.filter((x) => x.app === "property" && !x.paused),
    [s.sources],
  );
  const sourceCats = useMemo(
    () => new Set(propertySources.map((x) => x.category)),
    [propertySources],
  );
  const sourceById = useMemo(
    () => new Map(s.sources.map((x) => [x.id, x] as const)),
    [s.sources],
  );

  // --- the sweep ---------------------------------------------------------------
  const runSweep = useCallback(
    async (p: ZipPlace, strat: string, force = false) => {
      const params = sweepParams(p.zip, p.city, strat, sourceCats);
      const key = `${params.q}|${params.category ?? ""}`;
      const hit = sweepCache.get(key);
      if (hit && !force) {
        setSweep({ status: "ready", key, ...hit });
        return;
      }
      sweepAbort.current?.abort();
      const ctl = new AbortController();
      sweepAbort.current = ctl;
      setSweep({ status: "loading", key });
      setSelected(null);
      try {
        const out = await feed<SweepAnswer>(params, ctl.signal);
        const answer = {
          rows: out.rows ?? [],
          searched: out.searched ?? 0,
          partial: !!out.partial,
        };
        sweepCache.set(key, answer);
        if (!ctl.signal.aborted) setSweep({ status: "ready", key, ...answer });
      } catch (err) {
        if (ctl.signal.aborted) return;
        reportCaught(err, "deal-scout/property-scan/sweep");
        setSweep({
          status: "error",
          key,
          error:
            err instanceof Error
              ? err.message
              : "The search did not answer. Try again in a minute.",
        });
      }
    },
    [sourceCats],
  );
  useEffect(() => () => sweepAbort.current?.abort(), []);

  // A known zip shows its finds at once (from this visit's cache, or a fresh search).
  useEffect(() => {
    if (place && s.placeState === "ready") void runSweep(place, strategy);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [place?.zip, s.placeState]);

  const find = async () => {
    const z = cleanZip(input);
    if (!z) {
      setInputErr("A zip is five numbers — like 44105.");
      zipRef.current?.focus();
      return;
    }
    setInputErr(null);
    const p = place && place.zip === z ? place : await s.setZip(z);
    if (!p) return; // placeError is shown under the field
    void runSweep(p, strategy, place?.zip === z);
  };

  const pickStrategy = (id: string) => {
    setStrategy(id);
    if (place) void runSweep(place, id);
  };

  // --- county open-data layers ------------------------------------------------------
  const loadLayers = useCallback(async (p: ZipPlace) => {
    if (!p.county || !p.state) {
      setLayers({ status: "idle" });
      return;
    }
    const key = `${p.county}|${p.state}`;
    const hit = layerCache.get(key);
    if (hit) {
      setLayers({ status: "ready", layers: hit });
      return;
    }
    setLayers({ status: "loading" });
    try {
      const out = await feed<{ layers: DataLayer[] }>({
        kind: "county",
        county: p.county,
        state: p.state,
      });
      layerCache.set(key, out.layers ?? []);
      setLayers({ status: "ready", layers: out.layers ?? [] });
    } catch (err) {
      reportCaught(err, "deal-scout/property-scan/county");
      setLayers({
        status: "error",
        error:
          err instanceof Error
            ? err.message
            : "The county open-data search did not answer.",
      });
    }
  }, []);
  useEffect(() => {
    if (place) void loadLayers(place);
  }, [place, loadLayers]);

  // --- read a found row into a dossier ------------------------------------------------
  const categoryOf = (row: SweepRow): string => {
    const src = row.sourceId ? sourceById.get(row.sourceId) : undefined;
    if (src && PROPERTY_IDS.has(src.category)) return src.category;
    return strategy !== "all" ? strategy : "motivated-seller";
  };
  // The row's own words name the strategy first; the source's filing is the fallback.
  const sourceCategoryOf = (row: SweepRow): string | null => {
    const src = row.sourceId ? sourceById.get(row.sourceId) : undefined;
    const cat = rowCategory(row, src?.category ?? null);
    return cat && PROPERTY_IDS.has(cat) ? cat : null;
  };
  const badgeOf = (row: SweepRow): string => {
    const src = row.sourceId ? sourceById.get(row.sourceId) : undefined;
    const cat = rowCategory(row, src?.category ?? null);
    return categoryById(cat ?? "")?.badge ?? (cat ? cat.replace(/-/g, " ").toUpperCase() : "WEB");
  };

  const read = async (row: SweepRow) => {
    setSelected(row.url);
    setReading({ url: row.url, status: "reading" });
    try {
      const { listing, note } = await post<{ listing: Listing; note?: string }>(
        "analyze",
        { url: row.url },
      );
      const draft: Draft = {
        // A row found by the property scan is a property, whatever the reader
        // guessed from the page: it opens the deal sheet, never the flip sheet.
        kind: "property",
        title: cleanAddress(listing.address) ?? listing.title ?? row.title,
        // The source's own kind of sale beats the reader's guess (its fallback is "motivated seller").
        category:
          sourceCategoryOf(row) ??
          (PROPERTY_IDS.has(listing.category)
            ? listing.category
            : categoryOf(row)),
        url: row.url,
        address: cleanAddress(listing.address),
        zip: listing.zip ?? zip ?? null,
        price: listing.price ?? row.price ?? 0,
        value: listing.value,
        valueSource: listing.valueSource,
        rent: listing.rent,
        beds: listing.beds,
        baths: listing.baths,
        sqft: listing.sqft,
        sourceName: row.sourceName,
        image: null,
        lat: null,
        lng: null,
        origin:
          listing.reader === "ai"
            ? "Read by AI from the listing — check each number"
            : "Read by pattern from the listing — fill the blanks",
        flags: listing.flags,
        note: note ?? "",
        extra: row.dates[0] ? { "Date on the page": row.dates[0] } : undefined,
      };
      setReading(null);
      if (note) s.say(note, { tone: "warn" });
      s.openDraft(draft);
    } catch (err) {
      reportCaught(err, "deal-scout/property-scan/read");
      setReading({
        url: row.url,
        status: "error",
        error:
          err instanceof Error
            ? err.message
            : "That page could not be read from here.",
      });
    }
  };

  const saveRow = (row: SweepRow) => {
    s.saveDeal({
      kind: "property",
      title: row.title,
      category: categoryOf(row),
      url: row.url,
      address: null,
      zip: zip ?? null,
      price: row.price ?? 0,
      value: null,
      valueSource: null,
      rent: null,
      beds: null,
      baths: null,
      sqft: null,
      sourceName: row.sourceName,
      image: null,
      lat: null,
      lng: null,
      note: row.snippet,
    });
  };

  // --- saved deals on the scan table ------------------------------------------------
  const inZip = useMemo(() => {
    if (!place) return [];
    return s.board.deals.filter((d) => {
      if (d.kind !== "property" || d.stage === "passed") return false;
      if (strategy !== "all" && d.category !== strategy) return false;
      if (d.zip === place.zip) return true;
      return (
        typeof d.lat === "number" &&
        typeof d.lng === "number" &&
        milesBetween(place, { lat: d.lat, lng: d.lng }) <= 15
      );
    });
  }, [s.board.deals, place, strategy]);

  const targets: ScanTarget[] = useMemo(
    () =>
      inZip
        .filter(
          (d): d is typeof d & { lat: number; lng: number } =>
            typeof d.lat === "number" && typeof d.lng === "number",
        )
        .map((d) => ({
          deal: d,
          pct: d.value ? belowMarketPct(d.price, d.value) : 0,
          inReach: d.price <= s.cash,
        }))
        .sort((a, b) => b.pct - a.pct),
    [inZip, s.cash],
  );
  const waiting = inZip.length - targets.length;
  const inReach = inZip.filter((d) => d.price <= s.cash).length;
  const best = inZip.reduce(
    (m, d) => Math.max(m, d.value ? belowMarketPct(d.price, d.value) : 0),
    0,
  );
  const foundCount = sweep.status === "ready" ? sweep.rows.length : 0;

  // --- watch this zip -----------------------------------------------------------
  const watchCategory = strategy === "all" ? "" : strategy;
  const watching = zip
    ? s.board.searches.find(
        (x) =>
          x.app === "property" && x.zip === zip && x.category === watchCategory,
      )
    : undefined;
  const toggleWatch = () => {
    if (!zip) {
      s.say("Type a zip first, then watch it.", { tone: "warn" });
      zipRef.current?.focus();
      return;
    }
    if (watching) {
      const undo = s.change((b) => ({
        ...b,
        searches: b.searches.filter((x) => x.id !== watching.id),
      }));
      s.say(`Stopped watching ${zip}.`, {
        action: { label: "Undo", run: undo },
      });
      return;
    }
    const params = sweepParams(zip, place?.city, strategy, sourceCats);
    const cat = categoryById(strategy);
    s.change(
      (b) =>
        saveSearch(b, {
          app: "property",
          label: `${cat ? cat.label : "Property deals"} in ${zip}${place?.city ? ` (${place.city})` : ""}`,
          zip,
          q: params.q,
          category: params.category ?? watchCategory,
        }).board,
    );
    s.say(`Watching ${zip} — new deals land in your watch list.`, {
      action: { label: "Open it", run: () => s.go("watchlist") },
    });
  };

  // Zips worth offering in the command list: the ones already used.
  const recentZips = useMemo(() => {
    const zs = [
      s.board.lastZip,
      ...s.board.searches.map((x) => x.zip),
      ...s.board.deals.map((d) => d.zip),
    ].filter((z): z is string => !!z && /^\d{5}$/.test(z));
    return [...new Set(zs)].slice(0, 5);
  }, [s.board]);

  const hitsBySource = useMemo(() => {
    if (sweep.status !== "ready") return [];
    const m = new Map<string, number>();
    for (const r of sweep.rows)
      m.set(r.sourceName, (m.get(r.sourceName) ?? 0) + 1);
    return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8);
  }, [sweep]);

  const toSources = () => {
    sourcesRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    sourcesRef.current?.focus({ preventScroll: true });
  };

  const typed = cleanZip(input);
  const placeLabel = place
    ? `${place.city}${place.county ? ` · ${place.county} County` : ""}, ${place.state}`
    : null;

  return (
    <div className="psc-cq">
      <div className="psc">
        {/* LEFT: command, cash dial, strategy */}
        <section className="psc-left" aria-label="Scan controls">
          <div className="psc-cmd glass brk">
            <label className="mono" htmlFor="psc-zip">
              Zip to scan
            </label>
            <div className="field" data-component="command">
              <svg
                width="16"
                height="16"
                viewBox="0 0 16 16"
                aria-hidden="true"
              >
                <circle
                  cx="7"
                  cy="7"
                  r="5.2"
                  fill="none"
                  stroke="var(--ink-2)"
                  strokeWidth="1.2"
                />
                <path d="M11 11l4 4" stroke="var(--ink-2)" strokeWidth="1.2" />
              </svg>
              <input
                ref={zipRef}
                id="psc-zip"
                value={input}
                inputMode="numeric"
                maxLength={10}
                autoComplete="postal-code"
                placeholder="44105"
                aria-describedby="psc-zip-msg"
                aria-invalid={!!inputErr || s.placeState === "error"}
                onChange={(e) => {
                  setInput(e.target.value.replace(/[^\d-]/g, "").slice(0, 10));
                  setInputErr(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    void find();
                  }
                }}
              />
              <kbd>CTRL K</kbd>
              {recentZips.length > 0 && (
                <div
                  className="cmd-list"
                  role="listbox"
                  aria-label="Zips you used"
                >
                  {recentZips.map((z) => (
                    <div
                      key={z}
                      role="option"
                      aria-selected={z === input}
                      onMouseDown={(e) => {
                        e.preventDefault();
                        setInput(z);
                        zipRef.current?.blur();
                      }}
                    >
                      <span>{z}</span>
                      <span>
                        {z === place?.zip ? placeLabel : "used before"}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
            <button
              type="button"
              className="go psc-go"
              onClick={() => void find()}
              disabled={
                s.placeState === "loading" || sweep.status === "loading"
              }
              aria-busy={
                s.placeState === "loading" || sweep.status === "loading"
              }
            >
              <span>
                {s.placeState === "loading"
                  ? "Finding the zip…"
                  : sweep.status === "loading"
                    ? `Searching ${typed ?? input}…`
                    : `Find deals in ${typed ?? (input || "…")}`}
              </span>
              <svg
                width="16"
                height="10"
                viewBox="0 0 16 10"
                aria-hidden="true"
              >
                <path
                  d="M0 5h14M10 1l4 4-4 4"
                  fill="none"
                  stroke="#fff"
                  strokeWidth="1.2"
                />
              </svg>
            </button>
            <p
              id="psc-zip-msg"
              className={
                inputErr || s.placeState === "error"
                  ? "psc-fielderr"
                  : "psc-muted"
              }
              role={inputErr || s.placeState === "error" ? "alert" : undefined}
            >
              {inputErr ??
                (s.placeState === "error"
                  ? s.placeError
                  : (placeLabel ??
                    "Every free source is searched for this zip."))}
            </p>
          </div>

          <PropertyScanDial
            cash={s.cash}
            onCash={s.setCash}
            reachText={
              inZip.length ? (
                <>
                  <b>
                    {inReach} of {inZip.length}
                  </b>{" "}
                  saved target{inZip.length === 1 ? "" : "s"} in reach with{" "}
                  {usd(s.cash)}.
                </>
              ) : (
                <>
                  Save a deal and the dial shows whether your cash reaches it.
                </>
              )
            }
          />

          <div className="psc-filt glass brk">
            <span className="mono">Strategy</span>
            <PropertyScanStrategy
              value={strategy}
              cash={s.cash}
              onChange={pickStrategy}
            />
            <span className="mono">View</span>
            <div
              className="psc-tg"
              role="group"
              aria-label="View"
              data-component="toggle-group"
            >
              <button
                type="button"
                aria-pressed={view === "map"}
                onClick={() => setView("map")}
              >
                MAP
              </button>
              <button
                type="button"
                aria-pressed={view === "ledger"}
                onClick={() => setView("ledger")}
              >
                LEDGER
              </button>
            </div>
            <div className="psc-sum">
              <div>
                <span className="mono">Found</span>
                <b className="num">{foundCount}</b>
              </div>
              <div>
                <span className="mono">In reach</span>
                <b className="num amb">{inReach}</b>
              </div>
              <div>
                <span className="mono">Best below</span>
                <b className="num">{best ? `${best}%` : "—"}</b>
              </div>
            </div>
          </div>
        </section>

        {/* CENTRE: the scan table */}
        <section
          className="psc-table glass brk"
          aria-label={`Scan table for zip ${zip ?? ""}`}
        >
          <div className="phead">
            <h2>
              <i>02</i>Scan · {zip ?? "—"}
            </h2>
            <div className="psc-readouts">
              <span className="mono">
                {targets.length} target{targets.length === 1 ? "" : "s"}
              </span>
              <button
                type="button"
                className="psc-link"
                onClick={() => s.go("analyzer")}
              >
                Analyze a listing
              </button>
            </div>
          </div>
          {!place ? (
            <div className="psc-stage psc-blank">
              <div className="psc-empty glass">
                <span className="mono">
                  {s.placeState === "loading"
                    ? "Finding your zip…"
                    : "No zip yet"}
                </span>
                <p>
                  {s.placeState === "error"
                    ? s.placeError
                    : "Type a zip on the left and press Find deals — the scan table opens on it."}
                </p>
                <button
                  type="button"
                  className="btn primary"
                  onClick={() => zipRef.current?.focus()}
                >
                  Type a zip
                </button>
              </div>
            </div>
          ) : view === "map" ? (
            <PropertyScanMap
              place={place}
              targets={targets}
              waiting={waiting}
              onOpen={(id) => s.go("dossier", id)}
              onAnalyze={() => s.go("analyzer")}
            />
          ) : (
            <div className="psc-ledger">
              {inZip.length === 0 ? (
                <div className="psc-note">
                  <p>
                    No saved deals in {place.zip} yet. Read a listing or save a
                    found row — it shows here and locks onto the scan table.
                  </p>
                  <button
                    type="button"
                    className="btn primary"
                    onClick={() => s.go("analyzer")}
                  >
                    Read a listing
                  </button>
                </div>
              ) : (
                <table>
                  <thead>
                    <tr>
                      <th>Strategy</th>
                      <th>Address</th>
                      <th className="r">Price</th>
                      <th className="r">Est. value</th>
                      <th className="r">Below</th>
                      <th>Home</th>
                      <th className="r">Rent</th>
                      <th>Stage</th>
                    </tr>
                  </thead>
                  <tbody>
                    {inZip.map((d) => {
                      const pct = d.value
                        ? belowMarketPct(d.price, d.value)
                        : 0;
                      const home = [
                        d.beds ? `${d.beds} bd` : null,
                        d.baths ? `${d.baths} ba` : null,
                        d.sqft
                          ? `${d.sqft.toLocaleString("en-US")} sqft`
                          : null,
                      ]
                        .filter(Boolean)
                        .join(" · ");
                      return (
                        <tr
                          key={d.id}
                          className={d.price <= s.cash ? undefined : "far"}
                          tabIndex={0}
                          onClick={() => s.go("dossier", d.id)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") s.go("dossier", d.id);
                          }}
                          aria-label={`Open ${d.address ?? d.title}`}
                        >
                          <td>
                            <span className="psc-badge">
                              {categoryById(d.category)?.badge ?? d.category}
                            </span>
                          </td>
                          <td className="t">{d.address ?? d.title}</td>
                          <td className="r num">
                            {d.price ? usd(d.price) : "—"}
                          </td>
                          <td className="r num">
                            {d.value ? usd(d.value) : "—"}
                          </td>
                          <td className="r">
                            <span className="pct num">
                              {pct ? `${pct}%` : "—"}
                            </span>
                          </td>
                          <td>{home || "—"}</td>
                          <td className="r num">
                            {d.rent ? `${usd(d.rent)}/mo` : "—"}
                          </td>
                          <td>{d.stage}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>
          )}
        </section>

        {/* RIGHT: listing pages found */}
        <PropertyScanFound
          zip={zip}
          sweep={sweep}
          badgeOf={badgeOf}
          selected={selected}
          onSelect={setSelected}
          reading={reading}
          onRead={(r) => void read(r)}
          onSave={saveRow}
          onRetry={() =>
            place
              ? void runSweep(place, strategy, true)
              : zipRef.current?.focus()
          }
          onSources={toSources}
        />

        {/* STRIP: what the sweep searched */}
        <section className="psc-strip glass brk" aria-label="Sources searched">
          <div className="lab">
            <span className="mono">Sources searched</span>
            <b className="num">
              {sweep.status === "ready"
                ? sweep.searched
                : sweep.status === "loading"
                  ? "…"
                  : 0}
            </b>
            <p>
              of {propertySources.length} live property sources
              {sweep.status === "ready" && sweep.partial
                ? " · some did not answer"
                : ""}
            </p>
          </div>
          <ul className="psc-log" aria-live="polite">
            {sweep.status === "loading" && (
              <li className="run">
                <i />
                <span className="nm">Searching the free sources for {zip}</span>
                <span className="st">searching</span>
              </li>
            )}
            {hitsBySource.map(([name, n]) => (
              <li key={name} className="done hit">
                <i />
                <span className="nm">{name}</span>
                <span className="st">{n} found</span>
              </li>
            ))}
            {sweep.status === "ready" && hitsBySource.length === 0 && (
              <li className="done">
                <i />
                <span className="nm">
                  No listing pages in the search index for {zip}
                </span>
                <span className="st">open them below</span>
              </li>
            )}
            {sweep.status === "idle" && (
              <li>
                <i />
                <span className="nm">
                  Press Find deals to search every free source
                </span>
                <span className="st">ready</span>
              </li>
            )}
            {sweep.status === "error" && (
              <li>
                <i />
                <span className="nm">The search did not answer</span>
                <span className="st">try again</span>
              </li>
            )}
          </ul>
          <div className="end">
            <div className="psc-switch">
              <span id="psc-watch-l">
                Watch {zip ?? "this zip"}
                {strategy !== "all"
                  ? ` for ${categoryById(strategy)?.label.toLowerCase()}`
                  : ""}{" "}
                and tell me when a new deal lands
              </span>
              <button
                type="button"
                className="psc-sw"
                role="switch"
                aria-checked={!!watching}
                aria-labelledby="psc-watch-l"
                data-component="switch"
                onClick={toggleWatch}
              />
            </div>
            <button type="button" className="psc-link" onClick={toSources}>
              Every source for {zip ?? "the zip"} ↓
            </button>
          </div>
        </section>

        <PropertyScanSources
          ref={sourcesRef}
          place={place}
          sources={s.sources}
          strategy={strategy}
          layers={layers}
          onRetryLayers={() => {
            if (place) {
              layerCache.delete(`${place.county}|${place.state}`);
              void loadLayers(place);
            }
          }}
          onRetryPlace={() => place && void s.setZip(place.zip)}
          onManage={() => s.go("sources")}
        />
      </div>
    </div>
  );
}
