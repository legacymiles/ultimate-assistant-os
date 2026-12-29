"use client";

// The same dates as a ledger, a week at a time.

import type { SaleDate } from "@/lib/money-deals/board";
import { agendaWeeks, CALENDAR_LANES, daysBetween, fmtShort, laneOf, weekdayShort } from "@/lib/money-deals/calendar";
import { hostOf } from "@/lib/money-deals/sources";

export function CalendarAgenda({
  dates,
  today,
  selected,
  onPick,
  onIcs,
}: {
  dates: SaleDate[];
  today: string;
  selected: SaleDate | null;
  onPick: (d: SaleDate) => void;
  onIcs: (d: SaleDate) => void;
}) {
  const weeks = agendaWeeks(dates, today);
  return (
    <div className="cal-agenda">
      {weeks.map((w) => (
        <div key={w.label}>
          <div className="cal-wk">
            <span>{w.label}</span>
            <span>{w.items.length}</span>
          </div>
          {w.items.map((d) => {
            const lane = CALENDAR_LANES.find((l) => l.id === laneOf(d.kind));
            const left = daysBetween(today, d.date);
            return (
              <div key={d.id} className="cal-ag" aria-current={selected?.id === d.id}>
                <button type="button" className="cal-agpick" onClick={() => onPick(d)} aria-label={`${d.title}, ${weekdayShort(d.date)} ${fmtShort(d.date)}`}>
                  <span className="dt">
                    {weekdayShort(d.date).toUpperCase()}
                    <b className="num">{fmtShort(d.date)}</b>
                  </span>
                  <span className="k">{lane?.badge}</span>
                  <span className="tt">
                    <b>{d.title}</b>
                    <span>{d.origin === "owner" ? "Added by you" : "Found on a web page — confirm it"}</span>
                  </span>
                  <span className="src">{d.url ? hostOf(d.url) : "No link"}</span>
                  <span className="cd num">
                    {left}
                    <small> {left === 1 ? "day" : "days"}</small>
                  </span>
                </button>
                <button type="button" className="btn cal-rb" onClick={() => onIcs(d)} aria-label={`Add ${d.title} to my calendar`}>
                  + Calendar
                </button>
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}
