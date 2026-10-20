import "server-only";

// ---------------------------------------------------------------------------
// The website runner: 24/7 Agents with nothing to set up.
//
// A timer (GitHub Actions every 15 minutes, plus the open 24/7 Agents page)
// calls the tick. Each tick takes the next website agent that is due and runs
// one step right here on Vercel:
//
//   1. its prompt goes to OpenRouter's FREE router — `openrouter/free`, which
//      only ever routes to free models. There is deliberately no paid
//      fallback: a busy free pool means "try again later", never a bill.
//   2. the agent may answer with <search>/<read> requests; we search the web
//      (DuckDuckGo's plain page, no key) and read the pages, and send the
//      results back — up to MAX_ROUNDS rounds.
//   3. its <report> goes through the same tested report() as a VPS step:
//      scorecard, approvals, over-achieve, notebook.
//
// If the free models are busy, or there is no key, the step is RELEASED, not
// interrupted: nothing happened, so the agent just goes back in line.
// ---------------------------------------------------------------------------

import { readDoc, writeDoc } from "@/lib/server/docStore";
import { dataDir } from "@/lib/recall/dataDir";
import { beat, claim, noteCloud, parseReport, release, report, type Job } from "../agents";
import { MAX_ROUNDS, ddgResults, pageText, requestsIn, resultsMessage, safeUrl, type SearchHit } from "../cloudStep";
import { updateAgents } from "./agentsStore";

const WORKER = "cloud";
const MODEL = process.env.AGENTS_FREE_MODEL || "openrouter/free";
// Overridable only for local testing against a stub; production always talks to OpenRouter.
const URL_OR = process.env.AGENTS_OPENROUTER_URL || "https://openrouter.ai/api/v1/chat/completions";
const CALL_MS = 25_000;
const FETCH_MS = 8_000;
const UA = "Mozilla/5.0 (compatible; JarvisAgents/1.0; +https://ultimate-assistant-os.vercel.app)";

// --- which accounts have website agents --------------------------------------

const INDEX = ".agents-247.cloud-index.json";

/** Keep the tick's list of accounts in step with whether this one has website agents. */
export async function noteAccount(uid: string, hasCloud: boolean): Promise<void> {
  const safe = uid.replace(/[^a-zA-Z0-9-]/g, "");
  const index = (await readDoc<{ uids: string[] }>(INDEX, dataDir()))?.uids ?? [];
  const has = index.includes(safe);
  if (hasCloud && !has) await writeDoc(INDEX, dataDir(), { uids: [...index, safe] });
  if (!hasCloud && has) await writeDoc(INDEX, dataDir(), { uids: index.filter((u) => u !== safe) });
}

// --- the model -------------------------------------------------------------------

type Msg = { role: "system" | "user" | "assistant"; content: string };

class Busy extends Error {}

async function think(messages: Msg[], key: string): Promise<{ text: string; model: string }> {
  const res = await fetch(URL_OR, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
      "HTTP-Referer": "https://ultimate-assistant-os.vercel.app",
      "X-Title": "Jarvis 24/7 Agents",
    },
    body: JSON.stringify({ model: MODEL, messages, temperature: 0.4, max_tokens: 2_000 }),
    signal: AbortSignal.timeout(CALL_MS),
  }).catch((e: unknown) => {
    throw new Busy(e instanceof Error && e.name === "TimeoutError" ? "The free model took too long to answer." : "Couldn't reach OpenRouter.");
  });
  if (res.status === 429 || res.status === 503 || res.status === 502) throw new Busy("The free models are busy right now.");
  if (res.status === 402) throw new Busy("OpenRouter says the account balance is below zero, which blocks even free models.");
  if (res.status === 401) throw new Busy("OpenRouter refused the key — check OPENROUTER_API_KEY in Vercel.");
  const data = (await res.json().catch(() => ({}))) as { model?: string; choices?: { message?: { content?: string } }[]; error?: { message?: string } };
  if (!res.ok) throw new Busy(data.error?.message ? `OpenRouter: ${data.error.message}` : `OpenRouter answered ${res.status}.`);
  const text = (data.choices?.[0]?.message?.content ?? "").replace(/<think>[\s\S]*?<\/think>/gi, "").trim();
  if (!text) throw new Busy("The free model sent back an empty answer.");
  return { text, model: data.model || MODEL };
}

// --- the agent's hands --------------------------------------------------------------

async function search(q: string): Promise<SearchHit[] | string> {
  for (const base of ["https://html.duckduckgo.com/html/", "https://lite.duckduckgo.com/lite/"]) {
    try {
      const res = await fetch(`${base}?q=${encodeURIComponent(q)}`, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(FETCH_MS) });
      if (!res.ok) continue;
      const hits = ddgResults(await res.text());
      if (hits.length) return hits;
    } catch {
      /* try the next one */
    }
  }
  return "Search isn't answering right now. Read pages you already know instead, or try again next step.";
}

async function read(url: string): Promise<string> {
  if (!safeUrl(url)) return "That address can't be read.";
  try {
    const res = await fetch(url, { headers: { "User-Agent": UA, Accept: "text/html,text/plain,application/json" }, redirect: "follow", signal: AbortSignal.timeout(FETCH_MS) });
    // A redirect could land somewhere private; check where it ended up.
    if (!safeUrl(res.url || url)) return "That page redirected somewhere that can't be read.";
    if (!res.ok) return `The page answered ${res.status}.`;
    const type = res.headers.get("content-type") ?? "";
    if (!/text\/|json|xml/.test(type)) return `Not a text page (${type || "unknown type"}).`;
    const body = (await res.text()).slice(0, 1_500_000);
    return /html/.test(type) ? pageText(body) : body.slice(0, 5_000);
  } catch (e) {
    return e instanceof Error && e.name === "TimeoutError" ? "The page took too long to load." : "Couldn't load the page.";
  }
}

const SYSTEM =
  "You are one of the owner's 24/7 agents, running on their website on a free model. Follow the step instructions exactly. " +
  "When you want to search or read, reply with only the <search>/<read> lines. When you are done, end with exactly one <report> block containing valid JSON.";

// --- one step -------------------------------------------------------------------------

/** Run the next website step for one account. True when a step was taken (or released). */
async function runOne(uid: string, deadline: number): Promise<boolean> {
  let job: Job | null = null;
  await updateAgents(uid, (d) => {
    const r = claim(d, WORKER, new Date().toISOString(), "cloud");
    job = r.job;
    return r.doc;
  });
  if (!job) return false;
  const j = job as Job;
  const id = j.agent.id;

  const say = async (lines: string[]) => {
    let stop = false;
    await updateAgents(uid, (d) => {
      const r = beat(d, id, WORKER, lines);
      stop = r.stop;
      return r.doc;
    });
    return stop;
  };
  const letGo = (reason: string, minutes = 15) =>
    updateAgents(uid, (d) => noteCloud(release(d, id, WORKER, reason, new Date().toISOString(), minutes), { note: reason }));

  const key = process.env.OPENROUTER_API_KEY;
  if (!key) {
    await letGo("Waiting for an OpenRouter key: add OPENROUTER_API_KEY in Vercel (free models cost nothing), then it starts on its own.", 60);
    return true;
  }

  const messages: Msg[] = [
    { role: "system", content: SYSTEM },
    { role: "user", content: j.prompt },
  ];
  let model = MODEL;
  try {
    for (let round = 0; ; round++) {
      if (await say([round === 0 ? "Thinking on a free model…" : "Thinking about what it found…"])) {
        await letGo("Stopped mid-step because you paused it.", 0);
        return true;
      }
      const answer = await think(messages, key);
      model = answer.model;
      const asks = requestsIn(answer.text);
      const outOfTime = Date.now() > deadline - 20_000;
      if ((!asks.search.length && !asks.read.length) || round >= MAX_ROUNDS) {
        const parsed = parseReport(answer.text);
        await updateAgents(uid, (d) => {
          const now = new Date().toISOString();
          const done = report(
            d,
            id,
            WORKER,
            parsed ?? { summary: `Step ended without a report. It said: ${answer.text.replace(/\s+/g, " ").slice(0, 300)}` },
            now,
          );
          return noteCloud(done, { model }, now);
        });
        return true;
      }
      messages.push({ role: "assistant", content: answer.text });
      const lastRound = round >= MAX_ROUNDS - 1 || outOfTime;
      if (outOfTime) {
        messages.push({ role: "user", content: resultsMessage({ search: [], read: [] }, true) });
        continue;
      }
      await say([...asks.search.map((q) => `→ Search: ${q}`), ...asks.read.map((u) => `→ Read ${u}`)]);
      const [found, pages] = await Promise.all([
        Promise.all(asks.search.map(async (q) => ({ q, hits: await search(q) }))),
        Promise.all(asks.read.map(async (url) => ({ url, text: await read(url) }))),
      ]);
      const hitCount = found.reduce((n, f) => n + (typeof f.hits === "string" ? 0 : f.hits.length), 0);
      await say([`  found ${hitCount} result${hitCount === 1 ? "" : "s"}, read ${pages.length} page${pages.length === 1 ? "" : "s"}`]);
      messages.push({ role: "user", content: resultsMessage({ search: found, read: pages }, lastRound) });
    }
  } catch (e) {
    const why = e instanceof Busy ? e.message : "Something went wrong on the website runner.";
    await letGo(`${why} Trying again in 15 min.`);
    return true;
  }
}

/**
 * One tick: run due website steps until the time budget is used. `onlyUid`
 * limits it to one account (the open page nudging its own agents).
 */
export async function runCloudTick(budgetMs = 45_000, onlyUid?: string): Promise<{ steps: number }> {
  const deadline = Date.now() + budgetMs;
  const uids = onlyUid ? [onlyUid] : ((await readDoc<{ uids: string[] }>(INDEX, dataDir()))?.uids ?? []);
  let steps = 0;
  for (const uid of uids) {
    // A step can take ~40 s on a slow free model, so only start one with room for it.
    while (Date.now() < deadline - 35_000) {
      const took = await runOne(uid, deadline).catch(() => false);
      if (!took) break;
      steps += 1;
    }
  }
  return { steps };
}
