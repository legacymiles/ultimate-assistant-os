import "server-only";

// What Gemini sessions have cost, kept apart from the other three agents
// because only this one costs anything:
//
//   .realtime-agent-gemini-usage.<uid>.json   (server_docs, service role only)
//
// Per account, unlike the key — the key is one Google project, but "what have
// I spent" is a person's own question.
//
// Every figure here is an ESTIMATE computed from Google's published per-minute
// rates against seconds measured in the browser. It is not a billed number
// read back from Google, and nothing in the app may present it as one.

import { cookies } from "next/headers";

import { readDoc, writeDoc } from "@/lib/server/docStore";
import { dataDir } from "@/lib/recall/dataDir";

export interface GeminiRun {
  at: number;
  seconds: number;
  cost: number;
  /** Did it use the owner's own photo, or a built-in face? */
  custom: boolean;
}

interface UsageDoc {
  runs: GeminiRun[];
}

/** Enough history to answer "what have I spent", not a permanent ledger. */
const KEEP = 200;

const safe = (uid: string) => uid.replace(/[^a-zA-Z0-9-]/g, "");
const docName = (uid: string) => `.realtime-agent-gemini-usage.${safe(uid)}.json`;

export async function viewerUid(): Promise<string> {
  return (await cookies()).get("hub_uid")?.value ?? "local";
}

function clean(raw: unknown): GeminiRun[] {
  const list = (raw as UsageDoc | null)?.runs;
  if (!Array.isArray(list)) return [];
  return list
    .filter(
      (r): r is GeminiRun =>
        typeof r?.at === "number" &&
        Number.isFinite(r.at) &&
        typeof r?.seconds === "number" &&
        Number.isFinite(r.seconds) &&
        typeof r?.cost === "number" &&
        Number.isFinite(r.cost) &&
        r.cost >= 0,
    )
    .slice(-KEEP);
}

export async function readRuns(uid: string): Promise<GeminiRun[]> {
  try {
    return clean(await readDoc<UsageDoc>(docName(uid), dataDir()));
  } catch {
    // Unreadable means no history to show. It must never stop a session.
    return [];
  }
}

export async function addRun(uid: string, run: GeminiRun): Promise<GeminiRun[]> {
  // Re-read immediately before writing, so two tabs ending at once do not
  // overwrite each other's last session.
  const next = [...(await readRuns(uid)), run].slice(-KEEP);
  try {
    await writeDoc(docName(uid), dataDir(), { runs: next });
  } catch {
    /* no service role key on this host: the history is simply not kept */
  }
  return next;
}
