// ---------------------------------------------------------------------------
// AI Rankings — the Performance lab's live data layer.
//
// The lab plots intelligence against measured speed. Neither number is
// static, and a chart frozen on the day it was built would quietly become
// the thing this board exists to avoid — so this module re-reads both
// sources on a clock:
//
//   intelligence, TTFA, AA task economics  Artificial Analysis leaderboard
//   output speed (tok/s)                   each model's AA page
//   price per 1M tokens                    OpenRouter's models API
//
// New models enter on their own: the selection is "the 34 highest
// Intelligence Index scores AA publishes, plus the 10 quickest by AA task
// time" — so a model AA lists tomorrow is on the chart tomorrow, no code
// change and no hand edit. Anything that cannot be read stays null and
// the lab shows N/A; a failed read of a whole source falls back to the
// dated seed snapshot (perfSeed.ts) and says so in the response.
//
// The leaderboard HTML is a server-rendered table; parsing it by row is
// brittle if AA redesigns, which is why every parse here is defensive and
// unit-tested against recorded-shaped fixtures (perf.test.ts). The module
// cache holds the last good build for PERF_TTL_MS: a visitor never waits
// on 40 page fetches more than once every six hours, and the daily sweep
// ping warms it (see /api/ai-rankings/perf).
// ---------------------------------------------------------------------------

import { PERF_SEED, PERF_SEED_RETRIEVED_AT, type PerfSeedModel } from "./perfSeed";

export const AA_LEADERBOARD_URL = "https://artificialanalysis.ai/leaderboards/models";
export const OPENROUTER_MODELS_URL = "https://openrouter.ai/api/v1/models";
export const PERF_TTL_MS = 6 * 60 * 60 * 1000;
// Every model on the leaderboard that AA actually scores, plus the fastest
// few it does not. The old numbers (34 / 10 / 54) threw away scored rows we
// had already fetched — measured 2026-12-25: 44 rows came back with an
// Intelligence Index and 40 survived the cut. A model that misses this slice
// is still reachable: adding it asks AA for its own page.
const TOP_BY_INTEL = 60;
const TOP_BY_SPEED = 10;
const MAX_MODELS = 80;
const FETCH_TIMEOUT_MS = 15_000;

/** One model on the lab chart. Null means "not measured/read", never zero. */
export interface PerfModel {
  name: string;
  vendor: string;
  /** Artificial Analysis model slug, for the source link. */
  slug: string;
  /** OpenRouter id when one matched (may carry a :free/:tee suffix). */
  orId?: string;
  intel: number | null;
  /** The AA effort setting the intelligence score was measured at. */
  effort: string;
  /** Measured end-to-end output tokens/sec (AA model page). */
  tps: number | null;
  /** Seconds to first answer token (AA leaderboard). */
  ttfa: number | null;
  aaCost: number | null;
  aaTime: number | null;
  /** USD per 1M tokens, OpenRouter base price. */
  pin: number | null;
  pout: number | null;
  ctx: string;
  type: "free" | "paid";
  open: boolean;
  note?: string;
}

export interface PerfDataset {
  models: PerfModel[];
  retrievedAt: string;
  source: "live" | "seed";
}

// ----- Artificial Analysis leaderboard parsing -------------------------------

export interface AaRow {
  name: string;
  vendor: string;
  slug: string;
  intel: number | null;
  effort: string;
  aaCost: number | null;
  aaTime: number | null;
  ttfa: number | null;
  ctx: string;
}

// Tags become "|" so cell/element boundaries survive flattening: the model
// cell holds name and effort in sibling elements, and with tags deleted
// outright they would fuse into one unreadable cell.
const stripTags = (html: string) =>
  html.replace(/<[^>]+>/g, "|").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/[ \t]+/g, " ").trim();

const EFFORT_RE = /max|xhigh|high|reasoning|fallback|persistent|low|medium/i;

/**
 * Parse the AA models leaderboard's server-rendered table into rows.
 *
 * A row's cells, text-flattened and split on "|", look like:
 *   "Claude Fable 5.2", "", "Max, Default Fallback", "65", "$26.54", "42.4",
 *   "265.91", "1M", "Model", "Providers"
 * Rows evaluated at their default have no effort cell. So: the first cell
 * is the name, the first purely-numeric cell after it is the index, the
 * cell before the index is the effort when it reads like one, and the
 * money/time cells are matched by their shapes ("$…", then two numbers).
 * "--" means AA has no value: null, the honest answer.
 */
export function parseAaLeaderboard(html: string): AaRow[] {
  const rows: AaRow[] = [];
  for (const tr of html.matchAll(/<tr[\s\S]*?<\/tr>/g)) {
    const rowHtml = tr[0];
    const slug = /href="\/models\/([^"/]+)"/.exec(rowHtml)?.[1];
    if (!slug) continue;
    const vendor = /alt="([^"]+)"/.exec(rowHtml)?.[1] ?? "";
    // Non-empty segments only: nested spans leave empty seams between real
    // cells, and positions below are counted in real cells, not seams.
    const cells = stripTags(rowHtml).split("|").map((c) => c.trim()).filter(Boolean);
    const name = cells[0] ?? "";
    if (!name || /^model$/i.test(name)) continue;
    const num = (s: string | undefined): number | null => {
      if (!s || s === "--") return null;
      const n = Number(s.replace(/[$,]/g, ""));
      return Number.isFinite(n) ? n : null;
    };
    // Positional, not "first number wins": a row AA hasn't scored reads
    // [--, --, --, TTFA, ctx], and the first bare number in it is the TTFA
    // — reading it as the Intelligence Index would crown it smartest.
    let i = 1;
    let effort = "default";
    const maybeEffort = cells[1] ?? "";
    if (maybeEffort && maybeEffort !== "--" && !/^-?[\d$.]/.test(maybeEffort) && EFFORT_RE.test(maybeEffort)) {
      effort = maybeEffort;
      i = 2;
    }
    rows.push({
      name,
      vendor,
      slug,
      intel: num(cells[i]),
      effort,
      aaCost: num(cells[i + 1]),
      aaTime: num(cells[i + 2]),
      ttfa: num(cells[i + 3]),
      ctx: cells.slice(i + 1).find((c) => /^\d+(?:\.\d+)?[kM]$/i.test(c)) ?? "",
    });
  }
  return rows;
}

/**
 * Which rows make the chart: the smartest 34 AA scores it, plus the 10
 * fastest by AA task time. The union is the point — a fast free model with
 * a modest index (the Nemotron shape) would never make a pure top-by-intel
 * cut, and a slow flagship would never make a pure speed cut.
 */
export function selectPerfRows(rows: AaRow[], seedSlugs: Set<string>): AaRow[] {
  const scored = rows.filter((r) => r.intel !== null);
  const byIntel = [...scored].sort((a, b) => (b.intel ?? 0) - (a.intel ?? 0)).slice(0, TOP_BY_INTEL);
  const bySpeed = rows
    .filter((r) => r.aaTime !== null)
    .sort((a, b) => (a.aaTime ?? Infinity) - (b.aaTime ?? Infinity))
    .slice(0, TOP_BY_SPEED);
  const picked = new Map<string, AaRow>();
  for (const r of [...byIntel, ...bySpeed, ...rows.filter((r) => seedSlugs.has(r.slug))]) {
    if (!picked.has(r.slug)) picked.set(r.slug, r);
  }
  // Hand-verified seed models keep their slots when the live lists outgrow
  // the cap; everyone else competes on intelligence for what remains.
  const seeds = [...picked.values()].filter((r) => seedSlugs.has(r.slug));
  const rest = [...picked.values()]
    .filter((r) => !seedSlugs.has(r.slug))
    .sort((a, b) => (b.intel ?? -1) - (a.intel ?? -1));
  return [...seeds, ...rest]
    .slice(0, MAX_MODELS)
    .sort((a, b) => (b.intel ?? -1) - (a.intel ?? -1));
}

/** Measured output speed from an AA model page ("Output speed 108 tok/s"). */
export function parseAaSpeed(html: string): number | null {
  const clean = html.replace(/<[^>]+>/g, " ");
  const m = /Output speed\s+([0-9]+(?:\.[0-9]+)?)\s*tok\/s/.exec(clean);
  if (!m) return null;
  const n = Number(m[1]);
  return Number.isFinite(n) && n > 0 ? n : null;
}

// ----- OpenRouter pricing ------------------------------------------------------

export interface OrEntry {
  id: string;
  pin: number | null;
  pout: number | null;
  free: boolean;
}

const squash = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "");

export function orEntriesOf(json: unknown): OrEntry[] {
  const data = (json as { data?: unknown })?.data;
  if (!Array.isArray(data)) return [];
  const out: OrEntry[] = [];
  for (const raw of data) {
    const e = raw as { id?: string; pricing?: { prompt?: string; completion?: string } };
    if (!e?.id || typeof e.id !== "string") continue;
    const per1m = (v: string | undefined) => {
      if (v === undefined) return null;
      const n = Number(v) * 1e6;
      return Number.isFinite(n) ? n : null;
    };
    const pin = per1m(e.pricing?.prompt);
    const pout = per1m(e.pricing?.completion);
    out.push({ id: e.id, pin, pout, free: /:free$/i.test(e.id) || (pin === 0 && pout === 0) });
  }
  return out;
}

/** "anthropic/claude-fable-5.2:free" → "claudefable52" — vendor and variant stripped. */
function orKey(id: string): string {
  const tail = id.split("/").slice(1).join("/") || id;
  return squash(tail.replace(/:(free|tee|batch|nitro|floor)$/i, ""));
}

/**
 * The one OpenRouter entry that is this model, or undefined.
 *
 * Exactness over cleverness, for the same reason scores.ts refuses to
 * guess: a wrong price on the chart is worse than N/A. Two passes — the
 * seed's known id first (it was verified by hand), then a squashed
 * name/slug equality that must be unique. `:free` variants win ties
 * because a $0 endpoint is the fact a visitor came for.
 */
export function matchOpenRouter(
  row: Pick<AaRow, "name" | "slug">,
  seedOrId: string | undefined,
  entries: OrEntry[],
): OrEntry | undefined {
  if (seedOrId) {
    const hit = entries.find((e) => e.id === seedOrId);
    if (hit) return hit;
  }
  const wants = new Set([squash(row.name), squash(row.slug.replace(/-/g, " ")), squash(row.slug)]);
  const hits = entries.filter((e) => wants.has(orKey(e.id)) && !/:batch$/i.test(e.id));
  if (!hits.length) return undefined;
  const free = hits.filter((e) => e.free);
  const pool = free.length ? free : hits;
  return pool.length === 1 ? pool[0] : undefined;
}

// ----- classification ----------------------------------------------------------

/**
 * Weights you can download, by the names labs actually ship them under.
 *
 * Deliberately a list of families, not vibes: "paid" is the default and a
 * family joins only when its releases are open-weight as a rule. The seed
 * snapshot's per-model verdicts (read by hand) override this for models
 * already known, so a family rule can never silently reclassify one.
 */
const OPEN_TOKENS = [
  "deepseek", "qwen", "glm", "kimi", "moonshot", "minimax", "mimo",
  "nemotron", "gemma", "gpt-oss", "llama", "granite", "phi-", "olmo",
  "muse spark open", "ergo", "command a", "solar open", "mistral small",
  "mistral medium", "ministral", "magistral", "devstral", "codestral",
];

export function classifyOpen(name: string, vendor: string, seedOpen?: boolean): boolean {
  if (seedOpen !== undefined) return seedOpen;
  const text = `${vendor} ${name}`.toLowerCase();
  return OPEN_TOKENS.some((t) => text.includes(t));
}

const VENDOR_LABEL: [RegExp, string][] = [
  [/anthropic/i, "Anthropic"],
  [/openai/i, "OpenAI"],
  [/google/i, "Google"],
  [/meta/i, "Meta"],
  [/deepseek/i, "DeepSeek"],
  [/qwen|alibaba/i, "Alibaba Qwen"],
  [/z\.?ai|glm/i, "Z.ai (GLM)"],
  [/nvidia/i, "NVIDIA"],
  [/minimax/i, "MiniMax"],
  [/moonshot|kimi/i, "Moonshot / Kimi"],
  [/mistral/i, "Mistral AI"],
  [/x\.?ai/i, "xAI"],
  [/xiaomi/i, "Xiaomi"],
  [/tencent/i, "Tencent"],
  [/amazon/i, "Amazon"],
  [/upstage/i, "Upstage"],
  [/stepfun/i, "StepFun"],
];

export function vendorLabel(raw: string): string {
  for (const [re, label] of VENDOR_LABEL) if (re.test(raw)) return label;
  return raw.trim();
}

// ----- building the dataset -----------------------------------------------------

const seedBySlug = new Map<string, PerfSeedModel>(PERF_SEED.map((m) => [m.slug, m]));

export function seedDataset(): PerfDataset {
  return {
    models: PERF_SEED.map((m) => ({
      name: m.name, vendor: m.vendor, slug: m.slug, orId: m.orId,
      intel: m.intel, effort: m.effort, tps: m.tps, ttfa: m.ttfa,
      aaCost: m.aaCost, aaTime: m.aaTime, pin: m.pin, pout: m.pout,
      ctx: m.ctx, type: m.type, open: m.open, note: m.note,
    })),
    retrievedAt: PERF_SEED_RETRIEVED_AT,
    source: "seed",
  };
}

async function fetchText(url: string, fetcher: typeof fetch): Promise<string> {
  const res = await fetcher(url, {
    headers: { Accept: "text/html,application/json" },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`${url} → ${res.status}`);
  return res.text();
}

/** Speeds are ~40 small page reads; run them six at a time so one slow page can't stall the build. */
async function speedsFor(slugs: string[], fetcher: typeof fetch): Promise<Map<string, number | null>> {
  const out = new Map<string, number | null>();
  const queue = [...slugs];
  const workers = Array.from({ length: 6 }, async () => {
    for (;;) {
      const slug = queue.shift();
      if (!slug) return;
      try {
        out.set(slug, parseAaSpeed(await fetchText(`https://artificialanalysis.ai/models/${slug}`, fetcher)) ?? seedBySlug.get(slug)?.tps ?? null);
      } catch {
        out.set(slug, seedBySlug.get(slug)?.tps ?? null);
      }
    }
  });
  await Promise.all(workers);
  return out;
}

/**
 * Read AA + OpenRouter and build the chart dataset. Throws when AA's
 * leaderboard itself can't be read (the caller then serves the seed);
 * individual missing speeds or prices degrade to null, shown as N/A.
 */
export async function buildPerfDataset(fetcher: typeof fetch = fetch, now = Date.now()): Promise<PerfDataset> {
  const [html, orJson] = await Promise.all([
    fetchText(AA_LEADERBOARD_URL, fetcher),
    fetcher(OPENROUTER_MODELS_URL, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) })
      .then(async (r) => (r.ok ? r.json() : null))
      .catch(() => null),
  ]);
  const rows = parseAaLeaderboard(html);
  if (!rows.length) throw new Error("Artificial Analysis leaderboard parsed to zero rows");
  const picked = selectPerfRows(rows, new Set(seedBySlug.keys()));
  const [speeds, or] = await Promise.all([
    speedsFor(picked.map((r) => r.slug), fetcher),
    Promise.resolve(orEntriesOf(orJson)),
  ]);

  const models: PerfModel[] = picked.map((r) => {
    const seed = seedBySlug.get(r.slug);
    const match = or.length ? matchOpenRouter(r, seed?.orId, or) : undefined;
    const vendor = vendorLabel(seed?.vendor || r.vendor || (match?.id.split("/")[0] ?? ""));
    const free = Boolean(match?.free) || seed?.type === "free";
    return {
      name: r.name,
      vendor,
      slug: r.slug,
      orId: match?.id ?? seed?.orId,
      intel: r.intel,
      effort: r.effort,
      tps: speeds.get(r.slug) ?? seed?.tps ?? null,
      ttfa: r.ttfa,
      aaCost: r.aaCost,
      aaTime: r.aaTime,
      // A verified $0 endpoint (seed) outranks a paid listing match: showing
      // a price for a model the lab calls free would contradict itself.
      pin: free && seed?.type === "free" && !match?.free ? 0 : match ? match.pin : (seed?.pin ?? null),
      pout: free && seed?.type === "free" && !match?.free ? 0 : match ? match.pout : (seed?.pout ?? null),
      ctx: r.ctx || seed?.ctx || "",
      type: free ? "free" : "paid",
      open: classifyOpen(r.name, vendor, seed?.open),
      note: seed?.note,
    };
  });

  return { models, retrievedAt: new Date(now).toISOString(), source: "live" };
}

// ----- the cache ---------------------------------------------------------------

let cache: { at: number; data: PerfDataset } | null = null;
let inflight: Promise<PerfDataset> | null = null;

/**
 * The dataset, refreshed at most every PERF_TTL_MS. Concurrent first
 * callers share one build. A failed rebuild serves the seed (labelled by
 * source) rather than an error page — a dated snapshot beats a blank lab.
 */
export async function getPerfDataset(fetcher: typeof fetch = fetch, now = Date.now()): Promise<PerfDataset> {
  if (cache && now - cache.at < PERF_TTL_MS) return cache.data;
  if (!inflight) {
    inflight = buildPerfDataset(fetcher, now)
      .then((data) => {
        cache = { at: now, data };
        return data;
      })
      .catch(() => seedDataset())
      .finally(() => {
        inflight = null;
      });
  }
  return inflight;
}

/** Test hook: forget the cached build. */
export function resetPerfCache(): void {
  cache = null;
  inflight = null;
}

// ---------------------------------------------------------------------------
// One model's own Artificial Analysis page.
//
// The leaderboard page we read is a top slice, and selectPerfRows cuts it
// again to MAX_MODELS. So "Artificial Analysis has not benchmarked it" was
// the wrong thing to tell the owner about Claude Opus 5.5: AA ranks 73
// models and has a full page for it — Intelligence Index 55, output speed
// 120 tok/s, time to first answer token 269.96s. It simply never reached our
// chart, because it is 19th by intelligence and our cut keeps the top 34 by
// intelligence plus the 10 fastest, which it misses on both counts.
//
// So when a model is added from OpenRouter and the leaderboard has no row
// for it, we ask AA for that one page. One request, on demand, for the model
// the person actually asked about.
// ---------------------------------------------------------------------------

/** What a model's own AA page measures. Null anywhere means "not published". */
export interface AaModelPage {
  intel: number | null;
  effort: string;
  tps: number | null;
  ttfa: number | null;
  aaCost: number | null;
  aaTime: number | null;
}

const num = (s: string | undefined): number | null => {
  if (!s) return null;
  const n = Number(s.replace(/,/g, ""));
  return Number.isFinite(n) ? n : null;
};

export function parseAaModelPage(html: string): AaModelPage {
  const clean = html.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ");
  const grab = (re: RegExp): string | undefined => re.exec(clean)?.[1];
  return {
    intel: num(grab(/([0-9]{1,3}(?:\.[0-9]+)?)\s+Artificial Analysis Intelligence Index/)),
    // "Claude Opus 5.5 (Max, Default Fallback) is above average..."
    effort: grab(/\(([^()]{1,40})\)\s+is (?:above|below|about)/) ?? "",
    tps: num(grab(/Output speed\s+([0-9]+(?:\.[0-9]+)?)\s*tok\/s/)),
    ttfa: num(grab(/Time to first answer token\s+([0-9]+(?:\.[0-9]+)?)\s*s/)),
    aaCost: num(grab(/\$([0-9][0-9,]*(?:\.[0-9]+)?)\s+Cost per Intelligence Index task/)),
    aaTime: num(grab(/([0-9]+(?:\.[0-9]+)?)\s+Time per Intelligence Index task/)),
  };
}

/**
 * The slugs AA might file a model under, best first.
 *
 * AA writes "claude-opus-5-5" where OpenRouter writes
 * "anthropic/claude-opus-5.5" — the vendor prefix dropped and the dots in
 * the version turned into dashes. The display name is tried as well, since
 * open-weight models are often named differently by the two sites.
 */
export function aaSlugCandidates(orId: string, name = ""): string[] {
  const out: string[] = [];
  const push = (s: string) => {
    const v = s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    if (v && !out.includes(v)) out.push(v);
  };
  const tail = orId.split("/").slice(1).join("/") || orId;
  push(tail.replace(/:(free|beta|extended|thinking|batch|tee)$/i, ""));
  if (name) push(name);
  push(orId.replace("/", "-"));
  return out;
}
