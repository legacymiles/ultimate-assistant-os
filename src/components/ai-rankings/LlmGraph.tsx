"use client";

// ---------------------------------------------------------------------------
// Cost vs intelligence — the live half of AI Rankings.
//
// The board next door is the owner's own judgement: typed in, rated by hand,
// kept until edited. This page is the opposite and deliberately so — it is the
// REGISTER. Every language model OpenRouter is serving right now, what it
// costs, how it scores, when it landed. Nothing is stored, so nothing can go
// stale; opening the page IS the refresh.
//
// Three things the owner asked for, and where each one lives:
//
//   "free llms a certain color so i can spot them easier"
//        the free lane and FREE_INK in LlmScatter, the Free only chip, and the
//        free count in the stat row. On a field of 363 models, a dozen are
//        free — so free gets the one channel the eye reads unprompted.
//   "when i click it i can see the date it was released on openrouter"
//        LlmModelFacts, first block, before price and before scores.
//   "auto updated"
//        read-through from /api/ai-rankings/llm-graph on a half-hour cache,
//        plus a Refresh button for when half an hour is too long to wait.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useMemo, useState } from "react";
import { Icon } from "../icons";
import { SlideOver, Toggle } from "./parts";
import { prefersReducedMotion } from "./Leaderboard";
import { FREE_INK, PAID_INK, listedOn, money, tokens } from "./format";
import { LlmCurves } from "./LlmCurves";
import { AnimatedGridPattern } from "../ui/animated-grid-pattern";
import { LlmModelFacts } from "./LlmModelFacts";
import { NumberTicker } from "../ui/number-ticker";
import { METRICS, metricOf } from "@/lib/llm-graph/metrics";
import { FRESH_DAYS, OUTPUT_SHARE } from "@/lib/llm-graph/normalize";
import {
  NO_FILTERS,
  applyFilters,
  bestValue,
  filtersActive,
  sortPoints,
  vendorsOf,
  type GraphFilters,
  type SortKey,
} from "@/lib/llm-graph/filters";
import { frontierOf } from "@/lib/llm-graph/plot";
import {
  DEFAULT_TASK,
  DIM_INK,
  MAKER_INKS,
  TASK_SIZES,
  buildCurves,
  costPerTask,
  taskMoney,
  taskOf,
} from "@/lib/llm-graph/families";
import type { GraphPayload } from "@/lib/llm-graph/types";

type Status = "loading" | "ready" | "error";

/** The page introducing itself. Every item is a real control further down. */
const RAIL: { icon: keyof typeof Icon; label: string; line: string; to: string }[] = [
  { icon: "Target", label: "Cost per task", line: "What one real job costs to run", to: "chart" },
  { icon: "Cash", label: "Free models", line: "In green, in their own lane at $0", to: "controls" },
  { icon: "Sparkles", label: "Just dropped", line: `Anything listed in ${FRESH_DAYS} days`, to: "controls" },
  { icon: "Layers", label: "One line per maker", line: "What the next tier up buys you", to: "chart" },
  { icon: "Settings", label: "Swap the axis", line: "Intelligence, coding, legal, cyber…", to: "axis" },
  { icon: "Database", label: "Table view", line: "The same models as sortable rows", to: "controls" },
];

const WITHIN: { v: number; label: string }[] = [
  { v: 0, label: "Any time" },
  { v: 7, label: "7 days" },
  { v: 30, label: "30 days" },
  { v: 90, label: "90 days" },
];

const SORTS: { v: SortKey; label: string }[] = [
  { v: "score", label: "Score" },
  { v: "price", label: "Price" },
  { v: "new", label: "Listed" },
  { v: "context", label: "Context" },
  { v: "name", label: "Model" },
];

/** Control chrome: 44 px tall, 15 px type. Nothing on this page is smaller. */
const CONTROL =
  "min-h-11 rounded-[10px] border border-white/10 bg-white/[0.045] px-3 text-[15px] text-ink transition hover:bg-white/[0.075] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand";

const BUTTON_PRIMARY =
  "inline-flex min-h-14 min-w-[180px] items-center justify-center gap-2 rounded-[12px] bg-brand-2 px-6 text-[17px] font-semibold text-white transition hover:bg-brand-press active:scale-[0.98] disabled:opacity-60";

/**
 * The same size and weight, outlined rather than filled.
 *
 * "Refresh from OpenRouter" is on the page in every state, so the error and
 * empty states adding their own filled button put two primaries on one screen
 * — and two primaries means neither is. These stay just as big and just as
 * obvious; they only stop competing for the accent.
 */
const BUTTON_SECOND =
  "inline-flex min-h-14 min-w-[180px] items-center justify-center gap-2 rounded-[12px] border border-white/15 bg-white/[0.045] px-6 text-[17px] font-semibold text-ink transition hover:bg-white/[0.085] active:scale-[0.98] disabled:opacity-60";

function StatTile({
  label,
  value,
  note,
  ink,
}: {
  label: string;
  value: number;
  note: string;
  ink?: string;
}) {
  return (
    <div className="rounded-[14px] border border-white/10 bg-white/[0.045] p-4">
      <p className="text-[15px] text-ink-muted">{label}</p>
      <p className="mt-1.5 text-[34px] font-light leading-none tracking-tight">
        {/* The one sourced component on the page: @magicui/number-ticker. */}
        <NumberTicker value={value} className="tabular-nums" style={{ color: ink ?? "var(--color-ink)" }} />
      </p>
      <p className="mt-2 text-[15px] leading-snug text-ink-faint">{note}</p>
    </div>
  );
}

export function LlmGraph() {
  const [payload, setPayload] = useState<GraphPayload | null>(null);
  const [status, setStatus] = useState<Status>("loading");
  const [metric, setMetric] = useState(METRICS[0].id);
  const [filters, setFilters] = useState<GraphFilters>(NO_FILTERS);
  const [view, setView] = useState<"chart" | "table">("chart");
  const [sort, setSort] = useState<SortKey>("score");
  const [open, setOpen] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // The writer must not run before the reader has had its turn. Without this
  // the mount order is: read `?free=1`, then write the still-default state
  // back over it — and under React's development double-mount the second
  // read then sees the URL the first write flattened, so a shared link lost
  // its axis and its filters every time. Same guard, same reason, as
  // `urlReady` on the board next door.
  const [urlReady, setUrlReady] = useState(false);
  /** Which job the x-axis prices. Named on screen, so it can be argued with. */
  const [task, setTask] = useState(DEFAULT_TASK);
  /** Makers the reader asked to keep in colour. */
  const [pinned, setPinned] = useState<string[]>([]);
  /** The grid pattern animates squares; this is what switches them off. */
  const [still, setStill] = useState(true);

  const load = useCallback(async (fresh = false) => {
    if (fresh) setBusy(true);
    try {
      const res = await fetch(`/api/ai-rankings/llm-graph${fresh ? "?fresh=1" : ""}`, {
        cache: fresh ? "no-store" : "default",
      });
      const json = (await res.json()) as GraphPayload;
      setPayload(json);
      setStatus(json.points?.length ? "ready" : "error");
    } catch {
      setPayload(null);
      setStatus("error");
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => setStill(prefersReducedMotion()), []);

  // The axis and the filters belong in the URL. A graph is a thing you send
  // someone, and "look at this" has to carry which axis you were looking at.
  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    const y = p.get("y");
    if (y && METRICS.some((x) => x.id === y)) setMetric(y);
    const t = p.get("task");
    if (t && TASK_SIZES.some((x) => x.id === t)) setTask(t);
    const pin = p.get("pin");
    if (pin) setPinned(pin.split(",").filter(Boolean).slice(0, MAKER_INKS.length));
    setFilters((f) => ({
      ...f,
      freeOnly: p.get("free") === "1",
      openOnly: p.get("open") === "1",
      within: Number(p.get("within")) || 0,
      vendor: p.get("by") ?? "",
    }));
    setUrlReady(true);
  }, []);

  useEffect(() => {
    if (!urlReady) return;
    const p = new URLSearchParams(window.location.search);
    p.set("v", "graph");
    if (metric === METRICS[0].id) p.delete("y");
    else p.set("y", metric);
    if (filters.freeOnly) p.set("free", "1");
    else p.delete("free");
    if (filters.openOnly) p.set("open", "1");
    else p.delete("open");
    if (filters.within) p.set("within", String(filters.within));
    else p.delete("within");
    if (filters.vendor) p.set("by", filters.vendor);
    else p.delete("by");
    if (task === DEFAULT_TASK) p.delete("task");
    else p.set("task", task);
    if (pinned.length) p.set("pin", pinned.join(","));
    else p.delete("pin");
    window.history.replaceState(null, "", `${window.location.pathname}?${p.toString()}`);
  }, [metric, filters, urlReady, task, pinned]);

  const all = payload?.points ?? [];
  const m = metricOf(metric);
  const taskSize = useMemo(() => taskOf(task), [task]);
  /** What the x-axis measures. Every other number on the page uses this one. */
  const costOf = useMemo(() => (p: Parameters<typeof costPerTask>[0]) => costPerTask(p, taskSize), [taskSize]);
  const shown = useMemo(() => applyFilters(all, filters), [all, filters]);
  const scored = useMemo(() => shown.filter((p) => p.metrics[metric] !== undefined), [shown, metric]);
  const missing = useMemo(() => shown.filter((p) => p.metrics[metric] === undefined), [shown, metric]);
  /**
   * These tiles count what the graph DRAWS, not what the filters allow.
   *
   * They used to count `shown`, which is every model past the filters —
   * including the ones with no score for the chosen metric, which the chart
   * cannot place and so does not draw. The result was a tile reading
   * "Free to use 11" above a lane containing six dots, and "Just dropped 36"
   * above twenty rings. Both numbers were true of something, but not of the
   * picture underneath them, and a number that disagrees with the chart it
   * labels is worse than no number.
   *
   * So each tile counts the plotted ones and says how many more it is not
   * showing, rather than quietly folding the two together.
   */
  const freeCount = useMemo(() => scored.filter((p) => p.tier === "free").length, [scored]);
  const freeUnscored = useMemo(() => missing.filter((p) => p.tier === "free").length, [missing]);
  const freshCount = useMemo(() => scored.filter((p) => p.ageDays <= FRESH_DAYS).length, [scored]);
  const freshUnscored = useMemo(() => missing.filter((p) => p.ageDays <= FRESH_DAYS).length, [missing]);
  const value = useMemo(() => bestValue(scored, metric, 0.9, costOf), [scored, metric, costOf]);
  /**
   * One curve per maker, over what is on screen.
   *
   * Unlike the frontier below, this IS computed inside the filters, and
   * rightly: "Anthropic's line" is a statement about the models you are
   * looking at, not a claim about the whole market, and a line drawn through
   * models the filter has hidden would pass through empty space.
   */
  const curves = useMemo(
    () => buildCurves(scored, { metric, task: taskSize, pinned }),
    [scored, metric, taskSize, pinned],
  );
  const makers = useMemo(() => curves.filter((c) => c.named).slice().reverse(), [curves]);
  /**
   * The chip row: the five makers in colour, then the biggest of the ones that
   * are not.
   *
   * Offering only the coloured five made the row decorative -- every chip was
   * already pinned in effect, so pressing one changed nothing. The point of a
   * pin is to pull a maker OUT of the grey crowd, so the crowd has to be on
   * the row to be pulled from.
   */
  const chips = useMemo(() => {
    const lit = curves.filter((c) => c.named).slice().reverse();
    const quiet = curves
      .filter((c) => !c.named && c.all.length > 1)
      .sort((a, b) => b.all.length - a.all.length || a.label.localeCompare(b.label))
      .slice(0, 6);
    return [...lit, ...quiet];
  }, [curves]);
  /**
   * The best-value frontier, over the whole field rather than the filter.
   *
   * "Nothing is both cheaper and better than this" is a claim about every
   * model on OpenRouter, so narrowing the view must not restate it: computed
   * inside `Free only`, it crowned four free models as best value when all
   * they had beaten was each other. Only the variant filter is applied first,
   * because that one decides what counts as a distinct product at all — with
   * batch listings hidden, a model should not lose its badge to its own
   * half-price twin.
   */
  const field = useMemo(
    () => applyFilters(all, { ...NO_FILTERS, showVariants: filters.showVariants }),
    [all, filters.showVariants],
  );
  // Cheapest first, which is rung order on both the chart and the rail.
  const frontList = useMemo(() => frontierOf(field, metric, costOf), [field, metric, costOf]);
  const front = useMemo(() => new Set(frontList.map((p) => p.id)), [frontList]);
  const frontHere = useMemo(() => scored.filter((p) => front.has(p.id)).length, [scored, front]);
  const vendors = useMemo(() => vendorsOf(all).filter((v) => v.count > 2), [all]);
  const rows = useMemo(() => sortPoints(shown, sort, metric), [shown, sort, metric]);
  const picked = all.find((p) => p.id === open) ?? null;
  // Coverage, printed beside the axis: whichever metric is chosen, most of
  // OpenRouter has no number for it, and a thin cloud must never be left to
  // imply the field itself is small.
  const coverage = useMemo(() => all.filter((p) => p.metrics[metric] !== undefined).length, [all, metric]);

  return (
    <section data-rail="llm-graph" className="relative mx-auto max-w-[1320px] px-4 pb-28 pt-8 sm:px-6">
      {/* The light the glass floats on — glass over a flat fill is grey plastic. */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[560px]"
        style={{ background: "radial-gradient(900px 440px at 16% -12%, #1d1b4b 0%, transparent 64%)" }}
      />

      <header className="max-w-3xl">
        <h1 className="text-[clamp(2rem,4vw,3.5rem)] font-light leading-[1.05] tracking-[-0.03em] text-ink">
          Cost vs intelligence
        </h1>
        <p className="mt-4 text-[19px] leading-relaxed text-ink-muted">
          Every language model OpenRouter serves, placed by what it costs and how it scores. Read live
          from OpenRouter — nothing here is saved, so nothing here goes out of date.
        </p>
      </header>

      {/* ----- Feature Rail: the page saying what it can do --------------- */}
      <nav aria-label="What this page does" className="mt-8 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
        {RAIL.map((r) => {
          const Glyph = Icon[r.icon];
          return (
            <a
              key={r.label}
              href={`#${r.to}`}
              className="flex min-h-11 items-start gap-3 rounded-[14px] border border-white/10 bg-white/[0.045] px-3.5 py-3 transition hover:border-white/20 hover:bg-white/[0.075]"
            >
              <Glyph width={19} height={19} className="mt-0.5 shrink-0 text-brand" aria-hidden="true" />
              <span>
                <span className="block text-[15px] font-semibold leading-tight text-ink">{r.label}</span>
                <span className="mt-0.5 block text-[15px] leading-snug text-ink-faint">{r.line}</span>
              </span>
            </a>
          );
        })}
      </nav>

      {/* ----- the numbers ----------------------------------------------- */}
      <div data-component="@magicui/number-ticker" className="mt-7 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatTile
          label="On the graph"
          value={scored.length}
          note={`of ${shown.length} models shown · ${coverage} of ${all.length} have a score for ${m.short.toLowerCase()}`}
        />
        <StatTile
          label="Free to use"
          value={freeCount}
          ink={FREE_INK}
          note={
            freeCount
              ? freeUnscored
                ? `$0 in, $0 out — in the green lane at the far left. ${freeUnscored} more cost nothing but have no ${m.short.toLowerCase()} score, so they are named below instead.`
                : "$0 in, $0 out — the green lane at the far left"
              : freeUnscored
                ? `${freeUnscored} free ${freeUnscored === 1 ? "model matches" : "models match"}, but ${freeUnscored === 1 ? "it has" : "none has"} a score for ${m.short.toLowerCase()} — named below, not plotted`
                : "No free model matches these filters"
          }
        />
        <StatTile
          label="Just dropped"
          value={freshCount}
          note={
            freshCount
              ? freshUnscored
                ? `Listed on OpenRouter within ${FRESH_DAYS} days and ringed on the graph. ${freshUnscored} more are as new but have no score yet.`
                : `Listed on OpenRouter within ${FRESH_DAYS} days`
              : freshUnscored
                ? `${freshUnscored} ${freshUnscored === 1 ? "model is" : "models are"} this new, but ${freshUnscored === 1 ? "it has" : "none has"} a score for ${m.short.toLowerCase()} — named below, not plotted`
                : `Nothing here was listed within ${FRESH_DAYS} days`
          }
        />
        <StatTile
          label="Best value"
          value={frontHere}
          note={
            frontHere === front.size
              ? "Models nothing beats on both price and score"
              : `Of ${front.size} across the whole field — nothing beats them on both price and score`
          }
        />
      </div>

      {/* ----- the axis, and the refresh --------------------------------- */}
      <div
        id="axis"
        className="mt-8 scroll-mt-24 rounded-[18px] border border-white/10 bg-white/[0.045] p-4 sm:p-5"
      >
        <div className="flex flex-wrap items-end gap-x-6 gap-y-4">
          <label className="min-w-[260px] flex-1">
            <span className="block text-[15px] font-semibold text-ink">Up the side</span>
            <span className="mt-0.5 block text-[15px] text-ink-faint">What &ldquo;better&rdquo; means here</span>
            <select
              value={metric}
              onChange={(e) => setMetric(e.target.value)}
              className={`${CONTROL} mt-2 w-full appearance-none bg-[#11131c]`}
            >
              {METRICS.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.label}
                </option>
              ))}
            </select>
          </label>
          <p className="max-w-md flex-1 text-[15px] leading-snug text-ink-muted">
            {m.hint}.{" "}
            <span className="text-ink-faint">
              Published by {m.source}. {coverage} of {all.length} models have this number; the rest are
              named below rather than plotted at a guess.
            </span>
          </p>
          <button type="button" data-primary onClick={() => void load(true)} disabled={busy} className={`ml-auto ${BUTTON_PRIMARY}`}>
            <Icon.Refresh width={18} height={18} aria-hidden="true" className={busy ? "animate-spin" : ""} />
            {busy ? "Reading…" : "Refresh from OpenRouter"}
          </button>
        </div>

        {/* ----- filters and view ---------------------------------------- */}
        <div
          id="controls"
          className="mt-5 flex scroll-mt-24 flex-wrap items-center gap-2 border-t border-white/10 pt-4"
        >
          <label className="relative mr-1 min-w-[200px] flex-1 sm:max-w-xs">
            <span className="sr-only">Search models</span>
            <Icon.Search
              width={16}
              height={16}
              aria-hidden="true"
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted"
            />
            <input
              value={filters.query}
              onChange={(e) => setFilters((f) => ({ ...f, query: e.target.value }))}
              placeholder="Search a model…"
              className={`${CONTROL} w-full pl-10 placeholder:text-ink-faint`}
            />
          </label>
          <Toggle on={filters.freeOnly} onClick={() => setFilters((f) => ({ ...f, freeOnly: !f.freeOnly }))}>
            Free only
          </Toggle>
          <Toggle on={filters.openOnly} onClick={() => setFilters((f) => ({ ...f, openOnly: !f.openOnly }))}>
            Open weights
          </Toggle>
          <Toggle
            on={filters.showVariants}
            onClick={() => setFilters((f) => ({ ...f, showVariants: !f.showVariants }))}
          >
            Show batch prices
          </Toggle>
          <label className="inline-flex items-center gap-2">
            <span className="text-[15px] text-ink-muted">Listed</span>
            <select
              value={filters.within}
              onChange={(e) => setFilters((f) => ({ ...f, within: Number(e.target.value) }))}
              className={`${CONTROL} appearance-none bg-[#11131c]`}
            >
              {WITHIN.map((w) => (
                <option key={w.v} value={w.v}>
                  {w.label}
                </option>
              ))}
            </select>
          </label>
          <label className="inline-flex items-center gap-2">
            <span className="text-[15px] text-ink-muted">Maker</span>
            <select
              value={filters.vendor}
              onChange={(e) => setFilters((f) => ({ ...f, vendor: e.target.value }))}
              className={`${CONTROL} appearance-none bg-[#11131c]`}
            >
              <option value="">Everyone</option>
              {vendors.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.id} ({v.count})
                </option>
              ))}
            </select>
          </label>
          {filtersActive(filters) && (
            <button
              type="button"
              onClick={() => setFilters(NO_FILTERS)}
              className="min-h-11 rounded-[10px] px-3 text-[15px] text-ink-muted underline-offset-4 transition hover:text-ink hover:underline"
            >
              Clear filters
            </button>
          )}
          <div role="group" aria-label="View" className="ml-auto flex rounded-[10px] border border-white/10 p-1">
            {(["chart", "table"] as const).map((v) => (
              <button
                key={v}
                type="button"
                aria-pressed={view === v}
                onClick={() => setView(v)}
                className={`min-h-11 rounded-[8px] px-4 text-[15px] font-medium transition ${
                  view === v ? "bg-brand/20 text-ink" : "text-ink-muted hover:text-ink"
                }`}
              >
                {v === "chart" ? "Graph" : "Table"}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* ----- the answer, as a headline --------------------------------- */}
      {status === "ready" && curves.length > 0 && (
        <>
          <h2 className="mt-6 max-w-4xl text-[clamp(1.75rem,3.4vw,2.875rem)] font-light leading-[1.08] tracking-[-0.03em]">
            What does the{" "}
            <span
              className="bg-gradient-to-r from-[#a5b4fc] to-[#10b981] bg-clip-text font-semibold text-transparent"
            >
              next tier up
            </span>{" "}
            buy you?
          </h2>
          <p className="mt-2 max-w-[70ch] text-[17px] leading-relaxed text-ink-muted">
            One line per maker: the best {m.short.toLowerCase()} they will sell you at each price, over what
            one real job costs. A hollow dot under a line is a model that cost more than a cheaper one by the
            same maker and scored no better.
          </p>
        </>
      )}

      {/* ----- what a task is, which decides every number across ---------- */}
      {status === "ready" && curves.length > 0 && (
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <div
            role="group"
            aria-label="How big is one task"
            // rounded-full on a row that wraps draws one enormous lozenge
            // around three stacked pills; the radius only reads as a pill
            // while the row IS a row.
            className="inline-flex flex-wrap gap-1.5 rounded-[24px] border border-white/10 bg-white/[0.05] p-1.5 sm:rounded-full"
          >
            {TASK_SIZES.map((t) => {
              const on = t.id === task;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTask(t.id)}
                  aria-pressed={on}
                  className={`min-h-11 rounded-full px-4 text-[15px] transition ${
                    on
                      ? "bg-brand font-semibold text-white shadow-[0_8px_26px_-12px_rgba(79,70,229,1)]"
                      : "text-ink-muted hover:bg-white/[0.06] hover:text-ink"
                  }`}
                >
                  {t.label}
                  <span className={on ? "ml-2 text-white/70" : "ml-2 text-ink-faint"}>{t.hint}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* ----- who is in colour ------------------------------------------- */}
      {status === "ready" && chips.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span className="inline-flex min-h-11 items-center gap-2 rounded-full border border-white/12 bg-white/[0.04] px-4 text-[15px] text-ink">
            <span className="h-3 w-3 rounded-full" style={{ background: FREE_INK }} aria-hidden="true" />
            Free · {freeCount}
          </span>
          {chips.map((c) => {
            const on = pinned.includes(c.vendor);
            const say = on
              ? `${c.label} is pinned in colour \u2014 press to let it go`
              : c.named
                ? `Pin ${c.label} so it keeps its colour`
                : `Put ${c.label} in colour`;
            return (
              <button
                key={c.vendor}
                type="button"
                onClick={() =>
                  setPinned((prev) =>
                    prev.includes(c.vendor)
                      ? prev.filter((v) => v !== c.vendor)
                      : [...prev, c.vendor].slice(-MAKER_INKS.length),
                  )
                }
                aria-pressed={on}
                title={say}
                className={`inline-flex min-h-11 items-center gap-2 rounded-full border px-4 text-[15px] transition ${
                  on
                    ? "border-white/35 bg-white/[0.1] text-ink"
                    : c.named
                      ? "border-white/12 bg-white/[0.04] text-ink"
                      : "border-white/10 bg-white/[0.02] text-ink-muted hover:bg-white/[0.06] hover:text-ink"
                }`}
              >
                <span className="h-3 w-3 rounded-full" style={{ background: c.ink }} aria-hidden="true" />
                {c.label}
                <span className="text-ink-faint">{c.all.length}</span>
                <span className="sr-only">{say}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* ----- the answer, in a sentence --------------------------------- */}
      {status === "ready" && value && (
        <p className="mt-3 max-w-3xl text-[17px] leading-relaxed">
          <span className="text-ink-muted">Best value right now: </span>
          <button
            type="button"
            onClick={() => setOpen(value.pick.id)}
            className="font-semibold text-ink underline decoration-brand decoration-2 underline-offset-4 transition hover:decoration-ink"
          >
            {value.pick.name}
          </button>
          <span className="text-ink-muted">
            {" "}
            — {m.short.toLowerCase()} {value.pick.metrics[metric]} against {value.leader.name}&apos;s{" "}
            {value.leader.metrics[metric]}, at {taskMoney(costOf(value.pick))} a task against{" "}
            {taskMoney(costOf(value.leader))} — {value.savesPct}% less.
          </span>
        </p>
      )}

      {/* ----- the graph ------------------------------------------------- */}
      <div id="chart" className="mt-4 scroll-mt-24">
        {status === "loading" && (
          <div className="flex h-[420px] items-center justify-center rounded-[18px] border border-white/10 bg-white/[0.03]">
            <p className="text-[17px] text-ink-muted">Reading OpenRouter…</p>
          </div>
        )}

        {status === "error" && (
          <div className="rounded-[18px] border border-white/10 bg-white/[0.045] px-6 py-16 text-center">
            <p className="text-[19px] text-ink">Couldn&apos;t reach OpenRouter</p>
            <p className="mx-auto mt-2 max-w-md text-[15px] leading-relaxed text-ink-muted">
              This page reads the model list live and keeps no copy of it, so there is nothing to show
              until openrouter.ai answers.
              {payload?.stale && <span className="block mt-1 text-ink-faint">{payload.stale}</span>}
            </p>
            <button type="button" onClick={() => void load(true)} disabled={busy} className={`mt-5 ${BUTTON_SECOND}`}>
              <Icon.Refresh width={18} height={18} aria-hidden="true" className={busy ? "animate-spin" : ""} />
              {busy ? "Reading…" : "Try again"}
            </button>
          </div>
        )}

        {status === "ready" && view === "chart" && (
          /* Glass needs a light behind it or it reads as grey plastic, so the
             plot sits on a real pattern rather than a flat fill. */
          <div className="relative overflow-hidden rounded-[24px] border border-white/10 bg-gradient-to-b from-white/[0.065] to-white/[0.028] p-3 shadow-[0_1px_0_rgba(255,255,255,0.1)_inset,0_30px_70px_-40px_rgba(79,70,229,0.55)] sm:p-4">
            <AnimatedGridPattern
              data-component="@magicui/animated-grid-pattern"
              width={52}
              height={52}
              /* The squares are the motion. Reduced motion keeps the ruled
                 grid and drops them, rather than dropping the texture. */
              numSquares={still ? 0 : 26}
              maxOpacity={0.09}
              duration={5}
              className="absolute inset-0 h-full w-full text-brand [mask-image:radial-gradient(520px_circle_at_center,white,transparent)] stroke-white/[0.05] fill-white/[0.03]"
            />
            <div className="relative">
              {shown.length ? (
                <LlmCurves
                  points={shown}
                  curves={curves}
                  metric={metric}
                  task={taskSize}
                  onPick={(p) => setOpen(p.id)}
                  activeId={open ?? undefined}
                />
              ) : (
                <div className="px-6 py-20 text-center">
                  <p className="text-[19px] text-ink">No model matches these filters</p>
                  <p className="mx-auto mt-2 max-w-sm text-[15px] leading-relaxed text-ink-muted">
                    There are {all.length} language models on OpenRouter right now. Widen the filters to see
                    them.
                  </p>
                  <button type="button" onClick={() => setFilters(NO_FILTERS)} className={`mt-5 ${BUTTON_SECOND}`}>
                    Clear the filters
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {status === "ready" && view === "table" && (
          <div className="overflow-x-auto rounded-[18px] border border-white/10">
            <table className="w-full min-w-[820px] border-collapse text-[15px]">
              <caption className="sr-only">
                {shown.length} models with {m.label}, price per million tokens, what one {taskSize.noun}{" "}
                costs to run, the date each was listed on OpenRouter, and its context window
              </caption>
              <thead>
                <tr className="border-b border-white/10 bg-white/[0.045] text-left">
                  {SORTS.map((s) => (
                    <th key={s.v} scope="col" className="px-4 py-2 font-semibold">
                      <button
                        type="button"
                        onClick={() => setSort(s.v)}
                        aria-pressed={sort === s.v}
                        className={`min-h-11 text-[15px] transition ${
                          sort === s.v
                            ? "text-ink underline decoration-brand decoration-2 underline-offset-4"
                            : "text-ink-muted hover:text-ink"
                        }`}
                      >
                        {s.v === "score" ? m.short : s.label}
                        <span className="sr-only"> — sort by this</span>
                      </button>
                    </th>
                  ))}
                  <th scope="col" className="px-4 py-2 text-[15px] font-semibold text-ink-muted">
                    Per task
                  </th>
                  <th scope="col" className="px-4 py-2 text-[15px] font-semibold text-ink-muted">
                    Cost
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((p) => (
                  <tr key={p.id} className="border-b border-white/5 transition hover:bg-white/[0.045]">
                    <td className="px-4 py-2 tabular-nums">
                      {p.metrics[metric] ?? <span className="text-ink-faint">not scored</span>}
                    </td>
                    <td
                      className="px-4 py-2 tabular-nums"
                      style={{ color: p.tier === "free" ? FREE_INK : undefined }}
                    >
                      {money(p.blended)}
                    </td>
                    <td className="px-4 py-2 tabular-nums text-ink-muted">{listedOn(p.listedAt)}</td>
                    <td className="px-4 py-2 tabular-nums text-ink-muted">{tokens(p.context)}</td>
                    <td className="px-4 py-2">
                      <button
                        type="button"
                        onClick={() => setOpen(p.id)}
                        className="min-h-11 text-left text-[15px] font-medium text-ink underline-offset-4 hover:underline"
                      >
                        {p.name}
                      </button>
                    </td>
                    <td
                      className="px-4 py-2 tabular-nums"
                      style={{ color: p.tier === "free" ? FREE_INK : undefined }}
                    >
                      {taskMoney(costOf(p))}
                    </td>
                    <td className="px-4 py-2">
                      <span style={{ color: p.tier === "free" ? FREE_INK : PAID_INK }}>
                        {p.tier === "free" ? "Free" : "Paid"}
                      </span>
                      {p.openWeights && <span className="text-ink-muted"> · Open</span>}
                      {p.ageDays <= FRESH_DAYS && <span className="text-ink-muted"> · New</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!rows.length && (
              <div className="px-6 py-16 text-center">
                <p className="text-[19px] text-ink">No model matches these filters</p>
                <p className="mt-2 text-[15px] text-ink-muted">
                  {all.length} language models are listed on OpenRouter right now.
                </p>
                <button type="button" onClick={() => setFilters(NO_FILTERS)} className={`mt-5 ${BUTTON_SECOND}`}>
                  Clear the filters
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* ----- legend: identity is never colour alone -------------------- */}
      {status === "ready" && view === "chart" && shown.length > 0 && (
        <ul className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-2.5 text-[15px] text-ink-muted">
          <li className="flex items-center gap-2">
            <span className="h-3.5 w-3.5 rounded-full" style={{ background: FREE_INK }} aria-hidden="true" />
            Free to use
          </li>
          {makers.map((c) => (
            <li key={`key-${c.vendor}`} className="flex items-center gap-2">
              <span className="h-0 w-6 border-t-[3px]" style={{ borderColor: c.ink }} aria-hidden="true" />
              {c.label}
            </li>
          ))}
          <li className="flex items-center gap-2">
            <span className="h-4 w-4 rounded-full border" style={{ borderColor: "#6366f166" }} aria-hidden="true" />
            Ring means new in {FRESH_DAYS} days
          </li>
          <li className="flex items-center gap-2">
            <span
              className="h-3.5 w-3.5 rounded-full border-2 bg-transparent"
              style={{ borderColor: "#8b94a7" }}
              aria-hidden="true"
            />
            Cost more than a cheaper sibling, scored no better
          </li>
          <li className="flex items-center gap-2">
            <span className="h-0 w-6 border-t-[3px]" style={{ borderColor: DIM_INK }} aria-hidden="true" />
            Every other maker
          </li>
        </ul>
      )}

      {/* ----- the honest footnotes -------------------------------------- */}
      {status === "ready" && (
        <div className="mt-8 grid gap-3 lg:grid-cols-2">
          {missing.length > 0 && (
            <div className="rounded-[14px] border border-white/10 bg-white/[0.03] p-4">
              <p className="text-[15px] font-semibold text-ink">
                {missing.length} {missing.length === 1 ? "model has" : "models have"} no score for{" "}
                {m.short.toLowerCase()}
              </p>
              <p className="mt-1.5 text-[15px] leading-relaxed text-ink-muted">
                They are off the graph rather than at the bottom of it: the honest place for a model
                nobody has benchmarked is nowhere. Try another axis above, or open one from the table.
              </p>
              <p className="mt-2 text-[15px] leading-relaxed text-ink-faint">
                {missing.slice(0, 8).map((p) => p.name).join(" · ")}
                {missing.length > 8 && ` · and ${missing.length - 8} more`}
              </p>
            </div>
          )}
          <div className="rounded-[14px] border border-white/10 bg-white/[0.03] p-4">
            <p className="text-[15px] font-semibold text-ink">Where this comes from</p>
            <p className="mt-1.5 text-[15px] leading-relaxed text-ink-muted">
              OpenRouter&apos;s public model list, read {payload?.readAt ? listedOn(payload.readAt) : "just now"}{" "}
              and held for half an hour.
              {payload
                ? ` ${all.length} language models out of ${payload.listed} listings — the other ${
                    payload.skipped.notText + payload.skipped.router
                  } are image, music and video models, and OpenRouter's own routers.`
                : ""}{" "}
              The price axis blends input and output {Math.round((1 - OUTPUT_SHARE) * 100)}:
              {Math.round(OUTPUT_SHARE * 100)}; both raw prices are on every model&apos;s sheet.
            </p>
            <a
              href="https://openrouter.ai/models"
              target="_blank"
              rel="noreferrer"
              className="mt-2 inline-flex min-h-11 items-center gap-1.5 text-[15px] text-ink underline underline-offset-4"
            >
              Check it on OpenRouter
              <Icon.Launch width={14} height={14} aria-hidden="true" />
            </a>
          </div>
        </div>
      )}

      {/* ----- one model, everything OpenRouter knows -------------------- */}
      <SlideOver open={!!picked} onClose={() => setOpen(null)} label={picked?.name ?? "Model"} wide>
        {picked && <LlmModelFacts p={picked} metric={metric} best={front.has(picked.id)} />}
      </SlideOver>
    </section>
  );
}
