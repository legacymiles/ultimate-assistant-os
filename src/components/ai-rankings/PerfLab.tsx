"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { PerfModel } from "@/lib/ai-rankings/perf";
import { isAliasId, orToPerfRow, searchOrModels, type OrModel } from "@/lib/ai-rankings/openrouter";
import { reportCaught } from "@/lib/site-errors/client";
import "./perf-lab.css";

/**
 * The Performance lab — intelligence vs measured speed for live LLMs.
 *
 * Everything here comes from GET /api/ai-rankings/perf, which re-reads
 * Artificial Analysis (intelligence index, measured tok/s, time to first
 * answer token) and OpenRouter (price per 1M tokens) at most every six
 * hours — see perf.ts for how new models enter on their own. A model with
 * no measured number shows N/A; nothing on this page is estimated into a
 * measured column. The one derived figure (standard-task cost: 10,000 in
 * + 2,000 out) is arithmetic on the read prices and says so.
 */

type PerfView = PerfModel & {
  taskCost: number | null;
  gen2k: number | null;
  color: string;
  typeLabel: string;
  r: number;
};

const GREEN = "#2fe07a";
const BLUE = "#4da3ff";
const PURPLE = "#b388ff";

function enrich(m: PerfModel): PerfView {
  const taskCost = m.pin !== null && m.pout !== null ? (10000 * m.pin) / 1e6 + (2000 * m.pout) / 1e6 : null;
  return {
    ...m,
    taskCost,
    gen2k: m.tps ? 2000 / m.tps : null,
    color: m.type === "free" ? GREEN : m.open ? PURPLE : BLUE,
    typeLabel: m.type === "free" ? "Free" : m.open ? "Open-weight · paid hosting" : "Paid",
    r: taskCost === null ? 5 : Math.max(4.5, Math.min(19, 4 + Math.sqrt(taskCost) * 40)),
  };
}

const fmt$ = (v: number | null | undefined) =>
  v === null || v === undefined ? "N/A" : v === 0 ? "$0" : v < 0.01 ? "$" + v.toFixed(4) : v < 1 ? "$" + v.toFixed(3) : "$" + v.toFixed(2);
const fmtP = (v: number | null) => (v === null ? "N/A" : "$" + Number(v.toLocaleString("en-US", { maximumFractionDigits: 4 })) + "/M");
const fmtDate = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
};

type Filter = "all" | "free" | "paid" | "open";
const isVisible = (m: PerfView, f: Filter) =>
  f === "all" || (f === "free" && m.type === "free") || (f === "paid" && m.type !== "free" && !m.open) || (f === "open" && m.open);

// ----- one labelled scatter ---------------------------------------------------

interface Tick { v: number; l: string }
interface Pt { m: PerfView; px: number; py: number; side: number; lx: number; ly: number }

function Scatter({
  models, W, H, x, y, px, py, xticks, yticks, xlabel, ylabel,
  pinned, showLabels, dimOthers, focusName, onHover, onPin,
}: {
  models: PerfView[];
  W: number; H: number;
  x: (v: number) => number;
  y: (v: number) => number;
  px: (m: PerfView) => number | null;
  py: (m: PerfView) => number | null;
  xticks: Tick[]; yticks: Tick[];
  xlabel: string; ylabel: string;
  pinned: string | null;
  showLabels: boolean;
  dimOthers: boolean;
  focusName: string | null;
  onHover: (m: PerfView | null, cx: number, cy: number) => void;
  onPin: (name: string | null) => void;
}) {
  const plot = { x: 78, y: 26, w: W - 102, h: H - 84 };
  const svgRef = useRef<SVGSVGElement>(null);
  const [tf, setTf] = useState({ k: 1, x: 0, y: 0 });
  const tfRef = useRef(tf);
  tfRef.current = tf;
  const drag = useRef<{ cx: number; cy: number; sx: number; sy: number } | null>(null);

  // Wheel zoom needs a non-passive listener to preventDefault the page scroll.
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = svg.getBoundingClientRect();
      const mx = ((e.clientX - rect.left) * W) / rect.width;
      const my = ((e.clientY - rect.top) * H) / rect.height;
      const cur = tfRef.current;
      const nk = Math.min(14, Math.max(0.6, cur.k * (e.deltaY < 0 ? 1.18 : 1 / 1.18)));
      const s = nk / cur.k;
      setTf({ k: nk, x: mx - (mx - cur.x) * s, y: my - (my - cur.y) * s });
    };
    svg.addEventListener("wheel", onWheel, { passive: false });
    return () => svg.removeEventListener("wheel", onWheel);
  }, [W, H]);

  const items = useMemo<Pt[]>(() => {
    const raw: Pt[] = [];
    for (const m of models) {
      const X = px(m);
      const Y = py(m);
      if (X === null || Y === null) continue;
      const side = X > plot.x + plot.w * 0.62 ? -1 : 1;
      raw.push({ m, px: X, py: Y, side, lx: X + side * (m.r + 13), ly: Y });
    }
    raw.forEach((p) => {
      const w = p.m.name.length * 7.4;
      if (p.side > 0 && p.lx + w > plot.x + plot.w - 4) { p.side = -1; p.lx = p.px - (p.m.r + 13); }
      if (p.side < 0 && p.lx - w < plot.x + 4) { p.side = 1; p.lx = p.px + (p.m.r + 13); }
      p.lx = p.lx; // span computed in the sweep below
      (p as Pt & { x0: number; x1: number }).x0 = p.side < 0 ? p.lx - w : p.lx;
      (p as Pt & { x1: number }).x1 = p.side < 0 ? p.lx : p.lx + w;
    });
    // De-overlap: push a label down only past labels it truly collides with.
    for (let pass = 0; pass < 4; pass++) {
      const sorted = [...raw].sort((a, b) => a.ly - b.ly);
      for (let i = 0; i < sorted.length; i++) {
        for (let j = i + 1; j < sorted.length; j++) {
          const a = sorted[i] as Pt & { x0: number; x1: number };
          const b = sorted[j] as Pt & { x0: number; x1: number };
          if (b.ly - a.ly >= 15) break;
          if (a.x1 > b.x0 && b.x1 > a.x0) b.ly = a.ly + 15;
        }
      }
    }
    return raw;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [models]);

  // Centre a searched/pinned model.
  useEffect(() => {
    if (!focusName) return;
    const hit = items.find((p) => p.m.name === focusName);
    if (!hit) return;
    const k = 2.2;
    setTf({ k, x: W / 2 - hit.px * k, y: H / 2 - hit.py * k });
  }, [focusName, items, W, H]);

  const zoomBy = (dir: 1 | -1) => {
    const cur = tfRef.current;
    const nk = Math.min(14, Math.max(0.6, cur.k * (dir > 0 ? 1.4 : 1 / 1.4)));
    const s = nk / cur.k;
    setTf({ k: nk, x: W / 2 - (W / 2 - cur.x) * s, y: H / 2 - (H / 2 - cur.y) * s });
  };

  return (
    <div>
      <svg
        ref={svgRef}
        className="pl-chart"
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={xlabel}
        onPointerDown={(e) => {
          if ((e.target as Element).closest(".pl-pt")) return;
          drag.current = { cx: e.clientX, cy: e.clientY, sx: tfRef.current.x, sy: tfRef.current.y };
          (e.currentTarget as SVGSVGElement).setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (!drag.current) return;
          const rect = (e.currentTarget as SVGSVGElement).getBoundingClientRect();
          setTf((p) => ({
            ...p,
            x: drag.current!.sx + ((e.clientX - drag.current!.cx) * W) / rect.width,
            y: drag.current!.sy + ((e.clientY - drag.current!.cy) * H) / rect.height,
          }));
        }}
        onPointerUp={() => { drag.current = null; }}
        onPointerCancel={() => { drag.current = null; }}
      >
        <g transform={`translate(${tf.x} ${tf.y}) scale(${tf.k})`}>
          {yticks.map((t) => (
            <g key={`y${t.v}`}>
              <line x1={plot.x} x2={plot.x + plot.w} y1={y(t.v)} y2={y(t.v)} className="pl-grid" />
              <text x={plot.x - 9} y={y(t.v) + 4} textAnchor="end" className="pl-axis">{t.l}</text>
            </g>
          ))}
          {xticks.map((t) => (
            <g key={`x${t.v}`}>
              <line x1={x(t.v)} x2={x(t.v)} y1={plot.y} y2={plot.y + plot.h} className="pl-grid" />
              <text x={x(t.v)} y={plot.y + plot.h + 20} textAnchor="middle" className="pl-axis">{t.l}</text>
            </g>
          ))}
          <text x={plot.x + plot.w / 2} y={H - 4} textAnchor="middle" className="pl-axis" fontWeight="700">{xlabel}</text>
          <text x={16} y={plot.y + plot.h / 2} textAnchor="middle" className="pl-axis" fontWeight="700" transform={`rotate(-90 16 ${plot.y + plot.h / 2})`}>{ylabel}</text>
          <rect x={plot.x} y={plot.y} width={plot.w} height={plot.h} fill="none" stroke="rgba(148,180,255,.25)" />
          {items.map((p) => {
            const isPinned = pinned === p.m.name;
            const dim = isPinned ? false : pinned && dimOthers;
            const showLbl = showLabels && !dim;
            return (
              <g key={p.m.slug} className={`pl-pt${dim ? " pl-dimmed" : ""}`}>
                <circle
                  cx={p.px} cy={p.py} r={p.m.r}
                  fill={p.m.color} fillOpacity={isPinned ? 0.95 : 0.72}
                  stroke={isPinned ? "#fff" : p.m.color} strokeWidth={isPinned ? 3 : 1.5}
                  onPointerEnter={(e) => onHover(p.m, e.clientX, e.clientY)}
                  onPointerMove={(e) => onHover(p.m, e.clientX, e.clientY)}
                  onPointerLeave={() => onHover(null, 0, 0)}
                  onClick={(e) => { e.stopPropagation(); onPin(isPinned ? null : p.m.name); }}
                />
                {showLbl && Math.abs(p.lx - p.px) > p.m.r + 18 && (
                  <line x1={p.px + (p.side < 0 ? -p.m.r : p.m.r)} y1={p.py} x2={p.lx + (p.side < 0 ? 4 : -4)} y2={p.ly} className="pl-leader" opacity={0.8} />
                )}
                {showLbl && (
                  <text x={p.lx} y={p.ly + 4} textAnchor={p.side < 0 ? "end" : "start"} className={`pl-lbl${isPinned ? " pl-lbl-big" : ""}`}>{p.m.name}</text>
                )}
              </g>
            );
          })}
        </g>
      </svg>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <button onClick={() => zoomBy(1)} className="rounded-md border border-line bg-panel px-2.5 py-1 text-[12px] font-semibold text-ink hover:border-brand">＋ Zoom in</button>
        <button onClick={() => zoomBy(-1)} className="rounded-md border border-line bg-panel px-2.5 py-1 text-[12px] font-semibold text-ink hover:border-brand">－ Zoom out</button>
        <button onClick={() => setTf({ k: 1, x: 0, y: 0 })} className="rounded-md border border-line bg-panel px-2.5 py-1 text-[12px] font-semibold text-ink hover:border-brand">Reset view</button>
        <span className="text-[11.5px] text-ink-muted">Scroll = zoom at cursor · drag = pan · click dot = pin</span>
      </div>
    </div>
  );
}

// ----- scales -------------------------------------------------------------------

// Every chart is drawn at one size, so switching between them never makes the
// page jump — which is the whole point of putting them in one place.
const CHART_W = 1180;
const CHART_H = 600;

const mainX = (v: number) => 78 + (Math.min(v, 370) / 370) * 1074;
const mainY = (v: number) => 26 + (68 - Math.min(v, 68)) / 68 * 492;
/** Output speed on a full-height chart — the Y axis of "cost vs speed". */
const speedY = (v: number) => 26 + (360 - Math.min(v, 360)) / 360 * 492;
const costX = (v: number) => {
  const lo = -5.2, hi = -0.7;
  const t = (Math.log10(Math.max(v, 1e-5)) - lo) / (hi - lo);
  return 78 + Math.max(0, Math.min(1, t)) * 1074;
};

// ----- the three charts ----------------------------------------------------------
//
// The owner's three questions, in their words: cost vs speed, intelligence vs
// speed, cost vs intelligence. They used to be separate sections you scrolled
// to find — two of them, with the third missing entirely. One picker, three
// charts, same axes, same dots, no scrolling.

export type ChartId = "intel-speed" | "cost-intel" | "cost-speed";

interface ChartSpec {
  id: ChartId;
  title: string;
  /** The question this chart answers, in one line, on the button. */
  question: string;
  /** Where the good models sit, so the chart reads itself. */
  sweet: string;
  x: (v: number) => number;
  y: (v: number) => number;
  px: (m: PerfView) => number | null;
  py: (m: PerfView) => number | null;
  xticks: { v: number; l: string }[];
  yticks: { v: number; l: string }[];
  xlabel: string;
  ylabel: string;
  note: React.ReactNode;
}

const SPEED_TICKS = [0, 50, 100, 150, 200, 250, 300, 350].map((v) => ({ v, l: v + " tok/s" }));
const INTEL_TICKS = [0, 10, 20, 30, 40, 50, 60, 65].map((v) => ({ v, l: "" + v }));
const COST_TICKS = [0.0002, 0.001, 0.005, 0.02, 0.08, 0.16].map((v) => ({ v, l: fmt$(v) }));
const SPEED_Y_TICKS = [0, 100, 200, 300].map((v) => ({ v, l: v + " tok/s" }));

const COST_NOTE = (
  <>
    Cost is the standard task — 10,000 tokens in and 2,000 out at OpenRouter prices, on a log scale because $0.001 → $0.01
    is the same size of step as $0.01 → $0.10. $0 sits at the far-left edge: a genuinely free <code>:free</code> endpoint
    (rate-limited), not paid hosting of the same open weights.
  </>
);

export const CHARTS: ChartSpec[] = [
  {
    id: "intel-speed",
    title: "Intelligence vs Speed",
    question: "Which smart model is also quick?",
    sweet: "Top right is smart and fast",
    x: mainX,
    y: mainY,
    px: (m) => (m.tps === null ? null : mainX(m.tps)),
    py: (m) => (m.intel === null ? null : mainY(m.intel)),
    xticks: SPEED_TICKS,
    yticks: INTEL_TICKS,
    xlabel: "Measured output speed → tokens per second (faster →)",
    ylabel: "← Artificial Analysis Intelligence Index (smarter ↑)",
    note: (
      <>
        <b className="text-ink">X</b> = measured output speed (tok/s, Artificial Analysis end-to-end, first-token time
        included). <b className="text-ink">Y</b> = AA Intelligence Index at the effort in each tooltip.
      </>
    ),
  },
  {
    id: "cost-intel",
    title: "Cost vs Intelligence",
    question: "What is the cheapest model this smart?",
    sweet: "Top left is smart and cheap",
    x: costX,
    y: mainY,
    px: (m) => (m.taskCost === null ? null : costX(m.taskCost)),
    py: (m) => (m.intel === null ? null : mainY(m.intel)),
    xticks: COST_TICKS,
    yticks: INTEL_TICKS,
    xlabel: "Standard-task cost $ (log) → cheaper is left · $0 = free endpoint",
    ylabel: "← Artificial Analysis Intelligence Index (smarter ↑)",
    note: (
      <>
        <b className="text-ink">X</b> = what one standard task costs. <b className="text-ink">Y</b> = AA Intelligence
        Index. The models along the top-left edge are the frontier: nothing is both smarter and cheaper. {COST_NOTE}
      </>
    ),
  },
  {
    id: "cost-speed",
    title: "Cost vs Speed",
    question: "What is the cheapest model this fast?",
    sweet: "Top left is fast and cheap",
    x: costX,
    y: speedY,
    px: (m) => (m.taskCost === null ? null : costX(m.taskCost)),
    py: (m) => (m.tps === null ? null : speedY(m.tps)),
    xticks: COST_TICKS,
    yticks: SPEED_Y_TICKS,
    xlabel: "Standard-task cost $ (log) → cheaper is left · $0 = free endpoint",
    ylabel: "← Measured output tokens/sec (faster ↑)",
    note: (
      <>
        <b className="text-ink">X</b> = what one standard task costs. <b className="text-ink">Y</b> = measured tok/s.
        {" "}{COST_NOTE}
      </>
    ),
  },
];

// ----- the lab ------------------------------------------------------------------

export function PerfLab() {
  const [models, setModels] = useState<PerfView[] | null>(null);
  const [retrievedAt, setRetrievedAt] = useState("");
  const [source, setSource] = useState<"live" | "seed">("live");
  const [error, setError] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [pinned, setPinned] = useState<string | null>(null);
  const [focusName, setFocusName] = useState<string | null>(null);
  const [showLabels, setShowLabels] = useState(true);
  const [dimOthers, setDimOthers] = useState(true);
  const [query, setQuery] = useState("");
  const [suggestOpen, setSuggestOpen] = useState(false);
  const [tip, setTip] = useState<{ m: PerfView; x: number; y: number } | null>(null);
  const [compare, setCompare] = useState<Set<string>>(new Set());
  const [sort, setSort] = useState<{ key: string; dir: 1 | -1 }>({ key: "intel", dir: -1 });
  /** Which of the three charts is on screen. One tab, one click, no scrolling. */
  const [chart, setChart] = useState<ChartId>("intel-speed");
  /**
   * The whole OpenRouter catalogue, fetched the first time a name is typed
   * that the measured set does not hold.
   *
   * Artificial Analysis measures intelligence and speed for 46 of
   * OpenRouter's ~350 text models. Before this, the other ~300 — Claude Opus
   * 5.5 among them — could not be searched for here at all: the box filtered
   * the 53 rows AA had measured, so typing "opus 5.5" returned nothing and
   * there was no way to put it on a chart. Now the box reaches both, and a
   * model AA has not measured enters with its real OpenRouter price and
   * context, saying plainly that it has no measured numbers yet.
   */
  const [orRows, setOrRows] = useState<OrModel[] | null>(null);
  const [orError, setOrError] = useState("");
  /** Models we are currently asking Artificial Analysis about, by name. */
  const [measuring, setMeasuring] = useState<Set<string>>(new Set());

  useEffect(() => {
    let alive = true;
    fetch("/api/ai-rankings/perf", { cache: "no-store" })
      .then(async (r) => {
        const j = await r.json();
        if (!r.ok) throw new Error(j.error ?? "Couldn't load the performance data.");
        return j as { models: PerfModel[]; retrievedAt: string; source: "live" | "seed" };
      })
      .then((j) => {
        if (!alive) return;
        const views = j.models.map(enrich);
        setModels(views);
        setRetrievedAt(j.retrievedAt);
        setSource(j.source);
        // Sensible starter comparison: smartest + best free + best paid frontier.
        const smart = [...views].sort((a, b) => (b.intel ?? -1) - (a.intel ?? -1))[0];
        const free = views.filter((m) => m.type === "free").sort((a, b) => (b.intel ?? -1) - (a.intel ?? -1))[0];
        const frontier = views.filter((m) => m.type !== "free" && (m.intel ?? 0) >= 50).sort((a, b) => (a.taskCost ?? Infinity) - (b.taskCost ?? Infinity))[0];
        setCompare(new Set([smart, free, frontier].filter(Boolean).map((m) => (m as PerfView).name)));
      })
      .catch((e) => { if (alive) setError(e instanceof Error ? e.message : "Couldn't load the performance data."); });
    return () => { alive = false; };
  }, []);

  const visible = useMemo(() => (models ?? []).filter((m) => isVisible(m, filter)), [models, filter]);
  const byName = useMemo(() => new Map((models ?? []).map((m) => [m.name, m])), [models]);

  const onHover = (m: PerfView | null, x: number, y: number) =>
    setTip(m ? { m, x, y } : null);

  const pinModel = (name: string | null, focus = false) => {
    setPinned(name);
    if (name && focus) setFocusName(name);
  };

  // The catalogue is read once, the first time a name is typed that the
  // measured set does not already hold — never on load, so a reader who only
  // looks at the chart never pays for 490 models.
  useEffect(() => {
    if (query.trim().length < 2 || orRows || orError) return;
    let alive = true;
    void (async () => {
      try {
        const res = await fetch("/api/ai-rankings/openrouter", { cache: "no-store" });
        const json = (await res.json()) as { models?: OrModel[]; error?: string };
        if (!alive) return;
        if (!res.ok || json.error) throw new Error(json.error || "OpenRouter couldn't be read.");
        setOrRows(json.models ?? []);
      } catch (err) {
        reportCaught(err, "ai-rankings/perf-openrouter");
        if (alive) setOrError("OpenRouter couldn't be reached just now.");
      }
    })();
    return () => { alive = false; };
  }, [query, orRows, orError]);

  /** OpenRouter models matching the words typed that the lab does not hold. */
  const orSuggestions = useMemo(() => {
    const q = query.trim();
    if (!orRows || q.length < 2 || !models) return [];
    const have = new Set<string>();
    for (const m of models) {
      if (m.orId) have.add(m.orId.toLowerCase());
      have.add(m.name.toLowerCase());
    }
    return searchOrModels(
      orRows.filter((m) => !isAliasId(m.id) && !have.has(m.id.toLowerCase()) && !have.has(m.name.toLowerCase())),
      q,
      6,
    );
  }, [orRows, query, models]);

  /**
   * Put an OpenRouter model on the page with its real numbers.
   *
   * It is added to this session's view only — the lab's dataset is rebuilt
   * from Artificial Analysis and OpenRouter every six hours, and writing a
   * model with no measurements into it would put a permanent blank row in
   * everyone's charts. Press "+ Add model" on the board to keep one.
   */
  const addFromOpenRouter = (m: OrModel) => {
    const row = enrich(orToPerfRow(m) as PerfModel);
    setModels((prev) => (prev ? [...prev, row] : [row]));
    setQuery("");
    setSuggestOpen(false);
    pinModel(row.name, true);
    setCompare((prev) => new Set(prev).add(row.name));

    // Then go and get its real measurements. The leaderboard we read is a
    // top slice — Claude Opus 5.5 is 19th of the 73 models AA ranks and
    // misses both halves of our cut — but AA has a full page for it, with
    // the Intelligence Index and the measured output speed on it. One
    // request, for the model actually asked about, and the dot appears.
    void (async () => {
      setMeasuring((prev) => new Set(prev).add(row.name));
      try {
        const res = await fetch(
          `/api/ai-rankings/perf/model?or=${encodeURIComponent(m.id)}&name=${encodeURIComponent(m.name)}`,
          { cache: "no-store" },
        );
        const j = (await res.json()) as {
          found?: boolean; intel?: number | null; tps?: number | null; ttfa?: number | null;
          aaCost?: number | null; aaTime?: number | null; effort?: string; slug?: string;
        };
        if (!j.found) return;
        setModels((prev) =>
          (prev ?? []).map((x) =>
            x.name === row.name
              ? enrich({
                  ...x,
                  intel: j.intel ?? null,
                  tps: j.tps ?? null,
                  ttfa: j.ttfa ?? null,
                  aaCost: j.aaCost ?? null,
                  aaTime: j.aaTime ?? null,
                  effort: j.effort || x.effort,
                  slug: j.slug || x.slug,
                  note: undefined,
                } as PerfModel)
              : x,
          ),
        );
      } catch (err) {
        reportCaught(err, "ai-rankings/perf-measure");
      } finally {
        setMeasuring((prev) => {
          const next = new Set(prev);
          next.delete(row.name);
          return next;
        });
      }
    })();
  };

  /** In the lab, but with no measured speed or intelligence to plot. */
  const unmeasured = useMemo(
    () => (models ?? []).filter((m) => m.intel === null && m.tps === null),
    [models],
  );

  const smartest = useMemo(() => [...(models ?? [])].sort((a, b) => (b.intel ?? -1) - (a.intel ?? -1))[0], [models]);
  const bestFree = useMemo(() => (models ?? []).filter((m) => m.type === "free").sort((a, b) => (b.intel ?? -1) - (a.intel ?? -1))[0], [models]);
  const fastest = useMemo(() => [...(models ?? [])].sort((a, b) => (b.tps ?? -1) - (a.tps ?? -1))[0], [models]);
  const paidFrontier = useMemo(
    () => (models ?? []).filter((m) => m.type !== "free" && (m.intel ?? 0) >= 50).sort((a, b) => (a.taskCost ?? Infinity) - (b.taskCost ?? Infinity))[0],
    [models],
  );
  const agentPick = useMemo(
    () => (models ?? []).filter((m) => (m.tps ?? 0) >= 150 && (m.ttfa ?? Infinity) <= 60).sort((a, b) => (b.intel ?? -1) - (a.intel ?? -1))[0],
    [models],
  );

  if (error) {
    return (
      <div className="rounded-[12px] border border-line bg-panel px-5 py-10 text-center">
        <p className="text-ink">The performance lab didn&apos;t load</p>
        <p className="mt-1 text-[13px] text-ink-muted">{error}</p>
      </div>
    );
  }
  if (!models) {
    return (
      <div role="status" aria-busy="true" className="rounded-[12px] border border-line bg-panel px-5 py-14 text-center">
        <p className="text-ink-muted">Reading live intelligence, speed and prices…</p>
      </div>
    );
  }

  const verdicts = [
    smartest && { tag: "🧠 Smartest overall", who: `${smartest.name} · ${smartest.intel}`, html: <>Artificial Analysis Intelligence Index at <b className="text-ink">{smartest.effort}</b> effort. {fmt$(smartest.taskCost)} per standard task{smartest.ttfa !== null ? <> — TTFA {smartest.ttfa.toFixed(0)}s</> : null}.</> },
    bestFree && { tag: "🏆 Best free", who: `${bestFree.name} · intel ${bestFree.intel}`, html: <>The strongest <b className="text-ink">$0</b> model here: {bestFree.tps} tok/s{bestFree.ttfa !== null ? `, ${bestFree.ttfa.toFixed(1)}s to first answer` : ""}, via a free OpenRouter endpoint{bestFree.open ? " (open weights)" : ""}.</> },
    paidFrontier && { tag: "💎 Best paid frontier value", who: `${paidFrontier.name} · ${paidFrontier.intel}`, html: <>Near-frontier intelligence at <b className="text-ink">{fmt$(paidFrontier.taskCost)}/task</b>{smartest && paidFrontier.name !== smartest.name ? <> vs {fmt$(smartest.taskCost)} for {smartest.name}</> : null}.</> },
    fastest && { tag: "⚡ Fastest measured", who: `${fastest.name} · ${fastest.tps} tok/s`, html: <>Intelligence {fastest.intel ?? "N/A"}. For fast <i>and</i> smart, look top-right on the main chart.</> },
    agentPick && { tag: "🤖 Best for agent loops", who: agentPick.name, html: <>Highest intelligence among models at <b className="text-ink">150+ tok/s with TTFA ≤ 60s</b> ({agentPick.intel}, {agentPick.tps} tok/s{agentPick.ttfa !== null ? `, ${agentPick.ttfa.toFixed(0)}s` : ""}) — loops punish waiting, not just slowness.</> },
  ].filter(Boolean) as { tag: string; who: string; html: React.ReactNode }[];

  const suggestions = query.trim()
    ? models.filter((m) => m.name.toLowerCase().includes(query.toLowerCase()) || m.vendor.toLowerCase().includes(query.toLowerCase())).slice(0, 8)
    : [];

  const rankList = (list: PerfView[], val: (m: PerfView) => number | null, label: (m: PerfView) => string) => {
    const rows = list.filter((m) => val(m) !== null).sort((a, b) => (val(b) ?? 0) - (val(a) ?? 0)).slice(0, 12);
    const max = rows.length ? Math.max(...rows.map((m) => val(m) ?? 0)) : 1;
    return rows.map((m, i) => (
      <button key={m.slug} onClick={() => pinModel(m.name, true)} className="grid w-full grid-cols-[118px_1fr_74px] items-center gap-2.5 rounded-md px-1 py-1.5 text-left text-[13px] hover:bg-panel-2">
        <span className="truncate font-semibold text-ink">{i + 1}. {m.name}</span>
        <span className="h-3 overflow-hidden rounded bg-panel-2"><span className="block h-full rounded" style={{ width: `${Math.max(2, ((val(m) ?? 0) / max) * 100)}%`, background: m.color }} /></span>
        <span className="text-right tabular-nums text-ink-muted">{label(m)}</span>
      </button>
    ));
  };

  const freeModels = models.filter((m) => m.type === "free").sort((a, b) => (b.intel ?? -1) - (a.intel ?? -1));
  const paidValue = visible.filter((m) => m.type !== "free" && (m.intel ?? 0) >= 40).sort((a, b) => (a.taskCost ?? Infinity) - (b.taskCost ?? Infinity));

  const cmpSel = [...compare].map((n) => byName.get(n)).filter(Boolean) as PerfView[];
  const cmpRows: { label: string; fn: (m: PerfView) => string; mode?: "max" | "min"; vfn?: (m: PerfView) => number }[] = [
    { label: "Vendor", fn: (m) => m.vendor },
    { label: "Type", fn: (m) => m.typeLabel },
    { label: "Intelligence Index (AA)", fn: (m) => (m.intel === null ? "N/A" : "" + m.intel), mode: "max", vfn: (m) => m.intel ?? -Infinity },
    { label: "Eval effort", fn: (m) => m.effort },
    { label: "Measured speed (tok/s)", fn: (m) => (m.tps === null ? "N/A" : "" + m.tps), mode: "max", vfn: (m) => m.tps ?? -Infinity },
    { label: "Time to first answer token", fn: (m) => (m.ttfa === null ? "N/A" : m.ttfa.toFixed(2) + "s"), mode: "min", vfn: (m) => m.ttfa ?? Infinity },
    { label: "Est. 2,000-token generation", fn: (m) => (m.gen2k === null ? "N/A" : m.gen2k.toFixed(1) + "s"), mode: "min", vfn: (m) => m.gen2k ?? Infinity },
    { label: "Price per 1M input", fn: (m) => fmtP(m.pin), mode: "min", vfn: (m) => m.pin ?? Infinity },
    { label: "Price per 1M output", fn: (m) => fmtP(m.pout), mode: "min", vfn: (m) => m.pout ?? Infinity },
    { label: "Standard task cost (10k+2k)", fn: (m) => fmt$(m.taskCost), mode: "min", vfn: (m) => m.taskCost ?? Infinity },
    { label: "AA agentic task cost", fn: (m) => fmt$(m.aaCost), mode: "min", vfn: (m) => m.aaCost ?? Infinity },
    { label: "AA agentic task time", fn: (m) => (m.aaTime === null ? "N/A" : m.aaTime + " min"), mode: "min", vfn: (m) => m.aaTime ?? Infinity },
    { label: "Context window", fn: (m) => m.ctx || "N/A" },
    { label: "OpenRouter", fn: (m) => m.orId ?? "—" },
  ];

  const tableCols: { key: string; label: string; val: (m: PerfView) => string | number }[] = [
    { key: "name", label: "Model", val: (m) => m.name },
    { key: "vendor", label: "Vendor", val: (m) => m.vendor },
    { key: "type", label: "Type", val: (m) => m.typeLabel },
    { key: "intel", label: "Intel (AA)", val: (m) => m.intel ?? -1 },
    { key: "tps", label: "Speed tok/s", val: (m) => m.tps ?? -1 },
    { key: "ttfa", label: "TTFA (s)", val: (m) => m.ttfa ?? Infinity },
    { key: "pin", label: "$/1M in", val: (m) => m.pin ?? Infinity },
    { key: "pout", label: "$/1M out", val: (m) => m.pout ?? Infinity },
    { key: "task", label: "$/std task", val: (m) => m.taskCost ?? Infinity },
    { key: "gen", label: "Est. 2k (s)", val: (m) => (m.gen2k === null ? Infinity : +m.gen2k.toFixed(1)) },
    { key: "aacost", label: "AA task $", val: (m) => m.aaCost ?? Infinity },
    { key: "aatime", label: "AA task min", val: (m) => m.aaTime ?? Infinity },
    { key: "ctx", label: "Ctx", val: (m) => m.ctx },
    { key: "effort", label: "Effort", val: (m) => m.effort },
  ];
  const tableRows = [...visible].sort((a, b) => {
    const col = tableCols.find((c) => c.key === sort.key) ?? tableCols[3]!;
    const x = col.val(a), y = col.val(b);
    return (x < y ? -1 : x > y ? 1 : 0) * sort.dir;
  });

  const shownCount = visible.length;
  const active = CHARTS.find((c) => c.id === chart) ?? CHARTS[0]!;
  /**
   * How many of them this chart can actually place a dot for.
   *
   * A plain expression, not a useMemo: everything from here down runs after
   * the loading guard above, so a hook here would change the hook count
   * between renders. Fifty-odd rows cost nothing to count.
   */
  const plottedCount = visible.filter((m) => active.px(m) !== null && active.py(m) !== null).length;
  const chartModels = models;
  const commonChart = {
    models: chartModels,
    pinned,
    showLabels,
    dimOthers,
    focusName,
    onHover,
    onPin: (n: string | null) => pinModel(n),
  };

  return (
    <div>
      <p className="max-w-[92ch] text-[13.5px] leading-relaxed text-ink-muted">
        {models.length} live LLMs plotted by <b className="text-ink">measured intelligence</b> (Artificial Analysis Intelligence Index) against{" "}
        <b className="text-ink">measured output speed</b>, prices from OpenRouter. This page re-reads both sources at most every six hours, so new
        models appear on their own. {source === "seed" ? <>Showing the dated snapshot from {fmtDate(retrievedAt)} while the live sources are unreachable.</> : <>Last read {fmtDate(retrievedAt)}.</>}
      </p>

      <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        {verdicts.map((v) => (
          <div key={v.tag} className="rounded-[12px] border border-line bg-panel px-4 py-3.5">
            <div className="text-[10.5px] font-bold uppercase tracking-[0.16em] text-brand">{v.tag}</div>
            <div className="mt-1.5 text-[17px] font-bold leading-snug text-ink">{v.who}</div>
            <p className="mt-1 text-[12.5px] leading-relaxed text-ink-muted">{v.html}</p>
          </div>
        ))}
      </div>

      <div className="sticky top-[104px] z-20 mt-5 flex flex-wrap items-center gap-2 rounded-[12px] border border-line bg-canvas/90 px-3 py-2.5 backdrop-blur-md">
        <div className="relative min-w-[220px] flex-1">
          <input
            value={query}
            onChange={(e) => { setQuery(e.target.value); setSuggestOpen(true); }}
            onFocus={() => setSuggestOpen(true)}
            onBlur={() => setTimeout(() => setSuggestOpen(false), 150)}
            placeholder="Search any model on OpenRouter… e.g. Opus 5.5, DeepSeek, Qwen"
            className="w-full rounded-md border border-line bg-panel px-3 py-2 text-[13.5px] text-ink placeholder:text-ink-faint focus:border-brand"
            aria-label="Search models, measured here or anywhere on OpenRouter"
          />
          {suggestOpen && (suggestions.length > 0 || orSuggestions.length > 0 || query.trim().length >= 2) && (
            <div className="absolute inset-x-0 top-[calc(100%+6px)] z-30 overflow-hidden rounded-[10px] border border-line bg-elevated shadow-xl">
              {suggestions.map((m) => (
                <button key={m.slug} onClick={() => { setQuery(""); setSuggestOpen(false); pinModel(m.name, true); }} className="flex w-full items-center justify-between px-3 py-2 text-left text-[13px] text-ink hover:bg-panel-2">
                  <span>{m.name}</span>
                  <span className="text-[11.5px] text-ink-muted">intel {m.intel ?? "N/A"} · {m.tps ?? "N/A"} tok/s · {fmt$(m.taskCost)}/task</span>
                </button>
              ))}

              {/* Everything else OpenRouter serves. This is the half that was
                  missing: the measured set is 53 models, the catalogue is
                  ~350, and the owner was searching for one of the other 300. */}
              {orSuggestions.length > 0 && (
                <>
                  <p className="border-t border-line bg-panel-2/60 px-3 py-1.5 font-mono text-[10.5px] uppercase tracking-[0.12em] text-ink-muted">
                    On OpenRouter · no measured speed or intelligence yet
                  </p>
                  {orSuggestions.map((m) => (
                    <button
                      key={m.id}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => addFromOpenRouter(m)}
                      className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-[13px] text-ink hover:bg-panel-2"
                    >
                      <span className="min-w-0 truncate">{m.name} <small className="text-ink-muted">{m.vendor}</small></span>
                      <span className="shrink-0 text-[11.5px] text-ink-muted">
                        {m.pin === null ? "price N/A" : fmtP(m.pin) + " in"} · add to chart
                      </span>
                    </button>
                  ))}
                </>
              )}

              {query.trim().length >= 2 && suggestions.length === 0 && orSuggestions.length === 0 && (
                <p className="px-3 py-2 text-[12.5px] text-ink-muted">
                  {orError
                    ? orError
                    : orRows
                      ? `Nothing on OpenRouter matches “${query.trim()}”.`
                      : "Looking on OpenRouter…"}
                </p>
              )}
            </div>
          )}
        </div>
        {([["all", "All models"], ["free", "● Free"], ["paid", "● Paid flagship"], ["open", "● Open-weight"]] as [Filter, string][]).map(([f, label]) => (
          <button key={f} onClick={() => { setFilter(f); if (pinned) { const p = byName.get(pinned); if (p && !isVisible(p, f)) setPinned(null); } }}
            aria-pressed={filter === f}
            className={`rounded-full border px-3 py-1.5 text-[12px] font-bold transition ${filter === f ? "border-transparent bg-brand text-white" : "border-line bg-panel text-ink-muted hover:text-ink"}`}>
            {label}
          </button>
        ))}
        <label className="flex cursor-pointer items-center gap-1.5 text-[12px] font-semibold text-ink-muted">
          <input type="checkbox" checked={showLabels} onChange={(e) => setShowLabels(e.target.checked)} className="accent-[#39d5e8]" /> Labels
        </label>
        <label className="flex cursor-pointer items-center gap-1.5 text-[12px] font-semibold text-ink-muted">
          <input type="checkbox" checked={dimOthers} onChange={(e) => setDimOthers(e.target.checked)} className="accent-[#39d5e8]" /> Dim non-pinned
        </label>
        <button onClick={() => pinModel(null)} className="rounded-full border border-line px-3 py-1.5 text-[12px] font-bold text-rose-300 hover:text-rose-200">✕ Clear pin</button>
        <span className="text-[11.5px] text-ink-muted">{shownCount} shown</span>
      </div>

      <section data-standout="live-chart" className="ar-charts mt-5 rounded-[18px] border border-line bg-panel p-4 sm:p-6">
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
          <div>
            <h1 className="text-[26px] font-bold leading-tight tracking-[-0.01em] text-ink">Charts</h1>
            <p className="mt-1 text-[13.5px] text-ink-muted">All three live here. Pick the question you are asking.</p>
          </div>
          <span className="font-mono text-[11.5px] tabular-nums text-ink-muted">
            {plottedCount} of {models.length} plotted
            {plottedCount < shownCount && <span className="text-amber-200"> · {shownCount - plottedCount} with no dot yet</span>}
          </span>
        </div>

        {/* The picker. Three full-width buttons, each naming its question, so
            nothing has to be hunted for — the owner's complaint was four tabs
            they had to go looking for. */}
        <div role="tablist" aria-label="Which chart to show" className="mt-4 grid gap-2.5 sm:grid-cols-3">
          {CHARTS.map((c) => {
            const on = chart === c.id;
            return (
              <button
                key={c.id}
                role="tab"
                aria-selected={on}
                aria-controls="ar-chart-panel"
                onClick={() => setChart(c.id)}
                className={`ar-chart-tab rounded-[14px] border px-4 py-3 text-left transition ${
                  on
                    ? "border-brand/70 bg-brand/15 text-ink shadow-[0_0_0_1px_rgba(57,213,232,0.25),0_8px_30px_-12px_rgba(57,213,232,0.6)]"
                    : "border-line bg-panel-2/40 text-ink-muted hover:border-brand/40 hover:text-ink"
                }`}
              >
                <span className="block text-[16px] font-bold leading-tight">{c.title}</span>
                <span className="mt-1 block text-[12.5px] leading-snug opacity-85">{c.question}</span>
                <span className={`mt-2 block font-mono text-[10.5px] uppercase tracking-[0.14em] ${on ? "text-brand" : "text-ink-faint"}`}>
                  {c.sweet}
                </span>
              </button>
            );
          })}
        </div>

        <div id="ar-chart-panel" role="tabpanel" className="mt-4">
          <p className="max-w-[98ch] text-[13px] leading-relaxed text-ink-muted">
            {active.note}{" "}
            <b className="text-ink">Bubble size</b> = standard-task cost.{" "}
            <span style={{ color: GREEN }}>● free</span> · <span style={{ color: BLUE }}>● paid proprietary</span> ·{" "}
            <span style={{ color: PURPLE }}>● open-weight, paid hosting</span>. Every name is printed beside its dot.
          </p>
          <div className="mt-3">
            <Scatter
              key={active.id}
              {...commonChart}
              W={CHART_W} H={CHART_H}
              x={active.x} y={active.y}
              px={active.px}
              py={active.py}
              xticks={active.xticks}
              yticks={active.yticks}
              xlabel={active.xlabel}
              ylabel={active.ylabel}
            />
          </div>

          {/* A model you asked for that cannot be a dot, said out loud.
              Artificial Analysis publishes intelligence and measured speed
              for 46 of OpenRouter's ~350 text models; the rest have a real
              price and a real context window and nothing else. Estimating
              them onto this chart would be a lie, and dropping them silently
              is what made "I can't compare Opus 5.5" true. So they sit here,
              under the chart, with what IS known about them. */}
          {unmeasured.length > 0 && (
            <div
              data-component="perf-unmeasured"
              className="mt-4 rounded-[12px] border border-amber-400/35 bg-amber-400/[0.07] px-4 py-3"
            >
              <h3 className="text-[14px] font-semibold text-amber-100">
                {unmeasured.length} model{unmeasured.length === 1 ? "" : "s"} here with no measured speed or intelligence
              </h3>
              <p className="mt-1 text-[12.5px] leading-relaxed text-ink-muted">
                Every model added here is looked up on Artificial Analysis by name. These came back with no published
                Intelligence Index and no measured output speed, so {unmeasured.length === 1 ? "it has" : "they have"} no
                dot on this chart. The price and context window below are read live from OpenRouter and are real.
              </p>
              <ul className="mt-2 divide-y divide-amber-400/15">
                {unmeasured.map((m) => (
                  <li key={m.slug} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2">
                    <span className="min-w-0 text-[13.5px] text-ink">
                      <b>{m.name}</b> <small className="text-ink-muted">{m.vendor}</small>
                    </span>
                    <span className="shrink-0 font-mono text-[12px] tabular-nums text-ink-muted">
                      {measuring.has(m.name)
                        ? "asking Artificial Analysis…"
                        : `${fmtP(m.pin)} in · ${fmtP(m.pout)} out · ${m.ctx} ctx · task ${fmt$(m.taskCost)}`}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </section>

      <section className="mt-5 rounded-[14px] border border-line bg-panel p-4 sm:p-5">
        <h2 className="text-[22px] font-bold tracking-[-0.01em] text-ink">Leaders</h2>
        <p className="mt-1 text-[13px] text-ink-muted">Click a row to pin that model on the chart above.</p>
        <div className="mt-3 grid gap-6 lg:grid-cols-3">
          <div><h3 className="mb-2 text-[14px] font-bold text-ink">Smartest</h3>{rankList(visible, (m) => m.intel, (m) => "" + (m.intel ?? "N/A"))}</div>
          <div><h3 className="mb-2 text-[14px] font-bold text-ink">Fastest output</h3>{rankList(visible, (m) => m.tps, (m) => (m.tps ?? "N/A") + " tok/s")}</div>
          <div>
            <h3 className="mb-2 text-[14px] font-bold text-ink">Cheapest standard task</h3>
            {rankList(visible, (m) => (m.taskCost === null ? null : 1 / (m.taskCost + 1e-6)), (m) => fmt$(m.taskCost))}
          </div>
        </div>
      </section>

      <section className="mt-5 rounded-[14px] border border-line bg-panel p-4 sm:p-5">
        <h2 className="text-[20px] font-bold text-ink">Free vs paid — can free compete?</h2>
        <div className="mt-3 grid gap-5 lg:grid-cols-2">
          <div className="rounded-[12px] border border-line p-4">
            <h3 className="text-[15px] font-bold" style={{ color: GREEN }}>● Completely free on OpenRouter</h3>
            <div className="mt-2">
              {freeModels.length ? freeModels.map((m) => (
                <button key={m.slug} onClick={() => pinModel(m.name, true)} className="flex w-full items-center justify-between gap-3 border-b border-line/60 py-2 text-left text-[13px] hover:bg-panel-2">
                  <span className="text-ink"><b>{m.name}</b> <small className="text-ink-muted">{m.vendor} · {m.open ? "open weights" : "proprietary"}</small></span>
                  <span className="text-right tabular-nums text-ink-muted">intel <b className="text-ink">{m.intel ?? "N/A"}</b> · {m.tps ?? "N/A"} tok/s<br /><small>$0{m.ttfa !== null ? ` · TTFA ${m.ttfa.toFixed(1)}s` : ""}</small></span>
                </button>
              )) : <p className="text-[13px] text-ink-muted">No $0 endpoints matched right now.</p>}
            </div>
          </div>
          <div className="rounded-[12px] border border-line p-4">
            <h3 className="text-[15px] font-bold" style={{ color: BLUE }}>● Best paid value at intelligence ≥ 40</h3>
            <div className="mt-2">
              {paidValue.map((m) => (
                <button key={m.slug} onClick={() => pinModel(m.name, true)} className="flex w-full items-center justify-between gap-3 border-b border-line/60 py-2 text-left text-[13px] hover:bg-panel-2">
                  <span className="text-ink"><b>{m.name}</b> <small className="text-ink-muted">{m.vendor}</small></span>
                  <span className="text-right tabular-nums text-ink-muted">intel <b className="text-ink">{m.intel}</b> · {fmt$(m.taskCost)}/task<br /><small>{m.tps ?? "N/A"} tok/s{m.ttfa !== null ? ` · TTFA ${m.ttfa.toFixed(0)}s` : ""}</small></span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section className="mt-5 rounded-[14px] border border-line bg-panel p-4 sm:p-5">
        <h2 className="text-[20px] font-bold text-ink">Compare models — pick 2 to 5</h2>
        <div className="mt-3 flex flex-wrap gap-1.5">
          {visible.map((m) => (
            <button key={m.slug} aria-pressed={compare.has(m.name)}
              onClick={() => setCompare((prev) => {
                const next = new Set(prev);
                if (next.has(m.name)) next.delete(m.name);
                else { if (next.size >= 5) next.delete([...next][0]!); next.add(m.name); }
                return next;
              })}
              className={`rounded-full border px-2.5 py-1 text-[12px] font-bold ${compare.has(m.name) ? "border-transparent bg-accent text-canvas" : "border-line bg-panel text-ink-muted hover:text-ink"}`}>
              {m.name}
            </button>
          ))}
        </div>
        <div className="mt-4 overflow-x-auto">
          {cmpSel.length < 2 ? (
            <p className="text-[13px] text-ink-muted">Select at least 2 models above (currently {cmpSel.length}).</p>
          ) : (
            <table className="w-full min-w-[560px] border-collapse text-[13px]">
              <thead><tr><th className="border-b border-line px-2 py-2 text-left"><span className="sr-only">Metric</span></th>{cmpSel.map((m) => <th key={m.slug} className="border-b border-line px-2 py-2 text-left text-[14px] text-ink">{m.name}</th>)}</tr></thead>
              <tbody>
                {cmpRows.map((r) => {
                  let best: number | null = null;
                  if (r.mode && r.vfn) best = r.mode === "max" ? Math.max(...cmpSel.map(r.vfn)) : Math.min(...cmpSel.map(r.vfn));
                  return (
                    <tr key={r.label}>
                      <th className="border-b border-line/60 px-2 py-2 text-left text-[11px] uppercase tracking-wide text-ink-muted">{r.label}</th>
                      {cmpSel.map((m) => (
                        <td key={m.slug} className={`border-b border-line/60 px-2 py-2 ${best !== null && r.vfn && r.vfn(m) === best ? "font-bold text-green-400" : "text-ink"}`}>{r.fn(m)}</td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </section>

      <section className="mt-5 rounded-[14px] border border-line bg-panel p-4 sm:p-5">
        <h2 className="text-[20px] font-bold text-ink">All the data — every number, every source</h2>
        <p className="mt-1 text-[13px] text-ink-muted">Click a column header to sort. “Est. 2,000-token time” = 2000 ÷ measured speed (speed already includes first-token time) — derived, shown apart from measured TTFA.</p>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[900px] border-collapse text-[12.5px]">
            <thead>
              <tr>
                {tableCols.map((c) => (
                  <th key={c.key} onClick={() => setSort((s) => (s.key === c.key ? { key: c.key, dir: (s.dir * -1) as 1 | -1 } : { key: c.key, dir: 1 }))}
                    className="cursor-pointer whitespace-nowrap border-b border-line px-2 py-2 text-left text-[11px] uppercase tracking-wide text-ink-muted hover:text-ink">
                    {c.label}{sort.key === c.key ? (sort.dir < 0 ? " ▼" : " ▲") : ""}
                  </th>
                ))}
                <th className="border-b border-line px-2 py-2 text-left text-[11px] uppercase tracking-wide text-ink-muted">Sources</th>
              </tr>
            </thead>
            <tbody>
              {tableRows.map((m) => (
                <tr key={m.slug} onClick={() => pinModel(m.name, true)} className="cursor-pointer hover:bg-panel-2">
                  <td className="whitespace-nowrap border-b border-line/50 px-2 py-1.5 text-ink"><span className="mr-1.5 inline-block h-2.5 w-2.5 rounded-full align-middle" style={{ background: m.color }} /><b>{m.name}</b></td>
                  <td className="whitespace-nowrap border-b border-line/50 px-2 py-1.5 text-ink-muted">{m.vendor}</td>
                  <td className="whitespace-nowrap border-b border-line/50 px-2 py-1.5 text-ink-muted">{m.typeLabel}</td>
                  <td className="border-b border-line/50 px-2 py-1.5 tabular-nums text-ink">{m.intel ?? "N/A"}</td>
                  <td className="border-b border-line/50 px-2 py-1.5 tabular-nums text-ink">{m.tps ?? "N/A"}</td>
                  <td className="border-b border-line/50 px-2 py-1.5 tabular-nums text-ink">{m.ttfa === null ? "N/A" : m.ttfa.toFixed(2)}</td>
                  <td className="border-b border-line/50 px-2 py-1.5 tabular-nums text-ink">{fmtP(m.pin)}</td>
                  <td className="border-b border-line/50 px-2 py-1.5 tabular-nums text-ink">{fmtP(m.pout)}</td>
                  <td className="border-b border-line/50 px-2 py-1.5 tabular-nums text-ink">{fmt$(m.taskCost)}</td>
                  <td className="border-b border-line/50 px-2 py-1.5 tabular-nums text-ink">{m.gen2k === null ? "N/A" : m.gen2k.toFixed(1)}</td>
                  <td className="border-b border-line/50 px-2 py-1.5 tabular-nums text-ink">{fmt$(m.aaCost)}</td>
                  <td className="border-b border-line/50 px-2 py-1.5 tabular-nums text-ink">{m.aaTime ?? "N/A"}</td>
                  <td className="whitespace-nowrap border-b border-line/50 px-2 py-1.5 text-ink">{m.ctx || "N/A"}</td>
                  <td className="whitespace-nowrap border-b border-line/50 px-2 py-1.5 text-ink-muted">{m.effort}</td>
                  <td className="whitespace-nowrap border-b border-line/50 px-2 py-1.5">
                    <a href={`https://artificialanalysis.ai/models/${m.slug}`} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()} className="text-accent hover:underline">AA</a>
                    {" · "}
                    {m.orId ? <a href={`https://openrouter.ai/${m.orId.replace(/:(free|tee)$/i, "")}`} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()} className="text-accent hover:underline">OR</a> : <span className="text-ink-muted">—</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <div className="mt-5 rounded-[12px] border border-amber-400/40 bg-amber-400/10 px-4 py-3 text-[13px] leading-relaxed text-amber-200">
        ⚠ Each intelligence score is at that model&apos;s evaluation effort (Max / Xhigh / High / Reasoning / default, labelled per model) — higher effort
        thinks longer, which is also why several Max models show very high time-to-first-answer-token. Cross-effort comparisons are indicative, not exact.
      </div>

      <footer className="mt-5 text-[12.5px] leading-relaxed text-ink-muted">
        <p>
          <b className="text-ink">Methodology.</b> Intelligence, speed, TTFA and AA task economics are measured by{" "}
          <a className="text-accent hover:underline" href="https://artificialanalysis.ai/leaderboards/models" target="_blank" rel="noopener noreferrer">Artificial Analysis</a>{" "}
          (output speed = output tokens ÷ total request time including first token, averaged over recent runs); prices are{" "}
          <a className="text-accent hover:underline" href="https://openrouter.ai/api/v1/models" target="_blank" rel="noopener noreferrer">OpenRouter&apos;s models API</a>,
          base variant, provider-dependent in practice. Standard-task cost = 10,000×input + 2,000×output. This page re-reads both sources at most every six hours
          (data shown: {source === "seed" ? "seed snapshot" : "live read"} at {fmtDate(retrievedAt)}); new models AA lists enter the top-by-intelligence / fastest selection automatically.
          Free = a $0 OpenRouter <code>:free</code> endpoint today; open-weight = downloadable weights hosted paid (families documented in the data layer).
        </p>
      </footer>

      {tip && (
        <div className="pointer-events-none fixed z-50 w-[320px] max-w-[92vw] rounded-[12px] border border-line bg-elevated/95 p-3.5 shadow-2xl"
          style={{ left: Math.min(tip.x + 16, (typeof window !== "undefined" ? window.innerWidth : 1200) - 336), top: Math.min(tip.y + 14, (typeof window !== "undefined" ? window.innerHeight : 800) - 320) }}>
          <div className="text-[15px] font-bold text-ink">{tip.m.name}<span className="ml-2 rounded-full px-2 py-0.5 align-middle text-[10px] font-extrabold text-canvas" style={{ background: tip.m.color }}>{tip.m.typeLabel}</span></div>
          <div className="mb-2 text-[11.5px] text-ink-muted">{tip.m.vendor} · ctx {tip.m.ctx || "N/A"}{tip.m.note ? ` · ${tip.m.note}` : ""}</div>
          <table className="w-full border-collapse text-[12px]">
            <tbody>
              {([
                [`Intelligence (AA, ${tip.m.effort})`, tip.m.intel === null ? "N/A" : "" + tip.m.intel],
                ["Measured output speed", tip.m.tps === null ? "N/A" : tip.m.tps + " tok/s"],
                ["Time to first answer token", tip.m.ttfa === null ? "N/A" : tip.m.ttfa.toFixed(2) + "s"],
                ["Est. 2,000-token time", tip.m.gen2k === null ? "N/A" : tip.m.gen2k.toFixed(1) + "s"],
                ["Price /1M in · out", `${fmtP(tip.m.pin)} · ${fmtP(tip.m.pout)}`],
                ["Standard task (10k+2k)", fmt$(tip.m.taskCost)],
                ["AA agentic task $ · min", `${fmt$(tip.m.aaCost)} · ${tip.m.aaTime === null ? "N/A" : tip.m.aaTime + " min"}`],
              ] as [string, string][]).map(([k, v]) => (
                <tr key={k}><td className="py-0.5 pr-2 text-ink-muted">{k}</td><td className="py-0.5 text-right font-bold text-ink">{v}</td></tr>
              ))}
            </tbody>
          </table>
          <div className="mt-2 flex gap-3 text-[12px]">
            <a href={`https://artificialanalysis.ai/models/${tip.m.slug}`} target="_blank" rel="noopener noreferrer" className="text-accent hover:underline">AA model page ↗</a>
            {tip.m.orId && <a href={`https://openrouter.ai/${tip.m.orId.replace(/:(free|tee)$/i, "")}`} target="_blank" rel="noopener noreferrer" className="text-accent hover:underline">OpenRouter ↗</a>}
          </div>
        </div>
      )}
    </div>
  );
}
