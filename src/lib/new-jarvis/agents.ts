// ---------------------------------------------------------------------------
// 24/7 Agents — agents that are handed a goal and keep working on it, on the
// owner's VPS, until a scorecard says it is met. Then, if they were told to
// over-achieve, they raise the bar and keep going.
//
// The loop lives in three places that must agree, so all of its rules live
// here as pure functions:
//
//   the browser   creates agents, pauses them, answers their approval cards
//   the server    keeps one document per account (server/agentsStore.ts)
//   the worker    scripts/agents-worker.mjs on the VPS: claims the next agent,
//                 runs one step of Claude Code headless, streams what it is
//                 doing, and reports back
//
// What makes it an agent and not a timer:
//
//   A SCORECARD. Every agent has numbers an outside judge can check (Felix's
//   rule 5: never grade your own work). "Done" is the scorecard passing, not
//   the agent saying so. Over-achieve = once every line passes, every target
//   moves 10% further and the level goes up.
//
//   APPROVAL CARDS. Before anything in the agent's ask-before list (spending,
//   deleting, publishing, signing in, live trading) the step stops and asks.
//   The agent waits in "Needs you" until the owner taps Approve or Decline.
//
//   INTERRUPTED, NOT RETRIED. When a step dies halfway — the VPS rebooted,
//   Claude Code crashed, the step ran past its time — the agent does NOT
//   quietly start again, because half of that step may already have happened.
//   It goes to "Interrupted" and waits for "Retry after review".
// ---------------------------------------------------------------------------

export type AgentStatus =
  /** Working, or next in line for the worker. */
  | "running"
  /** Stopped at an approval card. */
  | "waiting"
  | "paused"
  /** A step died partway. Needs a look, then "Retry after review". */
  | "interrupted"
  /** The scorecard passed and over-achieve is off. */
  | "done"
  | "stopped";

export type RiskKind = "money" | "delete" | "publish" | "accounts" | "live-trading" | "other";

export const RISK_LABEL: Record<RiskKind, string> = {
  money: "Spending money",
  delete: "Deleting things",
  publish: "Publishing or posting",
  accounts: "Signing into accounts",
  "live-trading": "Live trading",
  other: "Anything else risky",
};

export const ALL_RISKS: RiskKind[] = ["money", "delete", "publish", "accounts", "live-trading", "other"];

export interface Criterion {
  id: string;
  label: string;
  /** The bar right now (raised by over-achieving). */
  target: number;
  /** The bar it was given, before any raise. */
  start: number;
  better: "higher" | "lower";
  /** "%", "trades", "days", "ms", "check" (1 = yes, 0 = no)… */
  unit: string;
  /** What the last step measured. */
  value?: number;
  /** The best it has ever measured. */
  best?: number;
}

export type LogKind = "plan" | "step" | "score" | "best" | "ask" | "decision" | "you" | "error" | "system";

export interface LogEntry {
  id: string;
  at: string;
  kind: LogKind;
  text: string;
  step?: number;
}

export interface Approval {
  id: string;
  at: string;
  step: number;
  /** What it wants to do, in a line. */
  action: string;
  why: string;
  risk: RiskKind;
  status: "pending" | "approved" | "declined";
  decidedAt?: string;
  /** What the owner added when deciding. */
  note?: string;
  /** True once the worker has been handed the decision. */
  delivered?: boolean;
}

export interface InFlight {
  step: number;
  worker: string;
  startedAt: string;
  /** Past this with no heartbeat, the step is presumed dead. */
  leaseUntil: string;
}

export interface Live {
  step: number;
  at: string;
  /** What the step is doing, newest last. */
  lines: string[];
  /** The step these lines belong to has finished. */
  ended?: boolean;
}

/**
 * Where an agent's steps run.
 *
 *   cloud  the website itself: a timer wakes it, one free OpenRouter model
 *          call (plus web searches and page reads) per step. Nothing to set up,
 *          nothing to pay — but it can only think, research and write.
 *   vps    the owner's VPS through Claude Code: files, code, MT4 backtests.
 */
export type Runner = "cloud" | "vps";

export const RUNNER_LABEL: Record<Runner, string> = { cloud: "Website", vps: "VPS" };

export interface Agent {
  id: string;
  name: string;
  runner: Runner;
  /**
   * A website agent's notebook — it has no files, so what it wants to remember
   * between steps lives here, rewritten by each step.
   */
  pad?: string;
  /** What the owner typed, as typed. */
  goal: string;
  /** The enhanced brief (Felix + prompt enhancer) every step is given. */
  mission: string;
  /** Where it works: an app, the repo, a client site, the web. */
  workspace: string;
  scorecard: Criterion[];
  /** Keep raising the bar after the scorecard passes. */
  overachieve: boolean;
  /** How many times the bar has been raised. */
  level: number;
  askBefore: RiskKind[];
  budget: { stepsPerDay: number; stepMinutes: number; restMinutes: number };
  status: AgentStatus;
  createdAt: string;
  updatedAt: string;

  steps: number;
  day: string;
  stepsToday: number;
  lastStepAt?: string;
  /** No step starts before this (the rest between steps). */
  notBefore?: string;
  inFlight?: InFlight;
  live?: Live;
  /** Why it is interrupted. */
  interrupted?: { at: string; reason: string; step: number };
  /** The best result so far, in a sentence. */
  best?: { at: string; text: string; step: number };
  /** What it plans to do next, from its last report. */
  next?: string;
  /** Things the owner said since the last step; handed over at the next claim. */
  notes: string[];
  approvals: Approval[];
  log: LogEntry[];
}

export interface WorkerSeen {
  name: string;
  os?: string;
  version?: string;
  at: string;
  /** Claude Code answered `--version` on that machine. */
  claude?: boolean;
}

export interface CloudSeen {
  at: string;
  /** The free model OpenRouter actually routed the last step to. */
  model?: string;
  /** Last problem, in plain English (free models busy, no key…). */
  note?: string;
}

export interface AgentsDoc {
  v: 1;
  /** The website runner's last tick. */
  cloud?: CloudSeen;
  /** Bumped on every write; the store's compare-and-swap key. */
  rev?: number;
  agents: Agent[];
  worker?: WorkerSeen;
}

export const EMPTY_AGENTS: AgentsDoc = { v: 1, agents: [] };

export const LOG_KEEP = 300;
export const LIVE_KEEP = 80;
export const MAX_AGENTS = 24;
/** A worker that has not called in for this long is shown as offline. */
export const WORKER_STALE_MS = 3 * 60_000;
/** Grace past the step's own time before a silent step is presumed dead. */
export const LEASE_GRACE_MS = 3 * 60_000;
/** How far one over-achieve raise moves every target. */
export const RAISE = 0.1;

export const DEFAULT_BUDGET: Agent["budget"] = { stepsPerDay: 48, stepMinutes: 25, restMinutes: 2 };

/**
 * Website agents run on free models, which OpenRouter caps per account
 * (about 50 requests a day until $10 of credit has ever been bought, then
 * 1,000). A step can take up to three requests, so the default is gentle.
 */
export const CLOUD_BUDGET: Agent["budget"] = { stepsPerDay: 8, stepMinutes: 1, restMinutes: 60 };

/** How long a website step may run before the lease runs out (one tick). */
export const CLOUD_STEP_MS = 90_000;

/** The owner's skills every agent is told to use (their standing rule). */
export const AGENT_SKILLS = ["felix", "prompt-enhancer", "software-factory"] as const;

export class AgentError extends Error {}

// --- small helpers ---------------------------------------------------------

let counter = 0;
export function newId(prefix: string): string {
  counter = (counter + 1) % 1_000_000;
  return `${prefix}_${Date.now().toString(36)}${counter.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

function dayOf(iso: string): string {
  return iso.slice(0, 10);
}

function clampInt(v: unknown, lo: number, hi: number, fallback: number): number {
  const n = typeof v === "number" ? v : Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(hi, Math.max(lo, Math.round(n)));
}

function text(v: unknown, max: number): string {
  return typeof v === "string" ? v.trim().slice(0, max) : "";
}

function addMs(iso: string, ms: number): string {
  return new Date(new Date(iso).getTime() + ms).toISOString();
}

function log(agent: Agent, kind: LogKind, body: string, at: string, step?: number): Agent {
  const entry: LogEntry = { id: newId("l"), at, kind, text: body.slice(0, 2_000), step };
  const next = [...agent.log, entry];
  return { ...agent, log: next.length > LOG_KEEP ? next.slice(next.length - LOG_KEEP) : next };
}

function touch(agent: Agent, at: string): Agent {
  return { ...agent, updatedAt: at };
}

function replace(doc: AgentsDoc, agent: Agent): AgentsDoc {
  return { ...doc, agents: doc.agents.map((a) => (a.id === agent.id ? agent : a)) };
}

export function find(doc: AgentsDoc, id: string): Agent {
  const a = doc.agents.find((x) => x.id === id);
  if (!a) throw new AgentError("That agent isn't here any more.");
  return a;
}

// --- the scorecard ---------------------------------------------------------

export function meets(c: Criterion, v: number | undefined): boolean {
  if (v === undefined || !Number.isFinite(v)) return false;
  return c.better === "higher" ? v >= c.target : v <= c.target;
}

/** Is `a` better than `b` on this line? */
function beats(c: Criterion, a: number, b: number | undefined): boolean {
  if (b === undefined) return true;
  return c.better === "higher" ? a > b : a < b;
}

/** 0..1 — how close the latest measurement is to the bar. */
export function progress(c: Criterion): number {
  const v = c.value;
  if (v === undefined || !Number.isFinite(v)) return 0;
  if (meets(c, v)) return 1;
  if (c.unit === "check") return 0;
  if (c.better === "higher") {
    if (c.target <= 0) return v >= c.target ? 1 : 0;
    return Math.max(0, Math.min(1, v / c.target));
  }
  // Lower is better: at twice the bar or worse, 0; at the bar, 1.
  if (v <= 0) return 1;
  const t = Math.max(c.target, 1e-9);
  return Math.max(0, Math.min(1, (2 * t - v) / t));
}

export function scorecardMet(agent: Agent): boolean {
  return agent.scorecard.length > 0 && agent.scorecard.every((c) => meets(c, c.value));
}

export function scorePct(agent: Agent): number {
  if (!agent.scorecard.length) return 0;
  return Math.round((agent.scorecard.reduce((s, c) => s + progress(c), 0) / agent.scorecard.length) * 100);
}

/** One raise: every target moves RAISE further in the direction that is better. */
export function raiseBar(cards: Criterion[]): Criterion[] {
  return cards.map((c) => {
    if (c.unit === "check") return c;
    const step = Math.abs(c.target) * RAISE || 1;
    const raw = c.better === "higher" ? c.target + step : Math.max(0, c.target - step);
    return { ...c, target: Math.round(raw * 1000) / 1000 };
  });
}

export function fmtValue(c: Criterion, v: number | undefined): string {
  if (v === undefined || !Number.isFinite(v)) return "—";
  if (c.unit === "check") return v >= 1 ? "yes" : "no";
  const n = Math.abs(v) >= 100 ? Math.round(v).toString() : (Math.round(v * 100) / 100).toString();
  return c.unit === "%" ? `${n}%` : c.unit ? `${n} ${c.unit}` : n;
}

export function fmtTarget(c: Criterion): string {
  if (c.unit === "check") return "yes";
  return `${c.better === "higher" ? "≥" : "≤"} ${fmtValue(c, c.target)}`;
}

/** A line of the scorecard from loose input (the editor, a template, the brief). */
export function criterion(input: Partial<Criterion> & { label: string }): Criterion {
  const unit = text(input.unit, 16) || "";
  const target = Number.isFinite(input.target as number) ? Number(input.target) : unit === "check" ? 1 : 0;
  return {
    id: input.id && /^[\w-]{1,40}$/.test(input.id) ? input.id : slug(input.label),
    label: text(input.label, 120) || "Untitled",
    target,
    start: Number.isFinite(input.start as number) ? Number(input.start) : target,
    better: input.better === "lower" ? "lower" : "higher",
    unit,
    value: Number.isFinite(input.value as number) ? input.value : undefined,
    best: Number.isFinite(input.best as number) ? input.best : undefined,
  };
}

function slug(s: string): string {
  return (
    s
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40) || newId("c")
  );
}

/** Unique ids across a scorecard, so two lines called "Speed" can both be scored. */
export function uniqueIds(cards: Criterion[]): Criterion[] {
  const seen = new Set<string>();
  return cards.map((c) => {
    let id = c.id;
    let n = 2;
    while (seen.has(id)) id = `${c.id}-${n++}`;
    seen.add(id);
    return id === c.id ? c : { ...c, id };
  });
}

// --- creating and editing ---------------------------------------------------

export interface AgentInput {
  name?: string;
  goal: string;
  mission?: string;
  workspace?: string;
  scorecard?: (Partial<Criterion> & { label: string })[];
  overachieve?: boolean;
  askBefore?: RiskKind[];
  budget?: Partial<Agent["budget"]>;
  /** Where it runs (default: the VPS). */
  runner?: Runner;
  /** Start straight away (default) or save as paused. */
  start?: boolean;
}

function budgetFrom(b: Partial<Agent["budget"]> | undefined, base = DEFAULT_BUDGET): Agent["budget"] {
  return {
    stepsPerDay: clampInt(b?.stepsPerDay, 1, 288, base.stepsPerDay),
    stepMinutes: clampInt(b?.stepMinutes, 3, 120, base.stepMinutes),
    restMinutes: clampInt(b?.restMinutes, 0, 720, base.restMinutes),
  };
}

function risksFrom(v: unknown): RiskKind[] {
  if (!Array.isArray(v)) return [...ALL_RISKS];
  return ALL_RISKS.filter((r) => v.includes(r));
}

export function createAgent(doc: AgentsDoc, input: AgentInput, now = new Date().toISOString()): { doc: AgentsDoc; agent: Agent } {
  const goal = text(input.goal, 4_000);
  if (goal.length < 6) throw new AgentError("Tell the agent what to achieve — a sentence is enough.");
  if (doc.agents.length >= MAX_AGENTS) throw new AgentError(`That's ${MAX_AGENTS} agents already. Stop or remove one first.`);
  const cards = uniqueIds((input.scorecard ?? []).filter((c) => c && text(c.label, 120)).slice(0, 12).map(criterion));
  if (!cards.length) throw new AgentError("Give it at least one scorecard line, so something other than the agent decides when it's done.");
  const start = input.start !== false;
  const runner: Runner = input.runner === "cloud" ? "cloud" : "vps";
  let agent: Agent = {
    id: newId("ag"),
    name: text(input.name, 60) || goal.split(/[.!?\n]/)[0].slice(0, 48),
    runner,
    goal,
    mission: text(input.mission, 16_000) || goal,
    workspace: text(input.workspace, 120) || "Jarvis hub",
    scorecard: cards,
    overachieve: input.overachieve !== false,
    level: 0,
    askBefore: risksFrom(input.askBefore),
    budget: budgetFrom(input.budget, runner === "cloud" ? CLOUD_BUDGET : DEFAULT_BUDGET),
    status: start ? "running" : "paused",
    createdAt: now,
    updatedAt: now,
    steps: 0,
    day: dayOf(now),
    stepsToday: 0,
    notes: [],
    approvals: [],
    log: [],
  };
  agent = log(
    agent,
    "system",
    start ? (runner === "cloud" ? "Created — runs on the website, free models." : "Created and queued for the VPS worker.") : "Created, paused until you start it.",
    now,
  );
  return { doc: { ...doc, agents: [agent, ...doc.agents] }, agent };
}

export interface AgentEdit {
  name?: string;
  goal?: string;
  mission?: string;
  workspace?: string;
  scorecard?: (Partial<Criterion> & { label: string })[];
  overachieve?: boolean;
  askBefore?: RiskKind[];
  budget?: Partial<Agent["budget"]>;
  runner?: Runner;
}

export function editAgent(doc: AgentsDoc, id: string, edit: AgentEdit, now = new Date().toISOString()): AgentsDoc {
  let a = find(doc, id);
  const changed: string[] = [];
  if (edit.name !== undefined && text(edit.name, 60)) {
    a = { ...a, name: text(edit.name, 60) };
    changed.push("name");
  }
  if (edit.goal !== undefined && text(edit.goal, 4_000).length >= 6) {
    a = { ...a, goal: text(edit.goal, 4_000) };
    changed.push("goal");
  }
  if (edit.mission !== undefined && text(edit.mission, 16_000)) {
    a = { ...a, mission: text(edit.mission, 16_000) };
    changed.push("brief");
  }
  if (edit.workspace !== undefined && text(edit.workspace, 120)) {
    a = { ...a, workspace: text(edit.workspace, 120) };
    changed.push("workspace");
  }
  if (edit.scorecard) {
    const prev = new Map(a.scorecard.map((c) => [c.id, c]));
    const cards = uniqueIds(edit.scorecard.filter((c) => c && text(c.label, 120)).slice(0, 12).map(criterion)).map((c) => {
      // Keep what was measured on a line that survived the edit.
      const old = prev.get(c.id);
      return old ? { ...c, value: old.value, best: old.best } : c;
    });
    if (!cards.length) throw new AgentError("Keep at least one scorecard line.");
    a = { ...a, scorecard: cards };
    changed.push("scorecard");
  }
  if (edit.overachieve !== undefined) {
    a = { ...a, overachieve: Boolean(edit.overachieve) };
    changed.push("over-achieve");
  }
  if (edit.askBefore !== undefined) {
    a = { ...a, askBefore: risksFrom(edit.askBefore) };
    changed.push("ask-before list");
  }
  if (edit.budget) {
    a = { ...a, budget: budgetFrom(edit.budget, a.budget) };
    changed.push("budget");
  }
  if ((edit.runner === "cloud" || edit.runner === "vps") && edit.runner !== a.runner) {
    if (a.inFlight) throw new AgentError("Wait for this step to finish, then move it.");
    // A move gets the new home's pace: free models can't take 48 steps a day.
    a = { ...a, runner: edit.runner, budget: edit.runner === "cloud" ? { ...CLOUD_BUDGET } : { ...DEFAULT_BUDGET }, notBefore: undefined };
    changed.push(edit.runner === "cloud" ? "home (now the website)" : "home (now the VPS)");
  }
  if (!changed.length) return doc;
  a = log(a, "system", `You changed its ${changed.join(", ")}.`, now);
  // A goal or bar change mid-run reaches the agent at its next step.
  if (changed.some((c) => c === "goal" || c === "brief" || c === "scorecard")) {
    a = { ...a, notes: [...a.notes, `The owner changed your ${changed.join(", ")}. Re-read it before you continue.`].slice(-12) };
  }
  return replace(doc, touch(a, now));
}

export function removeAgent(doc: AgentsDoc, id: string): AgentsDoc {
  find(doc, id);
  return { ...doc, agents: doc.agents.filter((a) => a.id !== id) };
}

// --- the owner's controls ---------------------------------------------------

export type OwnerAction = "pause" | "resume" | "stop" | "retry";

export function control(doc: AgentsDoc, id: string, action: OwnerAction, now = new Date().toISOString()): AgentsDoc {
  let a = find(doc, id);
  switch (action) {
    case "pause":
      if (a.status === "paused") return doc;
      // A step already in flight is told to stop at its next heartbeat.
      a = log({ ...a, status: "paused" }, "system", "Paused by you.", now);
      break;
    case "stop":
      if (a.status === "stopped") return doc;
      a = log({ ...a, status: "stopped" }, "system", "Stopped by you.", now);
      break;
    case "resume": {
      if (a.status === "running") return doc;
      if (a.status === "interrupted") throw new AgentError("Look over what it did first, then use Retry after review.");
      if (a.approvals.some((p) => p.status === "pending")) throw new AgentError("It's waiting on an approval card — answer that to let it continue.");
      a = log({ ...a, status: "running", notBefore: undefined }, "system", a.status === "done" ? "Resumed past its goal." : "Resumed by you.", now);
      break;
    }
    case "retry": {
      if (a.status !== "interrupted") throw new AgentError("Only an interrupted agent needs a retry.");
      const step = a.interrupted?.step;
      a = log(
        { ...a, status: "running", inFlight: undefined, interrupted: undefined, notBefore: undefined },
        "system",
        `You reviewed the interrupted step${step ? ` ${step}` : ""} and retried.`,
        now,
      );
      a = {
        ...a,
        notes: [
          ...a.notes,
          `Your previous step${step ? ` (${step})` : ""} was interrupted partway. Some of it may already have happened — check the current state before redoing anything.`,
        ].slice(-12),
      };
      break;
    }
  }
  return replace(doc, touch(a, now));
}

/** The owner talks to the agent: lands in its log now, reaches it at the next step. */
export function say(doc: AgentsDoc, id: string, message: string, now = new Date().toISOString()): AgentsDoc {
  const body = text(message, 2_000);
  if (!body) throw new AgentError("Type something to tell it.");
  let a = find(doc, id);
  a = log({ ...a, notes: [...a.notes, body].slice(-12) }, "you", body, now);
  return replace(doc, touch(a, now));
}

export function decide(
  doc: AgentsDoc,
  id: string,
  approvalId: string,
  yes: boolean,
  note = "",
  now = new Date().toISOString(),
): AgentsDoc {
  let a = find(doc, id);
  const card = a.approvals.find((p) => p.id === approvalId);
  if (!card) throw new AgentError("That approval card isn't here any more.");
  if (card.status !== "pending") throw new AgentError("Already answered.");
  const said = text(note, 600);
  const approvals = a.approvals.map((p) =>
    p.id === approvalId ? { ...p, status: yes ? ("approved" as const) : ("declined" as const), decidedAt: now, note: said || undefined, delivered: false } : p,
  );
  const stillPending = approvals.some((p) => p.status === "pending");
  a = {
    ...a,
    approvals,
    status: a.status === "waiting" && !stillPending ? "running" : a.status,
    notBefore: undefined,
  };
  a = log(a, "decision", `${yes ? "Approved" : "Declined"}: ${card.action}${said ? ` — "${said}"` : ""}`, now, card.step);
  return replace(doc, touch(a, now));
}

// --- the worker's side --------------------------------------------------------

/**
 * Steps whose worker went quiet past their lease are dead. They go to
 * Interrupted with the reason, never back into the line — see the header.
 */
export function sweep(doc: AgentsDoc, now = new Date().toISOString()): AgentsDoc {
  let changed = false;
  const agents = doc.agents.map((a) => {
    if (!a.inFlight || a.inFlight.leaseUntil >= now) return a;
    changed = true;
    let next: Agent = {
      ...a,
      // The dead step keeps its number, so the next one is never confused with it.
      steps: Math.max(a.steps, a.inFlight.step),
      lastStepAt: now,
      status: a.status === "running" ? "interrupted" : a.status,
      interrupted: a.status === "running" ? { at: now, step: a.inFlight.step, reason: "The worker went quiet mid-step — the VPS restarted, Claude Code crashed, or the step ran out of time." } : a.interrupted,
      inFlight: undefined,
      live: a.live ? { ...a.live, ended: true } : a.live,
    };
    next = log(next, "error", `Step ${a.inFlight.step} never reported back.`, now, a.inFlight.step);
    return touch(next, now);
  });
  return changed ? { ...doc, agents } : doc;
}

export interface Job {
  agent: Agent;
  step: number;
  /** What the owner said since the last step. */
  notes: string[];
  /** Approval cards answered since the last step. */
  decisions: Approval[];
  prompt: string;
}

export function noteWorker(doc: AgentsDoc, seen: Omit<WorkerSeen, "at">, now = new Date().toISOString()): AgentsDoc {
  return {
    ...doc,
    worker: {
      name: text(seen.name, 80) || "worker",
      os: text(seen.os, 40) || undefined,
      version: text(seen.version, 20) || undefined,
      claude: seen.claude,
      at: now,
    },
  };
}

/** Whose turn it is: running, idle, rested, under budget; the longest-waiting first. */
export function nextUp(doc: AgentsDoc, now = new Date().toISOString(), runner?: Runner): Agent | null {
  const today = dayOf(now);
  const ready = doc.agents.filter(
    (a) =>
      (!runner || a.runner === runner) &&
      a.status === "running" &&
      !a.inFlight &&
      (a.day !== today || a.stepsToday < a.budget.stepsPerDay) &&
      (!a.notBefore || a.notBefore <= now),
  );
  ready.sort((x, y) => (x.lastStepAt ?? "").localeCompare(y.lastStepAt ?? "") || x.createdAt.localeCompare(y.createdAt));
  return ready[0] ?? null;
}

export function claim(
  doc: AgentsDoc,
  worker: string,
  now = new Date().toISOString(),
  runner?: Runner,
): { doc: AgentsDoc; job: Job | null } {
  const swept = sweep(doc, now);
  const pick = nextUp(swept, now, runner);
  if (!pick) return { doc: swept, job: null };
  const step = pick.steps + 1;
  const decisions = pick.approvals.filter((p) => p.status !== "pending" && p.delivered === false);
  let a: Agent = {
    ...pick,
    day: dayOf(now),
    stepsToday: pick.day === dayOf(now) ? pick.stepsToday : 0,
    inFlight: {
      step,
      worker: text(worker, 80) || "worker",
      startedAt: now,
      leaseUntil: addMs(now, pick.runner === "cloud" ? CLOUD_STEP_MS + 60_000 : pick.budget.stepMinutes * 60_000 + LEASE_GRACE_MS),
    },
    live: { step, at: now, lines: [] },
    notes: [],
    approvals: pick.approvals.map((p) => (p.status !== "pending" && p.delivered === false ? { ...p, delivered: true } : p)),
  };
  a = touch(a, now);
  const job: Job = { agent: a, step, notes: pick.notes, decisions, prompt: "" };
  job.prompt = stepPrompt(job);
  return { doc: replace(swept, a), job };
}

/**
 * The step is still alive. Extends the lease and adds to the live view.
 * `stop` tells the worker to end the step now (paused, stopped or removed).
 */
export function beat(
  doc: AgentsDoc,
  id: string,
  worker: string,
  lines: string[],
  now = new Date().toISOString(),
): { doc: AgentsDoc; stop: boolean } {
  const a = doc.agents.find((x) => x.id === id);
  if (!a || !a.inFlight || a.inFlight.worker !== worker) return { doc, stop: true };
  const fresh = lines.filter((l) => typeof l === "string" && l.trim()).map((l) => l.slice(0, 600));
  const prior = a.live?.step === a.inFlight.step ? a.live.lines : [];
  const all = [...prior, ...fresh];
  const next: Agent = {
    ...a,
    inFlight: { ...a.inFlight, leaseUntil: addMs(now, a.budget.stepMinutes * 60_000 + LEASE_GRACE_MS) },
    live: { step: a.inFlight.step, at: now, lines: all.length > LIVE_KEEP ? all.slice(all.length - LIVE_KEEP) : all },
  };
  return { doc: replace(doc, next), stop: a.status !== "running" };
}

export interface StepReport {
  summary: string;
  did?: string[];
  scores?: Record<string, number>;
  best?: string;
  next?: string;
  ask?: { action: string; why: string; risk?: string };
  /** A website agent's rewritten notebook. */
  pad?: string;
}

/** The worker's step is over and reported. */
export function report(doc: AgentsDoc, id: string, worker: string, rep: StepReport, now = new Date().toISOString()): AgentsDoc {
  let a = find(doc, id);
  if (!a.inFlight || a.inFlight.worker !== worker) {
    // A late report from a step already swept: keep what it learned, change nothing else.
    return replace(doc, log(a, "step", `A late report arrived: ${text(rep.summary, 400) || "(no summary)"}`, now));
  }
  const step = a.inFlight.step;
  a = {
    ...a,
    inFlight: undefined,
    steps: step,
    stepsToday: a.stepsToday + 1,
    lastStepAt: now,
    notBefore: addMs(now, a.budget.restMinutes * 60_000),
    live: a.live ? { ...a.live, ended: true } : a.live,
    next: text(rep.next, 600) || a.next,
    pad: rep.pad !== undefined && text(rep.pad, PAD_MAX) ? text(rep.pad, PAD_MAX) : a.pad,
  };

  const summary = text(rep.summary, 1_200) || "Finished a step without a summary.";
  const did = Array.isArray(rep.did) ? rep.did.map((d) => text(d, 300)).filter(Boolean).slice(0, 8) : [];
  a = log(a, "step", did.length ? `${summary}\n• ${did.join("\n• ")}` : summary, now, step);

  // Scores: only for lines that exist; a number the agent invented a line for is dropped.
  let improved = false;
  const moved: string[] = [];
  const cards = a.scorecard.map((c) => {
    const raw = rep.scores?.[c.id];
    const v = typeof raw === "number" ? raw : typeof raw === "string" ? Number(raw) : NaN;
    if (!Number.isFinite(v)) return c;
    const better = beats(c, v, c.best);
    if (better) improved = true;
    moved.push(`${c.label} ${fmtValue(c, v)}${meets(c, v) ? " ✓" : ""}`);
    return { ...c, value: v, best: better ? v : c.best };
  });
  a = { ...a, scorecard: cards };
  if (moved.length) a = log(a, "score", moved.join(" · "), now, step);
  if (improved && text(rep.best, 600)) {
    a = { ...a, best: { at: now, step, text: text(rep.best, 600) } };
    a = log(a, "best", text(rep.best, 600), now, step);
  }

  // An approval card stops it until the owner answers.
  if (rep.ask && text(rep.ask.action, 300)) {
    const risk = (ALL_RISKS as string[]).includes(rep.ask.risk ?? "") ? (rep.ask.risk as RiskKind) : "other";
    const card: Approval = {
      id: newId("ap"),
      at: now,
      step,
      action: text(rep.ask.action, 300),
      why: text(rep.ask.why, 800),
      risk,
      status: "pending",
    };
    a = { ...a, approvals: [...a.approvals.slice(-40), card], status: a.status === "running" ? "waiting" : a.status };
    a = log(a, "ask", `Needs your OK: ${card.action}`, now, step);
  }

  // The judge decides, not the agent.
  if (scorecardMet(a) && a.status === "running") {
    if (a.overachieve) {
      a = { ...a, level: a.level + 1, scorecard: raiseBar(a.scorecard) };
      a = log(a, "system", `Scorecard passed — level ${a.level}. Raising every bar ${Math.round(RAISE * 100)}% and going again.`, now, step);
    } else {
      a = log({ ...a, status: "done" }, "system", "Scorecard passed. Goal met.", now, step);
    }
  }
  return replace(doc, touch(a, now));
}

/** The step failed in a way the worker saw: interrupted, with the reason. */
export function fail(doc: AgentsDoc, id: string, worker: string, error: string, now = new Date().toISOString()): AgentsDoc {
  let a = find(doc, id);
  if (!a.inFlight || a.inFlight.worker !== worker) return doc;
  const step = a.inFlight.step;
  const reason = text(error, 800) || "The step failed.";
  a = {
    ...a,
    inFlight: undefined,
    steps: step,
    lastStepAt: now,
    live: a.live ? { ...a.live, ended: true } : a.live,
    status: a.status === "running" ? "interrupted" : a.status,
    interrupted: a.status === "running" ? { at: now, step, reason } : a.interrupted,
  };
  a = log(a, "error", reason, now, step);
  return replace(doc, touch(a, now));
}

/**
 * The step never really started — the free models were all busy, or there is
 * no key. Nothing happened, so this is not an interruption: the agent goes back
 * in line after `retryMinutes`, and the step number is reused.
 */
export function release(
  doc: AgentsDoc,
  id: string,
  worker: string,
  reason: string,
  now = new Date().toISOString(),
  retryMinutes = 15,
): AgentsDoc {
  let a = find(doc, id);
  if (!a.inFlight || a.inFlight.worker !== worker) return doc;
  const quiet = a.log.length > 0 && a.log[a.log.length - 1].kind === "system" && a.log[a.log.length - 1].text === text(reason, 2_000);
  a = {
    ...a,
    inFlight: undefined,
    live: a.live ? { ...a.live, ended: true } : a.live,
    notBefore: addMs(now, retryMinutes * 60_000),
  };
  // The same reason over and over is one line, not a wall of them.
  if (!quiet) a = log(a, "system", text(reason, 2_000), now);
  return replace(doc, touch(a, now));
}

export function noteCloud(doc: AgentsDoc, seen: Omit<CloudSeen, "at">, now = new Date().toISOString()): AgentsDoc {
  return { ...doc, cloud: { at: now, model: text(seen.model, 80) || doc.cloud?.model, note: text(seen.note, 300) || undefined } };
}

export const PAD_MAX = 6_000;

// --- what one step is told -------------------------------------------------------

export function stepPrompt(job: Job): string {
  const a = job.agent;
  const card = a.scorecard
    .map((c) => `- id "${c.id}": ${c.label} — target ${fmtTarget(c)}${c.unit && c.unit !== "check" ? ` (unit: ${c.unit})` : ""}; last ${fmtValue(c, c.value)}; best ${fmtValue(c, c.best)}`)
    .join("\n");
  const recent = a.log
    .filter((l) => l.kind === "step" || l.kind === "best" || l.kind === "decision" || l.kind === "error")
    .slice(-8)
    .map((l) => `- [${l.kind}${l.step ? ` step ${l.step}` : ""}] ${l.text.replace(/\s+/g, " ").slice(0, 400)}`)
    .join("\n");
  const asks = a.askBefore.map((r) => RISK_LABEL[r]).join(", ") || "nothing";
  const decided = job.decisions
    .map((d) => `- ${d.status === "approved" ? "APPROVED" : "DECLINED"}: ${d.action}${d.note ? ` (owner: ${d.note})` : ""}`)
    .join("\n");
  const notes = job.notes.map((n) => `- ${n}`).join("\n");
  const cloud = a.runner === "cloud";

  const howTo = cloud
    ? [
        "<how_to_work>",
        "- You run on the owner's website with no computer: you cannot run code, open apps or touch files. You CAN search the web and read pages, and you think and write.",
        `- To search, reply with ONLY lines like <search>your query</search> (at most 3). To read a page, reply with ONLY lines like <read>https://…</read> (at most 3). You will get the results back and can do one more round of searches or reads. Then write your report.`,
        "- Do ONE meaningful step toward the scorecard, then report. Small, verified progress beats a big unverified jump.",
        "- Measure, don't guess: count only what you found this step or earlier (sources you read, claims you checked). Leave a score out if you could not measure it. Never invent sources, numbers or quotes.",
        `- Ask before: ${asks}. If your next move needs one of those, put it in "ask" instead of doing it.`,
        `- Your notebook is below. Rewrite it in "pad" every step (keep what still matters: sources with links, findings, open questions; under ${PAD_MAX} characters). It is the only thing you remember besides the recent steps.`,
        "</how_to_work>",
      ]
    : [
        "<how_to_work>",
        `- Use the owner's skills: felix (end goal first, raise the bar, name the judge), prompt-enhancer (sharpen any prompt you hand on), and software-factory / super-board for any code change to their repos.`,
        "- Do ONE meaningful step toward the scorecard in this run, then report. Small, verified progress beats a big unverified jump. You have about " +
          `${a.budget.stepMinutes} minutes.`,
        "- Measure, don't guess. Every score you report must come from something you ran or read this step (a test, a backtest report, a log, a page). If you could not measure a line, leave it out.",
        "- Never fake data, results or numbers. A missed target reported honestly is a good step.",
        `- Ask before: ${asks}. If your next move needs one of those, DO NOT do it — put it in "ask" and stop. You will see the owner's answer next step.`,
        "- Act freely on local, reversible work. Keep your notes and artifacts in your notes folder (the worker names it below) — read NOTES.md there first, and update it before you report, so the next step picks up where you left off.",
        "</how_to_work>",
      ];

  return [
    `You are "${a.name}", one of the owner's 24/7 agents. You run unattended ${cloud ? "on their website" : "on their VPS"}, one step at a time; this is step ${job.step}${a.level ? `, at level ${a.level} (the bar has been raised ${a.level}x because you already beat it)` : ""}.`,
    "",
    "<mission>",
    a.mission,
    "</mission>",
    "",
    `<workspace>${a.workspace}</workspace>`,
    "",
    "<scorecard>",
    "This is the outside judge. Only measurements decide progress — never your own opinion of the work.",
    card,
    "</scorecard>",
    "",
    recent ? `<recent_steps>\n${recent}\n</recent_steps>\n` : "",
    a.best ? `<best_so_far>${a.best.text}</best_so_far>\n` : "",
    a.next ? `<you_planned_next>${a.next}</you_planned_next>\n` : "",
    decided ? `<approval_answers>\n${decided}\n</approval_answers>\n` : "",
    notes ? `<owner_said>\n${notes}\n</owner_said>\n` : "",
    cloud ? `<notebook>\n${a.pad || "(empty — this is your first step)"}\n</notebook>\n` : "",
    ...howTo,
    "",
    "Finish your reply with exactly one report block, JSON inside, nothing after it:",
    "<report>",
    `{"summary":"what this step did and learned, 1-3 sentences","did":["short bullet",...],"scores":{${a.scorecard
      .slice(0, 3)
      .map((c) => `"${c.id}":<number>`)
      .join(",")}},"best":"one sentence, only if this step produced your best result so far","next":"what you will do next step","ask":{"action":"…","why":"…","risk":"money|delete|publish|accounts|live-trading|other"}${cloud ? ',"pad":"your rewritten notebook"' : ""}}`,
    "</report>",
    `Omit "ask" unless you need the owner's OK. Use 1 for yes and 0 for no on check lines.`,
  ]
    .filter((l) => l !== "")
    .join("\n");
}

/**
 * The report block out of whatever Claude Code printed last. Tolerant of
 * code fences and trailing chatter; null when there is nothing usable.
 */
export function parseReport(raw: string): StepReport | null {
  if (typeof raw !== "string" || !raw.trim()) return null;
  const tagged = /<report>([\s\S]*?)<\/report>/i.exec(raw)?.[1];
  const body = (tagged ?? raw).replace(/```(?:json)?/gi, "");
  const start = body.indexOf("{");
  const end = body.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    const j = JSON.parse(body.slice(start, end + 1)) as Record<string, unknown>;
    const scores: Record<string, number> = {};
    if (j.scores && typeof j.scores === "object") {
      for (const [k, v] of Object.entries(j.scores as Record<string, unknown>)) {
        const n = typeof v === "number" ? v : typeof v === "boolean" ? (v ? 1 : 0) : Number(v);
        if (Number.isFinite(n)) scores[k] = n;
      }
    }
    const ask = j.ask && typeof j.ask === "object" ? (j.ask as Record<string, unknown>) : null;
    return {
      summary: text(j.summary, 1_200),
      did: Array.isArray(j.did) ? j.did.filter((d): d is string => typeof d === "string") : [],
      scores,
      best: text(j.best, 600) || undefined,
      next: text(j.next, 600) || undefined,
      ask: ask && text(ask.action, 300) ? { action: text(ask.action, 300), why: text(ask.why, 800), risk: text(ask.risk, 20) } : undefined,
      pad: typeof j.pad === "string" ? j.pad.slice(0, PAD_MAX) : undefined,
    };
  } catch {
    return null;
  }
}

// --- reading it ------------------------------------------------------------------

export type Phase = "working" | "next" | "resting" | "budget" | AgentStatus;

/** What the card says it is doing, more precise than the status. */
export function phaseOf(a: Agent, now = new Date().toISOString()): Phase {
  if (a.status !== "running") return a.status;
  if (a.inFlight) return "working";
  if (a.day === dayOf(now) && a.stepsToday >= a.budget.stepsPerDay) return "budget";
  if (a.notBefore && a.notBefore > now) return "resting";
  return "next";
}

export const PHASE_LABEL: Record<Phase, string> = {
  working: "Working",
  next: "Up next",
  resting: "Resting",
  budget: "Day's budget used",
  running: "Running",
  waiting: "Needs you",
  paused: "Paused",
  interrupted: "Interrupted",
  done: "Goal met",
  stopped: "Stopped",
};

export function workerOnline(doc: AgentsDoc, now = new Date().toISOString()): boolean {
  return Boolean(doc.worker && new Date(now).getTime() - new Date(doc.worker.at).getTime() < WORKER_STALE_MS);
}

export interface AgentCounts {
  total: number;
  working: number;
  needYou: number;
  interrupted: number;
  met: number;
}

export function countAgents(doc: AgentsDoc): AgentCounts {
  const c = { total: doc.agents.length, working: 0, needYou: 0, interrupted: 0, met: 0 };
  for (const a of doc.agents) {
    if (a.status === "running") c.working += 1;
    if (a.status === "waiting") c.needYou += 1;
    if (a.status === "interrupted") c.interrupted += 1;
    if (a.status === "done" || a.level > 0) c.met += 1;
  }
  return c;
}

/** Needs-you first, then interrupted, then working, then the rest; newest first inside. */
const ORDER: AgentStatus[] = ["waiting", "interrupted", "running", "paused", "done", "stopped"];

export function sortAgents(agents: Agent[]): Agent[] {
  return [...agents].sort((x, y) => ORDER.indexOf(x.status) - ORDER.indexOf(y.status) || y.createdAt.localeCompare(x.createdAt));
}

/** A document from storage or the network, made safe to fold. */
export function normalizeAgents(raw: unknown): AgentsDoc {
  if (!raw || typeof raw !== "object") return { ...EMPTY_AGENTS, agents: [] };
  const r = raw as Partial<AgentsDoc>;
  const agents = Array.isArray(r.agents)
    ? r.agents.filter((a): a is Agent => Boolean(a && typeof a === "object" && typeof (a as Agent).id === "string")).map((a) => ({
        ...a,
        runner: a.runner === "cloud" ? ("cloud" as const) : ("vps" as const),
        notes: Array.isArray(a.notes) ? a.notes : [],
        approvals: Array.isArray(a.approvals) ? a.approvals : [],
        log: Array.isArray(a.log) ? a.log : [],
        scorecard: Array.isArray(a.scorecard) ? a.scorecard : [],
        askBefore: Array.isArray(a.askBefore) ? a.askBefore : [...ALL_RISKS],
        budget: budgetFrom(a.budget),
      }))
    : [];
  return {
    v: 1,
    rev: typeof r.rev === "number" ? r.rev : undefined,
    cloud: r.cloud && typeof r.cloud === "object" ? r.cloud : undefined,
    agents,
    worker: r.worker && typeof r.worker === "object" ? r.worker : undefined,
  };
}
