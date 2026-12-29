"use client";

// The chosen date: how long until it, where it came from (and how honest that
// is), what to do before you go, and the calendar file with a reminder.

import { useEffect, useRef, useState } from "react";
import type { SaleDate } from "@/lib/money-deals/board";
import { ALARMS, CALENDAR_LANES, daysBetween, fmtDay, kindLabel, laneOf, weekdayShort } from "@/lib/money-deals/calendar";
import { categoryById } from "@/lib/money-deals/categories";
import { hostOf } from "@/lib/money-deals/sources";

export function CalendarDossier({
  d,
  today,
  alarm,
  onAlarm,
  onIcs,
  onDelete,
}: {
  d: SaleDate;
  today: string;
  alarm: number;
  onAlarm: (days: number) => void;
  onIcs: (d: SaleDate) => void;
  onDelete: (d: SaleDate) => void;
}) {
  const year = Number(today.slice(0, 4));
  const lane = CALENDAR_LANES.find((l) => l.id === laneOf(d.kind));
  const how = lane?.strategy ? categoryById(lane.strategy) : undefined;
  const left = daysBetween(today, d.date);
  const [open, setOpen] = useState(false);
  const dd = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => !dd.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", away);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  const chosen = ALARMS.find((a) => a.days === alarm) ?? ALARMS[1];

  return (
    <div className="cal-dos">
      <div className="cal-kind">
        <span>
          {lane?.badge ?? "SALE DATE"}
          {d.county ? ` · ${d.county} County` : ""}
        </span>
        <em>{d.origin === "owner" ? "ADDED BY YOU" : "FOUND ON A WEB PAGE"}</em>
      </div>
      <h3>
        {d.title}
        <small>{kindLabel(d.kind)}</small>
      </h3>
      <div className="cal-cdbig" aria-label="Time left">
        <div>
          <span className="mono">Days</span>
          <b className="num">{Math.max(0, left)}</b>
        </div>
        <div>
          <span className="mono">Day</span>
          <b className="small">{weekdayShort(d.date)}</b>
        </div>
        <div>
          <span className="mono">Date</span>
          <b className="small">{fmtDay(d.date, year).split(" ").slice(1).join(" ")}</b>
        </div>
      </div>

      {d.origin === "found" && (
        <p className="cal-honest">
          This day was read off a web page by a search, not from the county itself. Pages list old sales, claim deadlines and
          other dates too — <b>confirm it on the county&apos;s own site</b> before you plan around it.
        </p>
      )}

      <div className="cal-from" aria-label="Where this date came from">
        <div className="r">
          <span className="mono">Day</span>
          <span>{fmtDay(d.date, year)}</span>
        </div>
        <div className="r">
          <span className="mono">Source</span>
          {d.url ? (
            <a href={d.url} target="_blank" rel="noopener noreferrer">
              {hostOf(d.url) || d.url} ↗
            </a>
          ) : (
            <span>No link — you typed it in</span>
          )}
        </div>
        <div className="r">
          <span className="mono">Found by</span>
          <span>{d.origin === "owner" ? "You typed it in" : "Deal Scout's calendar search"}</span>
        </div>
        {d.note && (
          <div className="r">
            <span className="mono">{d.origin === "owner" ? "Note" : "The page said"}</span>
            <q>{d.note.length > 240 ? `${d.note.slice(0, 238)}…` : d.note}</q>
          </div>
        )}
      </div>

      {how && (
        <>
          <div className="cal-risk">
            <span className="mono">Before you go</span>
            {how.risks.slice(0, 2).join(" ")}
          </div>
          <ul className="cal-chk" aria-label="Steps">
            {how.steps.map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ul>
        </>
      )}

      <div className="cal-remind">
        <div className="cal-dd" ref={dd} data-component="dropdown">
          <button type="button" aria-haspopup="listbox" aria-expanded={open} aria-label={`Reminder in the calendar file: ${chosen.label}`} onClick={() => setOpen((v) => !v)}>
            <span>Remind me {chosen.label.toLowerCase()}</span>
          </button>
          {open && (
            <ul className="cal-menu" role="listbox" aria-label="When the reminder rings">
              {ALARMS.map((a) => (
                <li key={a.days} role="option" aria-selected={a.days === alarm}>
                  <button
                    type="button"
                    onClick={() => {
                      onAlarm(a.days);
                      setOpen(false);
                    }}
                  >
                    <span>{a.label}</span>
                    <span>{a.days === 0 ? "9 AM" : "in your calendar"}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <button type="button" className="btn primary" onClick={() => onIcs(d)}>
          Add to my calendar
        </button>
      </div>
      <p className="cal-note">Downloads a calendar file with that reminder. Open it on your phone or laptop and the date goes into your own calendar.</p>
      <div className="cal-acts">
        {d.url ? (
          <a className="btn" href={d.url} target="_blank" rel="noopener noreferrer">
            Open the page ↗
          </a>
        ) : (
          <span />
        )}
        <button type="button" className="btn" onClick={() => onDelete(d)}>
          Delete this date
        </button>
      </div>
    </div>
  );
}
