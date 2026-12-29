"use client";

// ---------------------------------------------------------------------------
// Deal Scout › Watching — the owner's ask: saved searches that watch for you.
//
// A relay rack of listening channels: one strip per saved search with its
// trace of the last 14 checks on this device, when it was last looked at and
// how many listings are new since. "Check all" sends a scan bar down the rack
// as each one is searched again (the sweep across the free sources); any watch
// not looked at in 12 hours is checked by itself when this screen opens. It
// only checks while Deal Scout is open — it never texts or emails anyone, and
// the screen says so.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useRef, useState } from "react";
import { markSeen, recordCheck, saveSearch, type DealBoard, type SavedSearch } from "@/lib/money-deals/board";
import { cleanZip } from "@/lib/money-deals/sources";
import type { SweepRow } from "@/lib/money-deals/sweep";
import { agoText, categoryLabel, defaultLabel, DUE_HOURS, freshRows, isDue, rowKey, sweepParams, tracePoints, type WatchForm } from "@/lib/money-deals/watch";
import { reportCaught } from "@/lib/site-errors/client";
import { feed, useScout } from "../scout";
import { WatchlistAddDrawer } from "./WatchlistAddDrawer";
import { WatchlistReceiver } from "./WatchlistReceiver";
import { useWatchCache } from "./WatchlistCache";
import { useSizeClass } from "./StrategiesSize";
import "./Watchlist.css";

const pad = (n: number) => String(n).padStart(2, "0");

function Trace({ trace }: { trace: number[] }) {
  if (trace.length === 0) return <span className="wl-notrace">No checks on this device yet</span>;
  const pts = tracePoints(trace);
  const d = `M${pts.map(([x, y]) => `${x} ${y}`).join(" L")}`;
  const area = `${d} L${pts[pts.length - 1][0]} 40 L0 40 Z`;
  return (
    <svg className="wl-trace" viewBox="0 -4 200 48" preserveAspectRatio="none" role="img" aria-label={`New finds per check, last ${trace.length}: ${trace.join(", ")}`}>
      <line className="base" x1="0" y1="40" x2="200" y2="40" />
      <path className="ar" d={area} />
      <path className="ln" d={d} vectorEffect="non-scaling-stroke" pathLength={400} />
      {pts.map(([x, y], i) => (trace[i] ? <rect key={i} className={i === pts.length - 1 ? "last" : "pk"} x={x - 1.5} y={y - 1.5} width="3" height="3" /> : null))}
    </svg>
  );
}

type Scan = { running: boolean; at: number; total: number; label: string };

export function Watchlist() {
  const s = useScout();
  const { cache, record, clearFresh } = useWatchCache();
  const [selId, setSelId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [checking, setChecking] = useState<Set<string>>(new Set());
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [scan, setScan] = useState<Scan>({ running: false, at: -1, total: 0, label: "" });
  const [lastFull, setLastFull] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const { ref: pageRef, size } = useSizeClass<HTMLDivElement>(860, 1240);

  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(t);
  }, []);

  // The board as it is right now, for checks that finish after other changes.
  const boardRef = useRef<DealBoard>(s.board);
  boardRef.current = s.board;

  const searches = s.board.searches;
  const sel = searches.find((x) => x.id === selId) ?? searches[0] ?? null;
  const totalNew = searches.reduce((n, x) => n + x.newCount, 0);

  const check = useCallback(
    async (id: string, quiet = false): Promise<number | null> => {
      const w = boardRef.current.searches.find((x) => x.id === id);
      if (!w) return null;
      setChecking((c) => new Set(c).add(id));
      setErrors((e) => {
        if (!e[id]) return e;
        const next = { ...e };
        delete next[id];
        return next;
      });
      try {
        const r = await feed<{ rows: SweepRow[]; searched: number; partial: boolean }>(sweepParams(w));
        const rows = r.rows ?? [];
        const latest = boardRef.current.searches.find((x) => x.id === id) ?? w;
        const fresh = freshRows(latest, rows);
        const keys = rows.map(rowKey);
        s.change((b) => ({ ...b, searches: b.searches.map((x) => (x.id === id ? recordCheck(x, keys) : x)) }));
        record(id, rows, fresh.map(rowKey), r.searched ?? 0, !!r.partial);
        setNow(Date.now());
        if (!quiet) {
          const first = latest.checkedAt == null;
          s.say(
            first
              ? `${w.label}: first look — ${rows.length} listing${rows.length === 1 ? "" : "s"} saved as seen. Only newer ones count from now on.`
              : fresh.length
                ? `${w.label}: ${fresh.length} new since your last look.`
                : `${w.label}: nothing new. ${latest.seen.length} listings already seen.`,
          );
        }
        return fresh.length;
      } catch (err) {
        reportCaught(err, "deal-scout/watchlist/check");
        const msg = err instanceof Error ? err.message : "The search did not answer. Try again in a minute.";
        setErrors((e) => ({ ...e, [id]: msg }));
        if (!quiet) s.say(`${w.label}: ${msg}`, { tone: "error", action: { label: "Try again", run: () => void check(id) } });
        return null;
      } finally {
        setChecking((c) => {
          const next = new Set(c);
          next.delete(id);
          return next;
        });
      }
    },
    [s, record],
  );

  // Check several in turn, walking the scan bar down the rack.
  const scanning = useRef(false);
  const runScan = useCallback(
    async (ids: string[], label: string) => {
      if (scanning.current || ids.length === 0) return;
      scanning.current = true;
      let found = 0;
      let failed = 0;
      for (let i = 0; i < ids.length; i++) {
        setScan({ running: true, at: searches.findIndex((x) => x.id === ids[i]), total: ids.length, label });
        const n = await check(ids[i], true);
        if (n == null) failed++;
        else found += n;
      }
      scanning.current = false;
      setScan({ running: false, at: -1, total: 0, label: "" });
      setLastFull(Date.now());
      s.say(
        `${ids.length} search${ids.length === 1 ? "" : "es"} checked — ${found ? `${found} new found` : "nothing new since your last look"}${failed ? `; ${failed} did not answer` : ""}.`,
        failed ? { tone: "warn" } : undefined,
      );
    },
    [check, s, searches],
  );

  // On open: anything not looked at in 12 hours is checked now.
  const opened = useRef(false);
  useEffect(() => {
    if (opened.current) return;
    opened.current = true;
    const due = boardRef.current.searches.filter((x) => isDue(x)).map((x) => x.id);
    if (due.length) void runScan(due, "due");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const save = (f: WatchForm) => {
    const zip = f.zip.trim() ? cleanZip(f.zip) : null;
    const label = f.label.trim() || defaultLabel(f.app, f.category, zip, f.q);
    const res = saveSearch(boardRef.current, { app: f.app, label, zip, q: f.q.trim(), category: f.category });
    if (res.existed) {
      s.say("You already watch that search.", { tone: "warn" });
      return;
    }
    const added = res.board.searches[0];
    const undo = s.change((b) => (b.searches.some((x) => x.id === added.id) ? b : { ...b, searches: [added, ...b.searches] }));
    setAdding(false);
    setSelId(added.id);
    // The first look, once the board holding it has rendered.
    window.setTimeout(() => void check(added.id, true), 0);
    s.say(`Watching: ${label}. Taking a first look now.`, { action: { label: "Undo", run: undo } });
  };

  const seen = (w: SavedSearch) => {
    const was = w.newCount;
    const undo = s.change((b) => markSeen(b, w.id));
    clearFresh(w.id);
    s.say(`${w.label}: ${was} listing${was === 1 ? "" : "s"} marked seen.`, { action: { label: "Undo", run: undo } });
  };

  const remove = (w: SavedSearch) => {
    const undo = s.change((b) => ({ ...b, searches: b.searches.filter((x) => x.id !== w.id) }));
    if (selId === w.id) setSelId(null);
    s.say(`Stopped watching: ${w.label}`, { action: { label: "Undo", run: undo } });
  };

  const closeAdd = useCallback(() => setAdding(false), []);
  const rackRef = useRef<HTMLUListElement>(null);
  const scanTop = (() => {
    if (!scan.running || scan.at < 0) return null;
    const li = rackRef.current?.children[scan.at] as HTMLElement | undefined;
    return li ? li.offsetTop + li.offsetHeight - 1 : null;
  })();

  return (
    <div className="wl-page" ref={pageRef} data-size={size}>
      <section className="wl-head glass brk" aria-label="What is new">
        <div className="wl-big">
          <b className="num">{totalNew}</b>
          <p>
            <em>new since your last look</em>
            <br />
            across <em>{searches.length}</em> saved search{searches.length === 1 ? "" : "es"}
          </p>
        </div>
        <div className="wl-meter">
          <div className="row">
            <span className="mono">Rack scan</span>
            <span className="mono" aria-live="polite">
              {scan.running ? `${scan.label === "due" ? "Checking what is due" : "Scanning"} · ${scan.at + 1} of ${searches.length}` : lastFull ? `Last full check · ${agoText(new Date(lastFull).toISOString(), now)}` : "Checks itself while Deal Scout is open"}
            </span>
          </div>
          <div className="wl-rule" aria-hidden="true">
            {searches.map((x, i) => (
              <i key={x.id} className={x.newCount ? "hot" : undefined} style={{ left: `${searches.length > 1 ? (i / (searches.length - 1)) * 100 : 0}%` }} />
            ))}
            {scan.running && <span className="cur" style={{ left: `${searches.length > 1 ? (Math.max(0, scan.at) / (searches.length - 1)) * 100 : 0}%` }} />}
          </div>
          <p className="wl-note">
            Any watch not checked in {DUE_HOURS} hours is checked when you open this page, and whenever you press Check. It checks while Deal Scout is open — it does not text or email you.
          </p>
        </div>
        <div className="wl-hacts">
          <button
            type="button"
            className="btn primary"
            data-standout="rack-scan"
            disabled={scan.running || searches.length === 0}
            aria-busy={scan.running}
            onClick={() => void runScan(searches.map((x) => x.id), "all")}
          >
            {scan.running ? "Checking…" : "Check all now"}
          </button>
          <button type="button" className="btn" onClick={() => setAdding(true)}>
            + Watch a search
          </button>
        </div>
      </section>

      <section className="wl-rack glass brk" aria-label="Saved searches">
        <div className="phead">
          <h2>
            <i>01</i>Channels
          </h2>
          <span className="mono">{searches.length ? "Tap one to tune in" : "Nothing watched yet"}</span>
        </div>
        {searches.length === 0 ? (
          <div className="wl-empty">
            <b>No saved searches yet.</b>
            <p>Save a search once — a zip and a kind of deal, or a few words — and Deal Scout looks again every time you open it, telling you only what is new.</p>
            <button type="button" className="btn primary" onClick={() => setAdding(true)}>
              Watch a search
            </button>
          </div>
        ) : (
          <>
            <div className="wl-colh" aria-hidden="true">
              <span>Ch</span>
              <span>Watching</span>
              <span>Last {14} checks</span>
              <span className="c-l">Last checked</span>
              <span className="r">New</span>
              <span />
            </div>
            <ul className="wl-chs" ref={rackRef}>
              {searches.map((w, i) => {
                const busy = checking.has(w.id);
                const failed = errors[w.id];
                return (
                  <li
                    key={w.id}
                    className={`wl-ch${w.newCount ? " hot" : ""}${busy ? " checking" : ""}${failed ? " failed" : ""}`}
                    aria-current={sel?.id === w.id}
                  >
                    <span className="rowsweep" aria-hidden="true" />
                    <button type="button" className="wl-tune" onClick={() => setSelId(w.id)} aria-label={`${w.label}, ${w.newCount} new`}>
                      <span className="no mono">
                        <i />
                        {pad(i + 1)}
                      </span>
                      <span className="lb">
                        <b>{w.label}</b>
                        <span>
                          <em>{w.app === "property" ? "PROPERTY" : "DEALS"}</em>
                          {categoryLabel(w.app, w.category)}
                          {w.zip ? ` · ${w.zip}` : ""}
                          {w.q ? ` · “${w.q}”` : ""}
                        </span>
                      </span>
                      <span className="tr">
                        <Trace trace={cache[w.id]?.trace ?? []} />
                      </span>
                      <span className="lc">
                        <b>{busy ? "Checking…" : agoText(w.checkedAt, now)}</b>
                        {failed ? "Last check failed" : `since ${new Date(w.createdAt).toLocaleDateString("en-US", { month: "short", day: "numeric" })}`}
                      </span>
                      <span className="nw">
                        <b className="num">{w.newCount}</b>
                        <span>{w.newCount ? "NEW" : "NOTHING NEW"}</span>
                      </span>
                    </button>
                    <span className="go">
                      <button type="button" className="btn" onClick={() => void check(w.id)} disabled={busy || scan.running} aria-busy={busy}>
                        {busy ? "Checking…" : "Check now"}
                      </button>
                    </span>
                  </li>
                );
              })}
              {scanTop != null && <li className="wl-scanbar" style={{ top: scanTop }} aria-hidden="true" />}
            </ul>
          </>
        )}
      </section>

      <aside className="wl-recv glass brk" aria-label="Tuned channel" aria-live="polite">
        <div className="phead">
          <h2>
            <i>02</i>Receiver
          </h2>
          {sel && <span className="mono">Channel {pad(searches.indexOf(sel) + 1)}</span>}
        </div>
        {sel ? (
          <WatchlistReceiver
            w={sel}
            entry={cache[sel.id]}
            now={now}
            checking={checking.has(sel.id)}
            error={errors[sel.id] ?? null}
            onCheck={() => void check(sel.id)}
            onSeen={() => seen(sel)}
            onDelete={() => remove(sel)}
          />
        ) : (
          <div className="wl-rbody">
            <p className="wl-note">Watch a search and what it finds shows here — new listings first, each with a link to the listing.</p>
            <button type="button" className="btn" onClick={() => setAdding(true)}>
              + Watch a search
            </button>
          </div>
        )}
      </aside>

      <WatchlistAddDrawer open={adding} zip={s.zip} existing={searches} onClose={closeAdd} onSave={save} />
    </div>
  );
}
