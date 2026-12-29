"use client";

// 05 — open every deals source: the owner's live sources list (seed + edits),
// grouped by kind, each link already searched for the words and the zip/city/
// state where the site takes them. The kind picked in 01 opens first.

import { useMemo, useState } from "react";
import { DEAL_CATEGORIES } from "@/lib/money-deals/categories";
import { EXTRA_KINDS, openUrl, type Source } from "@/lib/money-deals/sources";
import { useScout } from "../scout";
import type { Band } from "./DealsScan";

const kindLabel = (id: string) => DEAL_CATEGORIES.find((c) => c.id === id)?.label ?? EXTRA_KINDS[id] ?? id;

export function DealsScanSources({ band, q }: { band: Band; q: string }) {
  const s = useScout();
  const [all, setAll] = useState(false);
  const groups = useMemo(() => {
    const live = s.sources.filter((x) => x.app === "deals" && !x.paused);
    const order = [...DEAL_CATEGORIES.map((c) => c.id as string), ...Object.keys(EXTRA_KINDS)];
    const by = new Map<string, Source[]>();
    for (const src of live) by.set(src.category, [...(by.get(src.category) ?? []), src]);
    const ids = [...by.keys()].sort((a, b) => (order.indexOf(a) + 1 || 99) - (order.indexOf(b) + 1 || 99));
    if (band !== "all" && by.has(band)) {
      ids.splice(ids.indexOf(band), 1);
      ids.unshift(band);
    }
    return ids.map((id) => ({ id, label: kindLabel(id), list: by.get(id)! }));
  }, [s.sources, band]);
  const total = groups.reduce((n, g) => n + g.list.length, 0);
  const terms = { q, zip: s.place?.zip ?? s.zip ?? undefined, city: s.place?.city, state: s.place?.state, stateName: s.place?.stateName, county: s.place?.county };
  const shown = all ? groups : groups.slice(0, band === "all" ? 3 : 1);

  return (
    <section className="dsc-sources glass brk" aria-label="Every deals source">
      <div className="phead">
        <h2>
          <i>05</i>Open every deals source
        </h2>
        <span className="mono">
          {total} sites{s.place ? ` · filled for ${s.place.city}, ${s.place.state}` : " · set a zip to fill them"}
          {q ? ` · “${q}”` : ""}
        </span>
      </div>
      <div className="dsc-groups">
        {shown.map((g) => (
          <div key={g.id} className="dsc-group">
            <h3 className="k">
              {g.label} <span>{g.list.length}</span>
            </h3>
            <ul>
              {g.list.map((src) => {
                const o = openUrl(src, terms);
                return (
                  <li key={src.id}>
                    <a href={o.href} target="_blank" rel="noopener noreferrer" title={src.why}>
                      <span className="nm">{src.name}</span>
                      <span className="hint">
                        {o.searched ? "opens searched" : "opens the front page"}
                        {src.needsAccount ? " · account to bid" : ""}
                      </span>
                    </a>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </div>
      <div className="dsc-sources-foot">
        <button type="button" className="btn" onClick={() => setAll((a) => !a)} aria-expanded={all}>
          {all ? "Show fewer" : `Show all ${groups.length} kinds · ${total} sites`}
        </button>
        <button type="button" className="btn" onClick={() => s.go("sources")}>
          Add or edit sources
        </button>
      </div>
    </section>
  );
}
