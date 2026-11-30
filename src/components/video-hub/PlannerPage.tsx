"use client";

// ---------------------------------------------------------------------------
// The content planner: every channel's videos on one calendar.
//
// Drag anything onto a day and it lands at that channel's own best hour; the
// day says what time it will be, or why not, before you let go. Every drag has
// a tap: each video opens a sheet with a date and a time.
// ---------------------------------------------------------------------------

import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type DragEvent } from "react";
import { boardNow, useBoardState } from "@/components/social-personas/useBoard";
import { localDay } from "@/lib/social-personas/logic";
import { addDays, bestHour, scheduleOnDay } from "@/lib/social-personas/studio";
import type { Board, Persona } from "@/lib/social-personas/types";
import { loadHub, useHub } from "@/lib/video-hub/client";
import { atDay, checkSchedule, monthGrid, PLAN_STATUSES, planEntries, planStatusOf, suggestSchedule, weekFrom, type PlanEntry, type PlanStatus, type SlotSuggestion } from "@/lib/video-hub/plan";
import type { VideoRecord } from "@/lib/video-hub/types";
import { Icon } from "../icons";
import { DraftSheet } from "./DraftSheet";
import { addDraft, entryState, liveDraft, readiness, schedule, setStatus, tell, unschedule, type Said } from "./planMoves";
import { Btn, Chips, clock, dayText, Empty, Field, hueStyle, IconBtn, Poster, Seg, Sheet, type PageProps } from "./ui";
import "./planner.css";

/** line: a month cell. card: under its own day, so only the time. lane: the board, so the day too. */
type Kind = "line" | "card" | "lane" | "tray";

type View = "month" | "week" | "board";

const VIEWS: { id: View; label: string }[] = [
  { id: "month", label: "Month" },
  { id: "week", label: "Week" },
  { id: "board", label: "Board" },
];
const PREF = "vh.planner.v1";
const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTH_SHOWN = 3;

function readPref(): { view: View; channel: string } {
  try {
    const p = JSON.parse(localStorage.getItem(PREF) ?? "{}") as { view?: View; channel?: string };
    return { view: VIEWS.some((v) => v.id === p.view) ? p.view! : "month", channel: typeof p.channel === "string" ? p.channel : "all" };
  } catch {
    return { view: "month", channel: "all" };
  }
}

const PHONE = "(max-width: 700px)";
const subPhone = (fn: () => void) => {
  const m = window.matchMedia(PHONE);
  m.addEventListener("change", fn);
  return () => m.removeEventListener("change", fn);
};
const usePhone = () => useSyncExternalStore(subPhone, () => window.matchMedia(PHONE).matches, () => false);

/** Midnight of a local YYYY-MM-DD. */
const dayDate = (day: string) => {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y, m - 1, d);
};
const longDay = (day: string) => dayDate(day).toLocaleDateString([], { weekday: "long", month: "long", day: "numeric" });

/** When a video sits on the calendar: its time, or the moment it really went out. */
function whenOf(e: PlanEntry): string | null {
  if (e.draft.scheduledAt) return e.draft.scheduledAt;
  if (e.status !== "published") return null;
  return e.draft.results.map((r) => r.at).sort().at(-1) ?? null;
}

/** The time a video would take on a day, and whether it may. */
function landing(e: PlanEntry, day: string, board: Board): { at: string; ok: boolean; text: string } {
  const hour = bestHour(e.persona.posts) ?? 18;
  let at = atDay(day, e.draft.scheduledAt, hour);
  // Later today is still today: a best hour already gone moves to the next one.
  if (Date.parse(at) <= Date.now() && day === localDay()) at = scheduleOnDay(e.draft, day, hour);
  const gate = checkSchedule(board, e.persona.id, e.draft, at);
  if (!gate.ok) return { at, ok: false, text: gate.error };
  return { at, ok: true, text: e.draft.scheduledAt ? "Same time" : bestHour(e.persona.posts) === null ? "Evening peak" : `${e.persona.name}'s best hour` };
}

interface Opened {
  personaId: string;
  draftId: string;
  ask?: "time" | "posted";
}

export function PlannerPage({ flash, go, focus, clearFocus }: PageProps) {
  const { board, loaded } = useBoardState();
  const hubLoaded = useHub((s) => s.loaded);
  const hubError = useHub((s) => s.error);
  const videos = useHub((s) => s.videos);
  const phone = usePhone();

  const [pref, setPrefState] = useState(readPref);
  const [cursor, setCursor] = useState(() => new Date());
  const [picked, setPicked] = useState(() => localDay());
  const [open, setOpen] = useState<Opened | null>(null);
  const [adding, setAdding] = useState<{ day: string | null } | null>(null);
  const [suggesting, setSuggesting] = useState(false);
  const [drag, setDrag] = useState<PlanEntry | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [landed, setLanded] = useState<string | null>(null);
  const [busy, setBusy] = useState<string[]>([]);
  const [said, setSaid] = useState("");
  const landTimer = useRef<number | undefined>(undefined);
  // The clock the "time passed" and "today" marks read from.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => {
      window.clearInterval(t);
      window.clearTimeout(landTimer.current);
    };
  }, []);

  const setPref = (patch: Partial<{ view: View; channel: string }>) => {
    const next = { ...pref, ...patch };
    setPrefState(next);
    try {
      localStorage.setItem(PREF, JSON.stringify(next));
    } catch {
      // Blocked storage only means the view isn't remembered.
    }
  };
  const channel = board.personas.some((p) => p.id === pref.channel) ? pref.channel : "all";
  const view = pref.view;

  useEffect(() => {
    if (!focus || !loaded) return;
    const hit = liveDraft(focus);
    if (hit) setOpen({ personaId: hit.persona.id, draftId: focus });
    clearFocus();
  }, [focus, loaded, clearFocus]);

  const shown = useMemo(() => board.personas.filter((p) => channel === "all" || p.id === channel), [board.personas, channel]);
  const all = useMemo(() => planEntries(board), [board]);
  const entries = useMemo(() => (channel === "all" ? all : all.filter((e) => e.persona.id === channel)), [all, channel]);
  const byDay = useMemo(() => {
    const m = new Map<string, PlanEntry[]>();
    for (const e of entries) {
      const at = whenOf(e);
      if (!at) continue;
      const k = localDay(new Date(at));
      m.set(k, [...(m.get(k) ?? []), e]);
    }
    for (const list of m.values()) list.sort((a, b) => whenOf(a)!.localeCompare(whenOf(b)!));
    return m;
  }, [entries]);
  const tray = useMemo(() => entries.filter((e) => !e.draft.scheduledAt && e.status !== "published"), [entries]);
  const attention = useMemo(
    () => entries.filter((e) => e.status !== "published" && (e.draft.results.some((r) => r.status === "failed") || (e.draft.scheduledAt !== null && Date.parse(e.draft.scheduledAt) < now && !e.draft.results.some((r) => r.status === "queued" || r.status === "publishing")))),
    [entries, now],
  );
  const videoById = useMemo(() => new Map(videos.map((v) => [v.id, v])), [videos]);
  const today = localDay(new Date(now));

  const openEntry = (e: PlanEntry) => setOpen({ personaId: e.persona.id, draftId: e.draft.id });

  // --- moving things ------------------------------------------------------------

  const settle = (draftId: string, text: string) => {
    setLanded(draftId);
    setSaid(text);
    window.clearTimeout(landTimer.current);
    landTimer.current = window.setTimeout(() => setLanded(null), 900);
  };
  const hold = async <T extends Said>(draftId: string, fn: () => Promise<T>): Promise<T> => {
    setBusy((b) => [...b, draftId]);
    try {
      return await fn();
    } finally {
      setBusy((b) => b.filter((x) => x !== draftId));
    }
  };
  const take = (): PlanEntry | null => {
    const e = drag;
    setDrag(null);
    setOver(null);
    if (!e) return null;
    const live = liveDraft(e.draft.id);
    return live ? { ...live, status: planStatusOf(live.draft) } : null;
  };

  const dropDay = async (day: string) => {
    const e = take();
    if (!e) return;
    const at = landing(e, day, boardNow());
    if (!at.ok) return flash(at.text, true);
    if (e.draft.scheduledAt && Date.parse(e.draft.scheduledAt) === Date.parse(at.at)) return;
    // It moves now; the queue is told behind it and a refusal is said out loud.
    const going = hold(e.draft.id, () => schedule(e.draft.id, at.at));
    settle(e.draft.id, `${e.draft.title || "Untitled"} moved to ${longDay(day)}, ${clock(at.at)}.`);
    tell(flash, await going);
  };
  const dropTray = async () => {
    const e = take();
    if (!e || !e.draft.scheduledAt) return;
    const r = await hold(e.draft.id, () => unschedule(e.draft.id));
    if (r.ok) settle(e.draft.id, `${e.draft.title || "Untitled"} is off the calendar.`);
    tell(flash, r);
  };
  const dropStatus = async (status: PlanStatus) => {
    const e = take();
    if (!e || e.status === status) return;
    const r = await hold(e.draft.id, () => setStatus(e.draft.id, status));
    if (r.ok) settle(e.draft.id, r.text);
    if (r.ask) {
      setOpen({ personaId: e.persona.id, draftId: e.draft.id, ask: r.ask });
      return flash(r.text);
    }
    tell(flash, r);
  };

  const dragFrom = (e: PlanEntry) => ({
    draggable: !busy.includes(e.draft.id),
    onDragStart: (ev: DragEvent) => {
      ev.dataTransfer.effectAllowed = "move";
      ev.dataTransfer.setData("text/plain", e.draft.title || "Untitled");
      setDrag(e);
    },
    onDragEnd: () => {
      setDrag(null);
      setOver(null);
    },
  });
  const zone = (key: string, drop: () => void) => ({
    onDragOver: (ev: DragEvent) => {
      if (!drag) return;
      ev.preventDefault();
      ev.dataTransfer.dropEffect = "move";
      if (over !== key) setOver(key);
    },
    onDragLeave: (ev: DragEvent<HTMLElement>) => {
      if (!ev.currentTarget.contains(ev.relatedTarget as Node | null)) setOver((o) => (o === key ? null : o));
    },
    onDrop: (ev: DragEvent) => {
      if (!drag) return;
      ev.preventDefault();
      drop();
    },
  });
  const ghost = drag && over && /^\d{4}-/.test(over) ? landing(drag, over, board) : null;

  // --- moving around --------------------------------------------------------------

  const shift = (n: number) => {
    const next = view === "month" ? new Date(cursor.getFullYear(), cursor.getMonth() + n, 1) : addDays(cursor, 7 * n);
    setCursor(next);
    if (view === "month") setPicked(n && next.getMonth() === new Date().getMonth() && next.getFullYear() === new Date().getFullYear() ? localDay() : localDay(next));
  };
  const toToday = () => {
    setCursor(new Date());
    setPicked(localDay());
  };
  const month = useMemo(() => monthGrid(cursor.getFullYear(), cursor.getMonth()), [cursor]);
  const week = useMemo(() => weekFrom(cursor), [cursor]);
  const range =
    view === "month"
      ? cursor.toLocaleDateString([], { month: "long", year: "numeric" })
      : `${dayDate(week[0]).toLocaleDateString([], { month: "short", day: "numeric" })} to ${dayDate(week[6]).toLocaleDateString([], { month: "short", day: "numeric" })}`;

  const card = (e: PlanEntry, kind: Kind) => (
    <Entry
      key={e.draft.id}
      e={e}
      kind={kind}
      now={now}
      video={e.draft.videoId ? videoById.get(e.draft.videoId) : undefined}
      landed={landed === e.draft.id}
      busy={busy.includes(e.draft.id)}
      dragging={drag?.draft.id === e.draft.id}
      many={channel === "all"}
      onOpen={() => openEntry(e)}
      drag={phone ? undefined : dragFrom(e)}
    />
  );

  // --- nothing to plan on ----------------------------------------------------------

  if (!loaded || !hubLoaded) {
    return (
      <div className="vh-page" aria-busy="true" aria-label="Loading the planner">
        <div className="vh-skel pl-skel-h" />
        <div className="vh-skel pl-skel-c" />
        <div className="vh-skel pl-skel-g" />
      </div>
    );
  }
  if (!board.personas.length) {
    return (
      <div className="vh-page">
        <header className="vh-head">
          <h1>Planner</h1>
        </header>
        <Empty title="Add a channel first" action={<Btn tone="hot" onClick={() => go("home")}>Add a channel</Btn>}>
          Videos are planned on a channel: who it is, which accounts it posts to and when its posts do best. Add one on Home and its calendar opens here.
        </Empty>
      </div>
    );
  }

  const unposted = (id?: string) => all.filter((e) => e.status !== "published" && (!id || e.persona.id === id)).length;

  return (
    <div className="vh-page pl">
      <header className="vh-head">
        <div className="pl-head-t">
          <h1>
            What goes out, <em>and when</em>
          </h1>
          <Ready personas={shown} />
        </div>
        <div className="vh-row vh-end">
          <Btn onClick={() => setSuggesting(true)}>
            <Icon.Clock width={14} height={14} /> Suggest times
          </Btn>
          <Btn tone="hot" onClick={() => setAdding({ day: null })}>
            <Icon.Plus width={14} height={14} /> New video
          </Btn>
        </div>
      </header>

      {hubError && (
        <p className="vh-note is-bad pl-gap" role="alert">
          The library couldn't load, so video covers are missing here. Your plans are safe.
          <Btn size="sm" onClick={() => void loadHub()}>
            Retry
          </Btn>
        </p>
      )}

      {attention.length > 0 && (
        <div className="vh-note pl-gap" role="status">
          <span>{attention.length === 1 ? "1 video needs you." : `${attention.length} videos need you.`}</span>
          {attention.slice(0, 3).map((e) => (
            <button key={e.draft.id} type="button" className="pl-link" onClick={() => openEntry(e)}>
              {`${e.draft.title || "Untitled"}: ${entryState(e.persona, e.draft, now).text.toLowerCase()}`}
            </button>
          ))}
          {attention.length > 3 && <span>{`and ${attention.length - 3} more`}</span>}
        </div>
      )}

      <div className="pl-bar">
        <Chips
          label="Channel"
          value={channel}
          onChange={(id) => setPref({ channel: id })}
          options={[{ id: "all", label: "All channels", count: unposted() }, ...board.personas.map((p) => ({ id: p.id, label: p.name, count: unposted(p.id), hue: p.hue }))]}
        />
        <div className="pl-bar-r">
          {view !== "board" && (
            <div className="pl-nav">
              <IconBtn label={view === "month" ? "Previous month" : "Previous 7 days"} onClick={() => shift(-1)}>
                <Icon.Chevron width={15} height={15} style={{ transform: "rotate(180deg)" }} />
              </IconBtn>
              <span className="pl-range" aria-live="polite">
                {range}
              </span>
              <IconBtn label={view === "month" ? "Next month" : "Next 7 days"} onClick={() => shift(1)}>
                <Icon.Chevron width={15} height={15} />
              </IconBtn>
              <Btn size="sm" onClick={toToday}>
                Today
              </Btn>
            </div>
          )}
          <Seg label="View" value={view} options={VIEWS} onChange={(v) => setPref({ view: v })} />
        </div>
      </div>

      <p className="pl-sr" aria-live="polite">
        {said}
      </p>

      {view === "board" ? (
        <BoardView entries={entries} over={over} drag={drag} card={card} zone={zone} dropStatus={dropStatus} phone={phone} />
      ) : (
        <div className="pl-body">
          <div className={`pl-cal is-${view} ${drag ? "is-dragging" : ""}`} data-standout="drag-to-schedule calendar" style={drag ? hueStyle(drag.persona.hue) : undefined}>
            {view === "month" ? (
              <>
                <div className="pl-dow" aria-hidden>
                  {DOW.map((d) => (
                    <span key={d}>{phone ? d[0] : d}</span>
                  ))}
                </div>
                <div className="pl-grid">
                  {month.map((day) => {
                    const list = byDay.get(day) ?? [];
                    const d = dayDate(day);
                    const isPast = day < today;
                    const cls = `pl-day ${d.getMonth() !== cursor.getMonth() ? "is-out" : ""} ${day === today ? "is-today" : ""} ${isPast ? "is-past" : ""} ${over === day ? (ghost?.ok ? "is-over" : "is-no") : ""} ${phone && picked === day ? "is-picked" : ""}`;
                    if (phone) {
                      return (
                        <button key={day} type="button" className={cls} aria-pressed={picked === day} aria-label={`${longDay(day)}, ${list.length === 0 ? "nothing planned" : list.length === 1 ? "1 video" : `${list.length} videos`}`} onClick={() => setPicked(day)}>
                          <span className="pl-n">{d.getDate()}</span>
                          <span className="pl-dots" aria-hidden>
                            {list.slice(0, 4).map((e) => (
                              <i key={e.draft.id} style={hueStyle(e.persona.hue)} />
                            ))}
                          </span>
                        </button>
                      );
                    }
                    return (
                      <section key={day} className={cls} aria-label={longDay(day)} {...zone(day, () => void dropDay(day))}>
                        <header>
                          <span className="pl-n">{d.getDate() === 1 ? d.toLocaleDateString([], { month: "short", day: "numeric" }) : d.getDate()}</span>
                          {!isPast && (
                            <button type="button" className="pl-add" aria-label={`Plan a video on ${longDay(day)}`} title="Plan a video here" onClick={() => setAdding({ day })}>
                              <Icon.Plus width={13} height={13} />
                            </button>
                          )}
                        </header>
                        {list.slice(0, MONTH_SHOWN).map((e) => card(e, "line"))}
                        {list.length > MONTH_SHOWN && (
                          <button
                            type="button"
                            className="pl-more"
                            onClick={() => {
                              setCursor(d);
                              setPref({ view: "week" });
                            }}
                          >
                            {`${list.length - MONTH_SHOWN} more`}
                          </button>
                        )}
                        {over === day && drag && ghost && <Ghost {...ghost} />}
                      </section>
                    );
                  })}
                </div>
                {phone && (
                  <section className="pl-agenda" aria-label={longDay(picked)}>
                    <h2>{longDay(picked)}</h2>
                    {(byDay.get(picked) ?? []).map((e) => card(e, "card"))}
                    {!byDay.get(picked)?.length && <p className="vh-mut">{picked < today ? "Nothing went out." : "Nothing planned."}</p>}
                    {picked >= today && (
                      <Btn onClick={() => setAdding({ day: picked })}>
                        <Icon.Plus width={14} height={14} /> Plan a video this day
                      </Btn>
                    )}
                  </section>
                )}
              </>
            ) : (
              <div className="pl-week">
                {week.map((day) => {
                  const list = byDay.get(day) ?? [];
                  const d = dayDate(day);
                  const isPast = day < today;
                  return (
                    <section key={day} className={`pl-wday ${day === today ? "is-today" : ""} ${isPast ? "is-past" : ""} ${over === day ? (ghost?.ok ? "is-over" : "is-no") : ""}`} aria-label={longDay(day)} {...zone(day, () => void dropDay(day))}>
                      <header>
                        <span>{day === today ? "Today" : DOW[d.getDay()]}</span>
                        <b className="pl-n">{d.getDate()}</b>
                        {!isPast && (
                          <button type="button" className="pl-add" aria-label={`Plan a video on ${longDay(day)}`} title="Plan a video here" onClick={() => setAdding({ day })}>
                            <Icon.Plus width={13} height={13} />
                          </button>
                        )}
                      </header>
                      <div className="pl-wlist">
                        {list.map((e) => card(e, "card"))}
                        {over === day && drag && ghost && <Ghost {...ghost} />}
                        {!list.length && over !== day && <p className="pl-none">{isPast ? "Nothing went out" : "Open"}</p>}
                      </div>
                    </section>
                  );
                })}
              </div>
            )}
          </div>

          <aside className={`pl-tray ${over === "tray" ? "is-over" : ""}`} aria-label="Not scheduled yet" {...zone("tray", () => void dropTray())}>
            <div className="pl-tray-h">
              <h2>Not scheduled yet</h2>
              <span className="vh-mut vh-num">{tray.length}</span>
            </div>
            {over === "tray" && drag?.draft.scheduledAt ? <p className="pl-tray-drop">Let go to take it off the calendar</p> : null}
            {tray.length ? (
              <div className="pl-tray-l">{tray.map((e) => card(e, "tray"))}</div>
            ) : (
              <p className="vh-mut">{entries.length ? "Every planned video has a time." : "Nothing planned yet. Approve an idea on Home, or add a video here."}</p>
            )}
            {tray.length > 0 && <p className="vh-mut pl-tray-tip">{phone ? "Tap one to give it a day and time." : "Drag one onto a day, or open it to pick a time."}</p>}
          </aside>
        </div>
      )}

      {open && <DraftSheet key={open.draftId} {...open} flash={flash} go={go} onClose={() => setOpen(null)} />}
      {adding && (
        <NewVideo
          personas={board.personas}
          first={channel === "all" ? board.personas[0].id : channel}
          day={adding.day}
          onClose={() => setAdding(null)}
          onMake={async (personaId, title) => {
            const draft = addDraft(personaId, { title, stage: "script" });
            if (!draft) return flash("That channel was deleted.", true);
            const { day } = adding;
            setAdding(null);
            setOpen({ personaId, draftId: draft.id });
            if (!day) return;
            const hit = liveDraft(draft.id);
            const spot = hit && landing({ ...hit, status: "planned" }, day, boardNow());
            if (!spot) return;
            if (!spot.ok) return flash(`It's planned, but not on that day. ${spot.text}`, true);
            tell(flash, await schedule(draft.id, spot.at));
            settle(draft.id, "");
          }}
        />
      )}
      {suggesting && <Suggest board={board} channelId={channel === "all" ? null : channel} hasPlans={entries.length > 0} flash={flash} onClose={() => setSuggesting(false)} />}
    </div>
  );
}

// --- pieces -------------------------------------------------------------------

/** What happens if you let go here: the time it takes, or why it can't. */
function Ghost({ at, ok, text }: { at: string; ok: boolean; text: string }) {
  return (
    <div className={`pl-ghost ${ok ? "" : "is-no"}`} aria-hidden>
      <b>{ok ? clock(at) : "Can't go here"}</b>
      <span>{text}</span>
    </div>
  );
}

interface EntryProps {
  e: PlanEntry;
  kind: Kind;
  now: number;
  video?: VideoRecord;
  landed: boolean;
  busy: boolean;
  dragging: boolean;
  /** More than one channel is showing, so say whose it is. */
  many: boolean;
  onOpen: () => void;
  drag?: { draggable: boolean; onDragStart: (ev: DragEvent) => void; onDragEnd: () => void };
}

function Entry({ e, kind, now, video, landed, busy, dragging, many, onOpen, drag }: EntryProps) {
  const st = entryState(e.persona, e.draft, now);
  const at = whenOf(e);
  const title = e.draft.title || "Untitled";
  const label = [title, e.persona.name, at ? `${dayText(at)}, ${clock(at)}` : "no time yet", st.text, "Open to edit"].join(". ");
  return (
    <button type="button" className={`pl-e is-${kind === "lane" ? "card" : kind} ${landed ? "is-landed" : ""} ${dragging ? "is-up" : ""} ${e.status === "published" ? "is-done" : ""}`} style={hueStyle(e.persona.hue)} aria-label={label} aria-busy={busy || undefined} title={`${title} on ${e.persona.name}: ${st.text}`} onClick={onOpen} {...drag}>
      {kind !== "line" && video && <Poster video={video} className="pl-e-p" />}
      <span className="pl-e-t">
        {kind === "line" && at && <time dateTime={at}>{shortClock(at)}</time>}
        {kind === "lane" && at && <time dateTime={at}>{`${dayText(at)}, ${clock(at)}`}</time>}
        {kind === "card" && at && <time dateTime={at}>{clock(at)}</time>}
        <b>{title}</b>
      </span>
      {kind === "line" ? (
        st.tone === "bad" || st.tone === "warn" || st.tone === "ok" ? <i className={`pl-pip is-${st.tone}`} aria-hidden /> : null
      ) : (
        <span className="pl-e-m">
          <span className={`pl-tone is-${st.tone || "plain"}`}>{busy ? "Saving" : st.text}</span>
          {many && <span className="pl-e-c">{e.persona.name}</span>}
        </span>
      )}
    </button>
  );
}

/** "6:00p": a month cell has no room for more. */
const shortClock = (iso: string) => {
  const d = new Date(iso);
  const h = d.getHours();
  return `${h % 12 || 12}:${String(d.getMinutes()).padStart(2, "0")}${h < 12 ? "a" : "p"}`;
};

function Ready({ personas }: { personas: Persona[] }) {
  const r = readiness(personas);
  if (!r.total) {
    return (
      <p className="vh-sub">
        {personas.length === 1 ? "This channel has no accounts yet, so nothing posts by itself. " : "These channels have no accounts yet, so nothing posts by itself. "}
        <a href="/apps/personas-studio">Add accounts</a>
      </p>
    );
  }
  const parts = [
    `${r.auto} of ${r.total} ${r.total === 1 ? "account" : "accounts"} ${r.auto === 1 ? "posts by itself" : "post by themselves"}`,
    r.inbox ? `${r.inbox} ${r.inbox === 1 ? "lands" : "land"} in a TikTok inbox to post with one tap` : "",
    r.connect ? `${r.connect} ${r.connect === 1 ? "needs" : "need"} connecting` : "",
    r.reminder ? `${r.reminder} ${r.reminder === 1 ? "is" : "are"} reminder only` : "",
  ].filter(Boolean);
  return (
    <p className="vh-sub">
      {`${parts.join(", ")}. `}
      <a href="/apps/personas-studio">{r.connect ? "Connect them" : "Manage accounts"}</a>
    </p>
  );
}

function BoardView({
  entries,
  over,
  drag,
  card,
  zone,
  dropStatus,
  phone,
}: {
  entries: PlanEntry[];
  over: string | null;
  drag: PlanEntry | null;
  card: (e: PlanEntry, kind: Kind) => React.ReactNode;
  zone: (key: string, drop: () => void) => object;
  dropStatus: (s: PlanStatus) => Promise<void>;
  phone: boolean;
}) {
  const [more, setMore] = useState(false);
  const DONE_SHOWN = 12;
  return (
    <>
      <div className="pl-board" tabIndex={0} role="group" aria-label="Planned videos by status">
        {PLAN_STATUSES.map((s) => {
          const list = entries.filter((e) => e.status === s.id);
          if (s.id === "published") list.sort((a, b) => (whenOf(b) ?? "").localeCompare(whenOf(a) ?? ""));
          const shown = s.id === "published" && !more ? list.slice(0, DONE_SHOWN) : list;
          return (
            <section key={s.id} className={`pl-lane is-${s.id} ${over === s.id ? "is-over" : ""} ${drag && s.id === "published" ? "is-shut" : ""}`} aria-label={`${s.label}, ${list.length}`} {...zone(s.id, () => void dropStatus(s.id))}>
              <header>
                <h2>{s.label}</h2>
                <span className="vh-num">{list.length}</span>
              </header>
              <div className="pl-lane-l">
                {over === s.id && drag && drag.status !== s.id && <p className="pl-lane-drop">{s.id === "published" ? "Only a real post counts. You'll be asked." : s.id === "scheduled" && !drag.draft.scheduledAt ? "You'll pick a time next" : s.id !== "scheduled" && drag.draft.scheduledAt ? `${s.label}, off the calendar` : s.label}</p>}
                {shown.map((e) => card(e, e.draft.scheduledAt || s.id === "published" ? "lane" : "tray"))}
                {list.length > shown.length && (
                  <button type="button" className="pl-more" onClick={() => setMore(true)}>
                    {`${list.length - shown.length} more`}
                  </button>
                )}
                {!list.length && !(over === s.id && drag) && <p className="pl-none">{LANE_EMPTY[s.id]}</p>}
              </div>
            </section>
          );
        })}
      </div>
      <p className="vh-mut pl-tray-tip">{phone ? "Open a video to change its status." : "Drag between columns, or open a video to change its status."}</p>
    </>
  );
}

const LANE_EMPTY: Record<PlanStatus, string> = {
  idea: "No loose ideas",
  planned: "Nothing waiting to be made",
  production: "Nothing being made",
  ready: "Nothing finished and waiting",
  scheduled: "Nothing on the calendar",
  published: "Nothing has gone out yet",
};

function NewVideo({ personas, first, day, onClose, onMake }: { personas: Persona[]; first: string; day: string | null; onClose: () => void; onMake: (personaId: string, title: string) => Promise<void> }) {
  const [channel, setChannel] = useState(first);
  const [title, setTitle] = useState("");
  const box = useRef<HTMLInputElement>(null);
  useEffect(() => box.current?.focus(), []);
  const make = () => void onMake(channel, title.trim());
  return (
    <Sheet
      title={day ? `New video, ${longDay(day)}` : "New video"}
      onClose={onClose}
      footer={
        <>
          <span className="pl-grow" />
          <Btn onClick={onClose}>Cancel</Btn>
          <Btn tone="hot" onClick={make}>
            Plan it
          </Btn>
        </>
      }
    >
      <form
        className="pl-form"
        onSubmit={(e) => {
          e.preventDefault();
          make();
        }}
      >
        <Field label="Title" hint="You can change this later. The hook, caption and video come next.">
          <input ref={box} className="vh-input" value={title} maxLength={120} placeholder="What is this video?" onChange={(e) => setTitle(e.target.value)} />
        </Field>
        <div className="vh-field">
          <span className="vh-field-l">Channel</span>
          <div className="pl-wrap">
            <Chips label="Channel" value={channel} onChange={setChannel} options={personas.map((p) => ({ id: p.id, label: p.name, hue: p.hue }))} />
          </div>
        </div>
      </form>
    </Sheet>
  );
}

type Outcome = { state: "wait" | "going" | "ok" | "bad"; text?: string };

function Suggest({ board, channelId, hasPlans, flash, onClose }: { board: Board; channelId: string | null; hasPlans: boolean; flash: PageProps["flash"]; onClose: () => void }) {
  // Worked out once: applying one changes the board, and the rest of the list must not shuffle under it.
  const [rows] = useState<SlotSuggestion[]>(() => suggestSchedule(board, { channelId }));
  const [on, setOn] = useState<Set<string>>(() => new Set(rows.map((r) => r.draftId)));
  const [out, setOut] = useState<Record<string, Outcome>>({});
  const [phase, setPhase] = useState<"pick" | "going" | "done">("pick");
  const names = useMemo(() => new Map(board.personas.flatMap((p) => p.drafts.map((d) => [d.id, { p, d }] as const))), [board]);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const apply = async () => {
    setPhase("going");
    let good = 0;
    const chosen = rows.filter((r) => on.has(r.draftId));
    setOut(Object.fromEntries(chosen.map((r) => [r.draftId, { state: "wait" } as Outcome])));
    for (const r of chosen) {
      // Closing the sheet stops at the one in hand; nothing after it is scheduled unseen.
      if (!alive.current) break;
      setOut((x) => ({ ...x, [r.draftId]: { state: "going" } }));
      const s = await schedule(r.draftId, r.at).catch((): Said => ({ ok: false, text: "That didn't go through. Try again." }));
      if (s.ok) good += 1;
      setOut((x) => ({ ...x, [r.draftId]: { state: s.ok ? "ok" : "bad", text: s.text } }));
    }
    setPhase("done");
    flash(good === chosen.length ? `${good} ${good === 1 ? "video is" : "videos are"} on the calendar.` : `${good} of ${chosen.length} are on the calendar.`, good < chosen.length);
  };

  return (
    <Sheet
      title="Suggested times"
      onClose={onClose}
      footer={
        rows.length ? (
          <>
            <span className="vh-mut pl-foot-t" aria-live="polite">
              {phase === "pick" ? `${on.size} of ${rows.length} chosen` : phase === "going" ? "Scheduling, one after another" : "Done"}
            </span>
            <span className="pl-grow" />
            {phase === "done" ? (
              <Btn tone="hot" onClick={onClose}>
                Close
              </Btn>
            ) : (
              <Btn tone="hot" disabled={!on.size || phase === "going"} onClick={() => void apply()}>
                {phase === "going" ? "Scheduling" : `Schedule ${on.size}`}
              </Btn>
            )}
          </>
        ) : undefined
      }
    >
      {!rows.length ? (
        <Empty title={hasPlans ? "Nothing needs a time" : "Nothing planned yet"}>{hasPlans ? "Every video past the idea stage already has a day and time. Move an idea to Planned and it shows up here." : "Approve an idea on Home or add a video, and times are suggested for it here."}</Empty>
      ) : (
        <ul className="pl-sug">
          {rows.map((r) => {
            const hit = names.get(r.draftId);
            const o = out[r.draftId];
            return (
              <li key={r.draftId} style={hueStyle(hit?.p.hue ?? 190)} className={o ? `is-${o.state}` : ""}>
                <label>
                  <input
                    type="checkbox"
                    checked={on.has(r.draftId)}
                    disabled={phase !== "pick"}
                    onChange={(e) =>
                      setOn((x) => {
                        const n = new Set(x);
                        if (e.target.checked) n.add(r.draftId);
                        else n.delete(r.draftId);
                        return n;
                      })
                    }
                  />
                  <span>
                    <b>{hit?.d.title || "Untitled"}</b>
                    <small>
                      <i aria-hidden />
                      {hit?.p.name ?? "Channel deleted"}
                    </small>
                  </span>
                  <span className="pl-sug-w">
                    <b>{`${dayText(r.at)}, ${clock(r.at)}`}</b>
                    <small>{r.why}</small>
                  </span>
                </label>
                {o && (
                  <p className={o.state === "bad" ? "pl-err" : "vh-mut"} role="status">
                    {o.state === "wait" ? "Waiting" : o.state === "going" ? "Scheduling" : o.text}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </Sheet>
  );
}
