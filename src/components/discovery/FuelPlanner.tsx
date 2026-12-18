"use client";

// ---------------------------------------------------------------------------
// Cheapest fuel on the way.
//
// The point of this screen is the four answers, not a list of prices: cheapest
// overall, cheapest without going out of your way, best value once the detour
// is paid for, and cheapest near where you're going. A list of prices makes
// you do that arithmetic yourself, which is why nobody does it.
//
// Honesty, stated on the page and not only in the code: there is no free
// per-station live price feed in the United States. Every figure here is
// either somebody's timestamped report or a labelled regional average from the
// EIA. Nothing on this screen claims to be live.
// ---------------------------------------------------------------------------

import { useState } from "react";

import { post, type RouteResponse } from "@/lib/discovery/client";
import { FUEL_GRADES } from "@/lib/discovery/types";
import type { Discovery } from "@/lib/discovery/useDiscovery";
import type { FuelGrade } from "@/lib/discovery/types";
import { Icon, Note, Reveal, Sheet, Stat } from "./parts";
import { NumberTicker } from "@/components/magicui/number-ticker";

const PICK_TITLES: Record<string, string> = {
  cheapest: "Cheapest overall",
  cheapestOnWay: "Cheapest on your way",
  bestValue: "Best value after the detour",
  nearDestination: "Cheapest near your destination",
};

const GRADE_LABELS: Record<FuelGrade, string> = {
  regular: "Regular",
  midgrade: "Midgrade",
  premium: "Premium",
  diesel: "Diesel",
  e85: "E85",
};

export function FuelPlanner({ d }: { d: Discovery }) {
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [grade, setGrade] = useState<FuelGrade>("regular");
  const [tankGal, setTankGal] = useState(14);
  const [mpg, setMpg] = useState(26);
  const [data, setData] = useState<RouteResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [problem, setProblem] = useState("");
  const [reporting, setReporting] = useState<{ id: string; name: string } | null>(null);
  const [reportPrice, setReportPrice] = useState("");

  const plan = async () => {
    setLoading(true);
    setProblem("");
    try {
      const body: Record<string, unknown> = { action: "route", grade, tankGal, mpg, toText: to };
      if (from.trim()) body.fromText = from;
      else if (d.where.coords) body.from = d.where.coords;
      else {
        setProblem("Tell us where you're starting from, or share your location.");
        setLoading(false);
        return;
      }
      setData(await post<RouteResponse>("/api/discovery/fuel", body));
    } catch (e) {
      setProblem(e instanceof Error ? e.message : "Couldn't plan that route.");
    } finally {
      setLoading(false);
    }
  };

  const sendReport = async () => {
    if (!reporting) return;
    const price = Number(reportPrice);
    if (!Number.isFinite(price) || price <= 0) {
      setProblem("Enter the price per gallon, like 3.19.");
      return;
    }
    try {
      const res = await post<{ message: string }>("/api/discovery/fuel", {
        action: "report",
        stationId: reporting.id,
        grade,
        price,
      });
      d.setFlash(res.message);
      setReporting(null);
      setReportPrice("");
      await plan();
    } catch (e) {
      setProblem(e instanceof Error ? e.message : "That report didn't save.");
    }
  };

  return (
    <div className="flex flex-col gap-5">
      <Reveal>
        <section className="dsc-glass p-5 sm:p-7" data-standout="fuel-planner">
          <h2 className="dsc-h2">Cheapest fuel on the way</h2>
          <p className="dsc-lede mt-2">
            Give us both ends of the trip and we&apos;ll work out where to stop, including what the detour costs you.
          </p>

          <div className="mt-5 grid gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1.5">
              <span className="text-[12px] font-bold uppercase tracking-[0.08em]" style={{ color: "var(--dsc-dim)" }}>
                Starting from
              </span>
              <input
                className="dsc-input"
                placeholder={d.where.coords ? `${d.where.label} (where you are)` : "Town, state"}
                value={from}
                onChange={(e) => setFrom(e.target.value)}
              />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="text-[12px] font-bold uppercase tracking-[0.08em]" style={{ color: "var(--dsc-dim)" }}>
                Going to
              </span>
              <input
                className="dsc-input"
                placeholder="Town, state"
                value={to}
                onChange={(e) => setTo(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") void plan();
                }}
              />
            </label>
          </div>

          <div className="mt-3 flex flex-wrap items-end gap-3">
            <div className="dsc-scroll-x" role="group" aria-label="Fuel grade">
              {FUEL_GRADES.map((g) => (
                <button key={g} className="dsc-chip" aria-pressed={grade === g} onClick={() => setGrade(g)}>
                  {GRADE_LABELS[g]}
                </button>
              ))}
            </div>
          </div>

          {/* The two numbers that turn a price into money. Visible, not hidden
              behind "advanced": they change the answer. */}
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <label className="flex items-center gap-3">
              <span className="w-28 text-[13px]" style={{ color: "var(--dsc-dim)" }}>
                Tank (gallons)
              </span>
              <input
                className="dsc-input"
                type="number"
                min={4}
                max={60}
                value={tankGal}
                onChange={(e) => setTankGal(Number(e.target.value) || 14)}
              />
            </label>
            <label className="flex items-center gap-3">
              <span className="w-28 text-[13px]" style={{ color: "var(--dsc-dim)" }}>
                Miles per gallon
              </span>
              <input
                className="dsc-input"
                type="number"
                min={5}
                max={120}
                value={mpg}
                onChange={(e) => setMpg(Number(e.target.value) || 26)}
              />
            </label>
          </div>

          <button className="dsc-btn mt-5 w-full sm:w-auto" onClick={() => void plan()} disabled={loading || !to.trim()}>
            <Icon name="gas" size={18} />
            {loading ? "Working out the route…" : "Find my stop"}
          </button>
        </section>
      </Reveal>

      {problem ? <Note tone="bad">{problem}</Note> : null}

      {data ? (
        <>
          {data.route.note ? <Note tone="warn">{data.route.note}</Note> : null}
          <Note>{data.priceNote}</Note>
          {data.message ? <Note tone="warn">{data.message}</Note> : null}

          <div className="grid gap-3 sm:grid-cols-3">
            <Stat label="Distance" value={`${data.route.distanceMi} mi`} hint={`${data.route.durationMin} minutes driving`} />
            <Stat
              label="Fuel for the trip"
              value={data.tripCostAtCheapest !== null ? `$${data.tripCostAtCheapest.toFixed(2)}` : "—"}
              hint={data.tripCostAtCheapest !== null ? "At the cheapest price we know about" : "No price known yet"}
            />
            <Stat label="Stations on the way" value={String(data.stations.length)} hint="Within your detour limit" />
          </div>

          {data.picks.length > 0 ? (
            <div className="grid gap-3 sm:grid-cols-2">
              {data.picks.map((pick, i) => (
                <Reveal key={pick.key} delay={i * 60}>
                  <article className="dsc-card h-full p-5" style={{ ["--dsc-hue" as string]: "48" }}>
                    <p className="text-[11.5px] font-bold uppercase tracking-[0.1em]" style={{ color: "var(--dsc-warn)" }}>
                      {PICK_TITLES[pick.key] ?? pick.key}
                    </p>
                    <h3 className="mt-1.5 text-[20px] font-bold tracking-[-0.02em]">{pick.name}</h3>
                    <p className="text-[13px]" style={{ color: "var(--dsc-dim)" }}>
                      {pick.city}
                    </p>
                    <p className="mt-3 text-[32px] font-bold leading-none tabular-nums tracking-[-0.03em]">
                      {pick.price !== null ? (
                        <>
                          $
                          <NumberTicker
                            value={pick.price}
                            decimalPlaces={2}
                            className="text-[32px] font-bold tabular-nums tracking-[-0.03em]"
                            data-component="magicui/number-ticker"
                          />
                        </>
                      ) : (
                        "—"
                      )}
                      <span className="ml-1.5 text-[13px] font-semibold" style={{ color: "var(--dsc-dim)" }}>
                        /gal
                      </span>
                    </p>
                    {/* What kind of number this is, every time it is shown. */}
                    <p className="mt-1 text-[12px]" style={{ color: "var(--dsc-dim)" }}>
                      {pick.priceKind === "user"
                        ? "Reported by a driver"
                        : pick.priceKind === "eia-average"
                          ? "Regional average, not this station"
                          : pick.priceKind === "official"
                            ? "From the station"
                            : "No price yet"}
                    </p>
                    <p className="mt-3 text-[13.5px] leading-relaxed">{pick.explanation}</p>
                  </article>
                </Reveal>
              ))}
            </div>
          ) : null}

          {data.stations.length > 0 ? (
            <div className="dsc-glass overflow-x-auto">
              <table className="dsc-table">
                <thead>
                  <tr>
                    <th>Station</th>
                    <th>Price</th>
                    <th>How fresh</th>
                    <th>Detour</th>
                    <th>Along the route</th>
                    <th>Net saving</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {data.stations.map((s) => (
                    <tr key={s.id}>
                      <td>
                        <span className="block font-bold">{s.name}</span>
                        <span className="text-[12px]" style={{ color: "var(--dsc-dim)" }}>
                          {s.city}
                        </span>
                      </td>
                      <td className="tabular-nums font-bold">{s.price !== null ? `$${s.price.toFixed(2)}` : "—"}</td>
                      <td className="text-[12.5px]" style={{ color: "var(--dsc-dim)" }}>
                        {s.freshness}
                      </td>
                      <td className="whitespace-nowrap tabular-nums">
                        {s.detourMi.toFixed(1)} mi
                        <span className="block text-[12px]" style={{ color: "var(--dsc-dim)" }}>
                          +{s.detourMin} min
                        </span>
                      </td>
                      <td className="tabular-nums">{s.progress}%</td>
                      <td
                        className="tabular-nums font-bold"
                        style={{ color: (s.netSavings ?? 0) > 0 ? "var(--dsc-accent)" : "var(--dsc-dim)" }}
                      >
                        {s.netSavings !== null ? `${s.netSavings >= 0 ? "+" : "−"}$${Math.abs(s.netSavings).toFixed(2)}` : "—"}
                      </td>
                      <td>
                        <button className="dsc-chip" onClick={() => setReporting({ id: s.id, name: s.name })}>
                          Report price
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
        </>
      ) : null}

      {reporting ? (
        <Sheet title={`What's ${GRADE_LABELS[grade].toLowerCase()} at ${reporting.name}?`} onClose={() => setReporting(null)}>
          <p className="dsc-lede mb-4">
            Price per gallon as it reads on the sign. It&apos;s saved with the time you reported it, and that time is
            shown to everybody — including you, a week later.
          </p>
          <input
            className="dsc-input mb-4"
            type="number"
            step="0.01"
            inputMode="decimal"
            placeholder="3.19"
            value={reportPrice}
            onChange={(e) => setReportPrice(e.target.value)}
            autoFocus
          />
          <button className="dsc-btn w-full" onClick={() => void sendReport()}>
            Report it
          </button>
        </Sheet>
      ) : null}
    </div>
  );
}
