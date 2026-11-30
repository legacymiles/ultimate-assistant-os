"use client";

// Daily views, with the reason behind each day: point at a day (or step to it
// with the arrow keys) and the posts that gained those views are listed.

import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { compact, dailyViews } from "@/lib/social-personas/studio";
import type { Persona, Post } from "@/lib/social-personas/types";
import { Btn, hueStyle } from "./ui";

const DAY = 86_400_000;
const H = 250;
const PAD = { l: 46, r: 6, t: 24, b: 28 };

export interface ChartPost {
  persona: Persona;
  post: Post;
}

export const postName = (p: Post): string => (p.title || p.hook || p.caption || "").trim().slice(0, 90) || "Untitled post";

/** The first millisecond of the window; the same arithmetic dailyViews uses. */
function windowStart(days: number, now: number): number {
  const end = new Date(now);
  end.setHours(23, 59, 59, 999);
  return end.getTime() - days * DAY + 1;
}

export function dayIndex(iso: string, days: number, now: number): number | null {
  const i = Math.floor((Date.parse(iso) - windowStart(days, now)) / DAY);
  return i >= 0 && i < days ? i : null;
}

function ticks(max: number): number[] {
  const raw = max / 3;
  const pow = 10 ** Math.floor(Math.log10(raw));
  const step = Math.max(1, [1, 2, 2.5, 5, 10].map((k) => k * pow).find((s) => s >= raw && Number.isInteger(s)) ?? Math.ceil(raw));
  const out = [0];
  while (out[out.length - 1] < max) out.push(out[out.length - 1] + step);
  return out;
}

export function DailyChart({ daily, posts, read, now }: { daily: number[]; posts: ChartPost[]; /** Days on which any account or post was read. */ read: Set<number>; now: number }) {
  const days = daily.length;
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(720);
  const [hover, setHover] = useState<number | null>(null);
  const [pin, setPin] = useState<number | null>(null);
  const [table, setTable] = useState(false);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.max(240, e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, [table]);

  const start = windowStart(days, now);
  const dateOf = (i: number) => new Date(start + i * DAY + DAY / 2);
  const short = (i: number) => dateOf(i).toLocaleDateString([], { month: "short", day: "numeric" });
  const long = (i: number) => dateOf(i).toLocaleDateString([], { weekday: "long", month: "long", day: "numeric" });
  const known = (i: number) => daily[i] > 0 || read.has(i);
  const valueText = (i: number) => (known(i) ? `${daily[i].toLocaleString()} ${daily[i] === 1 ? "view" : "views"}` : "Not read that day");

  const latest = useMemo(() => {
    for (let i = days - 1; i >= 0; i--) if (daily[i] > 0) return i;
    return days - 1;
  }, [daily, days]);
  const active = hover ?? pin ?? latest;

  const peak = useMemo(() => daily.indexOf(Math.max(...daily)), [daily]);
  const series = useMemo(() => posts.map((x) => ({ ...x, d: dailyViews([x.post], days, now) })).filter((x) => x.d.some((n) => n > 0)), [posts, days, now]);
  const movers = useMemo(() => series.filter((x) => x.d[active] > 0).sort((a, b) => b.d[active] - a.d[active]), [series, active]);

  const yTicks = ticks(Math.max(1, daily[peak] ?? 0));
  const top = yTicks[yTicks.length - 1];
  const inner = width - PAD.l - PAD.r;
  const plot = H - PAD.t - PAD.b;
  const band = inner / days;
  const bar = Math.max(1.5, Math.min(24, band - 2));
  const cx = (i: number) => PAD.l + band * (i + 0.5);
  const y = (n: number) => PAD.t + plot - (n / top) * plot;
  const every = Math.max(1, Math.ceil(days / Math.max(2, Math.floor(inner / 92))));

  const at = (e: PointerEvent) => {
    const r = box.current!.getBoundingClientRect();
    return Math.max(0, Math.min(days - 1, Math.floor((e.clientX - r.left - PAD.l) / band)));
  };
  const key = (e: KeyboardEvent) => {
    const to = e.key === "ArrowLeft" ? active - 1 : e.key === "ArrowRight" ? active + 1 : e.key === "Home" ? 0 : e.key === "End" ? days - 1 : null;
    if (to === null) return;
    e.preventDefault();
    setHover(null);
    setPin(Math.max(0, Math.min(days - 1, to)));
  };

  const barPath = (i: number) => {
    const h = Math.max(1.5, PAD.t + plot - y(daily[i]));
    const r = Math.min(4, bar / 2, h);
    const x = cx(i) - bar / 2;
    const base = PAD.t + plot;
    return `M${x},${base}V${base - h + r}Q${x},${base - h} ${x + r},${base - h}H${x + bar - r}Q${x + bar},${base - h} ${x + bar},${base - h + r}V${base}Z`;
  };

  return (
    <section className="an-daily" data-standout aria-label="Daily views">
      <header className="an-h">
        <div>
          <h2>Daily views</h2>
          <p className="vh-mut">Views land on the day they were read, and a post&apos;s first reading counts on the day it went up.</p>
        </div>
        <Btn size="sm" aria-pressed={table} onClick={() => setTable(!table)}>
          {table ? "Show the chart" : "Show as a table"}
        </Btn>
      </header>

      {table ? (
        <div className="an-tablebox" tabIndex={0} role="group" aria-label="Daily views, newest first">
          <table className="an-dtable">
            <thead>
              <tr>
                <th scope="col">Day</th>
                <th scope="col">Views</th>
              </tr>
            </thead>
            <tbody>
              {daily
                .map((_, i) => i)
                .reverse()
                .map((i) => (
                  <tr key={i}>
                    <th scope="row">{long(i)}</th>
                    <td className="vh-num">{known(i) ? daily[i].toLocaleString() : "Not read"}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="an-split">
          <div
            ref={box}
            className="an-plot"
            role="slider"
            tabIndex={0}
            aria-label="Day. Use the left and right arrow keys"
            aria-valuemin={0}
            aria-valuemax={days - 1}
            aria-valuenow={active}
            aria-valuetext={`${long(active)}: ${valueText(active)}${movers[0] ? `. Most from ${postName(movers[0].post)}` : ""}`}
            onKeyDown={key}
            onPointerMove={(e) => e.pointerType === "mouse" && setHover(at(e))}
            onPointerLeave={() => setHover(null)}
            onPointerDown={(e) => setPin(at(e))}
          >
            <svg width={width} height={H} viewBox={`0 0 ${width} ${H}`} aria-hidden>
              {yTicks.map((t) => (
                <g key={t}>
                  <line className={t === 0 ? "an-axis" : "an-grid"} x1={PAD.l} x2={width - PAD.r} y1={y(t)} y2={y(t)} />
                  <text className="an-tick" x={PAD.l - 9} y={y(t) + 3.5} textAnchor="end">
                    {top < 10_000 ? t.toLocaleString() : compact(t)}
                  </text>
                </g>
              ))}
              <line className="an-cross" x1={cx(active)} x2={cx(active)} y1={PAD.t - 6} y2={PAD.t + plot} />
              {daily.map((n, i) =>
                n > 0 ? (
                  <path key={i} className={`an-bar ${i === active ? "is-on" : ""}`} d={barPath(i)} />
                ) : read.has(i) ? (
                  <rect key={i} className="an-zero" x={cx(i) - bar / 2} y={PAD.t + plot - 1.5} width={bar} height={1.5} />
                ) : null,
              )}
              {daily.map((_, i) =>
                (days - 1 - i) % every === 0 ? (
                  <text key={i} className="an-tick" x={cx(i)} y={H - 8} textAnchor={i === days - 1 ? "end" : "middle"}>
                    {short(i)}
                  </text>
                ) : null,
              )}
              {peak !== active && daily[peak] > 0 && (
                <text className="an-peak" x={Math.max(PAD.l + 16, Math.min(width - PAD.r - 16, cx(peak)))} y={y(daily[peak]) - 7} textAnchor="middle">
                  {compact(daily[peak])}
                </text>
              )}
            </svg>
            <div className="an-tip" style={{ left: Math.max(58, Math.min(width - 62, cx(active))) }} aria-hidden>
              <b>{known(active) ? daily[active].toLocaleString() : "Not read"}</b>
              <span>{short(active)}</span>
            </div>
          </div>

          <div className="an-movers">
            <h3>{long(active)}</h3>
            <p className="an-movers-n">{valueText(active)}</p>
            {movers.length === 0 ? (
              <p className="vh-mut">{known(active) ? "Nothing gained views that day." : "No account was synced that day, so there is nothing to say about it."}</p>
            ) : (
              <ul>
                {movers.slice(0, 4).map((m) => (
                  <li key={`${m.persona.id}:${m.post.id}`} style={hueStyle(m.persona.hue)}>
                    <b className="vh-num">{compact(m.d[active])}</b>
                    <span>
                      {postName(m.post)}
                      <em>
                        <i className="an-dot" aria-hidden />
                        {m.persona.name}
                      </em>
                    </span>
                  </li>
                ))}
                {movers.length > 4 && <li className="vh-mut">and {movers.length - 4} more posts</li>}
              </ul>
            )}
          </div>
        </div>
      )}
      <p className="an-foot">A day with no mark wasn&apos;t read: it may have had views that show up on the next day that was.</p>
    </section>
  );
}

/** A channel's own days, small. The numbers beside it carry the values. */
export function Spark({ daily, hue }: { daily: number[]; hue: number }) {
  const max = Math.max(...daily);
  if (max <= 0) return <span className="vh-mut">Nothing read</span>;
  const w = 104;
  const h = 26;
  const pts = daily.map((n, i) => `${2 + (i / Math.max(1, daily.length - 1)) * (w - 4)},${h - 3 - (n / max) * (h - 6)}`);
  return (
    <svg className="an-spark" width={w} height={h} viewBox={`0 0 ${w} ${h}`} style={hueStyle(hue)} aria-hidden>
      <polyline points={pts.join(" ")} />
    </svg>
  );
}
