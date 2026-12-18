"use client";

// ---------------------------------------------------------------------------
// The interactive map. The brief calls it "one of the most important
// features", so it is the app's home screen, not a tab people find later.
//
// Three decisions worth stating:
//
//  1  NOT HUNDREDS OF MARKERS. The server caps the set at 240 nearest-first and
//     says so; this view groups what is left by category so a dense town reads
//     as "41 restaurants" rather than a wall of identical pins. Zooming in
//     splits the groups apart.
//  2  THE MODES ARE THE FILTER. Thirteen of them, each one press, each one a
//     real category set from src/lib/discovery/categories.ts — not a dropdown
//     of adjectives.
//  3  LOCATION IS ASKED FOR, NEVER TAKEN. The map opens on a sensible centre
//     and shows the ask; typing a town is a first-class answer, not a fallback.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type * as Leaflet from "leaflet";
import "leaflet/dist/leaflet.css";

import { get, type MapMarker, type MapResponse } from "@/lib/discovery/client";
import { MAP_MODES, categoryHue, categoryLabel } from "@/lib/discovery/categories";
import type { Discovery } from "@/lib/discovery/useDiscovery";
import type { CategoryId } from "@/lib/discovery/types";
import { Empty, Icon, ListingCard, Note } from "./parts";
import { BorderBeam } from "@/components/magicui/border-beam";

// OpenStreetMap's own raster tiles, which need no key and no account. CARTO's
// dark basemap was the obvious choice and is what Find My Life still uses, but
// it now stamps "API KEY REQUIRED" across every tile for anonymous callers —
// visible in the first screenshot of this map. The dark look is a CSS filter on
// the tile pane instead (discovery.css), which leaves the markers untouched
// because Leaflet draws them in a different pane.
const TILES = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const ATTR = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

/** The glyph inside a pin, by what the pin is. Strings, for Leaflet's divIcon. */
const PIN_GLYPH: Record<string, string> = {
  place: '<path d="M12 4.5 19 8v8l-7 3.5L5 16V8z"/>',
  event: '<rect x="5" y="6" width="14" height="13" rx="1.6"/><path d="M5 10h14M9 3.5v4M15 3.5v4"/>',
  deal: '<path d="m12 4 2.2 4.6L19 9.3l-3.5 3.4.9 4.8L12 15.2 7.6 17.5l.9-4.8L5 9.3l4.8-.7z"/>',
  station: '<path d="M7 20V6a1.5 1.5 0 0 1 1.5-1.5h3A1.5 1.5 0 0 1 13 6v14M6 20h8M8 11h4"/>',
};

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

function pinHtml(hue: number, kind: string, dim: boolean, count = 1): string {
  if (count > 1) {
    return `<div class="dsc-pin" style="--pin-hue:${hue};border-radius:50%;transform:none;width:38px;height:38px"><span style="transform:none;font:700 13px/1 ui-sans-serif,system-ui;color:hsl(${hue} 90% 84%)">${count}</span></div>`;
  }
  return `<div class="dsc-pin" style="--pin-hue:${hue}" data-dim="${dim}"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="hsl(${hue} 90% 82%)" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${PIN_GLYPH[kind] ?? PIN_GLYPH.place}</svg></div>`;
}

/**
 * Group markers that sit on top of each other at this zoom.
 *
 * A grid in screen space, not in degrees: at zoom 11 a cell is a few streets,
 * at zoom 16 it is one block, so the groups come apart as you go in — which is
 * what "clustered, and splits as you zoom" means in practice.
 */
function cluster(markers: MapMarker[], zoom: number): { lat: number; lng: number; items: MapMarker[] }[] {
  if (zoom >= 15) return markers.map((m) => ({ lat: m.lat, lng: m.lng, items: [m] }));
  const cell = 0.9 / Math.pow(2, zoom - 8);
  const bins = new Map<string, MapMarker[]>();
  for (const m of markers) {
    // Grouping by category as well as by cell keeps a group honest: "7 things"
    // says nothing, "7 restaurants" is a thing you can decide about.
    const key = `${Math.round(m.lat / cell)}:${Math.round(m.lng / cell)}:${m.category}`;
    (bins.get(key) ?? bins.set(key, []).get(key)!).push(m);
  }
  return [...bins.values()].map((items) => ({
    lat: items.reduce((n, m) => n + m.lat, 0) / items.length,
    lng: items.reduce((n, m) => n + m.lng, 0) / items.length,
    items,
  }));
}

export function MapView({ d, onAskAgent }: { d: Discovery; onAskAgent: (question: string) => void }) {
  const [mode, setMode] = useState("everything");
  const [view, setView] = useState<"map" | "list">("map");
  const [data, setData] = useState<MapResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [problem, setProblem] = useState("");
  const [zoom, setZoom] = useState(11);
  const [picked, setPicked] = useState<MapMarker[] | null>(null);
  const [search, setSearch] = useState("");
  const [sweeping, setSweeping] = useState(false);
  // Flipped when Leaflet has actually built the map. The draw effect depends on
  // it: without that, markers fetched BEFORE the dynamic import resolved never
  // got drawn, because nothing in the draw effect's deps changed afterwards.
  // The first screenshot of the dark map had no pins at all for exactly this.
  const [ready, setReady] = useState(false);

  const box = useRef<HTMLDivElement>(null);
  const map = useRef<Leaflet.Map | null>(null);
  const lib = useRef<typeof Leaflet | null>(null);
  const pins = useRef<Leaflet.LayerGroup | null>(null);
  const centred = useRef(false);

  const centre = d.where.coords ?? { lat: 39.9612, lng: -82.9988 };
  const radiusMi = d.feed?.profile?.radiusMi ?? 25;

  const fetchMarkers = useCallback(async () => {
    setLoading(true);
    setProblem("");
    try {
      const params = new URLSearchParams({
        lat: String(centre.lat),
        lng: String(centre.lng),
        radius: String(radiusMi),
        mode,
      });
      if (d.time) params.set("time", d.time);
      setData(await get<MapResponse>(`/api/discovery/map?${params.toString()}`));
    } catch (e) {
      setProblem(e instanceof Error ? e.message : "The map couldn't load what's around you.");
    } finally {
      setLoading(false);
    }
  }, [centre.lat, centre.lng, mode, radiusMi, d.time]);

  useEffect(() => {
    void fetchMarkers();
  }, [fetchMarkers]);

  // Leaflet reads `window` at import time, so it loads in the effect.
  useEffect(() => {
    if (view !== "map") return;
    let dead = false;
    void import("leaflet").then((L) => {
      if (dead || !box.current || map.current) return;
      lib.current = L;
      const m = L.map(box.current, { zoomControl: true, attributionControl: true }).setView([centre.lat, centre.lng], 11);
      L.tileLayer(TILES, { attribution: ATTR, maxZoom: 19 }).addTo(m);
      pins.current = L.layerGroup().addTo(m);
      m.on("zoomend", () => setZoom(m.getZoom()));
      map.current = m;
      setZoom(m.getZoom());
      setReady(true);
    });
    return () => {
      dead = true;
    };
  }, [view, centre.lat, centre.lng]);

  // The map is created once; when it comes back from the list view it needs to
  // re-measure, or Leaflet draws tiles for the old size.
  useEffect(() => {
    if (view === "map" && map.current) {
      const t = window.setTimeout(() => map.current?.invalidateSize(), 60);
      return () => window.clearTimeout(t);
    }
    if (view === "list" && map.current) {
      map.current.remove();
      map.current = null;
      pins.current = null;
      setReady(false);
    }
  }, [view]);

  useEffect(() => {
    const m = map.current;
    if (!m || !d.where.coords) return;
    if (centred.current) m.setView([d.where.coords.lat, d.where.coords.lng], Math.max(m.getZoom(), 11));
    centred.current = true;
  }, [d.where.coords]);

  const groups = useMemo(() => cluster(data?.markers ?? [], zoom), [data, zoom]);

  // Draw. Every redraw clears the layer: Leaflet has no diff, and 240 markers
  // is cheap enough that trying to be clever here would only add bugs.
  useEffect(() => {
    const L = lib.current;
    const layer = pins.current;
    if (!ready || !L || !layer || view !== "map") return;
    layer.clearLayers();

    if (d.where.coords) {
      L.circleMarker([d.where.coords.lat, d.where.coords.lng], {
        radius: 7,
        color: "#3fe0d0",
        weight: 2,
        fillColor: "#3fe0d0",
        fillOpacity: 0.85,
      })
        .bindTooltip(d.where.label || "You", { direction: "top" })
        .addTo(layer);
    }

    for (const g of groups) {
      const first = g.items[0];
      const hue = first.hue || categoryHue(first.category as CategoryId);
      const dim = first.confidence === "unverified" || first.confidence === "stale";
      const icon = L.divIcon({
        html: pinHtml(hue, first.kind, dim, g.items.length),
        className: "",
        iconSize: g.items.length > 1 ? [38, 38] : [30, 30],
        iconAnchor: g.items.length > 1 ? [19, 19] : [15, 28],
      });
      L.marker([g.lat, g.lng], { icon, title: g.items.length > 1 ? `${g.items.length} ${categoryLabel(first.category as CategoryId)}` : first.title })
        .bindTooltip(
          g.items.length > 1
            ? `${g.items.length} ${esc(categoryLabel(first.category as CategoryId))}`
            : `<strong>${esc(first.title)}</strong><br>${esc(first.city)}`,
          { direction: "top" },
        )
        .on("click", () => setPicked(g.items))
        .addTo(layer);
    }
  }, [groups, ready, view, d.where.coords, d.where.label]);

  const doSearch = async () => {
    const ok = await d.setManualLocation(search);
    if (ok) {
      setSearch("");
      centred.current = true;
    }
  };

  const sweep = async () => {
    setSweeping(true);
    setProblem("");
    try {
      const res = await fetch("/api/discovery/map", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "sweep", lat: centre.lat, lng: centre.lng, radius: Math.min(radiusMi, 25) }),
      });
      const body = (await res.json()) as { error?: string; added?: number; message?: string };
      if (!res.ok) throw new Error(body.error || "The import didn't finish.");
      await fetchMarkers();
      setProblem(body.message || `Imported ${body.added ?? 0} places from OpenStreetMap.`);
    } catch (e) {
      setProblem(e instanceof Error ? e.message : "The import didn't finish.");
    } finally {
      setSweeping(false);
    }
  };

  const modeMeta = MAP_MODES.find((m) => m.id === mode);

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      {/* Where and what. Two controls, both full size, both visible without
          opening anything — the Obvious Features Law applied to a map. */}
      <div className="dsc-glass flex flex-col gap-3 p-3 sm:flex-row sm:items-center">
        <div className="flex flex-1 items-center gap-2">
          <span style={{ color: "var(--dsc-dim)" }}>
            <Icon name="search" size={18} />
          </span>
          <input
            className="dsc-input border-0 bg-transparent p-0"
            style={{ minHeight: 40 }}
            placeholder="Jump to a town — “Dayton, Ohio”"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") void doSearch();
            }}
            aria-label="Search for a place to centre the map on"
          />
          {search ? (
            <button className="dsc-chip" onClick={() => void doSearch()} disabled={d.busy === "where"}>
              {d.busy === "where" ? "Looking…" : "Go"}
            </button>
          ) : null}
        </div>

        <div className="flex items-center gap-2">
          {d.where.state !== "granted" ? (
            <button className="dsc-chip" onClick={d.askForLocation} disabled={d.where.state === "asking"}>
              <Icon name="pin" size={15} />
              {d.where.state === "asking" ? "Asking…" : "Use my location"}
            </button>
          ) : (
            <span className="dsc-chip" aria-live="polite">
              <Icon name="pin" size={15} />
              {d.where.label}
            </span>
          )}
          <div className="flex rounded-full border p-1" style={{ borderColor: "var(--dsc-edge)" }}>
            <button
              className="dsc-chip border-0"
              aria-pressed={view === "map"}
              onClick={() => setView("map")}
              style={{ ["--dsc-hue" as string]: "178" }}
            >
              <Icon name="map" size={15} />
              Map
            </button>
            <button
              className="dsc-chip border-0"
              aria-pressed={view === "list"}
              onClick={() => setView("list")}
              style={{ ["--dsc-hue" as string]: "178" }}
            >
              <Icon name="list" size={15} />
              List
            </button>
          </div>
        </div>
      </div>

      {/* The thirteen modes. */}
      <div className="dsc-scroll-x" role="group" aria-label="What to show on the map">
        {MAP_MODES.map((m) => (
          <button
            key={m.id}
            className="dsc-chip"
            aria-pressed={mode === m.id}
            onClick={() => setMode(m.id)}
            style={{ ["--dsc-hue" as string]: String(m.hue) }}
          >
            {m.label}
          </button>
        ))}
      </div>

      {d.where.state === "denied" ? (
        <Note tone="warn">
          Your browser didn&apos;t share a location, which is fine — type a town in the box above and everything on this
          page works the same, including distances.
        </Note>
      ) : null}

      {problem ? <Note tone={problem.startsWith("Imported") ? "info" : "bad"}>{problem}</Note> : null}

      {data?.note ? <Note tone={data.capped ? "warn" : "info"}>{data.note}</Note> : null}

      {view === "map" ? (
        <div className="relative min-h-[420px] flex-1 overflow-hidden rounded-[26px]" data-standout="interactive-map">
          <div ref={box} className="dsc-map absolute inset-0" role="application" aria-label="Map of what's around you" />
          {/* The one surface on the page that keeps changing by itself, so it
              is the one that gets the moving edge. Holds still under reduced
              motion rather than disappearing. */}
          <BorderBeam
            dataComponent="magicui/border-beam"
            size={160}
            duration={14}
            borderWidth={1.5}
            colorFrom="hsl(178 90% 60%)"
            colorTo="hsl(258 90% 68%)"
            className="z-[600]"
          />
          {loading ? (
            <span
              className="absolute left-4 top-4 z-[500] rounded-full px-3 py-1.5 text-[12px] font-bold"
              style={{ background: "rgba(5,12,18,.8)", color: "var(--dsc-accent)" }}
            >
              Loading…
            </span>
          ) : null}
          <button className="dsc-fab" onClick={() => onAskAgent(`What's good ${modeMeta && mode !== "everything" ? `for ${modeMeta.label.toLowerCase()} ` : ""}near ${d.where.label || "me"}?`)}>
            Ask about this area
          </button>
        </div>
      ) : (
        <div className="grid flex-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {(data?.markers ?? []).length === 0 ? (
            <div className="sm:col-span-2 xl:col-span-3">
              <Empty
                title="Nothing mapped here yet"
                body="Places come from OpenStreetMap, which anyone can add to. Import what's already there for this area, or add a place yourself from the Community tab."
                action={
                  <button className="dsc-btn" onClick={() => void sweep()} disabled={sweeping}>
                    {sweeping ? "Importing…" : "Import places around here"}
                  </button>
                }
              />
            </div>
          ) : (
            (data?.markers ?? []).map((m) => (
              <ListingCard
                key={`${m.kind}:${m.id}`}
                item={{
                  kind: m.kind,
                  id: m.id,
                  title: m.title,
                  category: m.category,
                  city: m.city,
                  priceTier: m.priceTier,
                  distanceMi: m.distanceMi,
                  when: m.when,
                  adultOnly: m.adultOnly,
                }}
                onSave={m.kind === "station" ? undefined : () => void d.save(m.kind, m.id)}
                saving={d.busy === `save:${m.id}`}
              />
            ))
          )}
        </div>
      )}

      {/* What a pin actually is, when you press one. */}
      {picked ? (
        <div className="dsc-sheet" role="dialog" aria-modal="true" onClick={() => setPicked(null)}>
          <div className="dsc-glass p-5" onClick={(e) => e.stopPropagation()}>
            <div className="mb-4 flex items-center justify-between gap-3">
              <h2 className="dsc-h2">
                {picked.length === 1 ? picked[0].title : `${picked.length} ${categoryLabel(picked[0].category as CategoryId)}`}
              </h2>
              <button className="dsc-chip" onClick={() => setPicked(null)}>
                <Icon name="close" size={15} />
                Close
              </button>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {picked.map((m) => (
                <ListingCard
                  key={`${m.kind}:${m.id}`}
                  item={{
                    kind: m.kind,
                    id: m.id,
                    title: m.title,
                    category: m.category,
                    city: m.city,
                    priceTier: m.priceTier,
                    distanceMi: m.distanceMi,
                    when: m.when,
                    adultOnly: m.adultOnly,
                  }}
                  onSave={m.kind === "station" ? undefined : () => void d.save(m.kind, m.id)}
                  saving={d.busy === `save:${m.id}`}
                />
              ))}
            </div>
            {picked.length > 1 ? (
              <p className="mt-4 text-[13px]" style={{ color: "var(--dsc-dim)" }}>
                Zoom in and these separate into their own pins.
              </p>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
