"use client";

// ---------------------------------------------------------------------------
// The cutting room's timeline, made on the owner's PC.
//
//   1. the pieces that need making go to the bridge as ONE film (/film) — each
//      with its own brief, sung pieces with the performer's face and their
//      slice of the song as H3's audio guide;
//   2. each finished shot is registered as a clip (/film/:id/clips), so it
//      survives a refresh and the next run can reuse it;
//   3. the director cuts the pieces with the owner's blocks (recut + blocks)
//      and the bridge renders that cut over the song (/edit with clips).
//
// A preview is step 3 alone over one stretch, with cards where a piece is not
// made yet — seconds, not minutes, and no GPU time.
// ---------------------------------------------------------------------------

import { BRIDGE } from "@/lib/studio/render";
import { reportCaught } from "@/lib/site-errors/client";
import type { MusicMap } from "../audio/music-map";
import type { Line } from "../audio/timeline";
import type { RenderingStyleId } from "../taxonomy";
import { isQuiet, sceneAt } from "../treatment/footage";
import type { VisualPlan } from "../treatment/types";
import type { Capability } from "../vfx/craft";
import { lockColour } from "../vfx/colour";
import type { Edl } from "../direction/edl";
import { recut } from "../direction/director";
import type { DirectionBlock, LipBlock, Segment } from "../direction/vfxBlocks";
import type { DirectorPreset } from "../presets/types";
import type { AspectRatio, SegmentRender, UserClip } from "../types";
import type { ClipLook } from "../vfx/look";
import type { VfxPin } from "../vfx/plan";
import { bridgeState, BRIDGE_HELP, fileToDataUrl, looksOf, startEdit, vfxState, watchEdit, watchEditFull, type EditView, type FinishedEdit } from "./bridge";
import { finishEdit, type VfxEdit } from "./vfxEdit";
import { clipSources, coverageOf, pinToTime, mergeRenders, piecesOf, piecesToMake, segmentSlots, shotsFor, sliceEdl, type Piece } from "./timeline";

export interface TimelineJob {
  map: MusicMap;
  preset: DirectorPreset;
  title: string;
  aspectRatio: AspectRatio;
  song: Blob;
  segments: Segment[];
  directions: DirectionBlock[];
  lips: LipBlock[];
  renders: SegmentRender[];
  /** Effects set by hand on single shots. */
  pins?: VfxPin[];
  /** The film in the owner's words: names or refuses effects. */
  words?: string;
  /** The song's own words, for effects made of them. */
  lines?: Line[] | null;
  /** The agreed story: quiet scenes stay quiet, one big idea per scene. */
  told?: VisualPlan | null;
  /** The art style locked over every shot. */
  film?: { look: RenderingStyleId; palette?: string[] };
}

export type TimelineStage =
  | { stage: "checking" }
  | { stage: "watching"; done: number; total: number }
  | { stage: "generating"; done: number; total: number; etaSeconds: number; current: string }
  | { stage: "cutting"; progress: number; say?: string; step?: string }
  | { stage: "done"; url: string; editId: string; renders: SegmentRender[]; made: number; reused: number; warnings: string[]; edit: FinishedEdit; finish: VfxEdit };

export class TimelineError extends Error {
  constructor(message: string, readonly renders: SegmentRender[] = []) {
    super(message);
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// ----- the song, sliced for a lip-sync guide ---------------------------------

let decoded: { blob: Blob; buf: AudioBuffer } | null = null;
async function songBuffer(song: Blob): Promise<AudioBuffer> {
  if (decoded?.blob === song) return decoded.buf;
  const ctx = new OfflineAudioContext(1, 1, 22050);
  const buf = await ctx.decodeAudioData(await song.arrayBuffer());
  decoded = { blob: song, buf };
  return buf;
}

/** [from, to) of the song as a mono 22 kHz WAV data URL — what H3 lip-syncs to. */
export async function songSliceWav(song: Blob, fromSec: number, toSec: number): Promise<string> {
  const buf = await songBuffer(song);
  const rate = 22050;
  const n = Math.max(1, Math.round((toSec - fromSec) * rate));
  const ctx = new OfflineAudioContext(1, n, rate);
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.connect(ctx.destination);
  src.start(0, Math.max(0, fromSec), toSec - fromSec);
  const out = (await ctx.startRendering()).getChannelData(0);
  const wav = new DataView(new ArrayBuffer(44 + out.length * 2));
  const w = (o: number, s: string) => [...s].forEach((c, i) => wav.setUint8(o + i, c.charCodeAt(0)));
  w(0, "RIFF");
  wav.setUint32(4, 36 + out.length * 2, true);
  w(8, "WAVEfmt ");
  wav.setUint32(16, 16, true);
  wav.setUint16(20, 1, true);
  wav.setUint16(22, 1, true);
  wav.setUint32(24, rate, true);
  wav.setUint32(28, rate * 2, true);
  wav.setUint16(32, 2, true);
  wav.setUint16(34, 16, true);
  w(36, "data");
  wav.setUint32(40, out.length * 2, true);
  for (let i = 0; i < out.length; i++) wav.setInt16(44 + i * 2, Math.max(-1, Math.min(1, out[i])) * 0x7fff, true);
  return fileToDataUrl(new Blob([wav.buffer], { type: "audio/wav" }));
}

// ----- the bridge --------------------------------------------------------------

async function ensureBridge(): Promise<void> {
  const state = await bridgeState();
  if (state !== "ok") throw new TimelineError(BRIDGE_HELP[state]);
}

/** Upload one video to the PC; resolves with its clip id there. */
export async function uploadClip(file: File, onProgress?: (p: number) => void): Promise<UserClip> {
  // XHR, not fetch, for upload progress on a 1 GB phone video.
  return new Promise((resolve, reject) => {
    const x = new XMLHttpRequest();
    x.open("POST", `${BRIDGE}/clip?name=${encodeURIComponent(file.name)}`);
    x.setRequestHeader("Content-Type", "application/octet-stream");
    x.upload.onprogress = (e) => e.lengthComputable && onProgress?.(e.loaded / e.total);
    x.onload = () => {
      try {
        const j = JSON.parse(x.responseText) as { id?: string; error?: string; durationSec?: number; width?: number; height?: number; motion?: number[]; thumb?: string | null };
        if (j.id) resolve({ id: j.id, name: file.name, durationSec: j.durationSec ?? 0, width: j.width ?? 0, height: j.height ?? 0, ...(j.motion?.length ? { motion: j.motion } : {}), ...(j.thumb ? { thumb: j.thumb } : {}) });
        else reject(new Error(j.error ?? `The PC refused ${file.name}.`));
      } catch {
        reject(new Error(`The PC answered ${x.status} for ${file.name}.`));
      }
    };
    x.onerror = () => reject(new Error(BRIDGE_HELP.offline));
    x.send(file);
  });
}

async function startPieces(job: TimelineJob, pieces: Piece[]): Promise<string> {
  const guides = new Map<string, string>();
  for (const p of pieces) {
    if (p.segment.engine !== "h3-lipsync") continue;
    // At least 4 s of song, so a short sung piece still has a whole phrase to move to.
    const to = Math.min(job.map.durationSec, Math.max(p.segment.toSec, p.segment.fromSec + 4));
    guides.set(p.segment.key, await songSliceWav(job.song, p.segment.fromSec, to));
  }
  const res = await fetch(`${BRIDGE}/film`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ title: job.title, aspectRatio: job.aspectRatio, shots: shotsFor(pieces, { guide: (s) => guides.get(s.key) ?? null }) }),
  });
  const data = (await res.json().catch(() => ({}))) as { id?: string; error?: string };
  if (!data.id) throw new TimelineError(data.error ?? "The PC refused the pieces.");
  return data.id;
}

/** Wait for a film; each finished shot becomes a clip the moment it lands. */
async function watchPieces(job: TimelineJob, filmId: string, pieces: Piece[], onStage: (s: TimelineStage) => void): Promise<SegmentRender[]> {
  const made: SegmentRender[] = [];
  const at = new Date().toISOString();
  let misses = 0;
  for (;;) {
    await sleep(3000);
    // One missed poll is a busy PC, not a failure; twenty in a row (a minute)
    // means the helper is gone — stop and say so instead of waiting forever.
    const res = await fetch(`${BRIDGE}/film/${filmId}`).catch((e: unknown) => {
      if (misses >= 19) reportCaught(e, "seedance-studio/timeline/watch");
      return null;
    });
    if (!res?.ok) {
      if (++misses >= 20) throw new Error("Lost touch with the Studio helper on your PC while it was making the shots. Start it again, then press Try again — shots already made are kept.");
      continue;
    }
    misses = 0;
    const v = (await res.json()) as { status: string; error?: string; doneShots: number; etaSeconds: number; shots: { n: number; status: string; title?: string }[] };
    const current = v.shots.find((s) => s.status === "rendering");
    onStage({ stage: "generating", done: v.doneShots, total: pieces.length, etaSeconds: v.etaSeconds, current: current?.title ?? "" });
    if (v.status === "error" || v.status === "done" || v.shots.every((s) => s.status === "done" || s.status === "error")) {
      // Register whatever finished — a film that failed on shot 5 still made 1–4.
      const reg = await fetch(`${BRIDGE}/film/${filmId}/clips`, { method: "POST" }).then((r) => r.json()).catch(() => ({ clips: [] })) as { clips: { id: string; shot: number; durationSec: number }[] };
      for (const c of reg.clips) {
        const p = pieces[c.shot - 1];
        if (p) made.push({ key: p.segment.key, clipId: c.id, fromSec: p.segment.fromSec, toSec: p.segment.toSec, durationSec: c.durationSec, at });
      }
      if (v.status === "error" && !made.length) throw new TimelineError(v.error ?? "The PC couldn't make the pieces.", made);
      if (v.status === "error") reportCaught(new Error(v.error ?? "film error"), "seedance-studio/timeline-pieces");
      return made;
    }
  }
}

/**
 * The cut, then the style's effects on it. Every shot stays where the owner put
 * it (no cutaways here), and a sung stretch keeps its lip sync.
 */
function cutFor(job: TimelineJob, renders: SegmentRender[], looks: Map<string, ClipLook>, cannot: Capability[]) {
  const pieces = piecesOf(job.segments, renders);
  const slots = segmentSlots(job.segments, job.map);
  const cut = recut({ map: job.map, preset: job.preset, title: job.title, aspectRatio: job.aspectRatio, blocks: { directions: job.directions, lips: job.lips } }, slots);
  const finish = finishEdit({
    edl: pinToTime(cut.edl, slots), map: job.map, preset: job.preset, sources: clipSources(pieces), looks, title: job.title, words: job.words, pins: job.pins, cutaways: false,
    lips: job.lips.filter((l) => l.enabled !== false), lines: job.lines, blocks: job.directions, cannot,
    ...(job.told ? { told: (at: number) => ({ quiet: isQuiet(sceneAt(job.told!, at)), scene: sceneAt(job.told!, at)?.id ?? null }) } : {}),
  });
  if (job.film) finish.edl = lockColour(finish.edl, { ...job.film, sources: finish.sources, looks });
  return { pieces, slots, d: { ...cut, edl: finish.edl }, finish };
}

/** The cut wants effects: say now, not after the render, if this PC cannot put them in. */
async function ensureVfx(edl: Edl): Promise<void> {
  if (!edl.events.some((e) => e.vfx?.length || e.vfxIn)) return;
  const v = await vfxState();
  if (!v.ok) throw new TimelineError(`Your cut is ready, but its effects can't be made yet. ${v.why}`);
}

/** Where every effect, join and piece of B-roll would land, without making anything. */
export async function planTimeline(job: TimelineJob, onStage: (s: TimelineStage) => void = () => {}): Promise<VfxEdit> {
  // A minute and a half at most: a shot nobody has watched yet is planned as a maybe and checked when it is made.
  return cutFor(job, job.renders, await watch(piecesOf(job.segments, job.renders), onStage, 1.5), (await vfxState()).cannot).finish;
}

/** What is in the footage this cut uses. */
const watch = (pieces: Piece[], onStage: (s: TimelineStage) => void, maxMinutes?: number) =>
  looksOf(clipSources(pieces).map((c) => c.clipId), (done, total) => onStage({ stage: "watching", done, total }), maxMinutes);

/**
 * Make the timeline: generate what is missing (or, with `only`, re-make that
 * stretch), keep everything else, cut it all to the song.
 */
export async function makeTimeline(job: TimelineJob, onStage: (s: TimelineStage) => void, opts: { only?: { fromSec: number; toSec: number } | null } = {}): Promise<Extract<TimelineStage, { stage: "done" }>> {
  onStage({ stage: "checking" });
  await ensureBridge();
  const pieces = piecesOf(job.segments, job.renders);
  const todo = piecesToMake(pieces, { only: opts.only ?? null, force: !!opts.only });
  let renders = job.renders;
  let made = 0;
  if (todo.length) {
    const filmId = await startPieces(job, todo);
    const fresh = await watchPieces(job, filmId, todo, onStage);
    renders = mergeRenders(job.renders, fresh);
    made = fresh.length;
  }
  const { pieces: after, slots, d, finish } = cutFor(job, renders, await watch(piecesOf(job.segments, renders), onStage), (await vfxState()).cannot);
  await ensureVfx(d.edl);
  onStage({ stage: "cutting", progress: 0 });
  const editId = await startEdit({ edl: d.edl, coverage: coverageOf(slots), clips: clipSources(after), soundtrack: await fileToDataUrl(job.song) });
  const edit = await watchEditFull(editId, (v: EditView) => onStage({ stage: "cutting", progress: v.progress, say: v.say, step: v.stage }), 90);
  const missing = after.filter((p) => p.state === "missing").length;
  const done = { stage: "done" as const, url: edit.url, editId, edit, finish, renders, made, reused: after.filter((p) => p.state === "ready").length - made, warnings: [...(missing ? [`${missing} piece${missing === 1 ? " is" : "s are"} still cards — make them to see the picture.`] : []), ...(d.adapted?.length ? [`Lip sync protected ${d.adapted.length} effect${d.adapted.length === 1 ? "" : "s"} — see the notes on each block.`] : [])] };
  onStage(done);
  return done;
}

/**
 * Preview one stretch with what exists now: made pieces play, missing ones are
 * cards. No generation, so it is quick and free.
 */
export async function previewStretch(job: TimelineJob, fromSec: number, toSec: number, onStage: (s: TimelineStage) => void): Promise<string> {
  onStage({ stage: "checking" });
  await ensureBridge();
  const { pieces, slots, d } = cutFor(job, job.renders, await watch(piecesOf(job.segments, job.renders), onStage), (await vfxState()).cannot);
  await ensureVfx(d.edl);
  const cut = sliceEdl(d.edl, fromSec, toSec);
  const editId = await startEdit({ edl: cut.edl, coverage: coverageOf(slots), clips: clipSources(pieces), soundtrack: await songSliceWav(job.song, cut.t0, cut.t1 + 0.3) });
  return watchEdit(editId, (v) => onStage({ stage: "cutting", progress: v.progress, say: v.say, step: v.stage }));
}
