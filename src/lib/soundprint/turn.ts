"use client";

// ---------------------------------------------------------------------------
// One Soundprint turn, on the one Jarvis brain ladder.
//
// askBrain (src/lib/jarvis-brain) walks the rungs: the owner's Claude plan on
// their PC first when it is reachable (free, and the strongest writer), then
// /api/soundprint/think in the cloud, then the free floor. Every rung gets the
// same instructions (PRODUCER_SYSTEM) and the same messages, so a step down
// changes who answered, never what they were asked. When it steps down, the
// turn carries the one-sentence note saying so.
// ---------------------------------------------------------------------------

import { askBrain, cloudBrain, planBrain } from "@/lib/jarvis-brain";
import { reportCaught } from "@/lib/site-errors/client";
import { PRODUCER_SYSTEM, maxTokensFor, readBrainJson, turnMessages, type TurnMode } from "./brain";
import { applyPatch, coerceSpec, namesFromFiles, type SpecPatch } from "./spec";
import type { SoundprintRecord, SoundprintSpec } from "./types";

export interface TurnResult {
  reply: string;
  spec: SoundprintSpec | null;
  changed: string[];
  suggestions: string[];
  moment?: { sourceId: string; atSec: number; endSec?: number };
  listen?: { sourceId: string; startSec: number; endSec: number; question: string };
  brain: string;
  note: string;
}

export function forbiddenNames(rec: SoundprintRecord): string[] {
  return namesFromFiles(rec.sources.map((s) => s.fileName));
}

export async function runTurn(o: {
  mode: TurnMode;
  rec: SoundprintRecord;
  say: string;
  planReachable: boolean;
  model?: string;
  signal?: AbortSignal;
  onNote?: (note: string) => void;
}): Promise<TurnResult> {
  const forbidden = forbiddenNames(o.rec);
  const messages = turnMessages({
    mode: o.mode,
    sources: o.rec.sources,
    parents: o.rec.parents,
    spec: o.rec.spec,
    history: o.rec.chat,
    say: o.say,
    forbidden,
  });
  const maxTokens = maxTokensFor(o.mode);
  const answer = await askBrain({
    model: o.model ?? "",
    planReachable: o.planReachable,
    // The plan is the owner's own Claude: free to them and the best writer.
    prefer: "plan",
    onNote: o.onNote,
    plan: planBrain({ system: PRODUCER_SYSTEM, messages, raw: true, maxTokens, signal: o.signal, timeoutMs: 280_000 }),
    cloud: cloudBrain({ url: "/api/soundprint/think", body: { mode: o.mode }, messages, signal: o.signal, timeoutMs: 295_000 }),
  });

  const raw = readBrainJson(String(answer.text ?? ""));
  if (!raw) {
    reportCaught(new Error(`unreadable answer: ${String(answer.text ?? "").slice(0, 200)}`), `soundprint/turn ${o.mode}`);
    throw new Error("Jarvis answered, but not in a shape Soundprint can read. Send it again.");
  }

  const guard = { names: forbidden };
  let spec = o.rec.spec;
  let changed: string[] = [];
  if (o.mode === "chat") {
    if (spec && raw.patch && typeof raw.patch === "object") ({ spec, changed } = applyPatch(spec, raw.patch as SpecPatch, guard));
  } else {
    const hues = o.rec.spec?.hues ?? hueOf(o.rec);
    spec = coerceSpec(raw.spec, guard, o.rec.spec ? { ...o.rec.spec, hues } : { hues });
    changed = ["all"];
  }

  const reply = replyText(raw.reply);
  const listenAsk = readListen(raw.listen, o.rec);
  return {
    reply: reply || (o.mode === "chat" ? "Done." : "Here's the Soundprint."),
    spec,
    changed,
    suggestions: (Array.isArray(raw.suggestions) ? raw.suggestions : []).map((s) => String(s).trim()).filter(Boolean).slice(0, 3),
    ...(readMoment(raw.moment, o.rec) ?? {}),
    ...(listenAsk ? { listen: listenAsk } : {}),
    brain: answer.brain,
    note: answer.note,
  };
}

/** Small models sometimes wrap the reply ({text: …} or a list); never show "[object Object]". */
export function replyText(v: unknown): string {
  if (typeof v === "string") return v.trim();
  if (Array.isArray(v)) return v.map(replyText).filter(Boolean).join("\n\n");
  if (v && typeof v === "object") {
    const o = v as Record<string, unknown>;
    for (const k of ["text", "reply", "message", "content", "answer"]) if (typeof o[k] === "string") return (o[k] as string).trim();
    return Object.values(o).filter((x): x is string => typeof x === "string").join("\n\n").trim();
  }
  return "";
}

function hueOf(rec: SoundprintRecord): [number, number] {
  const m = rec.sources.find((s) => s.measured)?.measured;
  if (!m) return [255, 320];
  const e = Math.round((m.sections.reduce((n, s) => Math.max(n, s.energy), 0) || 0.5) * 10);
  const a = Math.round(Math.max(0, Math.min(359, 250 - m.brightness01 * 220)));
  return [a, (a + 40 + e * 14) % 360];
}

/** A moment the brain pointed at — only when it is inside a real source. */
function readMoment(v: unknown, rec: SoundprintRecord): { moment: { sourceId: string; atSec: number; endSec?: number } } | null {
  if (!v || typeof v !== "object") return null;
  const m = v as Record<string, unknown>;
  const src = rec.sources.find((s) => s.id === m.sourceId) ?? (rec.sources.length === 1 ? rec.sources[0] : undefined);
  const at = Number(m.atSec);
  if (!src || !Number.isFinite(at) || at < 0 || at > src.durationSec) return null;
  const end = Number(m.endSec);
  return { moment: { sourceId: src.id, atSec: at, ...(Number.isFinite(end) && end > at && end <= src.durationSec ? { endSec: end } : {}) } };
}

/** A follow-up listen the brain asked for: at most 30 seconds, inside the song. */
function readListen(v: unknown, rec: SoundprintRecord): TurnResult["listen"] | null {
  if (!v || typeof v !== "object") return null;
  const l = v as Record<string, unknown>;
  const src = rec.sources.find((s) => s.id === l.sourceId) ?? (rec.sources.length === 1 ? rec.sources[0] : undefined);
  const a = Number(l.startSec);
  const question = String(l.question ?? "").trim();
  if (!src || !Number.isFinite(a) || !question) return null;
  const start = Math.max(0, Math.min(a, src.durationSec - 1));
  const b = Number(l.endSec);
  const end = Math.min(src.durationSec, Number.isFinite(b) && b > start ? Math.min(b, start + 30) : start + 20);
  return { sourceId: src.id, startSec: start, endSec: end, question: question.slice(0, 500) };
}

/**
 * A reply that says the Soundprint was changed. When it comes with an empty
 * patch the words and the saved prompt disagree — the turn is asked once more
 * for the patch, so "I've written it in" is never just words.
 */
export function claimsChange(reply: string): boolean {
  return /\b(i['’]ve|i have|i)\s+(now\s+)?(made|written|rewritten|rewrote|updated|changed|added|moved|put|built|folded|worked|set|swapped|replaced|removed|taken|cut|turned|tightened|pushed|dropped)\b/i.test(reply);
}

export const REPAIR_SAY =
  "Your last reply says you changed the Soundprint, but your patch was empty, so nothing was saved. Send the patch now: every change you described, with the whole new text of each section you touched (and the overview if the change shows there). Keep the reply to one short sentence.";

