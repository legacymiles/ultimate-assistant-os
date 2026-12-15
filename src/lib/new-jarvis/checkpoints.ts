// ---------------------------------------------------------------------------
// Checkpoints: a run's transcript, kept so a refresh does not end the job.
//
// The loop runs in the tab (only the tab can reach the PC), so a reload used
// to kill a run in flight and leave a block that said "interrupted" and
// nothing else. The runner now hands over its transcript every time it is
// consistent — every tool call answered — and this keeps the newest few in
// this browser. "Carry on" feeds one back to the runner, which continues from
// the last finished step; the model sees everything it already did.
//
// Kept on THIS device only, never synced: a transcript holds page text and
// command output, and the account is not where a half-finished job belongs.
// Pictures and sound are replaced with a line saying so — the model already
// acted on them, and a checkpoint that fills the storage quota is one that
// takes the ledger down with it.
// ---------------------------------------------------------------------------

import type { Checkpoint, WireMessage } from "./runner";

export const CHECKPOINTS_KEY = "new-jarvis:checkpoints:v1";
/** Runs kept. A refresh interrupts one or two; eight is generous. */
export const MAX_CHECKPOINTS = 8;
/** Per message, so one huge page read cannot crowd out the rest. */
const MAX_CHARS = 4_000;
/** Messages kept per run — the same window the route itself sends. */
const MAX_MESSAGES = 60;
/** A checkpoint older than this is history, not a job to carry on. */
export const CHECKPOINT_TTL_MS = 2 * 24 * 60 * 60_000;

type Stored = Record<string, Checkpoint & { at: number }>;

function slimContent(content: WireMessage["content"] | undefined | null): WireMessage["content"] | undefined {
  // A provider's tool-call turn often carries no content at all (sanitized
  // from null). That is valid and is stored as it came.
  if (content === undefined || content === null) return undefined;
  if (!Array.isArray(content)) content = String(content);
  if (typeof content === "string") {
    return content.length > MAX_CHARS ? `${content.slice(0, MAX_CHARS)}\n… (shortened when the job was saved)` : content;
  }
  return content.map((p) =>
    p.type === "text"
      ? { ...p, text: p.text.length > MAX_CHARS ? `${p.text.slice(0, MAX_CHARS)}…` : p.text }
      : { type: "text" as const, text: `[${p.type === "image_url" ? "a picture" : "a recording"} the owner attached — already looked at earlier in this job]` },
  );
}

/** A checkpoint as it goes to storage. Pure, so it is tested. */
export function slimCheckpoint(cp: Checkpoint): Checkpoint {
  let messages = cp.messages.map((m) => {
    const content = slimContent(m.content);
    return (content === undefined ? { ...m } : { ...m, content }) as WireMessage;
  });
  if (messages.length > MAX_MESSAGES) {
    // Never cut between a tool call and its result: start the window on a
    // user turn, which is always a clean boundary.
    const cut = messages.length - MAX_MESSAGES;
    const start = messages.findIndex((m, i) => i >= cut && m.role === "user");
    messages = messages.slice(start >= 0 ? start : cut);
  }
  return {
    messages,
    steps: cp.steps.map((s) => ({ ...s, result: undefined })),
    ...(cp.plan ? { plan: cp.plan } : {}),
  };
}

function read(): Stored {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(CHECKPOINTS_KEY);
    const got = raw ? (JSON.parse(raw) as Stored) : {};
    return got && typeof got === "object" ? got : {};
  } catch {
    return {};
  }
}

function write(all: Stored): void {
  if (typeof window === "undefined") return;
  const now = Date.now();
  const kept = Object.entries(all)
    .filter(([, v]) => v && now - v.at < CHECKPOINT_TTL_MS)
    .sort((a, b) => b[1].at - a[1].at)
    .slice(0, MAX_CHECKPOINTS);
  try {
    window.localStorage.setItem(CHECKPOINTS_KEY, JSON.stringify(Object.fromEntries(kept)));
  } catch {
    // Quota: drop the oldest half and try once more; a lost checkpoint costs a
    // "start again", a thrown error here would cost the run.
    try {
      window.localStorage.setItem(CHECKPOINTS_KEY, JSON.stringify(Object.fromEntries(kept.slice(0, 2))));
    } catch {
      /* nothing more to do */
    }
  }
}

export function saveCheckpoint(blockId: string, cp: Checkpoint): void {
  const all = read();
  all[blockId] = { ...slimCheckpoint(cp), at: Date.now() };
  write(all);
}

export function loadCheckpoint(blockId: string): Checkpoint | null {
  const got = read()[blockId];
  if (!got || !Array.isArray(got.messages) || !got.messages.length) return null;
  if (Date.now() - got.at > CHECKPOINT_TTL_MS) return null;
  return { messages: got.messages, steps: Array.isArray(got.steps) ? got.steps : [], ...(got.plan ? { plan: got.plan } : {}) };
}

export function hasCheckpoint(blockId: string): boolean {
  return loadCheckpoint(blockId) !== null;
}

export function dropCheckpoint(blockId: string): void {
  const all = read();
  if (!(blockId in all)) return;
  delete all[blockId];
  write(all);
}
