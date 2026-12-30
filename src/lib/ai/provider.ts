// ---------------------------------------------------------------------------
// Which AI endpoint this hub talks to.
//
// Both providers speak the SAME OpenAI-compatible /chat/completions shape and
// accept the SAME model strings ("anthropic/claude-opus-5"), so switching
// between them is a base URL and a key — never a change to the request body.
// That is the only reason one function can stand in for both.
//
// OpenRouter is preferred over the Vercel AI Gateway because the gateway's free
// tier serves NO Anthropic model even with a card on file; it needs purchased
// credits before it will answer at all. OpenRouter bills the same $5/$25 per
// million for Opus 5. The owner can pick either one on the hub's front page
// (the AI panel, src/lib/ai/settings.ts); `aiFetch` also retries on the other
// provider when the chosen one is out of credit, rate-limited or down.
//
// OrcaRouter (ORCAROUTER_API_KEY) is the third, and the exception to "one shape,
// any model": it serves the uncensored DeepSeek builds nobody else carries, and
// `orca/…` ids mean nothing to the other two. So a model can name its own
// provider (providerForModel) and is then never retried somewhere else.
//
// The MODEL is the owner's pick too: every call that asks for the hub's general
// model (DEFAULT_MODEL) is sent to the model chosen on the front page, then to
// their fallback models if it fails — so no app depends on any one vendor.
//
// Returning null (rather than throwing) is deliberate: every caller already has
// an offline path, and a missing key must degrade visibly rather than 500.
// ---------------------------------------------------------------------------

import { DEFAULT_FALLBACKS, canRead, freeReaders, learnReasoningRequired, mediaIn, requiredReasoning, thinksByDefault, wantsStrictJson } from "./models";
import { freeFallback, planRoute, readRequest, type RoutePlan, type TaskHint } from "./router";
import { cachedSettings, loadSettings, recordError, recordOk, type ProviderId } from "./settings";
import { recordCall, usageOf, type RawUsage } from "./spend";
import { spendKey, type RouteTier } from "@/lib/skills/spend";
import { routeSkill } from "@/lib/skills/server/routeSkill";
import { troubleBody, type Attempt } from "./trouble";
import { forgive, markRefused, skipCooling } from "./cooldown";
import { isLocal, isSubscription } from "@/lib/new-jarvis/chatModels";

export interface AiEndpoint {
  url: string;
  key: string;
  /** Which provider answered, for logging and the degraded-mode notice. */
  provider: ProviderId;
}

/**
 * What a route names when it wants "the hub's general model".
 *
 * It is a SENTINEL, not a destination: `modelChain` below recognises it (along
 * with any other Claude id an app hard-coded) and sends the call to the model
 * the owner picked on the front page instead. Nothing reaches a provider under
 * this id unless the owner picked Opus themselves.
 */
export const DEFAULT_MODEL = "anthropic/claude-opus-5";

/**
 * Where a general call goes when the owner has picked NOTHING.
 *
 * Deliberately not Opus. An unattended default must not be the most expensive
 * model in the catalogue: a picker left untouched, or one read that fails and
 * falls back to the built-in settings, would otherwise spend Opus money on
 * every classify, tag and auto-file call in the hub — which is exactly how $20
 * of OpenRouter credit disappeared into calls nobody chose.
 */
export const UNPICKED_MODEL = DEFAULT_FALLBACKS[0];

/** The gateway's URL, also the honest default when nothing is configured. */
const GATEWAY_URL = "https://ai-gateway.vercel.sh/v1/chat/completions";

/**
 * OrcaRouter's OpenAI-compatible surface.
 *
 * The third provider, and the only one that is not interchangeable with the
 * other two: its catalogue carries models nobody else serves (`orca/…`), which
 * is why `providerForModel` exists. Its ids are only valid HERE, so sending one
 * to OpenRouter is a 400 rather than a retry.
 */
const ORCA_URL = "https://api.orcarouter.ai/v1/chat/completions";

/** What to say when a model's own provider has no key, instead of "no provider". */
export function missingKey(provider: ProviderId): string {
  const name =
    provider === "orcarouter" ? "ORCAROUTER_API_KEY" : provider === "openrouter" ? "OPENROUTER_API_KEY" : "AI_GATEWAY_API_KEY";
  return `No key set (${name}).`;
}

/** One provider's endpoint, or null when its key is not set. */
export function endpointFor(provider: ProviderId): AiEndpoint | null {
  if (provider === "openrouter") {
    const key = process.env.OPENROUTER_API_KEY;
    return key ? { url: "https://openrouter.ai/api/v1/chat/completions", key, provider } : null;
  }
  if (provider === "orcarouter") {
    const key = process.env.ORCAROUTER_API_KEY;
    return key ? { url: ORCA_URL, key, provider } : null;
  }
  // VERCEL_OIDC_TOKEN authenticates to the gateway only — it is meaningless to
  // OpenRouter, which is why it is read here and not above.
  const key = process.env.AI_GATEWAY_API_KEY || process.env.VERCEL_OIDC_TOKEN;
  return key ? { url: GATEWAY_URL, key, provider } : null;
}

/**
 * The one provider a model can be asked of, when it is not OpenRouter's.
 *
 * Routing assumed every id worked at every provider ("anthropic/claude-opus-5"
 * is the same string at OpenRouter and the gateway). An OrcaRouter model breaks
 * that: `orca/orcacyber-flash-1.0` does not exist upstream of OpenRouter, so the
 * retry that is right for every other model is a guaranteed 400 for this one.
 * The id is therefore the routing decision — `null` means "whatever provider is
 * in use", which is still true of every OpenRouter and gateway model.
 */
export function providerForModel(model: string): ProviderId | null {
  return model.startsWith("orca/") ? "orcarouter" : null;
}

/**
 * The endpoint to use: the one the owner picked on the hub's front page when it
 * has a key, else OpenRouter, else the gateway, else OrcaRouter. A pick without
 * a key falls back rather than failing, so a half-configured deploy still
 * answers.
 */
export function aiEndpoint(): AiEndpoint | null {
  const { choice } = cachedSettings();
  if (choice !== "auto") {
    const picked = endpointFor(choice);
    if (picked) return picked;
  }
  return endpointFor("openrouter") ?? endpointFor("vercel-gateway") ?? endpointFor("orcarouter");
}

/** The order "auto" and the cross-provider retry prefer, cheapest-to-run first. */
const PROVIDER_ORDER: ProviderId[] = ["openrouter", "vercel-gateway", "orcarouter"];

/** The other provider, when fallback is on and it has a key. */
function fallbackFor(primary: AiEndpoint): AiEndpoint | null {
  if (!cachedSettings().fallback) return null;
  for (const id of PROVIDER_ORDER) {
    if (id === primary.provider) continue;
    const ep = endpointFor(id);
    if (ep) return ep;
  }
  return null;
}

/** Worth retrying elsewhere: bad key, no credit, rate limit, outage. Not a bad request. */
function retryable(status: number): boolean {
  return status === 401 || status === 402 || status === 403 || status === 429 || status >= 500;
}

/**
 * Did this whole chain fail over MONEY rather than over the request?
 *
 * The distinction is the whole licence for the last-resort rung. "No credit"
 * and "dead key" say nothing about whether a cheaper model could have answered
 * well; a 400 does. So a rescue needs at least one money refusal and not a
 * single refusal that was about the request itself — a malformed body must fail
 * where the caller can see it, not quietly go and get answered by something
 * weaker.
 */
function aboutMoney(attempts: Attempt[]): boolean {
  if (!attempts.length) return false;
  let money = false;
  for (const a of attempts) {
    // No status = a missing key or a network error. Neither blocks a rescue,
    // and neither earns one either. A missing key especially: that is the owner
    // not having configured something, and the useful answer is to NAME the key
    // rather than to quietly run on a free model and let them believe their
    // setup works.
    if (a.status === undefined) continue;
    if (a.status === 401 || a.status === 402) money = true;
    else if (!retryable(a.status)) return false;
  }
  return money;
}

async function describe(res: Response): Promise<string> {
  const text = await res
    .clone()
    .text()
    .catch(() => "");
  let message = text;
  try {
    const body = JSON.parse(text) as { error?: { message?: string } | string; message?: string };
    message = (typeof body.error === "string" ? body.error : body.error?.message) ?? body.message ?? text;
  } catch {}
  return `${res.status} ${message.replace(/\s+/g, " ").slice(0, 240)}`.trim();
}

/**
 * POST a chat-completions request to the chosen provider, and when it fails
 * for a reason another provider would not share (no credit, bad key, rate
 * limit, outage), send the same request to the other one. Both speak the same
 * shape and model ids, so the body goes through unchanged.
 *
 * Pass what you would pass to fetch, minus the URL; the Authorization header is
 * set here. Returns the last Response either way, so callers keep their own
 * `res.ok` handling. With no provider configured it returns a 503 whose body
 * says so, rather than throwing.
 */
/** Builds the body for one attempt, which depends on which provider is taking it. */
type BodyFor = (ep: AiEndpoint) => BodyInit | null | undefined;

export async function aiFetch(init: RequestInit = {}): Promise<Response> {
  await loadSettings();
  const primary = aiEndpoint();
  if (!primary) {
    return Response.json(
      { error: { message: "No AI provider is configured. Set OPENROUTER_API_KEY, AI_GATEWAY_API_KEY or ORCAROUTER_API_KEY." } },
      { status: 503 },
    );
  }

  // Which model and provider actually answered, for the ledger. One row per
  // aiFetch, not one per attempt: an app made ONE call, and a 402 retried across
  // three models and two providers is still that one call. Recording each
  // attempt would bury a day's real spending under a wall of failures.
  let usedModel = "";
  let usedProvider: ProviderId = primary.provider;
  // Every refusal, in order, so a failure can say which models were tried and
  // what each one actually said. Without this the caller sees only the LAST
  // attempt, which after routing is rarely the one that explains anything.
  const attempts: Attempt[] = [];

  // The body is built PER ATTEMPT, not once per model, because the two providers
  // do not take the same body: `usage: {include: true}` is OpenRouter's alone.
  // Serialising it up front and reusing it across a fallback sent that flag to
  // the gateway, and then dropped it from the next OpenRouter call — quietly
  // losing the per-call cost that the whole ledger depends on.
  const attempt = async (ep: AiEndpoint, bodyFor: BodyFor): Promise<Response | Error> => {
    usedProvider = ep.provider;
    const body = bodyFor(ep);
    const headers = new Headers(init.headers);
    headers.set("Authorization", `Bearer ${ep.key}`);
    if (!headers.has("Content-Type")) headers.set("Content-Type", "application/json");
    if (ep.provider === "openrouter" && !headers.has("HTTP-Referer")) {
      headers.set("HTTP-Referer", process.env.OPENROUTER_SITE_URL || "https://bighomieai.com");
      headers.set("X-Title", "Ultimate Assistant OS");
    }
    try {
      const res = await fetch(ep.url, { ...init, body, method: init.method ?? "POST", headers });
      if (res.ok) recordOk(ep.provider);
      else {
        const message = await describe(res);
        attempts.push({ model: usedModel, provider: ep.provider, status: res.status, message });
        // A refusal that is about the MODEL benches it for a while, so the next
        // call does not pay the same failed request to learn the same thing.
        markRefused(usedModel, res.status, message);
        if (retryable(res.status)) recordError(ep.provider, { status: res.status, message });
      }
      return res;
    } catch (err) {
      // A caller's own abort is not the provider's fault.
      if ((err as Error).name === "AbortError") throw err;
      const message = `Network error: ${(err as Error).message}`;
      attempts.push({ model: usedModel, provider: ep.provider, message });
      recordError(ep.provider, { message });
      return err as Error;
    }
  };

  /** One model: the chosen provider, then the other one when the failure is the provider's. */
  const viaProviders = async (bodyFor: BodyFor): Promise<Response | Error> => {
    const first = await attempt(primary, bodyFor);
    if (first instanceof Response && (first.ok || !retryable(first.status))) return first;
    const second = fallbackFor(primary);
    if (second) {
      const again = await attempt(second, bodyFor);
      if (again instanceof Response) return again;
    }
    return first;
  };

  const call = await planCall(init.body);
  if (!call) {
    // A body this module cannot read (a stream, form data) goes through
    // untouched and uncounted: guessing at its model would put a wrong row in
    // the ledger, which is worse than a missing one.
    const res = await viaProviders(() => init.body);
    if (res instanceof Error) throw res;
    return res;
  }

  // The chosen model, then the retries behind it: a model that is down, out of
  // capacity or cannot take this request hands it to the next one.
  let last: Response | Error = new Error("No model answered.");
  const finished = (res: Response, model: string) => {
    const skipped = attempts.map((a) => ({ model: a.model, status: a.status, why: a.message }));
    return meter(res, (usage) =>
      recordCall({ model, provider: usedProvider, usage, plan: call.plan, app: call.app, skipped, skill: call.skill, route: call.route }),
    );
  };
  /**
   * One chain, in order: the first model that answers wins. Null = all refused.
   *
   * A function rather than a loop in place because it is run TWICE — once for
   * the plan, once for the last resort — and the second run has to go through
   * exactly the same providers, ledger and cooldown bookkeeping as the first.
   */
  // The free readers that can take what this call carries. For a picture,
  // these are the ONLY models that can answer at all, so a reader's 429 is
  // asked again — see `forgive` in ./cooldown and READER_RETRIES below.
  const persistent = new Set(freeReaders(mediaIn(call.body)));
  // One budget for the whole call, shared by every reader in it, so the worst
  // case is bounded (~45 s) however many readers the chain holds.
  let retriesLeft = READER_RETRIES;
  // The serialized body for the model and provider being asked right now.
  // A picture makes it megabytes, and a retried reader used to rebuild it on
  // every ask — about twenty copies of a phone photo in one request, which is
  // what the Worker's memory limit killed on 27 Dec 2026. One slot, not a map:
  // asking the next model replaces it, so at most one copy is ever kept.
  let held: { key: string; body: string } | null = null;
  const bodyFor = (model: string, provider: ProviderId): string => {
    const key = `${model}|${provider}`;
    if (held?.key !== key) held = { key, body: sendable(call.body, model, provider) };
    return held.body;
  };
  const runModels = async (models: string[]): Promise<Response | null> => {
    for (const model of models) {
      // Never. Neither is a provider's model id, and a 400 spent on learning
      // that is a 400 too many. A `local:` id names a GGUF on the owner's own
      // graphics card; no endpoint on the internet has heard of it.
      if (isSubscription(model) || isLocal(model)) continue;
      usedModel = model;
      // A model that lives at ONE provider cannot be retried at another. OrcaRouter
      // ids are not OpenRouter ids, so the "try the other provider" rule that saves
      // every other model here would turn a working retry into a 400. The model
      // decides where it goes; the rest of the chain still runs if it refuses.
      const home = providerForModel(model);
      if (home) {
        const ep = endpointFor(home);
        if (!ep) {
          // Not a failure of the model — a missing key. Recorded so the sentence the
          // owner gets names ORCAROUTER_API_KEY rather than "the provider refused".
          attempts.push({ model, provider: home, message: missingKey(home) });
          continue;
        }
        const res = await attempt(ep, (e) => bodyFor(model, e.provider));
        if (res instanceof Response && (res.ok || res.status === 413)) return finished(res, model);
        last = res;
        continue;
      }
      let res = await viaProviders((ep) => bodyFor(model, ep.provider));
      if (persistent.has(model)) {
        // A shared free pool saying "rate-limited upstream" answers again within
        // seconds; the next rung for a picture hangs for minutes. So: a few more
        // tickets, a moment apart, and no bench afterwards.
        while (retriesLeft > 0 && res instanceof Response && res.status === 429) {
          retriesLeft -= 1;
          forgive(model);
          await pause(readerPause());
          res = await viaProviders((ep) => bodyFor(model, ep.provider));
        }
        if (res instanceof Response && res.status === 429) forgive(model);
      }
      // A model nobody had written down as one that must think. The refusal is
      // about OUR field and not the request, so it is asked again without it and
      // the refusal is dropped: left in the list it would read as "a bad request"
      // and block the free rescue below.
      if (
        res instanceof Response &&
        res.status === 400 &&
        thinkingOff(call.body) &&
        !requiredReasoning(model) &&
        REASONING_IS_MANDATORY.test(attempts.at(-1)?.message ?? "")
      ) {
        learnReasoningRequired(model);
        attempts.pop();
        held = null;
        res = await viaProviders((ep) => bodyFor(model, ep.provider));
      }
      if (res instanceof Response && (res.ok || res.status === 413)) return finished(res, model);
      last = res;
    }
    return null;
  };

  const answered = await runModels(call.models);
  if (answered) return answered;

  // Every planned model refused. If that was about money and not about the
  // request, the rank rule steps aside: a free model answering is better than
  // the hub answering nothing, which is what the owner actually got when an
  // OpenRouter balance of -$0.20 took out every paid rung at once.
  if (call.lastResort.length && (call.rescueAnyFailure || aboutMoney(attempts))) {
    const rescued = await runModels(skipCooling(call.lastResort));
    if (rescued) return rescued;
  }

  recordCall({
    model: usedModel || "unknown",
    provider: usedProvider,
    usage: null,
    plan: call.plan,
    app: call.app,
    failed: true,
  });
  return failure(last, attempts);
}

/**
 * The failed response a caller gets: the status that happened, with a body that
 * explains it.
 *
 * The provider's own body is replaced rather than passed along, and that is the
 * point — it is one model's raw JSON, and after routing the useful answer is
 * "all four refused, three for no credit". The original wording survives inside
 * `attempts`, so nothing is lost, and the shape stays `{ error: { message } }`
 * so every existing reader improves without being touched.
 */
function failure(last: Response | Error, attempts: Attempt[]): Response {
  const body = troubleBody(
    attempts.length
      ? attempts
      : [{ model: "", provider: "openrouter" as ProviderId, message: last instanceof Error ? last.message : "No model answered." }],
  );
  // A transport failure has no status of its own; 502 is the honest one for
  // "the thing behind this did not answer".
  const status = last instanceof Response ? last.status : 502;
  return Response.json(body, { status });
}

/**
 * The sentence to show a person when an AI response came back not-ok.
 *
 * Every caller that handles a failed aiFetch should use this rather than dumping
 * the body: it returns the diagnosis when aiFetch wrote one, and falls back to
 * the raw text for a response from somewhere else.
 */
export async function describeFailure(res: Response): Promise<string> {
  const text = await res.text().catch(() => "");
  try {
    const body = JSON.parse(text) as { error?: { message?: string } | string };
    const message = typeof body.error === "string" ? body.error : body.error?.message;
    if (message) return message;
  } catch {}
  return text ? `The AI provider answered ${res.status}: ${text.slice(0, 300)}` : `The AI provider answered ${res.status}.`;
}

/**
 * The body to POST, with the accounting flag this provider understands.
 *
 * `usage: { include: true }` is OpenRouter's, and only OpenRouter's — it is what
 * makes a reply carry the real dollar charge instead of token counts the ledger
 * would have to price itself. It is NOT sent to the gateway: an unknown
 * top-level field forwarded to a strict upstream is a 400, and a spend panel is
 * not worth breaking working calls for. `stream_options` is the standard
 * OpenAI one, so a streamed reply reports its usage on both.
 */
/**
 * Extra asks the free picture-readers get after a 429, shared across one call.
 *
 * Measured 27 Dec 2026 on one image: particle-1:free answered 1 of 12 calls
 * made 1.5 s apart, every refusal a 429 in ~0.2 s. Five retries won ~40% of the
 * time, which is exactly the flakiness seen live; twenty-four wins ~88% and
 * costs at most ~45 s — against the omni reader's ~180 s hang and a failure.
 */
export const READER_RETRIES = 24;
/** The moment between them. Overridable so tests do not sleep. */
function readerPause(): number {
  const raw = Number(process.env.AI_READER_RETRY_PAUSE_MS);
  return Number.isFinite(raw) && raw >= 0 ? raw : 1500;
}
const pause = (ms: number) => (ms > 0 ? new Promise<void>((ok) => setTimeout(ok, ms)) : Promise.resolve());

function sendable(body: Record<string, unknown>, model: string, provider: ProviderId): string {
  const out: Record<string, unknown> = { ...body, model };
  mustThink(out, model);
  if (provider === "openrouter") out.usage = { include: true };
  if (body.stream === true) out.stream_options = { include_usage: true, ...(body.stream_options as object) };
  return JSON.stringify(out);
}

/**
 * Read the usage block out of a reply WITHOUT taking it from the caller.
 *
 * Two shapes, because a streamed reply cannot be cloned and re-read: a normal
 * JSON body is cloned and parsed, while a stream is tee'd — one branch goes to
 * the caller untouched, the other is drained here for the final frame, which is
 * the one carrying usage.
 *
 * Nothing here is awaited. A response must never wait on bookkeeping.
 */
function meter(res: Response, record: (usage: RawUsage | null) => void): Response {
  if (!res.body) {
    record(null);
    return res;
  }
  if (!(res.headers.get("content-type") ?? "").includes("text/event-stream")) {
    res
      .clone()
      .json()
      .then((payload) => record(usageOf(payload)))
      .catch(() => record(null));
    return res;
  }

  const [toCaller, toLedger] = res.body.tee();
  void drain(toLedger, record);
  // content-encoding and content-length describe the ORIGINAL transfer; fetch
  // has already decoded the body, so carrying them onto the new Response invites
  // a second decode downstream and an empty stream.
  const headers = new Headers(res.headers);
  headers.delete("content-encoding");
  headers.delete("content-length");
  return new Response(toCaller, { status: res.status, statusText: res.statusText, headers });
}

/** Walk an SSE stream for the last usage block on it. */
async function drain(stream: ReadableStream<Uint8Array>, record: (usage: RawUsage | null) => void): Promise<void> {
  let found: RawUsage | null = null;
  try {
    const reader = stream.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let bytes = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      // The last piece may be half a line; keep it for the next chunk.
      buffer = lines.pop() ?? "";
      for (const line of lines) {
        const data = line.trim();
        if (!data.startsWith("data:")) continue;
        const json = data.slice(5).trim();
        if (!json || json === "[DONE]") continue;
        try {
          // Parsed whole rather than regexed: OpenRouter's usage block contains
          // nested objects (cost_details), which a brace-matching pattern splits
          // in the wrong place and then fails to parse.
          const usage = usageOf(JSON.parse(json));
          if (usage) found = usage;
        } catch {}
      }
      // A runaway stream must not be held in memory on the ledger's behalf.
      if (bytes > 32_000_000) break;
    }
  } catch {}
  record(found);
}

interface PlannedCall {
  body: Record<string, unknown>;
  /** In order. The first is the destination; the rest are retries. */
  models: string[];
  /** Set only when the router chose, so the ledger can say which rung it was. */
  plan: RoutePlan | null;
  /** Which app asked, when it declared itself. */
  app?: string;
  /** The skill this call runs for, when it said — metered per skill. */
  skill?: string;
  /** Jev's routing for that skill, when it changed the plan. */
  route?: { tier: RouteTier | null; saved: boolean };
  /**
   * Models to try ONLY when every model above refused over money.
   *
   * Empty for a route that named a specialist: rescuing an image painter with a
   * free text model would answer the wrong question rather than fail, which is
   * the one outcome worse than failing.
   */
  lastResort: string[];
  /**
   * Try `lastResort` on ANY refusal, not only a money one.
   *
   * Only for a chain that is already free: there is no cost to protect and no
   * rank to respect, so a busy pool should hand the request to the next free
   * model rather than end the turn.
   */
  rescueAnyFailure?: boolean;
}

/**
 * Where a request goes, or null to send it untouched.
 *
 * Four answers, in order of who gets the last word:
 *
 * 1. A ROUTE THAT NAMED A SPECIALIST keeps it. An image painter, an audio
 *    listener, a web-search model: the model IS the point of that surface, and
 *    swapping it would break the feature to save a fraction of a cent.
 *
 * 2. A PICTURE OR A SOUND IN THE REQUEST puts the pinned free reader in front
 *    (models.ts: VISION_MODEL, AUDIO_MODEL). Everything below still runs — the
 *    chain they would have produced becomes the retry — but it does not get to
 *    hand a photo to a model that cannot see one.
 *
 * 3. THE OWNER'S PICK on the hub's front page wins over the router. Picking a
 *    model by hand is how you overrule the routing for everything at once, so
 *    the router must not overrule it back.
 *
 * 4. OTHERWISE THE ROUTER decides, from what the request carries. This is the
 *    case that matters, because every general call in the hub arrives here
 *    asking for DEFAULT_MODEL — the Claude sentinel — and nothing reaches Claude
 *    under it unless the owner picked Claude themselves.
 */
async function planCall(raw: BodyInit | null | undefined): Promise<PlannedCall | null> {
  if (typeof raw !== "string") return null;
  let body: Record<string, unknown>;
  try {
    body = JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return null;
  }

  // `task` is this hub's own hint to the router, not a provider's parameter, so
  // it is read and then removed before the body goes anywhere.
  const hint = body.task as TaskHint | undefined;
  const app = typeof hint?.app === "string" ? hint.app : undefined;
  const skill = spendKey(hint?.skill) || undefined;
  if ("task" in body) delete body.task;

  const asked = typeof body.model === "string" ? body.model : "";
  // A caller that names nobody wants the router to choose. Treated as a
  // specialist, its empty name went to OpenRouter as a model id and came back
  // 400 — which the sourcing chat then told the owner was "no AI set up".
  const general = (!asked && Array.isArray(body.messages)) || asked === DEFAULT_MODEL || asked === process.env.AI_MODEL || asked.startsWith("anthropic/");

  // Read once, above every branch, because three of them want it: the free
  // rescue each one carries, and the router's own plan at the end.
  const req = readRequest(hint ? { ...body, task: hint } : body);
  const free = freeFallback(req);

  // What this request carries, and the free readers that can take it. Worked
  // out ONCE, above every branch below, because the answer is the same whoever
  // ends up choosing: a request with a picture in it is read by a model that
  // can see, and nothing further down gets to overrule that.
  const need = mediaIn(body);
  const readers = freeReaders(need, wantsStrictJson(body));
  const pinned = readers[0] ?? null;

  if (!general) {
    // A model that thinks by default spends the caller's cap on thinking and
    // answers with nothing. The pinned-reader path below already handles that;
    // a model named BY HAND never reached it, which is why picking OrcaCyber in
    // the chat — capped at 1,600 tokens a turn — returned an empty reply.
    if (thinksByDefault(asked)) quietThinking(body);
    // A FREE model named by hand is the brain ladder's bottom rung
    // (jarvis-brain/ladder.ts FREE_BRAIN_MODEL): the last thing standing
    // between a turn and an apology. Its siblings back it up, and for ANY
    // refusal rather than only a money one — a busy free pool answers 429, and
    // "the floor was rate-limited" must not be the reason the hub says nothing.
    // Every free reader that can take this request, then the free chain — the
    // model named by hand first, and the rest as the catch. A hand-named free
    // reader used to stand alone unless ROUTER_MODELS happened to list another
    // free model that could see, which on 26 Dec 2026 it did not: Styleprint
    // asked for the pinned vision model, the pool answered 503, and the one
    // sibling behind it reads audio and takes three minutes. The reader list is
    // the fix, because it is ordered by what a picture actually needs.
    const onTheFreeFloor = free.includes(asked) || readers.includes(asked);
    const siblings = onTheFreeFloor ? [...new Set([...readers, ...free])].filter((id) => id !== asked) : [];
    // Every other specialist keeps its model and gets NO rescue: an image
    // painter replaced by a free text model would answer in words and look
    // like a success.
    return { body, models: [asked], plan: null, app, skill, lastResort: siblings, rescueAnyFailure: siblings.length > 0 };
  }

  if (pinned) quietThinking(body);

  // A surface that carries its own chain — the Studio's Film setup deck — is the
  // owner choosing per film, which outranks both the router and the front-page
  // pick. Models that cannot read what the request carries are still dropped:
  // naming a text-only model does not let it watch a video.
  if (hint?.models?.length) {
    // Seven, which is the Studio chain's full length (src/lib/studio/models.ts
    // MAX_CHAIN). Capping below that silently dropped the last model the owner
    // had put in their own chain.
    const declared = [...new Set(hint.models)].slice(0, 7);
    const readable: string[] = [];
    for (const m of declared) if (await canRead(m, need).catch(() => true)) readable.push(m);
    if (readable.length) return { body, models: skipCooling(readable), plan: null, app, skill, lastResort: [...new Set([...readers, ...free])] };
    // Nothing they picked can read this request. The pinned free reader takes it
    // rather than the router guessing, and if there is none, the router finds
    // something that can rather than sending it somewhere guaranteed to fail.
    if (pinned) return { body, models: skipCooling([pinned, ...declared]), plan: null, app, skill, lastResort: [...new Set([...readers, ...free])] };
  }

  const { model, fallbackModels, router } = cachedSettings();

  // THE OWNER PICKED THEIR OWN CLAUDE PLAN.
  //
  // This server cannot reach it, and that is by design rather than an
  // oversight: the plan runs in Claude Code on their PC, behind a bridge on
  // 127.0.0.1 whose token only a browser tab holds (new-jarvis/bridge.ts). So
  // every surface that CAN honour this pick honours it in the browser, through
  // askBrain (src/lib/jarvis-brain) — and what lands here is the background
  // work that cannot.
  //
  // What matters is what we do NOT do with it. The pick is the owner saying
  // "spend nothing on this", so the id is never sent to a provider (it is not
  // an OpenRouter id and would 400), and the paid fallbacks behind it are never
  // reached either. The free chain takes it instead. Honouring half a pick by
  // billing them for the other half is exactly the complaint that produced this
  // rule on 7 Dec 2026: "it shouldn't charge openrouter with my claude code
  // subscription option selected."
  // THE OWNER PICKED A MODEL ON THEIR OWN GRAPHICS CARD.
  //
  // Identical reasoning to the subscription pick above, and identical handling.
  // The model is a GGUF served by Bionic on 127.0.0.1:1235, which this server
  // cannot reach and never will — the surfaces that CAN honour it honour it in
  // the browser, through the "local" rung in src/lib/jarvis-brain.
  //
  // The pick means "spend nothing, and let nothing leave this machine". Billing
  // OpenRouter for the fallback would break both halves of that at once, so the
  // free chain takes it instead.
  if ((isSubscription(model ?? "") || isLocal(model ?? "")) && free.length) {
    return { body, models: skipCooling(free), plan: null, app, skill, lastResort: [], rescueAnyFailure: true };
  }

  // The owner's pick, or the old single-default behaviour when they have turned
  // the router off. `asked` is never the destination in either case: it is the
  // sentinel, or a Claude id an app hard-coded years ago.
  //
  // A pick that CANNOT be served is not a pick. When the chosen model lives at a
  // provider with no key, honouring it would spend the next model in the chain on
  // every call — and on a hub where most calls are background tagging, that is a
  // bill for a brain that was never going to answer. Routing carries on as though
  // nothing were picked; the status panel already says the key is missing, and
  // the moment it is added the pick takes over with no other change.
  const pickHome = model ? providerForModel(model) : null;
  const pickServable = !pickHome || endpointFor(pickHome) !== null;
  if ((model || !router) && pickServable) {
    const wanted = [...new Set([model ?? UNPICKED_MODEL, ...fallbackModels])];
    const readable: string[] = [];
    for (const m of wanted) if (await canRead(m, need).catch(() => true)) readable.push(m);
    // The pinned reader leads a request that carries media, and the pick follows
    // as the retry. This is the one place the front-page pick does not win, and
    // deliberately: a pick is a preference about how well a question is answered,
    // never a claim that the model can see. Honouring it over capability is what
    // handed a photo to a text-only model and produced "the vision model couldn't
    // read that image" — on a free account, with a free reader sitting right there.
    const chain = readable.length ? readable : wanted;
    return { body, models: [...new Set(pinned ? [pinned, ...chain] : chain)].slice(0, 3), plan: null, app, skill, lastResort: [...new Set([...readers, ...free])] };
  }

  const plan = planRoute(req);
  // A skill run: the owner's pin, its weekly cap, or Jev picks the tier it needs.
  if (skill) {
    const r = await routeSkill(skill, body, req, plan);
    const skillChain = skipCooling(lead(readers, r.models));
    if (skillChain.some((m) => thinksByDefault(m))) quietThinking(body);
    return { body, models: skillChain, plan, app, skill, route: { tier: r.tier, saved: r.saved }, lastResort: plan.lastResort };
  }
  // The plan is what the rules say; this is what is actually answering today.
  const chain = skipCooling(lead(readers, plan.models));
  // The third way a thinking model gets a capped request. A model named by hand
  // is handled above, a pinned reader a few lines up — but a model the ROUTER
  // chose reached neither, and the free rungs it reaches for first are thinkers:
  // the free reader leads every plain text call, and INTELLECT-4 leads the
  // harder ones. A cap plus thinking is not a worse answer, it is an empty one.
  if (chain.some((m) => thinksByDefault(m))) quietThinking(body);
  return { body, models: chain, plan, app, lastResort: plan.lastResort };
}

/**
 * Stop a thinking model spending a capped answer on its own reasoning.
 *
 * Reasoning tokens come out of `max_tokens`, and both pinned readers think by
 * default. Measured on Inspire's reverse call: with `max_tokens: 1800` the
 * model produced 4,664 characters of reasoning and then ran out mid-answer —
 * `finish_reason: "length"`, JSON cut off in the middle of a word, unparseable.
 * The same request with reasoning off finished in 850 tokens with the whole
 * answer intact. So a cap plus thinking is not "a slightly worse answer", it is
 * no answer at all, and it is exactly what the apps hit.
 *
 * Only when the caller CAPPED the reply, since an uncapped call has the room,
 * and only when they expressed no opinion of their own — a surface that asked
 * for reasoning gets it.
 *
 * This is the wish for the whole chain. A model that refuses to stop thinking
 * gets `mustThink` instead, applied per model as the body is sent.
 */
function quietThinking(body: Record<string, unknown>): void {
  if (!isCapped(body) || hasThinkingOpinion(body)) return;
  body.reasoning = { enabled: false };
}

const isCapped = (body: Record<string, unknown>) => Number(body.max_tokens ?? body.max_completion_tokens ?? 0) > 0;
const hasThinkingOpinion = (body: Record<string, unknown>) => "reasoning" in body || "reasoning_effort" in body;

/** Does this body ask for no thinking at all, in any of the ways a caller can write it? */
function thinkingOff(body: Record<string, unknown>): boolean {
  const reasoning = body.reasoning as { enabled?: boolean; effort?: string } | null | undefined;
  return reasoning?.enabled === false || reasoning?.effort === "none" || body.reasoning_effort === "none";
}

/** OpenRouter's wording when a model will not have its thinking switched off. */
const REASONING_IS_MANDATORY = /reasoning is mandatory/i;

/**
 * Tokens added to a cap for a model that has to think.
 *
 * Its thinking comes out of the same `max_tokens` as the answer, and callers
 * size that number for the answer alone (300 to 6,000 in this hub). Without the
 * extra room the 400 would simply turn into an empty reply. It is a ceiling, not
 * a spend: a model that thinks for 200 tokens uses 200.
 */
export const THINKING_ROOM = 4000;

/**
 * The body for a model that cannot stop thinking: the lightest effort it takes,
 * and room to do it in.
 *
 * Applied per MODEL rather than to the shared body, because the rest of the
 * chain still wants thinking off. It also covers the callers that write
 * `reasoning: {enabled: false}` themselves, and a capped call that reached the
 * model through a declared chain or the owner's pick. A caller that asked FOR
 * thinking keeps exactly what it asked for.
 */
function mustThink(out: Record<string, unknown>, model: string): void {
  const required = requiredReasoning(model);
  if (!required) return;
  const unsaid = Boolean(required.effort) && isCapped(out) && !hasThinkingOpinion(out);
  if (!thinkingOff(out) && !unsaid) return;
  delete out.reasoning;
  delete out.reasoning_effort;
  if (required.effort) out.reasoning = { effort: required.effort };
  for (const cap of ["max_tokens", "max_completion_tokens"]) {
    if (Number(out[cap]) > 0) out[cap] = Number(out[cap]) + THINKING_ROOM;
  }
}

/**
 * `chain` with every free reader in front of it, de-duplicated.
 *
 * All of them rather than only the leader, because the alternative is what the
 * owner paid for on 26 Dec 2026: the lead free reader answered 503 and the next
 * model in the chain was a paid one, on a hub whose rule is free first. A free
 * pool refusing is not a reason to spend money while three more free readers
 * are sitting right there.
 */
function lead(readers: string[], chain: string[]): string[] {
  return readers.length ? [...new Set([...readers, ...chain])] : chain;
}

/**
 * The chat-completions URL to POST to.
 *
 * Safe at module scope: `process.env` is populated before any module in a Next
 * server runtime evaluates, so `const GATEWAY = aiUrl()` reads the same value a
 * call-time read would.
 */
export function aiUrl(): string {
  return aiEndpoint()?.url ?? GATEWAY_URL;
}

/**
 * The bearer key, or "" when nothing is configured.
 *
 * Empty string rather than null so existing `if (apiKey)` guards keep working
 * unchanged — every caller already has an offline path behind that check.
 */
export function aiKey(): string {
  return aiEndpoint()?.key ?? "";
}

/** True when any provider is configured. */
export function aiConfigured(): boolean {
  return aiEndpoint() !== null;
}
