"use client";

// ---------------------------------------------------------------------------
// Happening Now — calendar, list and map of what's on.
//
// The honesty rule lives on the row, not in a footnote: each event says in
// plain words whether it came from the community, an official source or an
// automatic sweep, and when it was last checked. A recurring event shows its
// pattern ("Every Saturday 9am-1pm") instead of a single fake date.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useMemo, useState } from "react";

import { get } from "@/lib/discovery/client";
import { categoryHue, categoryLabel } from "@/lib/discovery/categories";
import type { Discovery } from "@/lib/discovery/useDiscovery";
import type { CategoryId, DiscoveryEvent } from "@/lib/discovery/types";
import type { LocationScopeId, TimeScopeId } from "@/lib/discovery/scope";
import { Badge, Empty, Icon, Note, Reveal, scopeWords } from "./parts";
import { NumberTicker } from "@/components/magicui/number-ticker";

interface EventRow {
  event: DiscoveryEvent;
  distanceMi?: number;
  badge: { text: string; level: string; hue: number };
  origin: string;
  checked: string;
  passed: boolean;
}

interface EventsResponse {
  events: EventRow[];
  summary: string;
  note: string;
  scopes: { id: LocationScopeId; label: string }[];
  timeScopes: { id: TimeScopeId; label: string }[];
}

const RECURRING = new Set(["weekly", "monthly", "daily", "seasonal"]);

function dateWords(e: DiscoveryEvent): string {
  if (RECURRING.has(e.recurrence) && e.scheduleNote) return e.scheduleNote;
  if (!e.startsAt) return e.scheduleNote || "Date not given";
  const t = Date.parse(e.startsAt);
  if (!Number.isFinite(t)) return e.scheduleNote || "Date not given";
  return new Date(t).toLocaleString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

/** The days of the month that have something on, for the calendar grid. */
function byDay(rows: EventRow[], month: Date): Map<number, EventRow[]> {
  const out = new Map<number, EventRow[]>();
  for (const row of rows) {
    if (!row.event.startsAt) continue;
    const t = new Date(row.event.startsAt);
    if (t.getFullYear() !== month.getFullYear() || t.getMonth() !== month.getMonth()) continue;
    const day = t.getDate();
    (out.get(day) ?? out.set(day, []).get(day)!).push(row);
  }
  return out;
}

export function EventsView({ d, onAskAgent }: { d: Discovery; onAskAgent: (q: string) => void }) {
  const [data, setData] = useState<EventsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [problem, setProblem] = useState("");
  const [view, setView] = useState<"list" | "calendar">("list");
  const [freeOnly, setFreeOnly] = useState(false);
  const [month, setMonth] = useState(() => new Date());
  const [day, setDay] = useState<number | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setProblem("");
    try {
      const params = new URLSearchParams({ scope: d.scope });
      if (d.where.coords) {
        params.set("lat", String(d.where.coords.lat));
        params.set("lng", String(d.where.coords.lng));
      }
      if (d.time) params.set("time", d.time);
      if (freeOnly) params.set("free", "1");
      setData(await get<EventsResponse>(`/api/discovery/events?${params.toString()}`));
    } catch (e) {
      setProblem(e instanceof Error ? e.message : "Couldn't load what's on.");
    } finally {
      setLoading(false);
    }
  }, [d.scope, d.time, d.where.coords, freeOnly]);

  useEffect(() => {
    void load();
  }, [load]);

  const rows = data?.events ?? [];
  const calendar = useMemo(() => byDay(rows, month), [rows, month]);
  const shown = day ? (calendar.get(day) ?? []) : rows;

  const first = new Date(month.getFullYear(), month.getMonth(), 1);
  const daysInMonth = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const lead = first.getDay();

  return (
    <div className="flex flex-col gap-5">
      <Reveal>
        <header className="dsc-glass p-6 sm:p-8" data-standout="events-header">
          <p className="text-[12px] font-bold uppercase tracking-[0.14em]" style={{ color: "var(--dsc-accent)" }}>
            Happening now
          </p>
          <h1 className="dsc-h1 mt-2">What&apos;s on</h1>
          {/* The count is the one number that answers "is it worth going out
              tonight", and it changes with every filter — so it counts up to
              its new value instead of silently swapping. */}
          <p className="dsc-lede mt-3">
            {data ? (
              <>
                <NumberTicker value={rows.length} className="dsc-h1 align-baseline" data-component="magicui/number-ticker" />{" "}
                {rows.length === 1 ? "thing" : "things"} {scopeWords(data.summary)}
              </>
            ) : (
              "Looking…"
            )}
          </p>
          <div className="mt-5 flex flex-wrap gap-2">
            <button className="dsc-btn" onClick={() => onAskAgent("What's happening near me today?")}>
              <Icon name="spark" size={18} />
              Ask what&apos;s on tonight
            </button>
            <button className="dsc-chip" aria-pressed={view === "list"} onClick={() => setView("list")}>
              <Icon name="list" size={15} />
              List
            </button>
            <button className="dsc-chip" aria-pressed={view === "calendar"} onClick={() => setView("calendar")}>
              <Icon name="events" size={15} />
              Calendar
            </button>
            <button className="dsc-chip" aria-pressed={freeOnly} onClick={() => setFreeOnly((v) => !v)}>
              Free only
            </button>
          </div>
        </header>
      </Reveal>

      <div className="dsc-scroll-x" role="group" aria-label="When">
        <button className="dsc-chip" aria-pressed={d.time === ""} onClick={() => d.setTime("")}>
          Any time
        </button>
        {(data?.timeScopes ?? []).map((t) => (
          <button key={t.id} className="dsc-chip" aria-pressed={d.time === t.id} onClick={() => d.setTime(t.id)}>
            {t.label}
          </button>
        ))}
      </div>

      {problem ? <Note tone="bad">{problem}</Note> : null}
      {data?.note ? <Note>{data.note}</Note> : null}

      {view === "calendar" ? (
        <section className="dsc-glass p-4 sm:p-6">
          <div className="mb-4 flex items-center justify-between gap-3">
            <button
              className="dsc-chip"
              onClick={() => {
                setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1));
                setDay(null);
              }}
              aria-label="Previous month"
            >
              ←
            </button>
            <h2 className="dsc-h2">{month.toLocaleString(undefined, { month: "long", year: "numeric" })}</h2>
            <button
              className="dsc-chip"
              onClick={() => {
                setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1));
                setDay(null);
              }}
              aria-label="Next month"
            >
              →
            </button>
          </div>

          <div className="grid grid-cols-7 gap-1.5">
            {["S", "M", "T", "W", "T", "F", "S"].map((l, i) => (
              <span key={i} className="pb-1 text-center text-[11px] font-bold" style={{ color: "var(--dsc-dim)" }}>
                {l}
              </span>
            ))}
            {Array.from({ length: lead }, (_, i) => (
              <span key={`pad${i}`} />
            ))}
            {Array.from({ length: daysInMonth }, (_, i) => {
              const n = i + 1;
              const has = calendar.get(n) ?? [];
              const hue = has.length ? categoryHue(has[0].event.category) : 200;
              return (
                <button
                  key={n}
                  className="rounded-xl border p-2 text-left transition-colors"
                  onClick={() => setDay(day === n ? null : n)}
                  aria-pressed={day === n}
                  style={{
                    minHeight: 58,
                    borderColor: day === n ? `hsl(${hue} 80% 60%)` : "var(--dsc-edge)",
                    background: has.length ? `hsl(${hue} 70% 50% / .13)` : "transparent",
                    color: has.length ? "var(--dsc-ink)" : "var(--dsc-dim)",
                  }}
                >
                  <span className="text-[13px] font-bold">{n}</span>
                  {has.length ? (
                    <span className="mt-0.5 block text-[10.5px] font-semibold" style={{ color: `hsl(${hue} 75% 76%)` }}>
                      {has.length} on
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>

          {/* A calendar with no undated events hides the recurring ones, which
              are most of what a town actually offers. Said, not hidden. */}
          <p className="mt-4 text-[12.5px]" style={{ color: "var(--dsc-dim)" }}>
            Recurring and undated events have no single square to sit in — they are all in the list view.
          </p>
        </section>
      ) : null}

      {loading && rows.length === 0 ? (
        <div className="dsc-glass dsc-empty">Looking for what&apos;s on…</div>
      ) : shown.length === 0 && !data?.note ? (
        <Empty
          title="Nothing on that day"
          body="Pick another day, widen the distance, or add the thing you know about from the Community tab."
          action={
            <button className="dsc-btn dsc-btn-quiet" onClick={() => setDay(null)}>
              Show everything again
            </button>
          }
        />
      ) : (
        <div className="dsc-glass overflow-x-auto">
          <table className="dsc-table">
            <thead>
              <tr>
                <th>Event</th>
                <th>When</th>
                <th>Where</th>
                <th>Price</th>
                <th>Says who</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {shown.map((row) => (
                <tr key={row.event.id} style={{ ["--dsc-hue" as string]: String(categoryHue(row.event.category)) }}>
                  <td>
                    <span className="block font-bold">{row.event.title}</span>
                    <span className="text-[12px]" style={{ color: `hsl(${categoryHue(row.event.category)} 70% 72%)` }}>
                      {categoryLabel(row.event.category as CategoryId)}
                      {row.event.adultOnly ? " · 18+" : ""}
                    </span>
                  </td>
                  <td className="whitespace-nowrap">
                    {dateWords(row.event)}
                    {row.passed ? (
                      <span className="ml-1.5 text-[11.5px]" style={{ color: "var(--dsc-warn)" }}>
                        (finished)
                      </span>
                    ) : null}
                  </td>
                  <td>
                    {row.event.venueName || row.event.where.city || "—"}
                    {typeof row.distanceMi === "number" ? (
                      <span className="block text-[12px]" style={{ color: "var(--dsc-dim)" }}>
                        {row.distanceMi < 10 ? row.distanceMi.toFixed(1) : Math.round(row.distanceMi)} mi
                      </span>
                    ) : null}
                  </td>
                  <td className="whitespace-nowrap">
                    {row.event.price.tier === "free" ? "Free" : row.event.price.note || row.event.price.tier}
                  </td>
                  <td>
                    <Badge text={row.badge.text} hue={row.badge.hue} title={`From ${row.origin}`} />
                    <span className="mt-1 block text-[11.5px]" style={{ color: "var(--dsc-dim)" }}>
                      From {row.origin}
                      {row.checked ? ` · checked ${row.checked}` : " · not checked yet"}
                    </span>
                  </td>
                  <td className="whitespace-nowrap">
                    <div className="flex gap-1.5">
                      <button
                        className="dsc-chip"
                        onClick={() => void d.save("event", row.event.id)}
                        disabled={d.busy === `save:${row.event.id}`}
                      >
                        <Icon name="bookmark" size={14} />
                        Save
                      </button>
                      {row.event.registrationUrl ? (
                        <a
                          className="dsc-chip"
                          href={row.event.registrationUrl}
                          target="_blank"
                          rel="noreferrer noopener"
                        >
                          Tickets
                        </a>
                      ) : null}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
