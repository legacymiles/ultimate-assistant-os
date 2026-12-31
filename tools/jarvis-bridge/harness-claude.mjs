// ---------------------------------------------------------------------------
// Claude Code as a harness, driven from the page.
//
// This uses the Agent SDK rather than shelling out to `claude -p`, for one
// reason that decides the whole feature: `canUseTool`. Spawning the CLI and
// parsing its JSON lines gives you a transcript you can show, but the
// permission prompt stays inside the CLI, so the only ways to run it
// unattended are to pre-approve everything or to pipe "y". With the SDK the
// permission request is a function call in this process, which means it can be
// parked, carried to a page on a phone, drawn as a diff, and answered there.
// The gate the owner taps IS the harness's permission prompt, not a copy of it.
//
// The input is an async generator rather than a string because a thread is a
// conversation: the generator stays open and yields the next turn whenever the
// owner sends one, so the model keeps its context instead of being restarted
// with a transcript pasted in front of it.
// ---------------------------------------------------------------------------

// Loaded lazily: a static import made the WHOLE agent crash on start when the
// packages were missing (e.g. after the folder moved), so nothing listened at
// all. Now the agent starts, installs what is missing itself (selfheal.mjs),
// and only this harness waits for the SDK.
let query = null;
try {
  ({ query } = await import("@anthropic-ai/claude-agent-sdk"));
} catch {
  /* not installed yet — listHarnesses() reports it, selfheal.mjs installs it */
}
import { autoAllow, describeTool, denialMessage } from "./harness-gate.mjs";
import { makePlanTracker } from "./harness-plan.mjs";
import { decide as unattendedDecide, denial as unattendedDenial } from "./agents-unattended.mjs";

export const CLAUDE_LABEL = "Claude Code";

/** Claude Code's own tools that change nothing outside the thread. Their sub-calls are checked one by one. */
const HARMLESS = new Set(["Skill", "Task", "Agent", "ToolSearch", "TodoWrite", "TaskOutput", "BashOutput", "TaskStop", "KillShell"]);

/**
 * A push to main, a delete or a sign-in change asks the gate even when a
 * settings file would have let it through.
 */
export function graveHook({ cwd }) {
  return async (input) => {
    const d = describeTool(String(input?.tool_name ?? ""), input?.tool_input ?? {}, cwd);
    if (d.risk !== "grave") return {};
    return { hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "ask", permissionDecisionReason: d.why } };
  };
}

/**
 * The owner's unattended rules as a PreToolUse hook, which runs for every call
 * whatever the settings files allow. It only ever refuses: letting one through
 * is left to the normal permission path.
 */
export function unattendedHook({ roots, cwd, emit }) {
  return async (input) => {
    const name = String(input?.tool_name ?? "");
    if (HARMLESS.has(name)) return {};
    const verdict = unattendedDecide(name, input?.tool_input ?? {}, { roots });
    if (verdict.allow) return {};
    emit({ kind: "note", text: `Blocked ${describeTool(name, input?.tool_input ?? {}, cwd).title}: ${verdict.why}.` });
    return {
      hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: unattendedDenial(verdict.why) },
    };
  };
}

/**
 * Start a Claude thread.
 *
 * `emit` appends an event to the session's ring; `gate` parks until the owner
 * answers and resolves true or false. Neither is allowed to throw: a gate that
 * rejects would surface to the model as a tool failure rather than a refusal.
 */
export function startClaude({
  cwd,
  emit,
  gate,
  strict = false,
  laneWrites = false,
  trust = "ask",
  model = "",
  signal,
  alwaysAllowed = () => false,
  // A brand-new project's own folder, where `npm install` is part of the job.
  project = false,
  // Extra environment for the Claude Code child — the OpenRouter redirect
  // when the pick is the API (harness-models.mjs). Empty means your own plan.
  env = {},
  // MCP servers handed over explicitly. A 24/7 agent needs jarvis-memory to
  // note progress and hand off; the SDK loads none on its own.
  mcpServers = null,
  // Nobody is watching (a 24/7 agent). Allow or block, never ask — see
  // agents-unattended.mjs. `roots` are where it may write.
  unattended = null,
}) {
  /** Turns waiting to be handed to the model. */
  const queue = [];
  let wake = null;
  let closed = false;
  let sessionId = "";
  let busy = false;
  /** Claude's TodoWrite / TaskCreate list, re-emitted as `plan` events. */
  const trackPlan = makePlanTracker();
  /**
   * Did this turn send any assistant text as a stream?
   *
   * Usually yes. But a short final answer can arrive only as the SDK's
   * `result.result`, with no content deltas — and then the thread showed the
   * tool calls and nothing the model actually said. That silently broke the
   * `Repo:`/`Live:` lines App Builder reads back to publish the app.
   */
  let streamed = false;

  const nudge = () => {
    const w = wake;
    wake = null;
    if (w) w();
  };

  async function* input() {
    while (!closed) {
      if (queue.length === 0) {
        await new Promise((r) => { wake = r; });
        continue;
      }
      const text = queue.shift();
      if (text == null) continue;
      emit({ kind: "user", text });
      busy = true;
      streamed = false;
      emit({ kind: "status", status: "thinking" });
      yield {
        type: "user",
        message: { role: "user", content: text },
        parent_tool_use_id: null,
        session_id: sessionId,
      };
    }
  }

  if (!query) throw Object.assign(new Error("The Claude Agent SDK is still being installed on this PC. Try again in a minute."), { status: 503 });
  const run = query({
    prompt: input(),
    options: {
      cwd,
      // The worktree only. A harness that can reach the main checkout can edit
      // the files the owner is looking at, which is the one thing the worktree
      // exists to prevent.
      permissionMode: "default",
      includePartialMessages: true,
      ...(model ? { model } : {}),
      // Spread over process.env, because `env` REPLACES the child's
      // environment rather than adding to it: without PATH it cannot find node.
      ...(Object.keys(env).length ? { env: { ...process.env, ...env } } : {}),
      ...(mcpServers ? { mcpServers } : {}),
      ...(signal ? { abortController: signalToController(signal) } : {}),
      // canUseTool is only asked about calls Claude would have prompted for. An
      // "allow" line in the owner's own settings (`git push` was one) runs
      // without it, so an unattended run is also checked here, before every call.
      // Watched threads: anything grave comes to canUseTool whatever the
      // settings say, unless this thread was told to work without asking.
      ...(unattended
        ? { hooks: { PreToolUse: [{ hooks: [unattendedHook({ roots: unattended.roots ?? [cwd], cwd, emit })] }] } }
        : trust === "full"
          ? {}
          : { hooks: { PreToolUse: [{ hooks: [graveHook({ cwd })] }] } }),
      canUseTool: async (name, args) => {
        const d = describeTool(name, args, cwd);
        if (unattended) {
          const verdict = unattendedDecide(name, args, { roots: unattended.roots ?? [cwd] });
          if (verdict.allow) {
            emit({ kind: "allowed", name, title: d.title });
            return { behavior: "allow", updatedInput: args };
          }
          emit({ kind: "note", text: `Blocked ${d.title}: ${verdict.why}.` });
          return { behavior: "deny", message: unattendedDenial(verdict.why) };
        }
        // What passes without asking is one policy, stated in harness-gate.mjs
        // so this adapter and the dsh one cannot drift apart on it.
        //
        // The owner's own "Always" for this tool, in this thread, is checked
        // beside it: a build that drives a browser asks before every MCP call
        // (their reach is not readable here), and answering the same question
        // forty times is attrition, not consent. A grave tool is never
        // remembered, so it still lands here every time.
        if (autoAllow(d, { strict, laneWrites, trust, project }) || (d.risk !== "grave" && alwaysAllowed(name))) {
          emit({ kind: "allowed", name, title: d.title });
          return { behavior: "allow", updatedInput: args };
        }
        const decided = await gate({
          name,
          title: d.title,
          why: d.why,
          risk: d.risk,
          patch: d.patch,
          command: d.command,
          path: d.path,
          input: args,
        }).catch(() => ({ allow: false, how: "error" }));
        return decided.allow
          ? { behavior: "allow", updatedInput: args }
          : { behavior: "deny", message: denialMessage(d.title, decided.how) };
      },
    },
  });

  // --- the message loop --------------------------------------------------
  //
  // Partial text is emitted as it arrives so the thread reads live, and the
  // finished assistant message is NOT emitted again as text — only its tool
  // calls are. Emitting both is how a streamed answer ends up on the page
  // twice, once a character at a time and once all at once.
  const pump = (async () => {
    try {
      for await (const msg of run) {
        if (msg.type === "system" && msg.subtype === "init") {
          sessionId = msg.session_id || sessionId;
          emit({
            kind: "status",
            status: "ready",
            detail: `${msg.model ?? "claude"} · ${(msg.tools ?? []).length} tools`,
            model: msg.model ?? "",
            sessionId,
          });
          continue;
        }

        if (msg.type === "stream_event") {
          const ev = msg.event;
          if (ev?.type === "content_block_delta") {
            if (ev.delta?.type === "text_delta" && ev.delta.text) {
              streamed = true;
              emit({ kind: "text", text: ev.delta.text });
            } else if (ev.delta?.type === "thinking_delta" && ev.delta.thinking) {
              emit({ kind: "thinking", text: ev.delta.thinking });
            }
          }
          continue;
        }

        if (msg.type === "assistant") {
          for (const block of msg.message?.content ?? []) {
            if (block.type === "tool_use") {
              const d = describeTool(block.name, block.input ?? {}, cwd);
              emit({
                kind: "tool",
                callId: block.id,
                name: block.name,
                title: d.title,
                kindOf: d.kind,
                path: d.path,
                command: d.command,
              });
              // Claude's own task list, drawn as the checklist the page shows.
              const plan = trackPlan(block.name, block.input ?? {});
              if (plan) emit({ kind: "plan", entries: plan });
            }
          }
          continue;
        }

        if (msg.type === "user") {
          for (const block of msg.message?.content ?? []) {
            if (block.type === "tool_result") {
              emit({
                kind: "tool_end",
                callId: block.tool_use_id,
                ok: !block.is_error,
                output: textOf(block.content),
              });
            }
          }
          continue;
        }

        if (msg.type === "result") {
          busy = false;
          // `is_error` as well as the subtype. The SDK reports an authentication
          // failure as subtype "success" with is_error true and the reason in
          // `result` — so reading the subtype alone turns "401 Invalid bearer
          // token" into a turn that looks like it simply had nothing to say.
          // That cost hours once; it does not get to happen twice.
          const failed = msg.is_error === true || msg.subtype !== "success";
          const why = String(msg.result ?? "").trim() || String(msg.subtype ?? "failed");
          if (failed) emit({ kind: "error", message: why });
          // A turn that streamed its text already showed it. A turn that did
          // not must still say what it said, or its last line (the Live:
          // address) never reaches the page that publishes the app.
          if (!failed && !streamed && why) emit({ kind: "text", text: why });
          emit({
            kind: "turn_end",
            ms: msg.duration_ms ?? 0,
            usd: msg.total_cost_usd ?? 0,
            error: failed ? why : "",
          });
          emit({ kind: "status", status: "idle" });
        }
      }
    } catch (e) {
      busy = false;
      if (!closed) {
        emit({ kind: "error", message: readableClaudeError(e) });
        emit({ kind: "status", status: "ended" });
      }
    }
  })();

  return {
    label: CLAUDE_LABEL,
    get sessionId() { return sessionId; },
    get busy() { return busy; },
    say(text) {
      queue.push(String(text ?? ""));
      nudge();
    },
    async interrupt() {
      await run.interrupt?.().catch(() => {});
      busy = false;
      emit({ kind: "status", status: "idle", detail: "Interrupted." });
    },
    async stop() {
      closed = true;
      nudge();
      await run.interrupt?.().catch(() => {});
      await run.return?.().catch(() => {});
      await pump.catch(() => {});
      emit({ kind: "status", status: "ended" });
    },
  };
}

function signalToController(signal) {
  const ac = new AbortController();
  if (signal.aborted) ac.abort();
  else signal.addEventListener("abort", () => ac.abort(), { once: true });
  return ac;
}

function textOf(content) {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content
    .map((b) => (b?.type === "text" ? b.text : b?.type === "image" ? "[image]" : ""))
    .filter(Boolean)
    .join("\n");
}

/**
 * The failure the owner can act on, instead of the one the SDK threw.
 *
 * Every one of these is a thing that actually happens on a first run, and each
 * has a different fix — "process exited with code 1" has none.
 */
function readableClaudeError(e) {
  const raw = String(e?.message ?? e);
  if (/ENOENT|not found|spawn/i.test(raw) && /claude/i.test(raw)) {
    return "Claude Code is not installed on this PC. Install it, then restart the bridge.";
  }
  if (/credit|balance|quota|usage limit/i.test(raw)) {
    return `Claude stopped on an account limit: ${raw}`;
  }
  // Before the generic one below: an EXPIRED sign-in has a different fix, and
  // the generic sentence sends the owner to do something that does not work.
  // See brain.mjs for the whole story — the desktop app refreshes auth through
  // its own host process and never writes ~/.claude/.credentials.json, and a
  // terminal the Claude app opened inherits ANTHROPIC_* variables this bridge
  // strips on purpose, so it has to be a NEW terminal.
  if (/could not be refreshed|session expired|token (has )?expired|refresh token/i.test(raw)) {
    return "Your Claude sign-in on this PC has expired and couldn't renew itself. Open a NEW terminal (not one the Claude app opened), run `claude`, and sign in with /login.";
  }
  if (/api key|unauthor|authenticat|oauth/i.test(raw)) {
    return "Claude Code is not signed in on this PC. Run `claude` once in a terminal and sign in.";
  }
  return raw;
}
