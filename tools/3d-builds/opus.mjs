// ---------------------------------------------------------------------------
// The one door to a model in this pipeline, and it only opens for Opus 5.6.
//
// The owner, 2026-12-27: "sure that the 3d build and the 3d to 3js is only done
// using opus 5.6 until furthur notice". So there is no fallback model, no
// subagent (it could run on something else), and every answer is checked for
// the model that wrote it. If another model ever answers, the step stops and
// says so; its work is not used. To change the model, change BUILD_MODEL here
// and in src/lib/three-d-assets/engine.ts (a test holds the two together).
//
// It runs on the owner's Claude plan, never on an API key: keys are taken out
// of the environment, so a missing sign-in stops the step instead of costing money.
// ---------------------------------------------------------------------------

import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";

export const BUILD_MODEL = "claude-opus-5-6";

const HERE = path.dirname(fileURLToPath(import.meta.url));
/** The PC helper's folder: its Claude SDK, its sign-in and its unattended rules are reused, never copied. */
const BRIDGE = process.env.JARVIS_BRIDGE_DIR || path.join(HERE, "..", "jarvis-bridge");
const fromBridge = (file) => import(pathToFileURL(path.join(BRIDGE, file)).href);

/** A step that cannot go on, and what the app should show: "failed" needs a person, "waiting" tries again by itself. */
export class Stop extends Error {
  constructor(message, { state = "failed", signin = false } = {}) {
    super(message);
    this.state = state;
    this.signin = signin;
  }
}

/** Is this answer from the locked model? Dated names ("claude-opus-5-6-20261201") and the 1M variant are the same model. */
export const isBuildModel = (m) => new RegExp(`^${BUILD_MODEL}(-\\d{8})?(\\[1m\\])?$`).test(String(m ?? ""));

/** The child's environment: the plan's sign-in, no API key, and the locked model for every helper call Claude Code makes. */
export function opusEnv(base, login) {
  const env = {};
  for (const [k, v] of Object.entries(base)) if (!/^(ANTHROPIC_|CLAUDE)/i.test(k)) env[k] = v;
  return {
    ...env,
    ...login,
    ANTHROPIC_DEFAULT_OPUS_MODEL: BUILD_MODEL,
    ANTHROPIC_DEFAULT_SONNET_MODEL: BUILD_MODEL,
    ANTHROPIC_DEFAULT_HAIKU_MODEL: BUILD_MODEL,
    CLAUDE_CODE_SUBAGENT_MODEL: BUILD_MODEL,
  };
}

/** Is Claude signed in for unattended work on this PC? Never throws. */
export async function signedIn() {
  try {
    const { loginState } = await fromBridge("auth-claude.mjs");
    const s = loginState();
    return s.state === "in" || s.signedIn === true || s.ok === true;
  } catch {
    return false; // No PC helper here means no sign-in to use.
  }
}

const SIGNIN = "Claude isn't signed in for unattended work on this PC.";

/** Turn what went wrong into a sentence and the right kind of stop. */
export function explain(text) {
  const t = String(text ?? "");
  if (/not logged in|\/login|authentication|oauth|401|invalid.*(api key|token)/i.test(t)) return new Stop(SIGNIN, { state: "waiting", signin: true });
  if (/usage limit|rate.?limit|limit reached|429|overloaded|529/i.test(t)) return new Stop("Your Claude plan is at its limit for now.", { state: "waiting" });
  return new Stop(`Opus 5.6 stopped: ${t.slice(0, 300) || "no reason given"}`);
}

/**
 * Run one job on Opus 5.6 in `cwd`. It may read, and write only inside `cwd`.
 * `query` is replaceable so the lock itself can be tested.
 */
export async function runOpus({ prompt, cwd, say = () => {}, minutes = 60, query, login }) {
  const rules = await fromBridge("agents-unattended.mjs");
  if (!query) {
    if (!(await signedIn())) throw new Stop(SIGNIN, { state: "waiting", signin: true });
    try {
      const req = createRequire(path.join(BRIDGE, "server.mjs"));
      ({ query } = await import(pathToFileURL(req.resolve("@anthropic-ai/claude-agent-sdk")).href));
    } catch {
      throw new Stop("The Claude Agent SDK isn't installed in the PC helper's folder.");
    }
  }
  if (!login) login = (await fromBridge("auth-claude.mjs")).loginEnv();

  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), minutes * 60_000);
  let result = null, model = "";
  try {
    for await (const msg of query({
      prompt,
      options: {
        cwd,
        model: BUILD_MODEL,
        permissionMode: "default",
        settingSources: [],
        disallowedTools: ["Agent", "Task", "WebSearch", "WebFetch"],
        env: opusEnv(process.env, login),
        abortController: abort,
        canUseTool: async (name, args) => {
          const d = rules.decide(name, args, { roots: [cwd] });
          return d.allow ? { behavior: "allow", updatedInput: args } : { behavior: "deny", message: `Blocked: ${d.why}. Nobody is here to approve it. Do it another way inside ${cwd}.` };
        },
      },
    })) {
      if (msg.type === "assistant") {
        const m = msg.message?.model;
        // "<synthetic>" is Claude Code's own error text, not a model; the result below explains it.
        if (m && m !== "<synthetic>") {
          if (!isBuildModel(m)) throw new Stop(`${m} answered instead of Opus 5.6, so its work wasn't used.`);
          model = m;
        }
        const words = (msg.message?.content ?? []).filter((b) => b.type === "text").map((b) => b.text).join(" ").replace(/\s+/g, " ").trim();
        if (words && m !== "<synthetic>") say(words.slice(0, 200));
      }
      if (msg.type === "system" && /^model_refusal/.test(msg.subtype ?? "")) throw new Stop("Claude's safety filter stopped this machine. Try a different one.");
      if (msg.type === "result") result = msg;
    }
  } catch (e) {
    if (e instanceof Stop) throw e;
    if (abort.signal.aborted) throw new Stop(`Opus 5.6 was still working after ${minutes} minutes, so this step was stopped. Trying again carries on from its files.`);
    throw explain(e?.message);
  } finally {
    clearTimeout(timer);
    abort.abort(); // Whatever ended the loop, nothing keeps running behind it.
  }
  if (result?.stop_reason === "refusal") throw new Stop("Claude's safety filter stopped this machine. Try a different one.");
  if (!result || result.is_error || result.subtype !== "success") throw explain(result?.result || (result?.errors ?? []).join(" ") || result?.subtype);
  if (!model) throw new Stop("No model signed this work, so it wasn't used.");
  const other = Object.keys(result.modelUsage ?? {}).find((m) => !isBuildModel(m));
  if (other) throw new Stop(`${other} did part of this step instead of Opus 5.6, so its work wasn't used.`);
  return { text: String(result.result ?? ""), model: BUILD_MODEL };
}
