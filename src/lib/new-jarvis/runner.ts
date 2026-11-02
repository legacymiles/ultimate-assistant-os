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
//
// The second thing this file is careful about is FINISHING. A long job used to
// end with "Gave up after N steps", no answer, and everything it had found
// thrown away — and a single hiccup from the route killed a run of twenty
// steps outright. Every limit below now buys one closing turn instead of
// stopping dead, so a run that hits one still says what it got. Nothing in
// here ever pauses to check in: the only pause is the gate, and what reaches
// the gate is trust.ts's short list of money, sending and deleting.
// ---------------------------------------------------------------------------

import { classify } from "./actions";
import { routeFor, toolByName } from "./agentTools";
import { DEFAULT_TRUST, escalate, gateKind, needsGate, type Trust } from "./trust";
import type { Block, Gate, Mode, Step } from "./types";

/**
 * Tool steps one job may take before it is made to wrap up.
 *
 * A browse job spends a read on every page change, so the number of steps is
 * roughly twice the number of real decisions — 30 was about a dozen decisions,
 * which is why "find this, open it, fill that in" kept ending in a give-up
 * message three moves from done.
 */
export const MAX_STEPS = 60;

/**
 * Hard ceiling on round trips.
 *
 * Rounds that produce no step — a malformed call, a tool that does not exist,
 * a nudge back to a model repeating itself — are overhead and are deliberately
 * NOT charged against MAX_STEPS. This exists so a model that only ever talks
 * still cannot spin forever.
 */
export const MAX_ROUNDS = MAX_STEPS * 3;

/** Identical calls back to back before it is told it is going in circles. */
const STALL_LIMIT = 3;

/** Steps failing in a row before the job stops. Usually a dead bridge. */
const FAIL_LIMIT = 4;

/** Waited once before a second attempt at the route. */
const RETRY_MS = 600;

/**
 * The last turn of a run that has hit a limit.
 *
 * Stopping dead threw away everything the run had found. A job that runs long
 * should still end with the model saying what it got, so this buys one closing
 * turn — and any tool call made in it is dropped rather than run.
 */
const WRAP_UP =
  "You are out of steps for this job, so this is your last turn. Do not call another tool — it will not run. " +
  "Answer now, in plain words: what you got done, what you found out, and what is still left.";

/** Whether a turn is the closing instruction above. Exported for the tests. */
export function isWrapUp(m: WireMessage | undefined): boolean {
  return m?.role === "user" && typeof m.content === "string" && m.content === WRAP_UP;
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
  if (next.assistant) return next.assistant;
  return { role: "assistant", content: "", tool_calls: [{ id, function: { name, arguments: JSON.stringify(args) } }] };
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
}

export interface RunOutcome {
  answer: string;
  steps: Step[];
  status: Block["status"];
  error?: string;
}

/**
 * What the owner is told when a run ended without the model writing a line.
 *
 * Better than silence: the ledger is already on screen, and a count plus the
 * last thing it tried is the difference between "it broke" and "it got this
 * far".
 */
function recap(steps: Step[]): string {
  const ok = steps.filter((s) => s.status === "ok").length;
  const bad = steps.filter((s) => s.status === "failed").length;
  const last = [...steps].reverse().find((s) => s.summary)?.summary ?? "";
  const counted = bad
    ? `${ok} step${ok === 1 ? "" : "s"} went through, ${bad} failed`
    : `${ok} step${ok === 1 ? "" : "s"} went through`;
  return last ? `${counted}. The last thing it tried: ${last}` : `${counted}.`;
}

/**
 * Run one block to completion.
 *
 * Never throws. A run that fails is a block that says why it failed, because a
 * thrown error here would take the whole stack down with it and lose every
 * other block on screen.
 */
export async function runBlock(input: RunInput, deps: RunnerDeps): Promise<RunOutcome> {
  const messages: WireMessage[] = [...(input.history ?? []), { role: "user", content: input.content ?? input.command }];
  const steps: Step[] = [];
  // Held locally as well as in the page, because an "always" given at step
  // four has to cover step five of the SAME run — which is the run where the
  // owner is sitting there being asked the same question over and over.
  const allowed = new Set(input.allowed ?? []);
  const startedAt = Date.now();

  const finish = (status: Block["status"], answer: string, error?: string): RunOutcome => {
    deps.update({ status, answer, error, steps: [...steps], ms: Date.now() - startedAt, gate: null });
    return { status, answer, error, steps };
  };

  /**
   * One ask of the route, with a single retry.
   *
   * A run of twenty steps used to die on the first hiccup — one 502 from the
   * provider and the whole job was gone, which is most of what "it never
   * finishes" was. The second attempt costs 600ms and usually saves the run.
   * The FIRST error is the one shown, because the second is the same sentence.
   */
  const think = async (): Promise<StepResponse> => {
    try {
      return await deps.think(messages);
    } catch (first) {
      if (deps.signal?.aborted) throw first;
      await new Promise((r) => setTimeout(r, RETRY_MS));
      if (deps.signal?.aborted) throw first;
      try {
        return await deps.think(messages);
      } catch {
        throw first;
      }
    }
  };

  // Why the run is being wrapped up, set the moment that becomes true. Empty
  // means it is still working. A reason does not end the run — it buys the
  // closing turn, so the owner gets an answer instead of a tombstone.
  let over = "";
  let closing = false;
  let lastSig = "";
  let sameCount = 0;
  let failedInARow = 0;

  for (let round = 0; round < MAX_ROUNDS; round += 1) {
    if (deps.signal?.aborted) return finish("stopped", "", "Stopped.");

    if (!over && steps.length >= MAX_STEPS) {
      over = `It ran out of steps (${MAX_STEPS}) before finishing. What it did is above.`;
    }
    if (over && !closing) {
      messages.push({ role: "user", content: WRAP_UP });
      closing = true;
    }

    let next: StepResponse;
    try {
      next = await think();
    } catch (e) {
      const why = e instanceof Error ? e.message : "The agent could not be reached.";
      return finish("failed", steps.length ? recap(steps) : "", why);
    }
    if (next.error) return finish("failed", steps.length ? recap(steps) : "", next.error);

    // The closing turn. Whatever it said is the answer, and a tool call made
    // here is dropped rather than run.
    if (closing) {
      const said = (next.text ?? "").trim();
      return said ? finish("done", said) : finish("failed", recap(steps), over);
    }

    if (next.malformed) {
      // Tell the model rather than guessing at the arguments. A click built
      // from {} lands on whatever happens to match nothing.
      messages.push(echo(next, next.malformed.id, next.malformed.name, {}));
      messages.push({
        role: "tool",
        tool_call_id: next.malformed.id,
        name: next.malformed.name,
        content: "That call's arguments were not valid JSON, so nothing ran. Send it again, correctly.",
      });
      continue;
    }

    if (!next.toolCall) return finish("done", (next.text ?? "").trim());

    const { id, name, args } = next.toolCall;
    const route = routeFor(name);
    const known = toolByName(name);

    if (!known || !route) {
      messages.push(echo(next, id, name, args));
      messages.push({ role: "tool", tool_call_id: id, name, content: `There is no tool called ${name}. Use one of the tools you were given.` });
      continue;
    }

    // Going in circles.
    //
    // Counted on CONSECUTIVE calls only, because a browse job legitimately
    // reads the same page a dozen times — once after every click. What is
    // never useful is the same call with the same arguments and nothing in
    // between: the result cannot have changed, and this is how a run used to
    // burn its whole budget standing still.
    const sig = `${name}:${JSON.stringify(args)}`;
    if (sig === lastSig) sameCount += 1;
    else {
      lastSig = sig;
      sameCount = 1;
    }
    if (sameCount > STALL_LIMIT) {
      messages.push(echo(next, id, name, args));
      messages.push({
        role: "tool",
        tool_call_id: id,
        name,
        content: `You have called ${name} with exactly these arguments ${sameCount} times in a row, so this one did not run. The result will not change. Do something different, or stop and tell the owner what you have.`,
      });
      if (sameCount > STALL_LIMIT + 1) {
        over = "It kept repeating the same step without getting anywhere, so it stopped. What it did is above.";
      }
      continue;
    }

    // Two questions, asked separately: what this call IS — classify, sharpened
    // by escalate so a destructive command is named as one — and whether the
    // owner has to look at it first, which is needsGate and the trust level.
    // Collapsing the two is what made one build cost a hundred taps.
    const op = { route, args: { ...args, name: nameFor(args) } };
    const verdict = escalate(op, classify(op));
    const gated = needsGate(op, verdict, {
      trust: input.trust ?? DEFAULT_TRUST,
      allowed: [...allowed],
    });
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
        why: verdict.why,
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
        messages.push({
          role: "tool",
          tool_call_id: id,
          name,
          content: "The owner declined this step. Do not try it again or work around it. Say what you could not do and stop.",
        });
        continue;
      }
      step.status = "running";
      deps.update({ steps: [...steps] });
    }

    const at = Date.now();
    try {
      const result = await deps.runTool(route, args);
      step.status = "ok";
      step.ms = Date.now() - at;
      step.result = result;
      failedInARow = 0;
      deps.update({ steps: [...steps] });
      messages.push(echo(next, id, name, args));
      messages.push({ role: "tool", tool_call_id: id, name, content: forModel(result) });
    } catch (e) {
      const why = e instanceof Error ? e.message : "It failed.";
      step.status = "failed";
      step.ms = Date.now() - at;
      step.error = why;
      failedInARow += 1;
      deps.update({ steps: [...steps] });
      messages.push(echo(next, id, name, args));
      // The model gets the real failure so it can choose another route; it is
      // not told to retry, because a retry loop on a dead bridge is the whole
      // budget spent on the same error fourteen times.
      messages.push({ role: "tool", tool_call_id: id, name, content: `That step failed: ${why}` });
      if (failedInARow >= FAIL_LIMIT) {
        over = `${FAIL_LIMIT} steps in a row failed, so it stopped rather than keep trying. What it did is above.`;
      }
    }
  }

  // The ceiling, which only a model that never stops talking can reach.
  return finish(
    "failed",
    steps.length ? recap(steps) : "",
    "It went round too many times without finishing. What it did is above.",
  );
}
