"use client";

// ---------------------------------------------------------------------------
// The browser's line to the music studio on the owner's PC.
//
// `tools/music-local/server.mjs` listens on 127.0.0.1:3393 and makes every
// song on the owner's own card with WanGP (ACE-Step 1.5). The page calls it
// directly, the same way the picture drawer on 3391 is called: the hosted
// site's servers can never reach a loopback address, but the tab on the
// owner's PC can.
//
// Every failure here is reported (reportCaught) AND returned as a sentence a
// person can act on. Nothing is faked: with the PC off, the studio says so
// and offers the In Queue route instead.
// ---------------------------------------------------------------------------

import { reportCaught } from "@/lib/site-errors/client";
import type { Recipe } from "./change";

export const MUSIC_PC = "http://127.0.0.1:3393";

export interface PcState {
  up: boolean;
  busy: boolean;
  queue: number;
  ytdlp: boolean;
  why: string;
}

export interface Source {
  id: string;
  title: string;
  artist: string;
  thumb: string;
  url: string;
  seconds: number;
  bpm: number;
  key: string;
  /** Path on the PC server; join with MUSIC_PC. */
  audio: string;
}

export interface Take {
  id: string;
  audio: string;
  seconds: number;
  bpm: number | string;
  key: string;
  note: string;
  lyrics?: string;
  recipe: Recipe;
  at: number;
  /** What made this take: "Pressed it", or the words said to the Producer. */
  label?: string;
}

export interface JobState {
  state: "queued" | "running" | "done" | "failed";
  stage: string;
  ahead: number;
  take?: Take;
  error?: string;
}

const OFF =
  "The music studio on your PC isn't answering. Start it with `node tools/music-local/server.mjs`, then try again. On a phone or another computer it can't be reached at all — send it to your PC instead.";

export function audioUrl(path: string): string {
  return path.startsWith("http") ? path : `${MUSIC_PC}${path}`;
}

export async function pcState(): Promise<PcState> {
  try {
    const r = await fetch(`${MUSIC_PC}/health`, { signal: AbortSignal.timeout(3500), cache: "no-store" });
    const b = (await r.json()) as { ok?: boolean; busy?: boolean; queue?: number; ytdlp?: boolean; hasWanGP?: boolean; ffmpeg?: boolean };
    if (!b.ok) return { up: false, busy: false, queue: 0, ytdlp: false, why: OFF };
    if (!b.hasWanGP) return { up: false, busy: false, queue: 0, ytdlp: false, why: "The studio is running but can't find WanGP. Check Pinokio has WanGP installed at C:\\pinokio\\api\\wan." };
    if (!b.ffmpeg) return { up: false, busy: false, queue: 0, ytdlp: false, why: "The studio is running but ffmpeg is missing on this PC." };
    return { up: true, busy: !!b.busy, queue: b.queue ?? 0, ytdlp: !!b.ytdlp, why: "" };
  } catch {
    return { up: false, busy: false, queue: 0, ytdlp: false, why: OFF };
  }
}

async function call<T>(path: string, init: RequestInit, where: string): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${MUSIC_PC}${path}`, init);
  } catch (e) {
    reportCaught(e, `music-local/${where}`);
    throw new Error(OFF);
  }
  const body = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string } & T;
  if (!res.ok || body.ok === false) {
    const msg = body.error || `The PC studio answered ${res.status}.`;
    reportCaught(msg, `music-local/${where}`);
    throw new Error(msg);
  }
  return body;
}

/** A YouTube (or any video/audio) link, fetched and measured on the PC. */
export async function addLink(url: string): Promise<Source> {
  const b = await call<{ source: Source }>("/source", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url }) }, "link");
  return b.source;
}

/** An audio (or video) file from this computer. */
export async function addFile(file: File): Promise<Source> {
  if (file.size > 80 * 1024 * 1024) throw new Error("That file is over 80 MB. Use a shorter song or an MP3.");
  const data = await new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(new Error("That file couldn't be read."));
    r.readAsDataURL(file);
  });
  const b = await call<{ source: Source }>("/source", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: file.name, data }) }, "upload");
  return b.source;
}

export async function startJob(recipe: Recipe): Promise<{ job: string; ahead: number }> {
  return call<{ job: string; ahead: number }>("/make", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(recipe) }, `make-${recipe.mode}`);
}

export async function jobState(id: string): Promise<JobState> {
  return call<JobState>(`/job/${id}`, { cache: "no-store" }, "job");
}

/** Start a take and follow it to the end. Resolves with the take; throws a sentence. */
export async function makeTake(recipe: Recipe, onStage: (s: JobState) => void, signal?: AbortSignal): Promise<Take> {
  const { job } = await startJob(recipe);
  for (;;) {
    if (signal?.aborted) throw new DOMException("Stopped watching.", "AbortError");
    await new Promise((r) => setTimeout(r, 2000));
    const s = await jobState(job);
    onStage(s);
    if (s.state === "done" && s.take) return s.take;
    if (s.state === "failed") {
      reportCaught(s.error || "failed", `music-local/take-${recipe.mode}`);
      throw new Error(s.error || "The take failed on the PC.");
    }
  }
}
