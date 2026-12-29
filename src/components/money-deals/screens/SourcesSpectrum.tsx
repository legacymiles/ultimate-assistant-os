"use client";

// The spectrum band: one tick per source, Property then Deals, grouped by kind.
// A tall cyan tick opens already searched for your place; a dot = it has a data
// feed. Pointing names the source; clicking a tick or a range filters to it.

import { memo, useState } from "react";
import { kindLabel, kindRuns, kindShort } from "@/lib/money-deals/sourcelist";
import type { Source, SourceApp } from "@/lib/money-deals/sources";

export const SourcesSpectrum = memo(function SourcesSpectrum({
  sorted,
  matches,
  kind,
  app,
  idleText,
  onKind,
  onTick,
}: {
  sorted: Source[];
  /** Ids that pass the filters now; the rest dim. */
  matches: Set<string>;
  kind: string;
  app: "all" | SourceApp;
  idleText: string;
  onKind: (kind: string, app: SourceApp) => void;
  onTick: (s: Source) => void;
}) {
  const [hot, setHot] = useState<Source | null>(null);
  const [hotRun, setHotRun] = useState<string | null>(null);
  const runs = kindRuns(sorted);
  const byId = new Map(sorted.map((s) => [s.id, s]));
  const property = sorted.filter((s) => s.app === "property").length;

  const find = (target: EventTarget | null): Source | null => {
    const el =
      target instanceof Element
        ? target.closest<HTMLElement>("[data-id]")
        : null;
    return el?.dataset.id ? (byId.get(el.dataset.id) ?? null) : null;
  };

  let prevApp: SourceApp | null = null;
  const ticks: React.ReactNode[] = [];
  sorted.forEach((s, i) => {
    if (prevApp && prevApp !== s.app)
      ticks.push(<span key="gap" className="sr-tk gap" aria-hidden="true" />);
    prevApp = s.app;
    const cls = [
      "sr-tk",
      s.searchUrl && "s",
      s.api && "a",
      s.origin === "owner" && "own",
      s.paused && "paused",
      !matches.has(s.id) && "dim",
      hot?.id === s.id && "hot",
    ]
      .filter(Boolean)
      .join(" ");
    ticks.push(
      <span
        key={s.id}
        className={cls}
        data-id={s.id}
        style={{ animationDelay: `${200 + i * 5}ms` }}
      >
        <i />
      </span>,
    );
  });

  let prevRunApp: SourceApp | null = null;
  const groups: React.ReactNode[] = [];
  runs.forEach((r) => {
    if (prevRunApp && prevRunApp !== r.app)
      groups.push(<span key="ggap" className="sr-ggap" aria-hidden="true" />);
    prevRunApp = r.app;
    const on = kind === r.kind && (app === "all" || app === r.app);
    groups.push(
      <button
        key={`${r.app}-${r.kind}`}
        type="button"
        style={{ flexGrow: r.count }}
        aria-pressed={on}
        title={`${kindLabel(r.kind)} · ${r.count} sources · ${r.byPlace} searched by place`}
        aria-label={`Filter: ${r.app === "property" ? "Property" : "Deals"} · ${kindLabel(r.kind)} (${r.count})`}
        onClick={() => onKind(on ? "all" : r.kind, r.app)}
        onPointerEnter={() =>
          setHotRun(
            `${r.app === "property" ? "Property" : "Deals"} · ${kindLabel(r.kind)} · ${r.count} sources · ${r.byPlace} searched by place`,
          )
        }
        onPointerLeave={() => setHotRun(null)}
        onFocus={() =>
          setHotRun(
            `${r.app === "property" ? "Property" : "Deals"} · ${kindLabel(r.kind)} · ${r.count} sources · ${r.byPlace} searched by place`,
          )
        }
        onBlur={() => setHotRun(null)}
      >
        {on ? kindShort(r.kind) : ""}
      </button>,
    );
  });

  return (
    <div className="sr-spec">
      <div className="sr-hd">
        <span className="mono">Spectrum · one tick per source</span>
        <span className="mono sr-readout" aria-live="polite">
          {hot
            ? `${hot.name} · ${kindLabel(hot.category)}${hot.searchUrl ? " · searched by place" : ""}${hot.paused ? " · paused" : ""}`
            : (hotRun ?? idleText)}
        </span>
      </div>
      <div
        className="sr-ticks"
        data-standout="spectrum"
        role="img"
        aria-label={`${sorted.length} sources as ticks, grouped by kind. Tall cyan ticks open already searched for your place.`}
        onPointerMove={(e) => {
          const s = find(e.target);
          if (s && s.id !== hot?.id) setHot(s);
        }}
        onPointerLeave={() => setHot(null)}
        onClick={(e) => {
          const s = find(e.target);
          if (s) onTick(s);
        }}
      >
        {ticks}
      </div>
      <div className="sr-groups">{groups}</div>
      <div className="sr-halves">
        <span>Property · {property}</span>
        <span className="sr-legend">
          <span>
            <i />
            Searched by zip / place
          </span>
          <span>
            <i className="f" />
            Home page
          </span>
          <span>
            <i className="p" />
            Has a data feed
          </span>
        </span>
        <span>Deals · {sorted.length - property}</span>
      </div>
    </div>
  );
});
