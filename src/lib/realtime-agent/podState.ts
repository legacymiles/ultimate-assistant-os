import "server-only";

// What the hub remembers about the RunPod agent between requests: whether a
// start is in play, when its page last said it was still there, the one-time
// key its pod fetches its boot script with, and the relay. One small server
// doc (server_docs, no migration), because a serverless function forgets
// everything between calls and the once-a-minute check runs on its own.

import { readDoc, writeDoc } from "@/lib/server/docStore";
import { dataDir } from "@/lib/recall/dataDir";
import { relayFromEnv, turnCredentials, type TurnCredentials } from "./pod";

const DOC = ".realtime-agent-pod.json";
const RELAY_DOC = ".realtime-agent-relay.json";

export interface PodSession {
  /** A start is in play: the minute check watches it until it is stopped. */
  active: boolean;
  /** When the page last said someone is still there. */
  lastSeen: number;
  startedAt: number;
  /** The pod fetches its boot script with this; new on every start. */
  bootKey: string;
  /** The pod's own relay secret for this start ("" when a relay elsewhere is used). */
  turnSecret: string;
  /** Setup has finished and he can be talked to. Before that the page waits, so it is given longer. */
  ready: boolean;
}

const EMPTY: PodSession = { active: false, lastSeen: 0, startedAt: 0, bootKey: "", turnSecret: "", ready: false };

export async function readSession(): Promise<PodSession> {
  return { ...EMPTY, ...((await readDoc<Partial<PodSession>>(DOC, dataDir())) ?? {}) };
}

export async function writeSession(next: PodSession): Promise<boolean> {
  return writeDoc(DOC, dataDir(), next);
}

/** He is up and can be talked to: the page is in front, so 90 s of silence means it is gone. */
export const PAGE_GONE_MS = 90_000;

/**
 * While he is still setting himself up (tens of minutes on a first start) the
 * page is only waiting, and a browser that has put that tab in the background
 * slows its timers to one tick a minute and may freeze them for a while — which
 * stopped a real setup at 42 minutes (Dec 4 2026). Nothing is lost by waiting a
 * few more minutes here: the pod stops itself if setup fails or runs over, and
 * a minute of nobody talking stops it the moment it IS ready.
 */
export const SETUP_GONE_MS = 6 * 60_000;

/** Should the minute check stop it? Pure. */
export function pageGone(s: PodSession, now: number): boolean {
  return s.active && now - Math.max(s.lastSeen, s.startedAt) > (s.ready ? PAGE_GONE_MS : SETUP_GONE_MS);
}

interface RelayDoc {
  urls: string[];
  secret: string;
}

/**
 * Login for the video relay: from the environment when set there, else from the
 * doc tools/runpod-agent/turn/setup.mjs wrote when it set the relay up. Null
 * when there is no relay yet.
 */
export async function relay(now = Date.now()): Promise<TurnCredentials | null> {
  const fromEnv = relayFromEnv(now);
  if (fromEnv) return fromEnv;
  const doc = await readDoc<RelayDoc>(RELAY_DOC, dataDir());
  return doc ? turnCredentials(doc.urls ?? [], doc.secret ?? "", now) : null;
}
