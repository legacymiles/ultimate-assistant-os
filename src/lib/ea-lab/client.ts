// ---------------------------------------------------------------------------
// Talking to the EA Lab runner.
//
// The hub is on Cloudflare and cannot reach the machine with MetaTrader on it;
// the owner's browser can. So every call here goes from the page straight to
// the runner on 127.0.0.1:42030, the same shape as the Studio bridge.
//
// The runner also serves this page itself (tools/ea-lab-runner/ui), which is
// how the VPS uses it: open http://127.0.0.1:42030 there and the calls go to
// the same origin.
//
// The runner deliberately stores reports WITHOUT parsing them. Parsing happens
// here, with the same tested code the unit tests run against, so there is one
// parser rather than a second copy in the bridge quietly drifting out of sync.
// ---------------------------------------------------------------------------

import { parseReport, decodeReport } from "./report";
import { analyzeExposure } from "./exposure";
import { classify, type Classification } from "./classify";
import { rate } from "./rating";
import type { TestRun, Rating, Sample, Platform } from "./types";
import type { TradingAccount, AccountState } from "./accounts";
import type { AccountSample } from "./live";

const RUNNER = "http://127.0.0.1:42030";

/** Same origin when the runner served this page, otherwise the local runner. */
export const BRIDGE =
  typeof window !== "undefined" && window.location.port === "42030" ? window.location.origin : RUNNER;

export interface Health {
  ok: boolean;
  machine?: string;
  /** The test terminal for each platform; present = chosen and found on disk. */
  rigs: Record<Platform, RigStatus>;
  inbox: string;
  waiting: number;
  library: number;
  queue: number;
  lastFailure?: { eaId: string; name: string; error: string; at: number } | null;
}

export interface RigStatus { exe: string | null; data: string | null; present: boolean }

/** An MT4 or MT5 install the runner found on its machine. */
export interface Rig {
  platform: Platform;
  exe: string;
  data: string;
  name: string;
  portable: boolean;
  running: boolean;
  chosen: boolean;
  experts: number;
}

export interface LibraryEa {
  id: string;
  name: string;
  platform: Platform;
  /** "source" (.mq4/.mq5) is compiled by the runner before every test. */
  kind?: "compiled" | "source";
  file: string;
  testable: boolean;
  path: string;
  compiled?: { file: string; path: string; at: number } | null;
  /** Why the last compile failed, in the owner's words; null once it compiles. */
  compileError?: string | null;
  addedAt: number;
  seenAt: number;
  autoTest: boolean;
  /**
   * What the group that posted this EA claimed it returns, in percent. Set
   * only for EAs that arrived from a scouted Telegram message; the bench
   * then has something to hold the measured result against.
   */
  claimedReturnPct?: number | null;
}

/** A run as the runner filed it — config only, no metrics. */
interface RawRun {
  id: string;
  eaId: string;
  platform?: Platform;
  symbol: string;
  timeframe: string;
  from: number;
  to: number;
  sample: Sample;
  model: string;
  spread: number;
  deposit: number;
  report: string;
  seconds: number;
  ranAt: number;
}

/** Everything the lab knows about one EA, ready to render. */
export interface EaView {
  ea: LibraryEa;
  runs: TestRun[];
  rating: Rating;
  classification: Classification | null;
  /** Seconds of tester time spent on this EA, for the "is it worth more" call. */
  testedSeconds: number;
}

async function get<T>(path: string, signal?: AbortSignal): Promise<T> {
  const res = await fetch(`${BRIDGE}${path}`, { signal, cache: "no-store" });
  if (!res.ok) throw new Error(`${path} returned ${res.status}`);
  return res.json() as Promise<T>;
}

export const health = (signal?: AbortSignal) => get<Health>("/health", signal);
export const library = (signal?: AbortSignal) => get<LibraryEa[]>("/library", signal);

export async function scan(): Promise<{ found: string[]; adopted: number; queued: string[] }> {
  const res = await fetch(`${BRIDGE}/scan`, { method: "POST" });
  if (!res.ok) throw new Error(`scan returned ${res.status}`);
  return res.json();
}

export const rigs = (signal?: AbortSignal) => get<Rig[]>("/rigs", signal);

/** Throw the runner's own words, which say what to do, not just a status code. */
async function failWith(res: Response, what: string): Promise<never> {
  let msg = `${what} returned ${res.status}`;
  try { msg = ((await res.json()) as { error?: string }).error || msg; } catch {}
  throw new Error(msg);
}

export async function chooseRig(exe: string): Promise<void> {
  const res = await fetch(`${BRIDGE}/rig`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ exe }),
  });
  if (!res.ok) await failWith(res, "rig");
}

/** Send one EA file to the runner. It is filed, and queued for a test if it can be tested. */
export async function upload(file: File): Promise<{ id: string; queued: string[]; rigReady?: boolean; ea?: LibraryEa | null }> {
  const res = await fetch(`${BRIDGE}/upload`, {
    method: "POST",
    headers: { "Content-Type": "application/octet-stream", "X-File-Name": encodeURIComponent(file.name) },
    body: file,
  });
  if (!res.ok) await failWith(res, "upload");
  return res.json();
}

export async function queueTest(body: Record<string, unknown>): Promise<{ id: string }> {
  const res = await fetch(`${BRIDGE}/test`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`test returned ${res.status}`);
  return res.json();
}

/** Fetch one report and turn it into a fully-analysed run. */
async function loadRun(raw: RawRun, signal?: AbortSignal): Promise<TestRun | null> {
  try {
    const res = await fetch(`${BRIDGE}/report/${encodeURIComponent(raw.report)}`, { signal });
    if (!res.ok) return null;
    const parsed = parseReport(decodeReport(new Uint8Array(await res.arrayBuffer())), { model: raw.model });
    return {
      id: raw.id,
      eaId: raw.eaId,
      symbol: parsed.symbol || raw.symbol,
      timeframe: parsed.period || raw.timeframe,
      from: parsed.from ?? raw.from,
      to: parsed.to ?? raw.to,
      sample: raw.sample,
      modelQuality: parsed.model,
      deposit: parsed.deposit || raw.deposit,
      currency: "USD",
      leverage: 0,
      spreadPoints: parsed.spread,
      server: parsed.server,
      metrics: parsed.metrics,
      exposure: analyzeExposure(parsed.trades),
      trades: parsed.trades,
      ranAt: raw.ranAt,
    };
  } catch {
    // A report that will not load must not take the whole table down with it.
    return null;
  }
}

/** The whole lab, analysed. */
export async function loadAll(signal?: AbortSignal): Promise<EaView[]> {
  const [eas, rawRuns] = await Promise.all([
    library(signal),
    get<RawRun[]>("/runs", signal),
  ]);

  const loaded = await Promise.all(rawRuns.map((r) => loadRun(r, signal)));
  const runs = loaded.filter((r): r is TestRun => r !== null);
  const secondsBy = new Map<string, number>();
  for (const r of rawRuns) secondsBy.set(r.eaId, (secondsBy.get(r.eaId) ?? 0) + (r.seconds || 0));

  return eas.map((ea) => {
    const mine = runs.filter((r) => r.eaId === ea.id).sort((a, b) => b.ranAt - a.ranAt);
    const rating = rate(ea.id, mine);
    // Classify from the run with the most trades: the most behaviour observed.
    const richest = [...mine].sort((a, b) => b.trades.length - a.trades.length)[0];
    return {
      ea,
      runs: mine,
      rating,
      classification: richest ? classify(richest.trades, richest.exposure) : null,
      testedSeconds: secondsBy.get(ea.id) ?? 0,
    };
  });
}

// --- accounts and forward tests ----------------------------------------------
// The password half of EA Lab never travels. These calls go to the runner on
// this machine and nowhere else: the hub has no route that could carry one,
// which is deliberate — a secret that has no path cannot take a wrong turn.

export interface AccountsPayload {
  accounts: TradingAccount[];
  states: Record<string, AccountState>;
  /** Per account id, the readings behind the "Today" column. */
  samples: Record<string, AccountSample[]>;
}

export const accounts = (signal?: AbortSignal) => get<AccountsPayload>("/accounts", signal);

/**
 * Create or update one account. `password` is optional: leaving it out keeps
 * whatever the runner already holds, so editing a label never asks for it again.
 */
export async function saveAccount(
  patch: Partial<TradingAccount> & { password?: string | null },
): Promise<TradingAccount> {
  const res = await fetch(`${BRIDGE}/accounts`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(patch),
  });
  if (!res.ok) await failWith(res, "accounts");
  return res.json();
}

export async function deleteAccount(id: string): Promise<void> {
  const res = await fetch(`${BRIDGE}/accounts?id=${encodeURIComponent(id)}`, { method: "DELETE" });
  if (!res.ok) await failWith(res, "accounts");
}

/** Open or close the one-hour window in which a real-money account may be used. */
export async function armAccount(id: string, on: boolean): Promise<TradingAccount> {
  const res = await fetch(`${BRIDGE}/accounts/arm`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id, on }),
  });
  if (!res.ok) await failWith(res, "arm");
  return res.json();
}

/**
 * Sign in once and prove it worked. Slow on purpose — it starts a terminal and
 * waits for the reporter EA to write a file with this account's number in it,
 * which is the only unambiguous answer MetaTrader can give.
 */
export async function verifyAccount(id: string): Promise<{ ok: boolean; error?: string; state?: AccountState }> {
  const res = await fetch(`${BRIDGE}/accounts/verify`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id }),
  });
  if (!res.ok) await failWith(res, "verify");
  return res.json();
}

export interface ForwardTest {
  id: string;
  accountId: string;
  accountLabel: string;
  eaId: string;
  eaName: string;
  platform: Platform;
  symbol: string;
  timeframe: string;
  status: "running" | "stopped" | "failed";
  startedAt: number;
  startBalance: number | null;
  lastSeen: number | null;
  days?: number;
  returnPct?: number;
  error?: string;
}

export const forwardTests = (signal?: AbortSignal) => get<ForwardTest[]>("/forward", signal);

export async function startForward(body: {
  accountId: string; eaId: string; symbol?: string; timeframe?: string;
}): Promise<{ id: string; terminal: string }> {
  const res = await fetch(`${BRIDGE}/forward`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  // 409 carries the refusal — a prop account, an unarmed real one, no free
  // terminal — and its words are the whole message, so they are thrown as-is.
  if (!res.ok) await failWith(res, "forward");
  return res.json();
}

export async function stopForward(id: string): Promise<void> {
  const res = await fetch(`${BRIDGE}/forward/stop`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id }),
  });
  if (!res.ok) await failWith(res, "forward/stop");
}

export interface ForwardRig { exe: string; data: string }

export const forwardRigs = (signal?: AbortSignal) =>
  get<Record<Platform, ForwardRig[]>>("/forward-rigs", signal);

export async function saveForwardRigs(
  next: Record<Platform, { exe: string; data?: string }[]>,
): Promise<Record<Platform, ForwardRig[]>> {
  const res = await fetch(`${BRIDGE}/forward-rigs`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(next),
  });
  if (!res.ok) await failWith(res, "forward-rigs");
  return res.json();
}
