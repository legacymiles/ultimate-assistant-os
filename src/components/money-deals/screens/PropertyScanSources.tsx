"use client";

// Every source for <zip>: each free county, tax, land-bank, foreclosure and
// government site, grouped by kind, with its search link already filled with
// the zip, county and state where the site takes one. Most county sites cannot
// be read by a server, so this is how the owner opens all of them in one place.
// Below it, the county's public open-data map layers when there are any.

import { forwardRef, useEffect, useMemo, useState } from "react";
import type { DataLayer, ZipPlace } from "@/lib/money-deals/feeds";
import { groupSources } from "@/lib/money-deals/scan";
import type { Source } from "@/lib/money-deals/sources";

export type LayersState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "ready"; layers: DataLayer[] }
  | { status: "error"; error: string };

export const PropertyScanSources = forwardRef<
  HTMLElement,
  {
    place: ZipPlace | null;
    sources: Source[];
    strategy: string;
    layers: LayersState;
    onRetryLayers: () => void;
    onRetryPlace: () => void;
    onManage: () => void;
  }
>(function PropertyScanSources(
  { place, sources, strategy, layers, onRetryLayers, onRetryPlace, onManage },
  ref,
) {
  const groups = useMemo(
    () =>
      groupSources(
        sources,
        place
          ? {
              zip: place.zip,
              city: place.city,
              state: place.state,
              stateName: place.stateName,
              county: place.county,
            }
          : {},
      ),
    [sources, place],
  );
  const [tab, setTab] = useState<string>("all");
  // Under "All", each kind shows its first few links until opened.
  const [openGroups, setOpenGroups] = useState<Set<string>>(() => new Set());
  const FEW = 5;
  // The strategy picked on the left opens its own group here.
  useEffect(() => {
    setTab(groups.some((g) => g.id === strategy) ? strategy : "all");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [strategy]);

  const total = groups.reduce((n, g) => n + g.links.length, 0);
  const filled = groups.reduce(
    (n, g) => n + g.links.filter((l) => l.searched).length,
    0,
  );
  const shown = tab === "all" ? groups : groups.filter((g) => g.id === tab);
  const zip = place?.zip ?? "your zip";

  return (
    <section
      className="psc-sources glass brk"
      aria-label={`Every source for ${zip}`}
      ref={ref}
      tabIndex={-1}
    >
      <div className="phead">
        <h2>
          <i>05</i>Every source for {zip}
        </h2>
        <span className="mono">
          {total} free · {filled} open on {place ? zip : "the zip"}
        </span>
      </div>
      {!place?.county && place && (
        <p className="psc-note psc-inline">
          The county for {place.zip} is not known yet, so county sites open on
          their front page.{" "}
          <button type="button" className="psc-link" onClick={onRetryPlace}>
            Look the county up again
          </button>
        </p>
      )}
      <div
        className="psc-srctabs"
        role="tablist"
        aria-label="Kind of source"
        data-component="tabs"
      >
        <button
          type="button"
          role="tab"
          aria-selected={tab === "all"}
          onClick={() => setTab("all")}
        >
          All · {total}
        </button>
        {groups.map((g) => (
          <button
            key={g.id}
            type="button"
            role="tab"
            aria-selected={tab === g.id}
            onClick={() => setTab(g.id)}
          >
            {g.label} · {g.links.length}
          </button>
        ))}
      </div>
      {total === 0 ? (
        <div className="psc-note">
          <p>Every property source is paused. Turn some back on in Sources.</p>
          <button type="button" className="btn primary" onClick={onManage}>
            Open Sources
          </button>
        </div>
      ) : (
        <div className="psc-groups" role="tabpanel">
          {shown.map((g) => (
            <div key={g.id} className="psc-group">
              <span className="mono">{g.label}</span>
              <ul>
                {(tab === "all" && !openGroups.has(g.id)
                  ? g.links.slice(0, FEW)
                  : g.links
                ).map((l) => (
                  <li key={l.source.id}>
                    <a href={l.href} target="_blank" rel="noopener noreferrer">
                      <span className="nm">{l.source.name}</span>
                      <span className={l.searched ? "tg on" : "tg"}>
                        {l.searched
                          ? `Opens on ${place?.zip ?? "zip"}`
                          : "Front page"}
                      </span>
                      <span className="why">
                        {l.source.reach ? `${l.source.reach} · ` : ""}
                        {l.source.why}
                        {l.source.needsAccount ? " · free account to bid" : ""}
                      </span>
                    </a>
                  </li>
                ))}
              </ul>
              {tab === "all" && g.links.length > FEW && (
                <button
                  type="button"
                  className="psc-link psc-more"
                  aria-expanded={openGroups.has(g.id)}
                  onClick={() =>
                    setOpenGroups((o) => {
                      const n = new Set(o);
                      if (n.has(g.id)) n.delete(g.id);
                      else n.add(g.id);
                      return n;
                    })
                  }
                >
                  {openGroups.has(g.id)
                    ? "Show fewer"
                    : `Show all ${g.links.length}`}
                </button>
              )}
            </div>
          ))}
        </div>
      )}
      <div className="psc-srcfoot">
        <button type="button" className="psc-link" onClick={onManage}>
          Add, rate or pause sources →
        </button>
      </div>

      <div className="psc-layers" aria-label="County open data">
        <span className="mono">
          County open data{place?.county ? ` · ${place.county} County` : ""}
        </span>
        {!place?.county ? (
          <p className="psc-muted">Needs the county — search a zip first.</p>
        ) : layers.status === "loading" ? (
          <p className="psc-muted live">Looking for public map layers…</p>
        ) : layers.status === "error" ? (
          <p className="psc-muted" role="alert">
            {layers.error}{" "}
            <button type="button" className="psc-link" onClick={onRetryLayers}>
              Try again
            </button>
          </p>
        ) : layers.status === "ready" && layers.layers.length === 0 ? (
          <p className="psc-muted">
            No public parcel or tax-delinquent layers found for {place.county}{" "}
            County — the treasurer and sheriff pages are in the list above.
          </p>
        ) : layers.status === "ready" ? (
          <ul>
            {layers.layers.slice(0, 8).map((l) => (
              <li key={l.id}>
                <a href={l.page} target="_blank" rel="noopener noreferrer">
                  <span className="nm">{l.title}</span>
                  <span className="why">
                    {l.type}
                    {l.owner ? ` · ${l.owner}` : ""}
                    {l.modified ? ` · updated ${l.modified}` : ""}
                  </span>
                </a>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </section>
  );
});
