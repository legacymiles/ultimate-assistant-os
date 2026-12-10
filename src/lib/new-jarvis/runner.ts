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
import { DEFAULT_TRUST, READONLY_REFUSAL, escalate, gateKind, needsGate, refuses, type Trust } from "./trust";
import type { Block, Gate, Mode, Step } from "./types";

/**
 * Rounds before the loop gives up.
 *
 * This used to be 14, and 14 is not a budget — it is roughly one errand. Open a
 * page, read it, click twice, read again, type, submit, check the result, fix
 * the thing, re-run it: a real job passes fourteen without trying and then dies
 * one step from done, which the owner reads as the assistant giving up. The cap
 * now exists only so a bug cannot loop forever, and the stall check below is
 * what actually catches a stuck run.
 */
export const MAX_ROUNDS = 80;

/**
 * Rounds allowed when the owner has handed over full access. Effectively "no
 * cap" while still being finite, so a runaway cannot spend the month's credit.
 */
export const MAX_ROUNDS_FULL = 400;

/**
 * Consecutive steps that fail the SAME way before the run stops itself.
 *
 * This is the guard the round cap was pretending to be. A model retrying a dead
 * bridge or a missing tool produces the identical error every time, and burning
 * four hundred rounds on it is worse than stopping and saying so. Any success
 * resets the count, so a long job with one flaky step is unaffected.
 */
export const STALL_LIMIT = 8;

export interface WireMessage {
  role: "user" | "assistant" | "tool";
  content: string;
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
 * Run one block to completion.
 *
 * Never throws. A run that fails is a block that says why it failed, because a
 * thrown error here would take the whole stack down with it and lose every
 * other block on screen.
 */
export async function runBlock(input: RunInput, deps: RunnerDeps): Promise<RunOutcome> {
  const messages: WireMessage[] = [...(input.history ?? []), { role: "user", content: input.command }];
  const steps: Step[] = [];
  // Held locally as well as in the page, because an "always" given at step
  // four has to cover step five of the SAME run — which is the run where the
  // owner is sitting there being asked the same question over and over.
  const trust = input.trust ?? DEFAULT_TRUST;
  const budget = trust === "auto" ? MAX_ROUNDS_FULL : MAX_ROUNDS;
  const allowed = new Set(input.allowed ?? []);
  const startedAt = Date.now();
  // The stall check. A run that fails the same way over and over is stuck, and
  // the round cap is the wrong tool for that: it is too late for a stuck run and
  // too early for a real one.
  let lastFailure = "";
  let repeats = 0;

  const finish = (status: Block["status"], answer: string, error?: string): RunOutcome => {
    deps.update({ status, answer, error, steps: [...steps], ms: Date.now() - startedAt, gate: null });
    return { status, answer, error, steps };
  };

  for (let round = 0; round < budget; round += 1) {
    if (deps.signal?.aborted) return finish("stopped", "", "Stopped.");

    let next: StepResponse;
    try {
      next = await deps.think(messages);
    } catch (e) {
      return finish("failed", "", e instanceof Error ? e.message : "The agent could not be reached.");
    }
    if (next.error) return finish("failed", "", next.error);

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

    // Two questions, asked separately: what this call IS — classify, sharpened
    // by escalate so a destructive command is named as one — and whether the
    // owner has to look at it first, which is needsGate and the trust level.
    // Collapsing the two is what made one build cost a hundred taps.
    const op = { route, args: { ...args, name: nameFor(args) } };
    const verdict = escalate(op, classify(op));
    // Read-only is not a gate. Asking "shall I write this?" when the owner has
    // said "look, don't touch" offers them a way to overrule themselves with one
    // click, which turns the floor into a suggestion.
    const denied = refuses(op, trust);
    const gated = !denied && needsGate(op, verdict, {
      trust,
      allowed: [...allowed],
    });
    const step: Step = {
      id: stepId(),
      n: steps.length + 1,
      tool: name,
      route,
      args,
      summary: verdict.summary,
      status: denied ? "refused" : gated ? "waiting" : "running",
    };
    steps.push(step);
    deps.update({ steps: [...steps] });

    if (denied) {
      step.error = "Read-only — nothing was run.";
      deps.update({ steps: [...steps] });
      messages.push(echo(next, id, name, args));
      messages.push({ role: "tool", tool_call_id: id, name, content: READONLY_REFUSAL });
      continue;
    }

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
      // One success means the run is moving again; a flaky step in a long job
      // must not count towards a stall.
      lastFailure = "";
      repeats = 0;
      deps.update({ steps: [...steps] });
      messages.push(echo(next, id, name, args));
      messages.push({ role: "tool", tool_call_id: id, name, content: forModel(result) });
    } catch (e) {
      const why = e instanceof Error ? e.message : "It failed.";
      step.status = "failed";
      step.ms = Date.now() - at;
      step.error = why;
      deps.update({ steps: [...steps] });
      messages.push(echo(next, id, name, args));
      // The model gets the real failure so it can choose another route; it is
      // not told to retry, because a retry loop on a dead bridge is the whole
      // allowance spent on the same error.
      messages.push({ role: "tool", tool_call_id: id, name, content: `That step failed: ${why}` });

      if (why === lastFailure) repeats += 1;
      else {
        lastFailure = why;
        repeats = 1;
      }
      if (repeats >= STALL_LIMIT) {
        return finish(
          "failed",
          "",
          `Stopped: the last ${repeats} steps all failed the same way — ${why} `
            + "That is a wall, not a slow job, so it stopped rather than spend the rest of the allowance on it. "
            + "The steps above still ran.",
        );
      }
    }
  }

  return finish(
    "failed",
    "",
    `Stopped after ${budget} steps without an answer — that is the safety cap, not a refusal. `
      + "Every step above already ran, so asking again continues from there rather than starting over.",
  );
}
