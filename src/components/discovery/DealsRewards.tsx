"use client";

// ---------------------------------------------------------------------------
// Deals & Rewards — four things that are all the same thing: ways to pay less.
//
// Offers · Birthday · Fuel · Wallet, behind one visible switch rather than
// four places to look. Each is its own panel file; this is only the switch and
// the deals list.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useState } from "react";

import { get } from "@/lib/discovery/client";
import { categoryHue } from "@/lib/discovery/categories";
import type { Deal } from "@/lib/discovery/types";
import type { LocationScopeId } from "@/lib/discovery/scope";
import type { Discovery } from "@/lib/discovery/useDiscovery";
import { Badge, Empty, Icon, Note, Reveal, scopeWords } from "./parts";
import { BirthdayPanel } from "./BirthdayPanel";
import { FuelPlanner } from "./FuelPlanner";
import { WalletPanel } from "./WalletPanel";
import { NumberTicker } from "@/components/magicui/number-ticker";

type Panel = "deals" | "birthday" | "fuel" | "wallet";

const PANELS: { id: Panel; label: string; icon: string; blurb: string }[] = [
  { id: "deals", label: "Offers", icon: "deals", blurb: "Local deals, checked within the week" },
  { id: "birthday", label: "Birthday", icon: "cake", blurb: "Free on your birthday, source-backed" },
  { id: "fuel", label: "Fuel", icon: "gas", blurb: "Cheapest stop on your actual route" },
  { id: "wallet", label: "Wallet", icon: "wallet", blurb: "Your loyalty cards, encrypted" },
];

interface DealRow {
  deal: Deal;
  distanceMi?: number;
  badge: { text: string; hue: number };
  origin: string;
  expiry: string;
}

interface DealsResponse {
  deals: DealRow[];
  categories: readonly string[];
  scopes: { id: LocationScopeId; label: string }[];
  summary: string;
  note: string;
}

function DealsList({ d }: { d: Discovery }) {
  const [data, setData] = useState<DealsResponse | null>(null);
  const [category, setCategory] = useState("");
  const [freeOnly, setFreeOnly] = useState(false);
  const [loading, setLoading] = useState(true);
  const [problem, setProblem] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setProblem("");
    try {
      const params = new URLSearchParams({ scope: d.scope });
      if (d.where.coords) {
        params.set("lat", String(d.where.coords.lat));
        params.set("lng", String(d.where.coords.lng));
      }
      if (category) params.set("category", category);
      if (freeOnly) params.set("free", "1");
      setData(await get<DealsResponse>(`/api/discovery/deals?${params.toString()}`));
    } catch (e) {
      setProblem(e instanceof Error ? e.message : "Couldn't load the offers.");
    } finally {
      setLoading(false);
    }
  }, [category, d.scope, d.where.coords, freeOnly]);

  useEffect(() => {
    void load();
  }, [load]);

  const rows = data?.deals ?? [];

  return (
    <div className="flex flex-col gap-4">
      <Reveal>
        <section className="dsc-glass p-5 sm:p-7" data-standout="deals-header">
          <p className="text-[12px] font-bold uppercase tracking-[0.14em]" style={{ color: "var(--dsc-accent)" }}>
            Local offers
          </p>
          <h2 className="dsc-h1 mt-2">Deals worth the drive</h2>
          <p className="dsc-lede mt-3">
            {data ? (
              <>
                <NumberTicker value={rows.length} className="dsc-h1 align-baseline" data-component="magicui/number-ticker" />{" "}
                {rows.length === 1 ? "offer" : "offers"} still live {scopeWords(data.summary)}
              </>
            ) : (
              "Looking…"
            )}
          </p>
        </section>
      </Reveal>

      <div className="dsc-scroll-x" role="group" aria-label="Kind of offer">
        <button className="dsc-chip" aria-pressed={!category} onClick={() => setCategory("")}>
          Everything
        </button>
        {(data?.categories ?? []).map((c) => (
          <button key={c} className="dsc-chip" aria-pressed={category === c} onClick={() => setCategory(c)}>
            {c[0].toUpperCase() + c.slice(1)}
          </button>
        ))}
        <button className="dsc-chip" aria-pressed={freeOnly} onClick={() => setFreeOnly((v) => !v)}>
          Free only
        </button>
      </div>

      {problem ? <Note tone="bad">{problem}</Note> : null}
      {data?.note ? <Note>{data.note}</Note> : null}

      {loading && rows.length === 0 ? (
        <div className="dsc-glass dsc-empty">Looking for offers…</div>
      ) : rows.length === 0 && !data?.note ? (
        <Empty title="No offers in that filter" body="Try everything, or widen how far you'll go from Discover." />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {rows.map((row, i) => (
            <Reveal key={row.deal.id} delay={Math.min(i * 35, 200)}>
              <article
                className="dsc-card flex h-full flex-col p-5"
                style={{ ["--dsc-hue" as string]: String(categoryHue("deal")) }}
              >
                <div className="mb-2 flex items-start justify-between gap-2">
                  <span className="text-[12px] font-bold uppercase tracking-[0.1em]" style={{ color: "var(--dsc-dim)" }}>
                    {row.deal.merchant}
                  </span>
                  <Badge text={row.badge.text} hue={row.badge.hue} title={`From ${row.origin}`} />
                </div>
                <h3 className="text-[18px] font-bold leading-tight tracking-[-0.02em]">{row.deal.title}</h3>
                {row.deal.discountNote ? (
                  <p className="mt-2 text-[15px] font-bold" style={{ color: "var(--dsc-accent)" }}>
                    {row.deal.discountNote}
                  </p>
                ) : null}
                <p className="mt-2 text-[13.5px] leading-relaxed" style={{ color: "var(--dsc-dim)" }}>
                  {row.deal.description}
                </p>
                <p className="mt-3 text-[12.5px]" style={{ color: "var(--dsc-dim)" }}>
                  {row.deal.city || "—"}
                  {typeof row.distanceMi === "number"
                    ? ` · ${row.distanceMi < 10 ? row.distanceMi.toFixed(1) : Math.round(row.distanceMi)} mi`
                    : ""}
                  {` · ${row.expiry}`}
                </p>
                <div className="mt-auto flex flex-wrap gap-2 pt-4">
                  {row.deal.offerUrl ? (
                    <a className="dsc-chip" href={row.deal.offerUrl} target="_blank" rel="noreferrer noopener">
                      Open the offer
                    </a>
                  ) : null}
                  <button
                    className="dsc-chip"
                    onClick={() => void d.save("deal", row.deal.id)}
                    disabled={d.busy === `save:${row.deal.id}`}
                  >
                    <Icon name="bookmark" size={14} />
                    Save
                  </button>
                </div>
              </article>
            </Reveal>
          ))}
        </div>
      )}
    </div>
  );
}

export function DealsRewards({ d }: { d: Discovery }) {
  const [panel, setPanel] = useState<Panel>("deals");

  return (
    <div className="flex flex-col gap-5">
      {/* The switch. Four full-size buttons that each say what they do — not a
          row of icons you have to guess at. */}
      <nav className="grid gap-2 sm:grid-cols-4" aria-label="Ways to pay less">
        {PANELS.map((p) => (
          <button
            key={p.id}
            className="dsc-card p-4 text-left"
            aria-current={panel === p.id}
            onClick={() => setPanel(p.id)}
            style={{
              ["--dsc-hue" as string]: p.id === "birthday" ? "32" : p.id === "fuel" ? "48" : "178",
              borderColor: panel === p.id ? "color-mix(in oklab, var(--dsc-accent) 55%, transparent)" : undefined,
              background: panel === p.id ? "color-mix(in oklab, var(--dsc-accent) 11%, transparent)" : undefined,
            }}
          >
            <span className="flex items-center gap-2 text-[15.5px] font-bold">
              <Icon name={p.icon} size={19} />
              {p.label}
            </span>
            <span className="mt-1 block text-[12.5px] leading-snug" style={{ color: "var(--dsc-dim)" }}>
              {p.blurb}
            </span>
          </button>
        ))}
      </nav>

      {panel === "deals" ? <DealsList d={d} /> : null}
      {panel === "birthday" ? <BirthdayPanel d={d} /> : null}
      {panel === "fuel" ? <FuelPlanner d={d} /> : null}
      {panel === "wallet" ? <WalletPanel d={d} /> : null}
    </div>
  );
}
