// ---------------------------------------------------------------------------
// Jarvis's engine: its own builder (harness-jarvis.mjs), on the owner's router.
//
// Every model request goes to router-door.mjs, so the hub's router picks the
// model, and every command meets the gate before it runs.
//
// DeepSeek's harness (dsh) was the engine from 28 to 30 Dec 2026. It only asks
// permission before a command that writes files, so `gh` and `git push` ran
// without a card: on 30 Dec a 24/7 run started `gh auth login` that way. It is
// still here behind JARVIS_DSH=1, for a chat somebody is watching.
// ---------------------------------------------------------------------------

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { startAcp } from "./harness-acp.mjs";
import { CONTRACT, JARVIS_LABEL, safeEnv, startJarvis } from "./harness-jarvis.mjs";
import { NO_KEY, openRouterKey } from "./harness-models.mjs";
import { openRouterDoor, ROUTER_MODEL } from "./router-door.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));

/** dsh as the bridge installed it: pinned in package.json, never the desktop app's copy. */
export function masterBin(roots = [process.env.JARVIS_DSH_DIR, HERE]) {
  for (const root of roots.filter(Boolean)) {
    const bin = join(root, "node_modules", "@deepseek-ai", "dsh", "lib", "bin.js");
    if (existsSync(bin)) return { root, bin };
  }
  return null;
}

/** The patch laid over dsh's own `acp` profile. JSON is YAML, so nothing needs escaping. */
export function masterPatch({ url, skills }) {
  const route = "jarvis-router";
  return [
    {
      id: "llm-pi-ai",
      config: {
        providers: {
          [route]: {
            displayName: "Jarvis router",
            apiKeyEnv: "JARVIS_ROUTER_TICKET",
            api: "openai-completions",
            baseURL: url,
            // The smallest window behind the door, so a session compacts
            // before any model on the ladder is out of room.
            models: [{ id: ROUTER_MODEL, name: "Jarvis router", contextWindow: 200_000, maxTokens: 32_000 }],
          },
        },
      },
    },
    { id: "acp", config: { provider: route, model: ROUTER_MODEL } },
    { id: "agent-default-model", config: { provider: route, model: ROUTER_MODEL } },
    { id: "system-prompt", config: { personaPrefix: "You are Jarvis, the owner's assistant and builder." } },
    // The owner's rules alone are past the 64 KB default, and a rule that was
    // cut off is a rule nobody follows.
    { id: "agent-instructions", config: { maxBytes: 300_000 } },
    { id: "skill-filesystem", config: { customSkillDirs: skills } },
    // No DeepSeek account here: searching goes through the jarvis-search skill.
    { id: "web-search-deepseek", disabled: true },
    { id: "web-deepseek-api", disabled: true },
    { id: "llm-deepseek", disabled: true },
    { id: "llm-deepseek-account", disabled: true },
    { id: "session-telemetry-otel", disabled: true },
  ];
}

/**
 * The session starts read-only on purpose: every change is a permission request,
 * and the gate answers it. Without this the model finds that out by being
 * refused, once per file (measured on the first real build, 28 Dec 2026).
 */
export const ASK_FIRST = `Changing files: this session starts read-only, so every change is a permission request. Ask on the FIRST try. Give each tool call that writes or edits a file, and each command that writes files, both sandbox_permissions: "workspace-write" and a one-sentence justification. Reading needs neither. Never ask for a wider mode than workspace-write.

Patches: in apply_patch every line under a file header starts with @@, a space (unchanged line), - (removed) or + (added). Copy unchanged and removed lines exactly as the file has them now, indentation included, after that first character. No line numbers. One edit looks like this:
*** Begin Patch
*** Update File: src/example.css
@@
 .go {
-  height: 40px;
+  height: 96px;
 }
*** End Patch

Checking: test runners that start helper programs (vitest, vite, esbuild) cannot run inside this sandbox and stop with "spawn EPERM". That is the sandbox, not the code: do not retry it or look for a way around it. When you finish a build started from the chat, the PC helper runs the typecheck, the related tests and the real page outside the sandbox and sends you any failure to fix. So do not run the whole-project typecheck or the tests yourself. Read your own diff instead, and say plainly that the checks run after you.`;

/** What it is told before the project's own files, which dsh reads by itself. */
export function masterRules({ home = homedir() } = {}) {
  const own = join(home, ".claude", "CLAUDE.md");
  return [CONTRACT, ASK_FIRST, existsSync(own) ? `# The owner's rules, everywhere\n\n${readFileSync(own, "utf8")}` : ""].filter(Boolean).join("\n\n");
}

/** Writes the thread's settings and returns how to start it. */
export function prepareMaster({ cwd, id, url, dir = join(HERE, "out", "master"), home = homedir() }) {
  const dsh = join(dir, "home");
  mkdirSync(dsh, { recursive: true });
  writeFileSync(join(dsh, "AGENTS.md"), masterRules({ home }));
  const skills = [join(home, ".claude", "skills"), join(cwd, ".claude", "skills"), join(cwd, "skills")].filter((d) => existsSync(d));
  // One patch per thread: the door's address differs, and two run at once.
  const patch = join(dir, `patch-${id}.yml`);
  writeFileSync(patch, JSON.stringify(masterPatch({ url, skills }), null, 2));
  return { dshHome: dsh, patch };
}

/**
 * Jarvis's own builder, asking the router's door for each step. It asks before
 * it runs anything the gate calls for, and the router still picks the model.
 */
function startRouted(opts, { model, key, startNet, openDoor }) {
  const { emit, fetchImpl = fetch } = opts;
  let opening = null;
  let served = "";
  const door = () =>
    (opening ??= openDoor({
      pick: model,
      key,
      onNote: (text) => emit({ kind: "note", text }),
      onServed: (m) => {
        if (m === served) return;
        served = m;
        emit({ kind: "note", text: `The router picked ${m}.` });
      },
    }));
  const live = startNet({
    ...opts,
    models: [ROUTER_MODEL],
    fetchImpl: async (_url, init) => {
      const d = await door();
      return fetchImpl(`${d.url}/chat/completions`, {
        ...init,
        headers: { Authorization: `Bearer ${d.token}`, "Content-Type": "application/json" },
      });
    },
  });
  return {
    label: live.label ?? JARVIS_LABEL,
    get sessionId() { return live.sessionId ?? ""; },
    get busy() { return Boolean(live.busy); },
    say: (text) => live.say(text),
    interrupt: async () => { await live.interrupt(); },
    async stop() {
      await live.stop();
      if (opening) (await opening).close();
    },
  };
}

// dsh runs a command without asking unless it writes files, so it is off unless
// JARVIS_DSH=1 says otherwise. A run nobody is watching never uses it.
export function startMaster(opts) {
  const { cwd, emit, model = "", key = openRouterKey(), engine = process.env.JARVIS_DSH === "1" ? masterBin() : null, startAgent = startAcp, startNet = startJarvis, openDoor = openRouterDoor, dir } = opts;
  if (!key) throw Object.assign(new Error(NO_KEY), { status: 400 });
  if (opts.unattended) {
    emit({ kind: "note", text: "Nobody is watching this run: every command is checked against your rules before it runs." });
  }
  if (opts.unattended || !engine) return startRouted(opts, { model, key, startNet, openDoor });

  let live = null;
  let door = null;
  let ready = false;
  let closed = false;
  let served = "";
  const waiting = [];

  const takeOver = (why) => {
    if (closed || ready) return;
    ready = true;
    door?.close();
    emit({ kind: "note", text: `The DeepSeek harness didn't start (${why}). Jarvis's built-in builder is carrying on.` });
    live = startNet(opts);
    for (const t of waiting.splice(0)) live.say(t);
  };

  (async () => {
    const id = Math.random().toString(36).slice(2, 10);
    door = await openDoor({
      pick: model,
      key,
      onNote: (text) => emit({ kind: "note", text }),
      onServed: (m) => {
        if (m === served) return;
        served = m;
        emit({ kind: "note", text: `The router picked ${m}.` });
      },
    });
    const { dshHome, patch } = prepareMaster({ cwd, id, url: door.url, ...(dir ? { dir } : {}) });
    let trouble = "";
    const agent = startAgent({
      ...opts,
      label: JARVIS_LABEL,
      command: process.execPath,
      args: [engine.bin, "--profile", "acp", "--patch", patch],
      runIn: engine.root,
      env: { ...safeEnv(), DSH_HOME: dshHome, DSH_AGENTS_HOME: join(dshHome, "agents"), JARVIS_ROUTER_TICKET: door.token, DSH_TELEMETRY_DISABLED: "1" },
      emit: (e) => {
        if (ready) {
          emit(e);
          return;
        }
        // Until the session is open, dying is this file's problem, not the thread's.
        if (e.kind === "error") trouble = e.message;
        else if (e.kind === "status" && e.status === "ended") takeOver(trouble || "it closed straight away");
        else emit(e);
      },
      // Nothing is said before this: words given to an engine that then dies
      // on the way up would be lost with it.
      onReady: () => {
        ready = true;
        setImmediate(() => { for (const t of waiting.splice(0)) live.say(t); });
      },
    });
    live ??= agent;
    if (closed) await agent.stop();
  })().catch((e) => takeOver(String(e?.message ?? e)));

  return {
    label: JARVIS_LABEL,
    get sessionId() { return live?.sessionId ?? ""; },
    get busy() { return waiting.length > 0 || Boolean(live?.busy); },
    say(text) {
      if (ready && live && !waiting.length) live.say(text);
      else waiting.push(String(text ?? ""));
    },
    async interrupt() { await live?.interrupt(); },
    async stop() {
      closed = true;
      if (live) await live.stop();
      else emit({ kind: "status", status: "ended" });
      door?.close();
    },
  };
}
