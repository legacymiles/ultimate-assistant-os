// ---------------------------------------------------------------------------
// Music Creator — which integrations this deployment can actually use.
//
// The persona builder and the model rack both need the same answer, and it is
// not a constant: the AI key can be missing, the GPU pod can be asleep, and a
// server can be reachable without AuK installed on it. Probed once and cached
// briefly so opening a persona does not cost three network round-trips.
// ---------------------------------------------------------------------------

import "server-only";

import ffmpegPath from "ffmpeg-static";
import { aiConfigured } from "@/lib/ai/provider";
import type { ModelCaps } from "./persona";
import { fishConfigured } from "./fish";
import { musicServerBase } from "./library";
import { podState } from "./pod";

let cache: { at: number; caps: ModelCaps } | null = null;
const TTL = 30_000;

/** The GPU server's /health, or null when it is asleep or unconfigured. */
async function probeGpu(): Promise<{ gpu: boolean; auk: boolean; yue2: boolean; demucs: boolean }> {
  try {
    const base = await musicServerBase();
    if (!base) return { gpu: false, auk: false, yue2: false, demucs: false };
    const headers: Record<string, string> = {};
    if (process.env.MUSIC_TOKEN) headers.authorization = `Bearer ${process.env.MUSIC_TOKEN}`;
    const res = await fetch(`${base}/health`, { headers, cache: "no-store", signal: AbortSignal.timeout(6_000) });
    if (!res.ok) return { gpu: false, auk: false, yue2: false, demucs: false };
    const body = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      engines?: Record<string, { available?: boolean } | undefined>;
    };
    if (body.ok !== true) return { gpu: false, auk: false, yue2: false, demucs: false };
    return {
      gpu: true,
      auk: body.engines?.auk?.available === true,
      yue2: body.engines?.yue2?.available === true,
      demucs: body.engines?.demucs?.available === true,
    };
  } catch {
    // A sleeping pod is the ordinary state of this machine, not a failure.
    return { gpu: false, auk: false, yue2: false, demucs: false };
  }
}

export async function modelCaps(force = false): Promise<ModelCaps> {
  if (!force && cache && Date.now() - cache.at < TTL) return cache.caps;
  const gpu = await probeGpu();

  // A stopped pod is not an unavailable model. It is the ordinary state of
  // this machine, and pressing Generate wakes it. Treating "asleep" as "no
  // YuE2, no AuK" would build every persona with its music and voice switched
  // off, which is exactly the opposite of what the studio is for. A managed
  // pod that is not terminated is assumed to have the engines it was set up
  // with; if it does not, the render reports that where it happens.
  let wakeable = false;
  if (!gpu.gpu) {
    const pod = await podState().catch(() => null);
    wakeable = !!pod?.managed && !pod.error && pod.status !== "TERMINATED";
  }

  const caps: ModelCaps = {
    ai: aiConfigured(),
    gpu: gpu.gpu || wakeable,
    auk: gpu.auk || wakeable,
    yue2: gpu.yue2 || wakeable,
    demucs: gpu.demucs || wakeable,
    ffmpeg: !!ffmpegPath,
    fish: fishConfigured(),
    // The central Jarvis Search service is preferred; Bing/Wikipedia are the
    // public fallback, so a research leg exists even without the key.
    search: true,
    wakeable,
  };
  cache = { at: Date.now(), caps };
  return caps;
}
