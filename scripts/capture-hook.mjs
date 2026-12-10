#!/usr/bin/env node
// ---------------------------------------------------------------------------
// capture-hook — a Claude Code session offers up the durable facts in it.
//
// Runs as a `Stop` hook. Claude Code hands it the transcript on stdin; it
// pulls out the OWNER'S own turns, strips anything credential-shaped, and
// posts them to the hub's capture inbox. The hub reads them and queues what it
// finds for the confirm popup in Jarvis.
//
// What it deliberately does NOT do:
//   - write anything to the owner's record. It can only ask. The popup in
//     their browser is the only thing that writes.
//   - send the assistant's replies. Only the owner's own words, same rule the
//     profile extractor uses, because reading replies back in fills a profile
//     with things the model said rather than things the owner did.
//   - send anything at all from a session with no assertion in it, which is
//     nearly every coding session.
//
// Config comes from the same place `skill-sync.mjs` finds it — the jarvis
// memory connector already registered in ~/.claude.json — so installing this
// needs no new secret.
//
// Turn it off: remove its line from the `Stop` hooks in ~/.claude/settings.json,
// or set JARVIS_CAPTURE=off.
// ---------------------------------------------------------------------------

import fs from "node:fs";
import path from "node:path";
import { homedir } from "node:os";

const DEFAULT_HUB = "https://bighomieai.com";
/** Most turns of a session are irrelevant; the tail is where the facts are. */
const MAX_TURNS = 12;
const MAX_CHARS = 4_000;

// ---------------------------------------------------------------------------
// Scrubbing — the same patterns as src/lib/capture/scrub.ts.
//
// Duplicated on purpose: this file is plain Node run by a hook and cannot
// import the app's TypeScript. `src/lib/capture/hookParity.test.ts` runs both
// over one set of cases and fails if they ever disagree, so the copy cannot
// drift into being weaker than the original.
// ---------------------------------------------------------------------------

const KEY_SHAPES = [
  /\bsk-[A-Za-z0-9_-]{12,}/g,
  /\bghp_[A-Za-z0-9]{16,}/g,
  /\bgithub_pat_[A-Za-z0-9_]{20,}/g,
  /\bxox[baprs]-[A-Za-z0-9-]{10,}/g,
  /\bAKIA[0-9A-Z]{12,}/g,
  /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{5,}/g,
  /\bAIza[0-9A-Za-z_-]{30,}/g,
];
const LABELLED_LOOSE =
  /([A-Za-z0-9_-]*(?:password|passwd|pwd|passcode|pass[ _-]?phrase|api[ _-]?key|apikey|access[ _-]?token|auth[ _-]?token|private[ _-]?key|client[ _-]?secret|service[ _-]?role[ _-]?key|anon[ _-]?key|seed[ _-]?phrase|secret)[A-Za-z0-9_-]*)\s*[:=]\s*("[^"]+"|'[^']+'|\S+)/gi;
const LABELLED_TIGHT = /\b(pin|cvv|cvc|otp)\b\s*[:=]\s*("[^"]+"|'[^']+'|\S+)/gi;
const LONG_NUMBER = /\b\d(?:[\d -]{11,})\d\b/g;
const BEARER = /\b(bearer)\s+[A-Za-z0-9._-]{12,}/gi;

export function scrubText(text) {
  let out = String(text ?? "");
  out = out.replace(LABELLED_LOOSE, (_m, name) => `${name}: [removed]`);
  out = out.replace(LABELLED_TIGHT, (_m, name) => `${name}: [removed]`);
  out = out.replace(BEARER, (_m, name) => `${name} [removed]`);
  for (const re of KEY_SHAPES) out = out.replace(re, "[removed]");
  return out.replace(LONG_NUMBER, "[removed]");
}

/**
 * A cheap local pre-filter, NOT the gate.
 *
 * The real gate is `src/lib/capture/gate.ts` on the hub, which scores a turn
 * properly. This only decides whether posting is worth a round trip at all,
 * so it is allowed to be generous — but it stops a pure coding session, which
 * is most of them, from making any network call.
 */
export function worthSending(turns) {
  return turns.some(
    (t) =>
      /\bi (just )?(paid|bought|purchased|ordered|subscribed|signed up|joined|renewed|upgraded|cancelled|canceled|closed|sold|switched to|moved to)\b/i.test(t) ||
      /\bmy [a-z][a-z ]{2,24} (is|are|was|costs?|renews?|expires?)\b/i.test(t) ||
      /\bsubscription\b/i.test(t) ||
      // Standing instructions — how the owner wants to be worked with, stated
      // in a Claude Code session and meant to outlast it. Without these a
      // preference typed at a terminal never reaches the hub at all, so the
      // owner goes on repeating it. Deliberately narrow: only the phrasings
      // that mark something as permanent, never a bare instruction. The real
      // gate on the hub still scores the turn properly and refuses most of
      // what this lets through.
      /\b(from now on|going forward|by default|from here on)\b/i.test(t) ||
      /\bi (prefer|usually|generally|always|never|hate it when)\b/i.test(t) ||
      /\b(always|never) (ask|tell|remind|use|keep|send|commit|push|check|explain|offer|suggest|assume|start|stop)\b/i.test(t) ||
      /\b(remember|keep in mind) (that|this|to|i|my)\b/i.test(t) ||
      /\bstop (asking|telling|reminding|suggesting|offering)\b/i.test(t) ||
      /\bdon'?t (ask|tell|remind|offer|suggest) me\b/i.test(t),
  );
}

// ---------------------------------------------------------------------------
// Where the hub is
// ---------------------------------------------------------------------------

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return null;
  }
}

/** The jarvis memory connector already in Claude Code's config. */
function findConnector() {
  const files = [
    path.join(homedir(), ".claude.json"),
    process.env.CLAUDE_CONFIG_DIR ? path.join(process.env.CLAUDE_CONFIG_DIR, ".claude.json") : "",
  ].filter(Boolean);

  for (const file of files) {
    const stack = [readJson(file)];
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
          } catch { /* not a URL */ }
        }
        if (token) {
          let hub = "";
          try {
            hub = new URL(node.url).origin;
          } catch { /* keep default */ }
          return { token, hub };
        }
      }
      for (const v of Object.values(node)) if (v && typeof v === "object") stack.push(v);
    }
  }
  return null;
}

// ---------------------------------------------------------------------------
// The transcript
// ---------------------------------------------------------------------------

/**
 * The owner's own turns from a Claude Code transcript (JSONL).
 *
 * Tool results and hook output arrive as user-role messages too, so anything
 * that is not plain typed text is dropped — otherwise a session's first
 * "fact" is whatever a grep happened to print.
 */
export function ownTurns(jsonl) {
  const out = [];
  for (const line of String(jsonl ?? "").split("\n")) {
    if (!line.trim()) continue;
    let row;
    try {
      row = JSON.parse(line);
    } catch {
      continue;
    }
    const msg = row?.message ?? row;
    if (msg?.role !== "user") continue;
    // A transcript also replays prompts back as api-request-blob rows. Those
    // carry role "user" but are not a turn the owner took; counting them fills
    // the window with duplicates of one message.
    if (row?.type && row.type !== "user") continue;

    const content = msg.content;
    let text = "";
    if (typeof content === "string") text = content;
    else if (Array.isArray(content)) {
      // Skip tool_result blocks entirely — that is machine output, not words.
      if (content.some((c) => c?.type === "tool_result")) continue;
      text = content.filter((c) => c?.type === "text").map((c) => c.text ?? "").join(" ");
    }

    text = text.trim();
    if (!text) continue;
    // Command output, pasted files and system reminders are not the owner
    // talking, and each one is a confident source of wrong "facts".
    if (/^<(command-|local-command|system-reminder|bash-|task-notification)/.test(text)) continue;
    if (text.startsWith("[Request interrupted")) continue;
    if (/^Base directory for this skill:/.test(text)) continue;
    if (/^The .{1,40} plugin sent a message:/.test(text)) continue;
    if (/^This session is being continued from a previous conversation/.test(text)) continue;
    if (/^<(analysis|summary)>/.test(text)) continue;
    if (/^Caveat: The messages below were generated/.test(text)) continue;
    out.push(text.slice(0, MAX_CHARS));
  }
  return out.slice(-MAX_TURNS);
}

// ---------------------------------------------------------------------------
// main
// ---------------------------------------------------------------------------

async function readStdin() {
  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  return Buffer.concat(chunks).toString("utf8");
}

async function main() {
  if (String(process.env.JARVIS_CAPTURE ?? "").toLowerCase() === "off") return;

  const payload = readJsonSafe(await readStdin());
  const transcriptPath = payload?.transcript_path;
  if (!transcriptPath || !fs.existsSync(transcriptPath)) return;

  const turns = ownTurns(fs.readFileSync(transcriptPath, "utf8")).map(scrubText);
  if (!turns.length || !worthSending(turns)) return;

  const found = findConnector();
  const token = process.env.JARVIS_MCP_TOKEN || found?.token || "";
  const hub = (process.env.JARVIS_HUB_URL || found?.hub || DEFAULT_HUB).replace(/\/+$/, "");
  if (!token) return;

  const label = path.basename(payload?.cwd ?? "") || "a Claude Code session";

  try {
    const res = await fetch(`${hub}/api/jarvis/capture/inbox`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
      body: JSON.stringify({
        turns,
        label: `Claude Code — ${label}`,
        // The session id, so a resumed session refreshes its batch rather
        // than asking the owner the same thing again.
        ref: payload?.session_id ? `cc:${payload.session_id}` : undefined,
      }),
      signal: AbortSignal.timeout(20_000),
    });
    if (!res.ok) return;
    const out = await res.json().catch(() => null);
    if (out?.queued) {
      // The only thing it ever prints, and only when there is something to say.
      console.log(`Jarvis noticed ${out.queued} thing${out.queued === 1 ? "" : "s"} to confirm.`);
    }
  } catch {
    // A hook that fails loudly is a hook the owner turns off.
  }
}

function readJsonSafe(raw) {
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

// Only run when invoked as the hook, so the tests can import the helpers.
if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1].replace(/\\/g, "/")}`).href) {
  await main();
}
