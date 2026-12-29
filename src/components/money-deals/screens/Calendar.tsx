"use client";

// ---------------------------------------------------------------------------
// Deal Scout › Calendar — the owner's ask: the county auction calendar.
//
// The board's sale dates on a 35-day orbit (Month) or as a ledger (Agenda).
// "Find sale dates for <county>" runs the calendar search for the zip's county
// and adds what the pages say, with Undo, and shows every page it read. The
// dates are read off web pages, so the screen says so on every found one and
// sends you to the county's site to confirm. Add a date by hand, delete with
// Undo, and download an .ics with a reminder for any date.
// ---------------------------------------------------------------------------

import { useCallback, useMemo, useState } from "react";
import { addDates, upcoming, type SaleDate } from "@/lib/money-deals/board";
import {
  addDays,
  CALENDAR_LANES,
  dateFromForm,
  fmtShort,
  icsFileName,
  icsFor,
  laneOf,
  ORBIT_DAYS,
  todayIso,
  toSaleDates,
  windowOf,
  type CalendarLane,
  type DateForm,
  type FoundDate,
} from "@/lib/money-deals/calendar";
import type { SweepRow } from "@/lib/money-deals/sweep";
import { calendarQueries } from "@/lib/money-deals/sweep";
import { hostOf } from "@/lib/money-deals/sources";
import { reportCaught } from "@/lib/site-errors/client";
import { feed, useScout } from "../scout";
import { CalendarAddDrawer } from "./CalendarAddDrawer";
import { CalendarAgenda } from "./CalendarAgenda";
import { CalendarDossier } from "./CalendarDossier";
import { CalendarOrbit } from "./CalendarOrbit";
import { useSizeClass } from "./StrategiesSize";
import "./Calendar.css";

type Find =
  | { state: "idle" }
  | { state: "loading" }
  | { state: "error"; msg: string }
  | { state: "done"; pages: SweepRow[]; found: number; added: number; county: string };

const ALL_ON: Record<CalendarLane, boolean> = { sheriff: true, tax: true, land: true, other: true };

export function Calendar() {
  const s = useScout();
  const today = todayIso();
  const [view, setView] = useState<"month" | "agenda">("month");
  const [lanesOn, setLanesOn] = useState(ALL_ON);
  const [win, setWin] = useState(0);
  const [selId, setSelId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [find, setFind] = useState<Find>({ state: "idle" });
  const [alarms, setAlarms] = useState<Record<string, number>>({});
  const { ref: pageRef, size } = useSizeClass<HTMLDivElement>(900, 1240);

  const all = useMemo(() => upcoming(s.board, today), [s.board, today]);
  const shown = useMemo(() => all.filter((d) => lanesOn[laneOf(d.kind)]), [all, lanesOn]);
  const start = addDays(today, win * ORBIT_DAYS);
  const end = addDays(start, ORBIT_DAYS - 1);
  const inWindow = shown.filter((d) => d.date >= start && d.date <= end);
  const lastWin = all.length ? windowOf(today, all[all.length - 1].date) : 0;
  const selected = shown.find((d) => d.id === selId) ?? (view === "month" ? inWindow[0] : shown[0]) ?? null;

  const county = s.place?.county ?? "";
  const state = s.place?.state ?? "";
  const where = county ? `${county} County, ${state}` : "";

  const closeAdd = useCallback(() => setAdding(false), []);

  const pick = useCallback(
    (d: SaleDate) => {
      setSelId(d.id);
      setWin(windowOf(today, d.date));
    },
    [today],
  );

  const runFind = async () => {
    if (!county || !state) return;
    setFind({ state: "loading" });
    try {
      const r = await feed<{ dates: FoundDate[]; pages: SweepRow[] }>({ kind: "calendar", county, state });
      const fresh = toSaleDates(r.dates ?? [], county, state, today);
      const added = addDates(s.board, fresh).dates.length - s.board.dates.length;
      const pages = r.pages ?? [];
      setFind({ state: "done", pages, found: fresh.length, added, county });
      if (added > 0) {
        const undo = s.change((b) => addDates(b, fresh));
        s.say(`${added} date${added === 1 ? "" : "s"} added from ${pages.length} pages — confirm each on the county's site.`, { action: { label: "Undo", run: undo } });
        const first = [...fresh].sort((a, b) => a.date.localeCompare(b.date))[0];
        if (first) setWin(windowOf(today, first.date));
      } else {
        s.say(fresh.length ? "Nothing new — every date those pages give is already on your calendar." : `The ${pages.length} pages read gave no upcoming sale day. Open them below, or add a date by hand.`, { tone: "warn" });
      }
    } catch (err) {
      reportCaught(err, "deal-scout/calendar/find");
      setFind({ state: "error", msg: err instanceof Error ? err.message : "The calendar search did not answer. Try again in a minute." });
    }
  };

  const downloadIcs = (d: SaleDate) => {
    try {
      const blob = new Blob([icsFor(d, { alarmDays: alarms[d.id] ?? 1 })], { type: "text/calendar;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = icsFileName(d);
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 4000);
      s.say(`Calendar file saved: ${icsFileName(d)} — open it to put the date in your calendar.`);
    } catch (err) {
      reportCaught(err, "deal-scout/calendar/ics");
      s.say("This browser would not save the calendar file. Copy the date by hand, or try another browser.", { tone: "error" });
    }
  };

  const remove = (d: SaleDate) => {
    const undo = s.change((b) => ({ ...b, dates: b.dates.filter((x) => x.id !== d.id) }));
    if (selId === d.id) setSelId(null);
    s.say(`Deleted: ${d.title}`, { action: { label: "Undo", run: undo } });
  };

  const save = (f: DateForm) => {
    const d = dateFromForm(f, county, state);
    const undo = s.change((b) => addDates(b, [d]));
    setAdding(false);
    setLanesOn((x) => ({ ...x, [laneOf(d.kind)]: true }));
    pick(d);
    s.say(`On your calendar: ${d.title} — ${fmtShort(d.date)}.`, { action: { label: "Undo", run: undo } });
  };

  const counts = CALENDAR_LANES.map((l) => ({ ...l, n: all.filter((d) => laneOf(d.kind) === l.id).length }));
  const queries = county ? calendarQueries(county, state, Number(today.slice(0, 4))) : [];

  const emptyCore =
    all.length === 0 ? (
      <>
        <span className="mono">No dates yet</span>
        <div className="t">{county ? `Find ${county} County's sale dates, or add one by hand.` : "Scan a zip, then find its county's sale dates."}</div>
      </>
    ) : (
      <>
        <span className="mono">Nothing in these 35 days</span>
        <div className="t">{win < lastWin ? "The next date is later — page forward." : "Every date you have is earlier."}</div>
      </>
    );

  return (
    <div className="cal-page" ref={pageRef} data-size={size}>
      {/* LEFT */}
      <aside className="cal-left glass brk" aria-label="Calendar controls">
        <div className="phead">
          <h2>
            <i>01</i>Lanes
          </h2>
          <span className="mono">
            {shown.length} date{shown.length === 1 ? "" : "s"}
          </span>
        </div>
        <div className="cal-grp">
          <div className="cal-lanes" role="group" aria-label="Which sales to show" data-component="toggle-group">
            {counts.map((l) => (
              <button key={l.id} type="button" aria-pressed={lanesOn[l.id]} onClick={() => setLanesOn((x) => ({ ...x, [l.id]: !x[l.id] }))}>
                <i />
                <span>{l.label}</span>
                <span className="num">{l.n}</span>
              </button>
            ))}
          </div>
          <p className="cal-note">Outer lane to inner. Turn one off and its dates leave the orbit and the agenda.</p>
        </div>

        <div className="cal-grp">
          {s.place ? (
            <>
              <button type="button" className="btn primary" onClick={runFind} disabled={find.state === "loading"} aria-busy={find.state === "loading"}>
                {find.state === "loading" ? `Reading ${county} County pages…` : `Find sale dates for ${county} County`}
              </button>
              {find.state === "loading" && <p className="cal-note live">Searching the web for {where} sale schedules — this takes up to a minute.</p>}
              {find.state === "error" && (
                <div className="cal-errbox" role="alert">
                  <p>{find.msg}</p>
                  <div>
                    <button type="button" className="btn" onClick={runFind}>
                      Try again
                    </button>
                    <button type="button" className="btn" onClick={() => setAdding(true)}>
                      Add a date by hand
                    </button>
                  </div>
                </div>
              )}
              {find.state === "done" && (
                <div className="cal-pages">
                  <span className="mono">
                    {find.found} date{find.found === 1 ? "" : "s"} on {find.pages.length} pages read · {find.added} new
                  </span>
                  <ul>
                    {find.pages.map((p) => (
                      <li key={p.url}>
                        <a href={p.url} target="_blank" rel="noopener noreferrer">
                          <b>{p.title}</b>
                          <span>
                            {hostOf(p.url)}
                            {p.dates.length ? ` · ${p.dates.length} date${p.dates.length === 1 ? "" : "s"}` : " · no upcoming date"}
                          </span>
                        </a>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              <p className="cal-note">
                Dates come from web pages a search found, not from the county. Treat each one as a lead and confirm it on the county&apos;s own site.
              </p>
            </>
          ) : (
            <div className="cal-needzip">
              <span className="mono">{s.placeState === "loading" ? "Finding your zip…" : "No zip yet"}</span>
              <p>The calendar searches the county your zip is in. Type a zip on the Property screen first.</p>
              <button type="button" className="btn primary" onClick={() => s.go("property")}>
                Type a zip
              </button>
            </div>
          )}
        </div>

        {queries.length > 0 && (
          <div className="cal-grp">
            <span className="mono">How these dates are found</span>
            <ol className="cal-q">
              {queries.map((q) => (
                <li key={q}>
                  <b>“{q}”</b>
                </li>
              ))}
            </ol>
            <p className="cal-note">A date is kept once — same day, same link. Run it again any time to pick up new pages.</p>
          </div>
        )}

        <div className="cal-grp">
          <button type="button" className="btn" onClick={() => setAdding(true)}>
            + Add a date
          </button>
        </div>
      </aside>

      {/* ORBIT / AGENDA */}
      <section className="cal-orbit glass brk" aria-label="Sale dates">
        <div className="phead">
          <h2>
            <i>02</i>
            {view === "month" ? `${win === 0 ? "Next 35 days" : "35 days"} · ${fmtShort(start)} – ${fmtShort(end)}` : `Agenda · ${shown.length} upcoming`}
          </h2>
          <div className="cal-hdr">
            {view === "month" && (
              <div className="cal-pager">
                <button type="button" className="btn" disabled={win === 0} onClick={() => setWin((w) => Math.max(0, w - 1))} aria-label="Earlier 35 days">
                  ‹
                </button>
                <button type="button" className="btn" disabled={win >= Math.max(lastWin, 2)} onClick={() => setWin((w) => w + 1)} aria-label="Later 35 days">
                  ›
                </button>
              </div>
            )}
            <div className="cal-vt" role="tablist" aria-label="View" data-component="tabs">
              <button type="button" role="tab" aria-selected={view === "month"} onClick={() => setView("month")}>
                Month
              </button>
              <button type="button" role="tab" aria-selected={view === "agenda"} onClick={() => setView("agenda")}>
                Agenda
              </button>
            </div>
          </div>
        </div>
        <div className="cal-view" role="tabpanel">
          {view === "month" ? (
            <CalendarOrbit start={start} today={today} dates={shown} lanesOn={lanesOn} selected={selected && selected.date >= start && selected.date <= end ? selected : null} onPick={pick} empty={emptyCore} />
          ) : shown.length ? (
            <CalendarAgenda dates={shown} today={today} selected={selected} onPick={pick} onIcs={downloadIcs} />
          ) : (
            <div className="cal-empty">
              <p>{all.length ? "Every lane with dates is turned off." : "No sale dates on your calendar yet."}</p>
              {all.length ? (
                <button type="button" className="btn" onClick={() => setLanesOn(ALL_ON)}>
                  Show every lane
                </button>
              ) : s.place ? (
                <button type="button" className="btn primary" onClick={runFind}>
                  Find sale dates for {county} County
                </button>
              ) : (
                <button type="button" className="btn primary" onClick={() => s.go("property")}>
                  Type a zip
                </button>
              )}
            </div>
          )}
        </div>
      </section>

      {/* RIGHT */}
      <aside className="cal-right glass brk" aria-label="The date" aria-live="polite">
        <div className="phead">
          <h2>
            <i>03</i>The date
          </h2>
          {selected && <span className="mono cal-locked">Locked</span>}
        </div>
        {selected ? (
          <CalendarDossier
            d={selected}
            today={today}
            alarm={alarms[selected.id] ?? 1}
            onAlarm={(n) => setAlarms((x) => ({ ...x, [selected.id]: n }))}
            onIcs={downloadIcs}
            onDelete={remove}
          />
        ) : (
          <div className="cal-dos">
            <p className="cal-note">Pick a date on the orbit or the agenda to see where it came from, what to do before the day, and to put it in your calendar.</p>
          </div>
        )}
      </aside>

      <CalendarAddDrawer open={adding} today={today} existing={s.board.dates} where={where} onClose={closeAdd} onSave={save} />
    </div>
  );
}
