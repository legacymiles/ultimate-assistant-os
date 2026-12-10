// ---------------------------------------------------------------------------
// Artist Persona Studio — reference audio processing.
//
// Training quality is decided here, before any model is called:
//   fetch a public preview → isolate the vocal on the GPU when it is awake →
//   trim to a clean 24 s → normalise loudness → measure it.
// Raw catalogue mixes are accepted when the GPU is unavailable, but they are
// marked `isolated:false` and the quality report says why.
//
// The GPU work reuses the existing music server's separation job; nothing new
// is deployed to the pod for this. Server-only.
// ---------------------------------------------------------------------------

import "server-only";

import { spawn } from "node:child_process";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import ffmpegPath from "ffmpeg-static";
import { musicServerBase } from "./library";

const AUDIO_HOSTS = /(^|\.)(dzcdn\.net|mzstatic\.com|apple\.com)$/i;

export interface ProbedAudio {
  durationS: number;
  lufs?: number;
  peakDb?: number;
  /** Average spectral centroid in Hz — a real brightness measurement. */
  centroid?: number;
}

export async function fetchReferenceAudio(url: string): Promise<Buffer | null> {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.protocol !== "https:" || !AUDIO_HOSTS.test(parsed.hostname)) return null;
  try {
    const res = await fetch(parsed, {
      headers: { "user-agent": "UltimateAssistantOS/1.0 (voice training)" },
      cache: "no-store",
      signal: AbortSignal.timeout(30_000),
    });
    if (!res.ok || !res.body) return null;
    return Buffer.from(await res.arrayBuffer());
  } catch {
    return null;
  }
}

function ffmpegBin(): string {
  const bin = ffmpegPath as unknown as string | null;
  if (!bin) throw new Error("ffmpeg is not available on this deployment.");
  return bin;
}

async function runFfmpeg(args: string[], input?: Buffer): Promise<{ code: number; stdout: Buffer; stderr: string }> {
  return new Promise((resolve) => {
    const proc = spawn(ffmpegBin(), ["-hide_banner", ...args]);
    const out: Buffer[] = [];
    let err = "";
    proc.stdout.on("data", (c: Buffer) => out.push(c));
    proc.stderr.on("data", (c: Buffer) => (err += c.toString()));
    proc.on("error", () => resolve({ code: 1, stdout: Buffer.alloc(0), stderr: err }));
    proc.on("close", (code) => resolve({ code: code ?? 1, stdout: Buffer.concat(out), stderr: err }));
    proc.stdin.on("error", () => {});
    if (input) proc.stdin.end(input);
    else proc.stdin.end();
  });
}

async function withTemp<T>(suffix: string, bytes: Buffer, fn: (file: string) => Promise<T>): Promise<T> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "aps-audio-"));
  const file = path.join(dir, `input${suffix}`);
  await fs.writeFile(file, bytes);
  try {
    return await fn(file);
  } finally {
    await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}

/** Trim, mono, loudness-normalise and encode a training sample. */
export async function prepareSample(bytes: Buffer, seconds = 24): Promise<{ bytes: Buffer; probe: ProbedAudio }> {
  const result = await withTemp(".audio", bytes, async (file) => {
    const proc = await runFfmpeg([
      "-i",
      file,
      "-t",
      String(Math.max(6, Math.min(30, seconds))),
      "-vn",
      "-af",
      "loudnorm=I=-16:TP=-1.5:LRA=11",
      "-ac",
      "1",
      "-ar",
      "44100",
      "-codec:a",
      "libmp3lame",
      "-b:a",
      "192k",
      "-f",
      "mp3",
      "pipe:1",
    ]);
    return proc;
  });
  if (result.code !== 0 || !result.stdout.length) {
    throw new Error(`Could not prepare the sample: ${result.stderr.slice(-200)}`);
  }
  const probe = await probeAudio(result.stdout);
  return { bytes: result.stdout, probe };
}

export async function probeAudio(bytes: Buffer): Promise<ProbedAudio> {
  return withTemp(".probe", bytes, async (file) => {
    const probe = await runFfmpeg(["-i", file, "-f", "null", "-"]);
    const duration = parseDuration(probe.stderr);
    const loud = await runFfmpeg(["-i", file, "-af", "ebur128=peak=true", "-f", "null", "-"]);
    const lufs = parseLufs(loud.stderr);
    const peakDb = parsePeak(loud.stderr);
    // Spectral centroid is a measurable proxy for "bright/dark"; it is not a
    // speaker-identity score, and the UI says so.
    const spectral = await runFfmpeg([
      "-i",
      file,
      "-af",
      "aspectralstats=measure=centroid,ametadata=print:file=-",
      "-f",
      "null",
      "-",
    ]);
    const centroid = parseCentroid(`${spectral.stdout.toString()}\n${spectral.stderr}`);
    return { durationS: duration, lufs, peakDb, centroid };
  });
}

function parseDuration(stderr: string): number {
  const match = stderr.match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/);
  if (!match) return 0;
  return Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3]);
}

function parseLufs(stderr: string): number | undefined {
  const matches = [...stderr.matchAll(/I:\s*(-?\d+(?:\.\d+)?)\s*LUFS/g)];
  const last = matches[matches.length - 1];
  return last ? Number(last[1]) : undefined;
}

function parsePeak(stderr: string): number | undefined {
  const matches = [...stderr.matchAll(/Peak:\s*(-?\d+(?:\.\d+)?)\s*dBFS/g)];
  const last = matches[matches.length - 1];
  return last ? Number(last[1]) : undefined;
}

function parseCentroid(output: string): number | undefined {
  const values = [...output.matchAll(/centroid=(-?\d+(?:\.\d+)?)/g)]
    .map((m) => Number(m[1]))
    .filter((n) => Number.isFinite(n) && n > 0);
  if (!values.length) return undefined;
  return values.reduce((a, b) => a + b, 0) / values.length;
}

// ----- GPU vocal isolation ------------------------------------------------

async function gpuAwake(): Promise<boolean> {
  try {
    const base = await musicServerBase();
    if (!base) return false;
    const headers: Record<string, string> = {};
    if (process.env.MUSIC_TOKEN) headers.authorization = `Bearer ${process.env.MUSIC_TOKEN}`;
    const res = await fetch(`${base}/health`, { headers, cache: "no-store", signal: AbortSignal.timeout(5_000) });
    if (!res.ok) return false;
    const body = (await res.json().catch(() => ({}))) as { ok?: boolean; engines?: { auk?: { available?: boolean }; demucs?: { available?: boolean } } };
    return body.ok === true && !!(body.engines?.auk?.available || body.engines?.demucs?.available);
  } catch {
    return false;
  }
}

/**
 * Isolate the vocal from a mixed record using the existing GPU server.
 *
 * Returns null when the GPU is asleep or separation fails — the caller then
 * keeps the raw clip and records that decision, rather than waking a paid pod
 * just to prepare a sample.
 */
export async function isolateVocals(bytes: Buffer): Promise<Buffer | null> {
  if (!(await gpuAwake())) return null;
  try {
    const base = await musicServerBase();
    if (!base) return null;
    const headers: Record<string, string> = { "content-type": "application/json" };
    if (process.env.MUSIC_TOKEN) headers.authorization = `Bearer ${process.env.MUSIC_TOKEN}`;
    const submitted = await fetch(`${base}/jobs/separate`, {
      method: "POST",
      headers,
      body: JSON.stringify({ audio_b64: `data:audio/mpeg;base64,${bytes.toString("base64")}`, mode: "vocals" }),
      signal: AbortSignal.timeout(30_000),
    });
    if (!submitted.ok) return null;
    const body = (await submitted.json()) as { job_id?: string };
    const jobId = String(body.job_id ?? "");
    if (!jobId) return null;

    const deadline = Date.now() + 150_000;
    let fileId = "";
    while (Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 2_500));
      const jobRes = await fetch(`${base}/jobs/${encodeURIComponent(jobId)}`, { headers, cache: "no-store", signal: AbortSignal.timeout(20_000) });
      if (!jobRes.ok) return null;
      const job = (await jobRes.json()) as { status?: string; result?: { file_id?: string }; error?: string };
      if (job.status === "error") return null;
      if (job.status === "done") {
        fileId = String(job.result?.file_id ?? "");
        break;
      }
    }
    if (!fileId) return null;
    const fileRes = await fetch(`${base}/files/${encodeURIComponent(fileId)}`, { headers, cache: "no-store", signal: AbortSignal.timeout(60_000) });
    if (!fileRes.ok) return null;
    const type = fileRes.headers.get("content-type") ?? "";
    if (type.includes("json") || type.includes("html")) return null;
    return Buffer.from(await fileRes.arrayBuffer());
  } catch {
    return null;
  }
}
