#!/usr/bin/env node
// ---------------------------------------------------------------------------
// agents-worker — the engine behind Jarvis's 24/7 Agents. Runs on the VPS
// (or any always-on PC) and uses that machine's Claude Code subscription, so
// nothing is paid twice.
//
//   npm run agents:setup         one time: finds your token, checks Claude Code,
//                                and sets the worker to start by itself and
//                                restart itself (Windows: Task Scheduler;
//                                Linux/macOS: crontab). Starts it right away.
//   npm run agents:run           run the loop in this window (Ctrl+C to stop)
//   npm run agents:status        what this machine has set up
//   node scripts/agents-worker.mjs once     do at most one step, then exit
//   node scripts/agents-worker.mjs uninstall
//     --token <T>   --hub <https://…>   --model <id>
//
// The loop: ask Jarvis for the next agent that is due → run ONE step of
// `claude -p` in that agent's workspace, streaming what it does to the live
// view every few seconds → send Claude's final words back. Jarvis decides
// everything else (what the step is told, what the answer means, approval
// cards, raising the bar) — see src/lib/new-jarvis/agents.ts.
//
// Safety:
//  - One worker per machine (a lock file), so the every-5-minutes restart
//    never doubles up.
//  - A step that runs past its time is killed and reported as Interrupted —
//    never silently retried, because half of it may already have happened.
//  - Pausing or stopping an agent in Jarvis ends its step at the next heartbeat.
//  - Your token is stored only in ~/.claude/jarvis-agents.json on this machine.
// ---------------------------------------------------------------------------

import { spawn, spawnSync } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { homedir, hostname } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const VERSION = "1";
const SELF = fileURLToPath(import.meta.url);
const REPO = path.resolve(path.dirname(SELF), "..");
const CLAUDE_HOME = process.env.CLAUDE_SKILLS_HOME || path.join(homedir(), ".claude");
const CONFIG_FILE = path.join(CLAUDE_HOME, "jarvis-agents.json");
const HOME = path.join(homedir(), ".jarvis-agents");
const LOCK = path.join(HOME, "worker.lock");
const LOG = path.join(HOME, "worker.log");
const TASK = "Jarvis 24-7 Agents";
const DEFAULT_HUB = "https://ultimate-assistant-os.vercel.app";
const IS_WIN = process.platform === "win32";
const OS_LABEL = { win32: "Windows", darwin: "macOS", linux: "Linux" }[process.platform] || process.platform;

const argv = process.argv.slice(2);
const flag = (name) => {
  const eq = argv.find((a) => a.startsWith(`${name}=`));
  if (eq) return eq.slice(name.length + 1);
  const i = argv.indexOf(name);
  return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith("-") ? argv[i + 1] : "";
};
const VALUE_FLAGS = new Set(["--token", "--hub", "--model"]);
const mode = argv.find((a, i) => !a.startsWith("-") && !VALUE_FLAGS.has(argv[i - 1])) || "run";

function readJson(file) {
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch {
    return {};
  }
}

// --- logging ---------------------------------------------------------------

function log(...m) {
  const line = `${new Date().toISOString()} ${m.join(" ")}`;
  console.log(line);
  try {
    mkdirSync(HOME, { recursive: true });
    if (existsSync(LOG) && statSync(LOG).size > 2_000_000) renameSync(LOG, `${LOG}.1`);
    appendFileSync(LOG, `${line}\n`);
  } catch {
    /* logging must never stop the worker */
  }
}

// --- the token: the same one the memory connector already uses ----------------

/** Same discovery as scripts/skill-sync.mjs: the jarvis-memory connector's Bearer token. */
function findConnector() {
  const files = [
    path.join(homedir(), ".claude.json"),
    process.env.CLAUDE_CONFIG_DIR ? path.join(process.env.CLAUDE_CONFIG_DIR, ".claude.json") : "",
    path.join(REPO, ".mcp.json"),
    path.join(CLAUDE_HOME, "jarvis-skill-sync.json"),
  ].filter(Boolean);
  for (const file of files) {
    const json = readJson(file);
    if (typeof json.token === "string" && json.token) return { token: json.token, hub: json.hub || "", file };
    const stack = [json];
    while (stack.length) {
      const node = stack.pop();
      if (!node || typeof node !== "object") continue;
      if (typeof node.url === "string" && node.url.includes("/api/jarvis/memory/mcp")) {
        let token = "";
        const auth = node.headers?.Authorization ?? node.headers?.authorization;
        if (typeof auth === "string") token = auth.replace(/^Bearer\s+/i, "").trim();
        if (!token) {
          try {
            token = new URL(node.url).searchParams.get("k") ?? "";
          } catch {
            /* not a URL */
          }
        }
        if (token) {
          let hub = "";
          try {
            hub = new URL(node.url).origin;
          } catch {
            /* keep default */
          }
          return { token, hub, file };
        }
      }
      for (const v of Object.values(node)) if (v && typeof v === "object") stack.push(v);
    }
  }
  return null;
}

const CONFIG = readJson(CONFIG_FILE);
const EXPLICIT = flag("--token") || process.env.JARVIS_MCP_TOKEN || CONFIG.token || "";
const FOUND = EXPLICIT ? null : findConnector();
const TOKEN = EXPLICIT || FOUND?.token || "";
const HUB = (flag("--hub") || process.env.JARVIS_HUB_URL || CONFIG.hub || FOUND?.hub || DEFAULT_HUB).replace(/\/+$/, "");
const MODEL = flag("--model") || CONFIG.model || "";
const WORKER = `${hostname()}`.slice(0, 60);

async function api(body) {
  const res = await fetch(`${HUB}/api/new-jarvis/agents/worker`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${TOKEN}` },
    body: JSON.stringify({ worker: WORKER, ...body }),
    signal: AbortSignal.timeout(30_000),
  });
  if (res.status === 204) return null;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Jarvis answered ${res.status}`);
  return data;
}

// --- Claude Code ------------------------------------------------------------------

function claudeVersion() {
  const r = spawnSync("claude", ["--version"], { shell: IS_WIN, windowsHide: true, encoding: "utf8", timeout: 20_000 });
  return r.status === 0 ? String(r.stdout).trim() : "";
}

function killTree(child) {
  if (!child?.pid) return;
  if (IS_WIN) spawnSync("taskkill", ["/PID", String(child.pid), "/T", "/F"], { windowsHide: true });
  else child.kill("SIGTERM");
}

function describeTool(block) {
  const name = String(block?.name ?? "tool").replace(/^mcp__[^_]+(?:_[^_]+)*?__/, "");
  const input = block?.input ?? {};
  if (name === "Bash" || name === "PowerShell") return `→ ${name}: ${String(input.command ?? "").replace(/\s+/g, " ").slice(0, 110)}`;
  if (["Write", "Edit", "Read"].includes(name) && input.file_path) return `→ ${name} ${String(input.file_path).split(/[\\/]/).slice(-2).join("/")}`;
  if (name === "WebSearch" && input.query) return `→ Search: ${String(input.query).slice(0, 90)}`;
  if (name === "WebFetch" && input.url) return `→ Read ${String(input.url).slice(0, 90)}`;
  if (name === "Skill" && input.skill) return `→ Skill: ${input.skill}`;
  return `→ ${name}`;
}

function linesFrom(ev) {
  const out = [];
  if (ev?.type === "assistant" && Array.isArray(ev.message?.content)) {
    for (const b of ev.message.content) {
      if (b.type === "text" && b.text?.trim()) {
        // The report block is for Jarvis, not the live view.
        const t = b.text.replace(/<report>[\s\S]*?<\/report>/gi, "").trim();
        for (const p of t.split(/\n{2,}/)) if (p.trim()) out.push(p.replace(/\s+/g, " ").slice(0, 500));
      } else if (b.type === "tool_use") out.push(describeTool(b));
    }
  }
  return out;
}

/** Folder an agent works in: the hub repo unless setup mapped its workspace somewhere else. */
function workdir(workspace) {
  const map = CONFIG.workspaces && typeof CONFIG.workspaces === "object" ? CONFIG.workspaces : {};
  const dir = map[workspace] || map["*"] || REPO;
  return existsSync(dir) ? dir : REPO;
}

async function runStep(job) {
  const notes = path.join(HOME, job.id);
  mkdirSync(notes, { recursive: true });
  if (!existsSync(path.join(notes, "NOTES.md"))) writeFileSync(path.join(notes, "NOTES.md"), `# ${job.name}\n\nNotes carried between steps.\n`);
  const cwd = workdir(job.workspace);
  const prompt = `${job.prompt}\n\n<notes_folder>${notes}</notes_folder>\n<working_directory>${cwd}</working_directory>`;

  const args = ["-p", "--output-format", "stream-json", "--verbose", "--permission-mode", "bypassPermissions", "--add-dir", notes];
  if (MODEL && /^[\w.:-]+$/.test(MODEL)) args.push("--model", MODEL);

  log(`step ${job.step} of "${job.name}" in ${cwd}`);
  // On Windows `claude` is a .cmd shim run through the shell, so an argument
  // with a space in it (a home folder like "C:\Users\Jane Doe") needs quoting.
  const shellArgs = IS_WIN ? args.map((a) => (/\s/.test(a) ? `"${a}"` : a)) : args;
  const child = spawn("claude", shellArgs, { cwd, shell: IS_WIN, windowsHide: true, env: process.env, stdio: ["pipe", "pipe", "pipe"] });
  child.stdin.on("error", () => {});
  child.stdin.end(prompt);

  let pending = [];
  let finalText = "";
  let buffer = "";
  let ended = false;
  let stopReason = "";
  const tail = [];

  child.stdout.on("data", (chunk) => {
    buffer += String(chunk);
    let nl;
    while ((nl = buffer.indexOf("\n")) >= 0) {
      const raw = buffer.slice(0, nl).trim();
      buffer = buffer.slice(nl + 1);
      if (!raw) continue;
      let ev;
      try {
        ev = JSON.parse(raw);
      } catch {
        pending.push(raw.slice(0, 300));
        continue;
      }
      if (ev.type === "result") finalText = typeof ev.result === "string" ? ev.result : "";
      if (ev.type === "assistant") {
        for (const b of ev.message?.content ?? []) if (b.type === "text" && b.text) tail.push(b.text);
        while (tail.length > 6) tail.shift();
      }
      pending.push(...linesFrom(ev));
    }
  });
  child.stderr.on("data", (c) => {
    for (const l of String(c).split(/\r?\n/)) if (l.trim()) pending.push(`stderr: ${l.trim().slice(0, 300)}`);
  });

  const exited = new Promise((resolve) => {
    child.on("error", (e) => resolve({ code: -1, error: e.message }));
    child.on("close", (code) => resolve({ code }));
  });

  // Heartbeat: keep the lease, feed the live view, and hear "stop".
  const beat = setInterval(async () => {
    if (ended) return;
    const lines = pending;
    pending = [];
    try {
      const r = await api({ action: "beat", id: job.id, lines });
      if (r?.stop && !stopReason) {
        stopReason = "Ended mid-step because you paused or stopped it in Jarvis.";
        killTree(child);
      }
    } catch (e) {
      pending = [...lines, ...pending].slice(-60);
      log(`heartbeat failed: ${e.message}`);
    }
  }, 4_000);

  const limit = setTimeout(() => {
    if (!stopReason) {
      stopReason = `The step ran past its ${job.stepMinutes} minutes and was stopped.`;
      killTree(child);
    }
  }, Math.max(3, Number(job.stepMinutes) || 25) * 60_000);

  const result = await exited;
  ended = true;
  clearInterval(beat);
  clearTimeout(limit);
  if (pending.length) await api({ action: "beat", id: job.id, lines: pending }).catch(() => {});

  if (stopReason) return api({ action: "fail", id: job.id, error: stopReason });
  if (result.error) return api({ action: "fail", id: job.id, error: `Could not start Claude Code: ${result.error}. Is it installed and signed in on ${WORKER}?` });
  const raw = finalText || tail.join("\n\n");
  if (result.code !== 0 && !/<report>/i.test(raw)) {
    return api({ action: "fail", id: job.id, error: `Claude Code stopped with code ${result.code}. ${raw.replace(/\s+/g, " ").slice(-300)}` });
  }
  const r = await api({ action: "report", id: job.id, raw });
  log(`step ${job.step} reported${r?.parsed ? "" : " (no report block)"}`);
  return r;
}

// --- the loop -------------------------------------------------------------------------

function alive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function takeLock() {
  mkdirSync(HOME, { recursive: true });
  const held = readJson(LOCK);
  if (held.pid && held.pid !== process.pid && alive(held.pid)) return false;
  writeFileSync(LOCK, JSON.stringify({ pid: process.pid, at: new Date().toISOString() }));
  const release = () => {
    try {
      if (readJson(LOCK).pid === process.pid) unlinkSync(LOCK);
    } catch {
      /* gone already */
    }
  };
  process.on("exit", release);
  for (const sig of ["SIGINT", "SIGTERM"]) process.on(sig, () => process.exit(0));
  return true;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function loop(onlyOnce) {
  if (!TOKEN) {
    log("No token on this machine. Run: npm run agents:setup   (or add --token <JARVIS_MCP_TOKEN>)");
    process.exit(1);
  }
  if (!onlyOnce && !takeLock()) {
    console.log("A worker is already running on this machine.");
    return;
  }
  const version = claudeVersion();
  if (!version) log("Claude Code didn't answer `claude --version` — install it and sign in, or steps will fail.");
  log(`24/7 Agents worker ${VERSION} on ${WORKER} → ${HUB}${version ? ` (Claude Code ${version})` : ""}`);

  let idle = 0;
  for (;;) {
    try {
      const r = await api({ action: "claim", os: OS_LABEL, version: VERSION, claude: Boolean(version) });
      if (r?.job) {
        idle = 0;
        await runStep(r.job).catch((e) => log(`step error: ${e.message}`));
        if (onlyOnce) return;
        continue;
      }
      if (onlyOnce) {
        log("Nothing due right now.");
        return;
      }
      // Nothing due: check again soon, a little slower the longer it stays quiet.
      idle = Math.min(idle + 1, 6);
      await sleep(10_000 + idle * 5_000);
    } catch (e) {
      log(`can't reach Jarvis: ${e.message}`);
      if (onlyOnce) process.exit(1);
      await sleep(30_000);
    }
  }
}

// --- setup: start by itself, restart by itself ----------------------------------------------

function installWindows() {
  mkdirSync(HOME, { recursive: true });
  const vbs = path.join(HOME, "start-hidden.vbs");
  // wscript runs node with no console window; the lock makes repeats harmless.
  writeFileSync(
    vbs,
    `Set sh = CreateObject("WScript.Shell")\r\nsh.CurrentDirectory = "${REPO}"\r\nsh.Run """${process.execPath}"" ""${SELF}"" run", 0, False\r\n`,
  );
  const r = spawnSync(
    "schtasks",
    ["/Create", "/F", "/TN", TASK, "/SC", "MINUTE", "/MO", "5", "/TR", `wscript.exe "${vbs}"`],
    { windowsHide: true, encoding: "utf8" },
  );
  if (r.status !== 0) throw new Error(`Task Scheduler said: ${(r.stderr || r.stdout || "").trim()}`);
  spawnSync("wscript.exe", [vbs], { windowsHide: true });
}

function installCron() {
  const line = `*/5 * * * * cd "${REPO}" && "${process.execPath}" "${SELF}" run >/dev/null 2>&1 # ${TASK}`;
  const cur = spawnSync("crontab", ["-l"], { encoding: "utf8" });
  const kept = (cur.status === 0 ? cur.stdout : "").split("\n").filter((l) => l.trim() && !l.includes(TASK));
  const r = spawnSync("crontab", ["-"], { input: `${[...kept, line].join("\n")}\n`, encoding: "utf8" });
  if (r.status !== 0) throw new Error(`crontab said: ${(r.stderr || "").trim()}`);
  const child = spawn(process.execPath, [SELF, "run"], { cwd: REPO, detached: true, stdio: "ignore" });
  child.unref();
}

async function setup() {
  if (!TOKEN) {
    console.log("No token found on this machine (no jarvis-memory connector in Claude Code's config).");
    console.log("Run: npm run agents:setup -- --token <JARVIS_MCP_TOKEN>   (the token from Jarvis › Memory › Same memory everywhere)");
    process.exit(1);
  }
  if (FOUND) console.log(`Using the token from ${FOUND.file} — nothing to paste.`);
  const version = claudeVersion();
  console.log(version ? `Claude Code ${version} found.` : "Claude Code didn't answer — install it and run `claude` once to sign in. Setup continues.");

  try {
    await api({ action: "claim-check" }).catch((e) => {
      if (!/Unknown action/.test(e.message)) throw e;
    });
  } catch (e) {
    console.log(`Jarvis refused this machine: ${e.message}`);
    process.exit(1);
  }

  mkdirSync(CLAUDE_HOME, { recursive: true });
  const cfg = { ...CONFIG, token: TOKEN, hub: HUB };
  if (MODEL) cfg.model = MODEL;
  writeFileSync(CONFIG_FILE, JSON.stringify(cfg, null, 2));
  console.log(`Saved ${CONFIG_FILE}`);

  try {
    if (IS_WIN) installWindows();
    else installCron();
    console.log(`The worker is running and will restart by itself every 5 minutes if it ever stops (${IS_WIN ? "Task Scheduler" : "crontab"}: "${TASK}").`);
    if (IS_WIN) console.log("Keep this Windows user signed in — closing the Remote Desktop window is fine, signing out is not.");
    console.log("Open Jarvis › 24/7 Agents: this machine shows as online within a few seconds.");
  } catch (e) {
    console.log(`Couldn't set it to start by itself: ${e.message}`);
    console.log("You can still run it in a window: npm run agents:run");
  }
}

function uninstall() {
  if (IS_WIN) spawnSync("schtasks", ["/Delete", "/F", "/TN", TASK], { windowsHide: true });
  else {
    const cur = spawnSync("crontab", ["-l"], { encoding: "utf8" });
    if (cur.status === 0) spawnSync("crontab", ["-"], { input: `${cur.stdout.split("\n").filter((l) => !l.includes(TASK)).join("\n")}\n` });
  }
  const held = readJson(LOCK);
  if (held.pid && alive(held.pid)) {
    try {
      process.kill(held.pid);
    } catch {
      /* already gone */
    }
  }
  console.log("Removed the auto-start and stopped the worker. Your agents stay in Jarvis, paused until a worker comes back.");
}

function status() {
  const held = readJson(LOCK);
  console.log(`Hub:      ${HUB}`);
  console.log(`Token:    ${TOKEN ? `set${FOUND ? ` (from ${FOUND.file})` : ""}` : "missing"}`);
  console.log(`Claude:   ${claudeVersion() || "not found"}`);
  console.log(`Worker:   ${held.pid && alive(held.pid) ? `running (pid ${held.pid})` : "not running"}`);
  console.log(`Log:      ${LOG}`);
}

if (mode === "setup" || mode === "install") await setup();
else if (mode === "run") await loop(false);
else if (mode === "once") await loop(true);
else if (mode === "status") status();
else if (mode === "uninstall") uninstall();
else console.log(`Unknown mode "${mode}". Use: setup | run | once | status | uninstall`);
