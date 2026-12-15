import type { ContentPart } from "./chatMedia";
// ---------------------------------------------------------------------------
// The loop, on the client, because only the client can reach the machine.
//
// One round is: ask the route what to do next → classify it → gate it if it
// cannot be undone → run it against the bridge → append the result → ask again.
// The block on screen is updated at every one of those points, which is what
// makes a run readable while it is still running rather than after.
//
// The care in this file is almost all about what travels BACK to the model.
// A screenshot is 200 KB of base64 and a page read is twenty thousand
// characters; sending either one verbatim, twice, ends the run with a context
// error three steps before the job was done. So results are rendered in full
// for the owner and summarised for the model, and the two are different
// values on purpose.
// ---------------------------------------------------------------------------

import { classify } from "./actions";
import { routeFor, toolByName } from "./agentTools";
import { DEFAULT_TRUST, escalate, gateKind, needsGate, type Trust } from "./trust";
import type { Block, Gate, Mode, Plan, Step } from "./types";

/** Rounds before the loop gives up. A browse job legitimately takes a dozen. */
export const MAX_ROUNDS = 30;

/** Extra tries for a brain call that failed for a reason that passes (network, a 5xx, a timeout). */
export const THINK_RETRIES = 1;
export const RETRY_DELAY_MS = 900;

/**
 * How long one tool may take before the run stops waiting for it.
 *
 * A shell build or a coding agent legitimately runs for minutes; a page read
 * that has not answered in three has hung. Past the limit the step is marked
 * failed and the MODEL is told, so it can try another way — the job is not
 * abandoned because one call went quiet.
 */
export function toolTimeoutMs(route: string): number {
  if (route === "shell" || route.startsWith("hub/work_") || route.startsWith("harness")) return 10 * 60_000;
  return 3 * 60_000;
}

/**
 * Does a final answer read like the model stopped at an obstacle rather than
 * at the finish?
 *
 * This is the bug the owner keeps hitting: one page behind a login, and the
 * turn ends with "I can't read that page" and a list of things THEY could do.
 * A model that has stopped is not a model that has run out of options. When
 * this matches, the runner asks it once — before the turn ends — whether
 * another way exists. It is a nudge, not a loop: it fires once per run.
 */
const STUCK = [
  /\bI\s+(?:can(?:'|’|no)t|cannot|couldn(?:'|’)?t|was(?:n(?:'|’)?t| not) able to|am (?:not |un)able to|(?:was|am) unable to|don(?:'|’)?t have (?:access|a way)|have no way)\b/i,
  /\b(?:requires?|needs?) (?:you to )?(?:sign(?:ing)? ?in|log(?:ging)? ?in|authenticat)/i,
  /\bbehind a (?:login|sign[- ]?in|paywall)\b/i,
  /\b(?:unable|not able) to (?:access|read|open|reach|load|log ?in|sign ?in|complete|finish|save)\b/i,
  /\byou(?:'|’)ll (?:need|have) to (?:do|open|log ?in|sign ?in|check|copy|paste)\b/i,
  /\b(?:just )?(?:tell|send|give) me (?:the )?(?:details|info(?:rmation)?|what you want)\b/i,
];

export function soundsStuck(text: string): boolean {
  const t = text.trim();
  if (!t) return false;
  return STUCK.some((re) => re.test(t));
}

/** The one message the runner adds when a turn ends at an obstacle. Not the owner speaking, and it says so. */
export const KEEP_GOING =
  "(Automatic check from Jarvis's runner — this is not the owner.) Before this turn ends: you stopped at an obstacle. "
  + "Re-read what the owner actually wants and finish as much of it as you can now:\n"
  + "- A page behind a login: browser_open opens THEIR browser, which keeps their sign-ins. If it shows a sign-in page, "
  + "call ask_owner so they sign in there, then browser_read again — the run waits for them and carries on.\n"
  + "- Information you could not get: save or do everything you DO know now (profiles_save, bills, notes), name what is "
  + "missing, and ask for that one thing — or ask_owner for a screenshot or invoice.\n"
  + "- A tool that failed: try a different tool or route, not the same call again.\n"
  + "If it truly is finished, or truly only the owner can do the rest, give your final answer again: what you did, what "
  + "you verified, and the one thing still needed from them.";

/** Same tool, same arguments: the identity of a call, for "already tried" and "already done". */
export function callKey(name: string, args: Record<string, unknown>): string {
  const sorted = (v: unknown): unknown =>
    Array.isArray(v)
      ? v.map(sorted)
      : v && typeof v === "object"
        ? Object.fromEntries(Object.keys(v as object).sort().map((k) => [k, sorted((v as Record<string, unknown>)[k])]))
        : v;
  return `${name}:${JSON.stringify(sorted(args))}`;
}

const PLAN_STATUSES = ["todo", "doing", "done", "blocked", "skipped"] as const;

/** The `plan` tool's arguments, as a Plan the block can show. Null when it is not one. */
export function readPlan(args: Record<string, unknown>): Plan | null {
  const goal = typeof args.goal === "string" ? args.goal.trim().slice(0, 300) : "";
  const raw = Array.isArray(args.steps) ? args.steps : [];
  const steps = raw
    .slice(0, 12)
    .map((s) => {
      const o = (s && typeof s === "object" ? s : { text: String(s ?? "") }) as Record<string, unknown>;
      const text = String(o.text ?? "").trim().slice(0, 160);
      const st = String(o.status ?? "todo").toLowerCase();
      return { text, status: ((PLAN_STATUSES as readonly string[]).includes(st) ? st : "todo") as Plan["steps"][number]["status"] };
    })
    .filter((s) => s.text);
  if (!goal && !steps.length) return null;
  return { goal, steps };
}

/** A failure worth one more try: the network or the provider having a bad moment, never a refusal. */
export function transientFailure(message: string): boolean {
  return /fetch failed|failed to fetch|network|timed? ?out|timeout|ECONN|socket|502|503|504|couldn(?:'|’)t reach|temporarily|overloaded|rate.?limit/i.test(message);
}

/** Checkpoint shape: everything needed to carry a run on after the page reloads. */
export interface Checkpoint {
  messages: WireMessage[];
  steps: Step[];
  plan?: Plan;
}

export interface WireMessage {
  role: "user" | "assistant" | "tool";
  /** A user turn may carry pictures and sound as parts (see chatMedia.ts). */
  content: string | ContentPart[];
  tool_calls?: { id: string; function: { name: string; arguments: string } }[];
  tool_call_id?: string;
  name?: string;
}

export interface StepResponse {
  toolCall?: { id: string; name: string; args: Record<string, unknown> } | null;
  /**
   * The provider's own assistant message, echoed back untouched next round.
   *
   * Rebuilding this from the tool name and arguments is what breaks a
   * Responses-API provider: the message carries an item id and, on a reasoning
   * model, its reasoning block, and without them the tool result that follows
   * is rejected as belonging to no call. See the route's clean().
   */
  assistant?: WireMessage | null;
  text?: string;
  error?: string;
  /** Set when the fast lane chose this step instead of the chat model. */
  fast?: string;
  /** The model that answered. a Jev id or "rule" for fast-lane steps. */
  model?: string;
  /** True when Claude refused explicit content and an uncensored model answered. */
  rerouted?: boolean;
  malformed?: { id: string; name: string; raw: string } | null;
  /**
   * A `plan` call the model made in the SAME turn as the tool call above. The
   * assistant message carries both calls, so both need a result before the
   * next round — the route hands this one over so the runner can answer it.
   */
  plan?: { id: string; args: Record<string, unknown> } | null;
}

export interface RunnerDeps {
  /** One call to /api/new-jarvis/agent. */
  think: (messages: WireMessage[]) => Promise<StepResponse>;
  /** One call to the bridge. Throws with a readable message on failure. */
  runTool: (route: string, args: Record<string, unknown>) => Promise<Record<string, unknown>>;
  /**
   * Put the gate in front of the owner.
   *
   * True on a yes, false on a no, and "always" on a yes that also covers the
   * next call of the same shape — which is the answer a run of thirty
   * identical steps actually wants to give.
   */
  askGate: (gate: Gate) => Promise<boolean | "always">;
  /** File an "always" answer under its kind. Absent = nothing is remembered. */
  remember?: (kind: string) => void;
  /** Merge a patch into the block on screen. Called many times per round. */
  update: (patch: Partial<Block>) => void;
  /** Cancelled by the owner, or the page going away. */
  signal?: AbortSignal;
  /**
   * Called whenever the transcript is in a consistent state (every tool call
   * answered), so the page can keep it and offer "Carry on" after a reload.
   */
  checkpoint?: (cp: Checkpoint) => void;
  /** Waiting between retries. Injected so tests do not sleep. */
  sleep?: (ms: number) => Promise<void>;
  /** How long a tool may run (see toolTimeoutMs). Injected so tests do not wait minutes. */
  toolTimeout?: (route: string) => number;
}

/**
 * Everything the model is allowed to see of a tool result.
 *
 * Images never go back. The model asked for the screenshot and the OWNER is
 * the one who needed to see it; feeding it back costs the whole context window
 * and buys a description of a picture that is already on screen.
 */
export function forModel(result: Record<string, unknown>): string {
  const copy: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(result)) {
    if (k === "png") {
      copy.screenshot = "taken, and shown to the owner";
      continue;
    }
    // Field values from page_fields. The page hands them to this tab so the
    // owner can capture them; the model is given keys, labels and masked
    // previews and never the values themselves. The tab strips these before
    // they ever reach a step result, and this is the second lock on that door.
    if (k === "values") {
      copy.values = "held in your browser, not shown to the model";
      continue;
    }
    if (typeof v === "string" && v.length > 12_000) {
      copy[k] = `${v.slice(0, 12_000)}\n… (${v.length - 12_000} more characters not shown)`;
      continue;
    }
    if (k === "ok" || k === "ms") continue;
    copy[k] = v;
  }
  const json = JSON.stringify(copy);
  return json.length > 16_000 ? `${json.slice(0, 16_000)}…` : json;
}

/**
 * The assistant turn to replay before a tool result.
 *
 * The provider's own message when we were given one; a faithful reconstruction
 * only as a fallback, for a provider that sent none.
 */
function echo(next: StepResponse, id: string, name: string, args: Record<string, unknown>): WireMessage {
  if (next.assistant) {
    // Only the calls that will get an answer travel back. A model that asked
    // for two things at once had only one of them run, and an echoed call with
    // no result is rejected outright on the next round ("No tool output found
    // for function call …"), ending the whole job over a parallel call.
    const answered = new Set([id, next.plan?.id].filter(Boolean));
    const calls = next.assistant.tool_calls;
    if (calls && calls.some((c) => !answered.has(c.id))) {
      const kept = calls.filter((c) => answered.has(c.id));
      if (kept.some((c) => c.id === id)) return { ...next.assistant, tool_calls: kept };
    } else {
      return next.assistant;
    }
  }
  const calls = [{ id, function: { name, arguments: JSON.stringify(args) } }];
  if (next.plan) calls.push({ id: next.plan.id, function: { name: "plan", arguments: JSON.stringify(next.plan.args) } });
  return { role: "assistant", content: "", tool_calls: calls };
}

/** The label a click or type step shows, preferring what the model named. */
function nameFor(args: Record<string, unknown>): string {
  return String(args.name ?? args.text ?? args.ref ?? "");
}

function stepId(): string {
  return `s_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

export interface RunInput {
  command: string;
  mode: Mode;
  /** Earlier blocks, flattened into conversation, so follow-ups work. */
  history?: WireMessage[];
  /** The turn with its attachments, when there are any. Defaults to `command`. */
  content?: string | ContentPart[];
  /** How much may happen without asking. See trust.ts. */
  trust?: Trust;
  /** Kinds the owner has already said "always" to on this machine. */
  allowed?: string[];
  /**
   * Whether a tool sits outside this page's lane (see jarvis-chat/purposes).
   *
   * Off-lane never means forbidden — the tool is offered and it works. It
   * means an ACT the owner did not come to this page to do stops and asks
   * first: a push to GitHub from the video studio is exactly the step that
   * should not happen quietly. Off-lane reads are not gated, because gating
   * every page read in a non-browser lane is how a gate stops being read.
   */
  offLane?: (tool: string) => boolean;
  /**
   * Carry on an interrupted run from its checkpoint instead of starting one.
   * The transcript already holds the owner's words and every step's result.
   */
  resume?: Checkpoint;
}

export interface RunOutcome {
  answer: string;
  steps: Step[];
  status: Block["status"];
  error?: string;
}

/**
 * Run one block to completion.
 *
 * Never throws. A run that fails is a block that says why it failed, because a
 * thrown error here would take the whole stack down with it and lose every
 * other block on screen.
 */
export async function runBlock(input: RunInput, deps: RunnerDeps): Promise<RunOutcome> {
  const messages: WireMessage[] = input.resume
    ? [...input.resume.messages]
    : [...(input.history ?? []), { role: "user", content: input.content ?? input.command }];
  const steps: Step[] = input.resume ? input.resume.steps.map((s) => ({ ...s })) : [];
  let plan: Plan | undefined = input.resume?.plan;
  // Held locally as well as in the page, because an "always" given at step
  // four has to cover step five of the SAME run — which is the run where the
  // owner is sitting there being asked the same question over and over.
  const allowed = new Set(input.allowed ?? []);
  const startedAt = Date.now();
  const sleep = deps.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const trust = input.trust ?? DEFAULT_TRUST;

  // What this run has already tried. A call that failed is not run again with
  // the same arguments — the model is told to choose another way — and a write
  // that succeeded is not run twice, which is how a slow answer or a confused
  // model used to save the same row two times.
  const failed = new Map<string, { why: string; n: number }>();
  const doneWrites = new Map<string, string>();
  let nudged = false;

  // A checkpoint is insurance. Insurance that throws must never be what stops
  // the job it was insuring — found live, when a content-less tool-call turn
  // broke the slimmer and froze a run mid-way.
  const save = () => {
    try {
      deps.checkpoint?.({ messages: [...messages], steps: [...steps], ...(plan ? { plan } : {}) });
    } catch {
      /* the run goes on without a checkpoint */
    }
  };

  const finish = (status: Block["status"], answer: string, error?: string): RunOutcome => {
    deps.update({ status, answer, error, steps: [...steps], ms: Date.now() - startedAt, gate: null });
    return { status, answer, error, steps };
  };

  /** One brain call, tried again once when the failure is the kind that passes. */
  const think = async (): Promise<StepResponse> => {
    let last: unknown;
    for (let attempt = 0; attempt <= THINK_RETRIES; attempt += 1) {
      try {
        const next = await deps.think(messages);
        if (next.error && attempt < THINK_RETRIES && transientFailure(next.error) && !deps.signal?.aborted) {
          last = new Error(next.error);
          await sleep(RETRY_DELAY_MS * (attempt + 1));
          continue;
        }
        return next;
      } catch (e) {
        last = e;
        const why = e instanceof Error ? e.message : String(e);
        if (deps.signal?.aborted || attempt >= THINK_RETRIES || !transientFailure(why)) throw e;
        await sleep(RETRY_DELAY_MS * (attempt + 1));
      }
    }
    throw last instanceof Error ? last : new Error("The agent could not be reached.");
  };

  /** Answer the `plan` call that rode along with another call, so the transcript stays whole. */
  const answerPlan = (next: StepResponse) => {
    if (!next.plan) return;
    const got = readPlan(next.plan.args);
    if (got) {
      plan = got;
      deps.update({ plan });
    }
    messages.push({ role: "tool", tool_call_id: next.plan.id, name: "plan", content: "Plan shown to the owner." });
  };

  save();

  for (let round = 0; round < MAX_ROUNDS; round += 1) {
    if (deps.signal?.aborted) return finish("stopped", "", "Stopped.");

    let next: StepResponse;
    try {
      next = await think();
    } catch (e) {
      return finish("failed", "", e instanceof Error ? e.message : "The agent could not be reached.");
    }
    if (deps.signal?.aborted) return finish("stopped", "", "Stopped.");
    if (next.error) return finish("failed", "", next.error);

    if (next.malformed) {
      // Tell the model rather than guessing at the arguments. A click built
      // from {} lands on whatever happens to match nothing.
      messages.push(echo(next, next.malformed.id, next.malformed.name, {}));
      answerPlan(next);
      messages.push({
        role: "tool",
        tool_call_id: next.malformed.id,
        name: next.malformed.name,
        content: "That call's arguments were not valid JSON, so nothing ran. Send it again, correctly.",
      });
      continue;
    }

    if (!next.toolCall) {
      const text = (next.text ?? "").trim();
      // The keep-going check. Once per run, never in Ask (which has no tools to
      // try), and only with room left to act on it.
      if (!nudged && input.mode !== "ask" && soundsStuck(text) && round < MAX_ROUNDS - 4) {
        nudged = true;
        messages.push({ role: "assistant", content: text });
        messages.push({ role: "user", content: KEEP_GOING });
        continue;
      }
      if (plan) {
        // A finished run's checklist should not read "doing" forever.
        const closed: Plan = { ...plan, steps: plan.steps.map((s) => (s.status === "doing" ? { ...s, status: "done" as const } : s)) };
        plan = closed;
        deps.update({ plan: closed });
      }
      return finish("done", text);
    }

    const { id, name, args } = next.toolCall;

    // --- the two tools that never leave this page ---------------------------
    if (name === "plan") {
      const got = readPlan(args);
      if (got) {
        plan = got;
        deps.update({ plan });
      }
      messages.push(echo(next, id, name, args));
      messages.push({ role: "tool", tool_call_id: id, name, content: got ? "Plan shown to the owner. Now do the next step." : "That plan had no goal or steps; nothing was shown." });
      save();
      continue;
    }

    if (name === "ask_owner") {
      const question = String(args.question ?? "").trim() || "I need you for the next step.";
      const step: Step = {
        id: stepId(),
        n: steps.length + 1,
        tool: name,
        route: "",
        args,
        summary: question,
        status: "waiting",
      };
      steps.push(step);
      const gate: Gate = {
        stepId: step.id,
        summary: question,
        why: "The job is paused here and carries on from this step when you answer.",
        risk: "read",
        kind: "",
        pause: true,
        yes: String(args.done_label ?? "").trim().slice(0, 40) || "Done — carry on",
        no: String(args.skip_label ?? "").trim().slice(0, 40) || "I can't",
      };
      deps.update({ status: "waiting", gate, steps: [...steps] });
      let answer: boolean | "always" = false;
      try {
        answer = await deps.askGate(gate);
      } catch {
        answer = false;
      }
      if (deps.signal?.aborted) return finish("stopped", "", "Stopped.");
      step.status = answer ? "ok" : "refused";
      step.result = { owner: answer ? gate.yes : gate.no };
      // The owner did something (signed in, started the PC agent): what failed
      // before may work now, so the "already failed" memory starts over.
      if (answer) failed.clear();
      deps.update({ status: "running", gate: null, steps: [...steps] });
      messages.push(echo(next, id, name, args));
      answerPlan(next);
      messages.push({
        role: "tool",
        tool_call_id: id,
        name,
        content: answer
          ? `The owner pressed "${gate.yes}". Carry on from here — check the result first (read the page again) rather than assuming.`
          : `The owner pressed "${gate.no}". Do not ask for this again; finish every other part of the job another way and say what is still missing.`,
      });
      save();
      continue;
    }

    const route = routeFor(name);
    const known = toolByName(name);

    if (!known || !route) {
      messages.push(echo(next, id, name, args));
      answerPlan(next);
      messages.push({ role: "tool", tool_call_id: id, name, content: `There is no tool called ${name}. Use one of the tools you were given.` });
      continue;
    }

    // Two questions, asked separately: what this call IS — classify, sharpened
    // by escalate so a destructive command is named as one — and whether the
    // owner has to look at it first, which is needsGate and the trust level.
    // Collapsing the two is what made one build cost a hundred taps.
    const op = { route, args: { ...args, name: nameFor(args) } };
    const verdict = escalate(op, classify(op));
    const key = callKey(name, args);

    // Already tried, already failed: do not spend the owner's time on it again.
    // One retry is allowed (a page still loading, a bridge waking up); a call
    // that has failed twice the same way is not tried a third time.
    const before = failed.get(key);
    if (before && before.n >= 2) {
      messages.push(echo(next, id, name, args));
      answerPlan(next);
      messages.push({
        role: "tool",
        tool_call_id: id,
        name,
        content: `Not run: this exact call already failed twice in this job ("${before.why}"). It will fail the same way. Choose a different tool or different arguments, or ask_owner if only they can unblock it.`,
      });
      continue;
    }
    // Already done: a write is never repeated within one job.
    // Only the owner's own stores and files: clicking the same "Next" on two
    // different pages is two different acts with identical arguments.
    const did = verdict.risk !== "read" && (route.startsWith("hub/") || route === "files/write") ? doneWrites.get(key) : undefined;
    if (did !== undefined) {
      messages.push(echo(next, id, name, args));
      answerPlan(next);
      messages.push({ role: "tool", tool_call_id: id, name, content: `Already done earlier in this job, so not repeated. Its result was: ${did}` });
      continue;
    }

    const byTrust = needsGate(op, verdict, {
      trust,
      allowed: [...allowed],
    });
    // Full access is the owner's own "do not ask" switch, and a lane is not a
    // reason to overrule it.
    const offLane = trust !== "full" && verdict.risk !== "read" && input.offLane?.(name) === true;
    const gated = byTrust || offLane;
    const step: Step = {
      id: stepId(),
      n: steps.length + 1,
      tool: name,
      route,
      args,
      summary: verdict.summary,
      status: gated ? "waiting" : "running",
      ...(next.fast ? { by: next.model === "rule" ? ("rule" as const) : ("jev" as const) } : {}),
      ...(next.rerouted && next.model ? { rerouted: next.model } : {}),
    };
    steps.push(step);
    deps.update({ steps: [...steps] });

    if (gated) {
      const gate: Gate = {
        stepId: step.id,
        summary: verdict.summary,
        why: byTrust
          ? verdict.why
          : `${verdict.why ? `${verdict.why} ` : ""}This is outside what this chat is for, so it asks first.`,
        risk: verdict.risk,
        kind: gateKind(op),
      };
      deps.update({ status: "waiting", gate, steps: [...steps] });
      let answer: boolean | "always" = false;
      try {
        answer = await deps.askGate(gate);
      } catch {
        answer = false;
      }
      // Filed before the step runs, so a run that dies halfway still keeps the
      // yes the owner already gave.
      if (answer === "always" && gate.kind) {
        allowed.add(gate.kind);
        deps.remember?.(gate.kind);
      }
      deps.update({ status: "running", gate: null });
      if (answer === false) {
        step.status = "refused";
        step.error = "You said no.";
        deps.update({ steps: [...steps] });
        messages.push(echo(next, id, name, args));
        answerPlan(next);
        messages.push({
          role: "tool",
          tool_call_id: id,
          name,
          content: "The owner declined this step. Do not try it again or work around it. Say what you could not do and stop.",
        });
        // A no is an answer, not an obstacle: the keep-going check must not
        // read "I couldn't save it" after a refusal as a reason to push on.
        nudged = true;
        save();
        continue;
      }
      step.status = "running";
      deps.update({ steps: [...steps] });
    }

    const at = Date.now();
    try {
      const limit = deps.toolTimeout?.(route) ?? toolTimeoutMs(route);
      let timer: ReturnType<typeof setTimeout> | undefined;
      const result = await Promise.race([
        deps.runTool(route, args),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error(`It did not answer within ${Math.round(limit / 1000)} seconds, so the run stopped waiting for it.`)), limit);
        }),
      ]).finally(() => clearTimeout(timer));
      step.status = "ok";
      step.ms = Date.now() - at;
      step.result = result;
      deps.update({ steps: [...steps] });
      messages.push(echo(next, id, name, args));
      answerPlan(next);
      const told = forModel(result);
      messages.push({ role: "tool", tool_call_id: id, name, content: told });
      if (verdict.risk !== "read" && (route.startsWith("hub/") || route === "files/write")) doneWrites.set(key, told.slice(0, 600));
      failed.delete(key);
    } catch (e) {
      const why = e instanceof Error ? e.message : "It failed.";
      step.status = "failed";
      step.ms = Date.now() - at;
      step.error = why;
      failed.set(key, { why: why.slice(0, 300), n: (failed.get(key)?.n ?? 0) + 1 });
      deps.update({ steps: [...steps] });
      messages.push(echo(next, id, name, args));
      answerPlan(next);
      // The model gets the real failure so it can choose another route; it is
      // not told to retry the same call, because a retry loop on a dead bridge
      // is the whole budget spent on the same error fourteen times. It IS told
      // that a failed step is not the end of the job.
      messages.push({
        role: "tool",
        tool_call_id: id,
        name,
        content: `That step failed: ${why}\nThe job is not over: pick another way to get the same thing (a different tool, the owner's own browser, a web search, or ask_owner), or finish the rest and say what is missing.`,
      });
    }
    save();
  }

  return finish(
    "failed",
    "",
    `Gave up after ${MAX_ROUNDS} steps without finishing. What it did is above.`,
  );
}
