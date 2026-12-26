// ---------------------------------------------------------------------------
// AI Rankings — the OpenRouter catalogue.
//
// One public endpoint (no key) lists every model OpenRouter serves, with its
// real prices, context window, open-weights flag and — the field this whole
// feature rests on — its input and output modalities.
//
// That last field is what makes "auto-add LLMs, never image or video models"
// a guarantee rather than a guess. A model whose output modalities are text
// and nothing else writes words; one that lists audio or image or video among
// them does not, however much its name reads like a chat model. Lyria 4 is a
// Google model with a version number, published the same week as Gemini
// Helium, and the only thing that separates them here is that Lyria's output
// modalities are ["text","audio"]. No keyword list would have caught that.
//
// Everything in this file is pure: the fetch lives in the route beside it, so
// the matcher and the search can be tested against recorded shapes.
// ---------------------------------------------------------------------------

/** The fields of an OpenRouter /models entry that this app reads. */
export interface RawOrModel {
  id?: unknown;
  canonical_slug?: unknown;
  name?: unknown;
  description?: unknown;
  created?: unknown;
  context_length?: unknown;
  is_open_weight?: unknown;
  hugging_face_id?: unknown;
  architecture?: unknown;
  pricing?: unknown;
  supported_parameters?: unknown;
  benchmarks?: unknown;
}

export interface OrModel {
  /** "anthropic/claude-opus-5.6" — what you'd pass to the API. */
  id: string;
  /** "Claude Opus 5.6" — the vendor prefix stripped off. */
  name: string;
  /** "Anthropic", from the name's prefix or the id's owner. */
  vendor: string;
  summary: string;
  /** Unix seconds OpenRouter first listed it, 0 when unknown. */
  created: number;
  contextLength: number | null;
  /** USD per 1,000,000 input tokens. */
  pin: number | null;
  /** USD per 1,000,000 output tokens. */
  pout: number | null;
  inputModalities: string[];
  outputModalities: string[];
  openWeights: boolean;
  /** "owner/repo" when OpenRouter knows the Hugging Face repo. */
  hfId: string | null;
  /** Whether a $0 endpoint is listed (the ":free" suffix, or a zero price). */
  free: boolean;
  /** Best Design Arena Elo OpenRouter publishes for it, when any. */
  elo: number | null;
  supportsTools: boolean;
  supportsVision: boolean;
}

const str = (v: unknown): string => (typeof v === "string" ? v.trim() : "");

/**
 * A price per 1M tokens from OpenRouter's per-token string.
 *
 * "0.000004" is four dollars a million. A missing or unparseable price is
 * null, never 0 — "free" and "nobody published a price" sort to opposite ends
 * of a cost chart, and guessing zero would put an unpriced model at the top.
 */
function perMillion(v: unknown): number | null {
  const s = str(v);
  if (!s) return null;
  const n = Number(s);
  if (!Number.isFinite(n) || n < 0) return null;
  // Four significant decimals after scaling: $0.0035/M is a real price.
  return Math.round(n * 1e6 * 10000) / 10000;
}

function strList(v: unknown): string[] {
  return Array.isArray(v) ? v.map((x) => str(x).toLowerCase()).filter(Boolean) : [];
}

/** The highest Design Arena Elo in the benchmarks blob, when there is one. */
function bestElo(v: unknown): number | null {
  if (!v || typeof v !== "object") return null;
  let best: number | null = null;
  for (const runs of Object.values(v as Record<string, unknown>)) {
    if (!Array.isArray(runs)) continue;
    for (const run of runs) {
      if (!run || typeof run !== "object") continue;
      const elo = Number((run as Record<string, unknown>).elo);
      if (Number.isFinite(elo) && elo > 0 && (best === null || elo > best)) best = elo;
    }
  }
  return best;
}

/** Title-case a vendor slug: "mistralai" stays, "meta-llama" → "Meta Llama". */
function vendorFrom(name: string, id: string): string {
  const prefix = name.includes(": ") ? name.slice(0, name.indexOf(": ")).trim() : "";
  if (prefix) return prefix;
  const owner = id.split("/")[0] ?? "";
  return owner
    .split(/[-_]/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

/** One catalogue entry, or null when the shape is unusable. */
export function normaliseOrModel(raw: RawOrModel): OrModel | null {
  const id = str(raw.id);
  if (!id) return null;
  const fullName = str(raw.name) || id;
  const arch = (raw.architecture && typeof raw.architecture === "object" ? raw.architecture : {}) as Record<string, unknown>;
  const pricing = (raw.pricing && typeof raw.pricing === "object" ? raw.pricing : {}) as Record<string, unknown>;

  const outputModalities = strList(arch.output_modalities);
  const inputModalities = strList(arch.input_modalities);
  const pin = perMillion(pricing.prompt);
  const pout = perMillion(pricing.completion);
  const params = strList(raw.supported_parameters);
  const ctx = Number(raw.context_length);

  return {
    id,
    name: fullName.includes(": ") ? fullName.slice(fullName.indexOf(": ") + 2).trim() : fullName,
    vendor: vendorFrom(fullName, id),
    summary: str(raw.description).slice(0, 400),
    created: Number.isFinite(Number(raw.created)) ? Number(raw.created) : 0,
    contextLength: Number.isFinite(ctx) && ctx > 0 ? ctx : null,
    pin,
    pout,
    inputModalities,
    outputModalities,
    openWeights: raw.is_open_weight === true,
    hfId: str(raw.hugging_face_id) || null,
    free: /:free$/.test(id) || (pin === 0 && pout === 0),
    elo: bestElo(raw.benchmarks),
    supportsTools: params.includes("tools"),
    supportsVision: inputModalities.includes("image"),
  };
}

export function normaliseCatalogue(data: unknown): OrModel[] {
  const list = Array.isArray(data) ? data : [];
  const out: OrModel[] = [];
  for (const raw of list) {
    const m = normaliseOrModel((raw ?? {}) as RawOrModel);
    if (m) out.push(m);
  }
  return out;
}

// ----- the text-only gate ----------------------------------------------------

/**
 * Whether this model answers in words and nothing else.
 *
 * The one rule behind auto-adding. A model with no declared output modalities
 * fails it: an unstated modality is unknown, and "unknown" must not open the
 * gate that exists to keep image and video models off the LLM board.
 */
export function isTextOnly(m: Pick<OrModel, "outputModalities">): boolean {
  const out = m.outputModalities;
  return out.length > 0 && out.every((x) => x === "text");
}

/** What a model makes, for a row that has to say why it was or wasn't added. */
export function outputLabel(m: Pick<OrModel, "outputModalities">): string {
  if (!m.outputModalities.length) return "output not stated";
  return m.outputModalities.join(" + ");
}

// ----- matching a spoken name to the catalogue -------------------------------

/** Lowercase alphanumerics only: "DeepSeek-V4.1-Flash" → "deepseekv41flash". */
export function normKey(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, "");
}

export type OrIndex = Map<string, OrModel>;

/**
 * Every spelling of every model, pointing at the model.
 *
 * First writer wins for a given key, and the list is walked in catalogue order,
 * so a shorter canonical id is not shadowed by a dated variant that happens to
 * normalise to the same thing.
 */
export function buildOrIndex(models: OrModel[]): OrIndex {
  const index: OrIndex = new Map();
  const put = (key: string, m: OrModel) => {
    if (key.length >= 3 && !index.has(key)) index.set(key, m);
  };
  for (const m of models) {
    put(normKey(m.name), m);
    put(normKey(m.id.split("/").pop() ?? ""), m);
    put(normKey(m.id), m);
    // "Claude Opus 5.6" also answers to "Anthropic Claude Opus 5.6".
    put(normKey(`${m.vendor} ${m.name}`), m);
  }
  return index;
}

/**
 * The catalogue entry a name from a video refers to, or undefined.
 *
 * Exact first. Then a contained match, but only when the shorter key is at
 * least 8 characters and the two are close in length — enough that
 * "DeepSeek-V4.1-Flash-1214" finds "deepseek-v4.1-flash", while "Dust 9B"
 * cannot wander into some unrelated model that merely contains "dust".
 */
export function matchOrModel(name: string, index: OrIndex): OrModel | undefined {
  const key = normKey(name);
  if (key.length < 3) return undefined;
  const exact = index.get(key);
  if (exact) return exact;

  let best: OrModel | undefined;
  let bestLen = 0;
  for (const [k, m] of index) {
    if (k.length < 8) continue;
    const contains = k.includes(key) || key.includes(k);
    if (!contains) continue;
    const shorter = Math.min(k.length, key.length);
    const longer = Math.max(k.length, key.length);
    // A match has to be most of both strings, so a version bump or a date
    // suffix still matches and a shared prefix alone does not.
    if (shorter / longer < 0.6) continue;
    if (shorter > bestLen) {
      best = m;
      bestLen = shorter;
    }
  }
  return best;
}

// ----- search ----------------------------------------------------------------

export interface SearchHit {
  model: OrModel;
  /** Higher is a better match; only used to order the list. */
  score: number;
}

/**
 * Rank the catalogue against what someone typed.
 *
 * Name beats id beats summary, and a prefix beats a mention, so typing
 * "gemini" puts the Gemini models above a model whose description happens to
 * compare itself to Gemini. An empty query returns the newest models, which is
 * the useful thing to look at before you have typed anything.
 */
export function searchOrModels(models: OrModel[], query: string, limit = 40): OrModel[] {
  const q = query.trim().toLowerCase();
  if (!q) return [...models].sort((a, b) => b.created - a.created).slice(0, limit);

  const terms = q.split(/\s+/).filter(Boolean);
  const hits: SearchHit[] = [];
  for (const m of models) {
    const name = m.name.toLowerCase();
    const id = m.id.toLowerCase();
    const vendor = m.vendor.toLowerCase();
    const summary = m.summary.toLowerCase();

    let score = 0;
    let missed = false;
    for (const t of terms) {
      if (name === t) score += 100;
      else if (name.startsWith(t)) score += 60;
      else if (name.includes(t)) score += 40;
      else if (vendor.includes(t)) score += 25;
      else if (id.includes(t)) score += 20;
      else if (summary.includes(t)) score += 5;
      else {
        missed = true;
        break;
      }
    }
    // Every word has to land somewhere: "free qwen" must not match a Qwen
    // model with no free endpoint just because "qwen" hit.
    if (missed) continue;
    if (m.free) score += 3;
    // A ":batch" endpoint or a "~" alias is the same model by another door:
    // still findable, never ahead of the real entry it duplicates.
    if (isAliasId(m.id)) score -= 1000;
    hits.push({ model: m, score });
  }

  return hits
    .sort((a, b) => b.score - a.score || b.model.created - a.model.created)
    .slice(0, limit)
    .map((h) => h.model);
}

/**
 * Which board category a model belongs in, read from what it PUTS OUT.
 *
 * Same evidence rule as the auto-add gate: the modalities decide, never the
 * name. It only picks the shelf — the owner is the one clicking Add, so a
 * wrong guess costs them one correction, not a wrong model on the board.
 */
export function categoryForOrModel(m: Pick<OrModel, "outputModalities">): string {
  const out = m.outputModalities;
  if (out.includes("video")) return "text-to-video";
  if (out.includes("image")) return "image";
  if (out.includes("audio")) return "tts";
  return "llm";
}

/**
 * An id that is a second door to a model already in the list, not a model.
 *
 * OpenRouter publishes ":batch" endpoints and "~" moving aliases beside the
 * real entries. Searching "opus" returned seventeen rows, eight of them
 * "(batch)" copies of the same model — noise the owner has to read past
 * before finding the one they meant. They are still in the catalogue; they
 * just stop competing for the first screenful.
 */
export function isAliasId(id: string): boolean {
  return id.startsWith("~") || id.includes(":batch");
}

/**
 * An OpenRouter model as a row the Charts page can hold.
 *
 * Price, context and what it costs to run are real, read straight from
 * OpenRouter. Intelligence and speed are left null ON PURPOSE: those are
 * Artificial Analysis measurements, and AA has measured 46 of OpenRouter's
 * ~350 text models. A model it has not measured enters the lab with its
 * true prices and says plainly that it has no measured numbers yet, rather
 * than being estimated onto a chart or silently dropped — which is what it
 * did before, and is why "I can't compare Opus 5.5" was true.
 */
export function orToPerfRow(m: OrModel): {
  name: string;
  vendor: string;
  slug: string;
  orId: string;
  intel: null;
  effort: string;
  tps: null;
  ttfa: null;
  aaCost: null;
  aaTime: null;
  pin: number | null;
  pout: number | null;
  ctx: string;
  type: "free" | "paid";
  open: boolean;
  note: string;
} {
  const ctx = m.contextLength;
  return {
    name: m.name,
    vendor: m.vendor,
    slug: m.id.replace(/[^a-z0-9]+/gi, "-").toLowerCase(),
    orId: m.id,
    intel: null,
    effort: "",
    tps: null,
    ttfa: null,
    aaCost: null,
    aaTime: null,
    pin: m.pin,
    pout: m.pout,
    ctx: ctx === null ? "N/A" : ctx >= 1e6 ? `${Math.round(ctx / 1e5) / 10}M` : ctx >= 1000 ? `${Math.round(ctx / 1000)}K` : String(ctx),
    type: m.free ? "free" : "paid",
    open: m.openWeights,
    note: "Added from OpenRouter. Artificial Analysis has not measured its speed or intelligence yet.",
  };
}
