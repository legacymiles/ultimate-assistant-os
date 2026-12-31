"use client";

// The sort that is running now. It lives outside React, so going to the table
// while a thousand photos are being looked at does not stop it.
//
// The order for every handful, so a closed tab never loses one:
//   1. the originals go into this device's upload box (they wait for a yes),
//   2. the pictures are looked at, here, on this device,
//   3. small previews and the piles they belong to are sent,
//   4. at the end, whatever fits nowhere goes to "Not sure".
// `loose` is the list of files that have not made it to step 3 or 4 yet.

import { useSyncExternalStore } from "react";
import { api, ApiFailure } from "@/lib/images-videos/client";
import { knownPeople } from "@/lib/images-videos/people";
import { sortFiles, type SortProblem, type SortUpdate } from "@/lib/images-videos/sort";
import { fileId } from "@/lib/images-videos/sort/engine";
import { buildPiles, NOT_SURE } from "@/lib/images-videos/sort/piles";
import { idbKv, sortStore } from "@/lib/images-videos/sort/store";
import type { NewFile, NewPile, PileView } from "@/lib/images-videos/types";
import { uploader } from "@/lib/images-videos/upload";
import { reportCaught } from "@/lib/site-errors/client";
import { asFailure } from "../shell/Kitchen";

export type SortPhase = "idle" | "ready" | "sorting" | "pausing" | "paused" | "stuck" | "done";
export interface SortView {
  phase: SortPhase;
  done: number;
  total: number;
  name: string;
  piles: { id: string; label: string; count: number }[];
  doubles: number;
  problems: SortProblem[];
  /** Files left out when sorting ended early, and why. */
  left: { reason: "full" | "canceled"; count: number } | null;
  /** This device had no room to keep the rest, so a closed tab starts them over. */
  fragile: boolean;
  error: ApiFailure | null;
}
const IDLE: SortView = { phase: "idle", done: 0, total: 0, name: "", piles: [], doubles: 0, problems: [], left: null, fragile: false, error: null };
const HANDFUL = 25, LOCK = "iv-sort", LOOSE = "iv-sort-loose:v1";
/** Room for the previews in one request; the server stops at 5 MB. */
const MOST_LETTERS = 3_600_000;

let view = IDLE;
const ears = new Set<() => void>();
const set = (p: Partial<SortView>) => { view = { ...view, ...p }; for (const f of ears) f(); };
export const useSorter = () => useSyncExternalStore((f) => { ears.add(f); return () => void ears.delete(f); }, () => view, () => IDLE);

export const busy = () => ["ready", "sorting", "pausing", "paused", "stuck"].includes(view.phase);

let stop: AbortController | null = null;
let go: (() => void) | null = null;
const line: { files: File[]; source: NewFile["source"]; faces: boolean }[] = [];

// ----- what is not filed yet, remembered across a closed tab ------------------

let loose: Set<string> | null = null;
function readLoose(): Set<string> {
  if (loose) return loose;
  try {
    const v = JSON.parse(localStorage.getItem(LOOSE) ?? "[]");
    loose = new Set(Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
  } catch {
    loose = new Set(); // unreadable: the sort's own queue still knows the rest
  }
  return loose;
}
function changeLoose(add: string[], drop: string[] = []) {
  const l = readLoose();
  add.forEach((x) => l.add(x));
  drop.forEach((x) => l.delete(x));
  try {
    localStorage.setItem(LOOSE, JSON.stringify([...l]));
  } catch {
    // No room for the list: this tab still has it, only carrying on after a closed tab is lost.
  }
}

/** How many files an interrupted sort left behind. 0 while any tab is sorting. */
export async function leftBehind(): Promise<number> {
  if (busy()) return 0;
  const held = (await navigator.locks?.query())?.held ?? [];
  if (held.some((l) => l.name === LOCK)) return 0;
  const waiting = new Set((await sortStore(idbKv()).queue()).map((q) => q.id));
  for (const id of readLoose()) waiting.add(id);
  return waiting.size;
}
export async function carryOn(faces: boolean): Promise<void> {
  const files = (await sortStore(idbKv()).queue()).map((q) => q.file);
  start(files, { faces });
}
/** Forget what was not looked at. What was already looked at still goes to its pile. */
export async function leaveOut(): Promise<void> {
  const store = sortStore(idbKv());
  for (const q of await store.queue()) {
    await store.dequeue(q.id);
    await uploader.cancel(q.id);
  }
  start([], { faces: false });
}

// ----- the buttons --------------------------------------------------------------

export function start(files: File[], opts: { source?: NewFile["source"]; faces: boolean }) {
  line.push({ files, source: opts.source ?? "upload", faces: opts.faces });
  if (!busy()) void work();
  else set({ total: view.total + files.length });
}
export function pause() { if (view.phase === "sorting") set({ phase: "pausing" }); }
export function resume() { if (view.phase === "pausing") set({ phase: "sorting" }); go?.(); }
export function cancel() { line.length = 0; stop?.abort(); go?.(); }
export function clear() { if (!busy()) set(IDLE); }
if (typeof window !== "undefined") {
  window.addEventListener("online", () => { if (view.phase === "stuck") go?.(); });
  window.addEventListener("beforeunload", (e) => { if (busy() && view.phase !== "paused") e.preventDefault(); });
}

const wait = () => new Promise<void>((r) => { go = () => { go = null; r(); }; });

/** Send, and if it will not go, say so and hold everything until it does. */
async function send<T>(body: { files: NewFile[]; piles: NewPile[] }): Promise<T | null> {
  for (;;) {
    try {
      const out = await api.post<T>("files", body);
      if (view.phase === "stuck") set({ phase: "sorting", error: null });
      return out;
    } catch (e) {
      if (stop?.signal.aborted) return null; // they stopped it; carry on keeps these
      set({ phase: "stuck", error: asFailure(e, "images-videos/add/send") });
      await wait();
    }
  }
}

function handfuls(files: NewFile[]): NewFile[][] {
  const out: NewFile[][] = [];
  let size = Infinity;
  for (const f of files) {
    const n = f.previews.reduce((t, p) => t + p.dataUrl.length, 0);
    if (size + n > MOST_LETTERS || out.at(-1)!.length >= HANDFUL) { out.push([]); size = 0; }
    out.at(-1)!.push(f);
    size += n;
  }
  return out;
}

async function work() {
  const run = async () => {
    set({ ...IDLE, phase: "ready", total: line.reduce((t, l) => t + l.files.length, 0) });
    let lamp: { release(): Promise<void> } | null = null;
    // Keeps the phone awake while it works. A refusal only means it may doze off.
    try { lamp = (await navigator.wakeLock?.request("screen")) ?? null; } catch { lamp = null; }
    try {
      let before = 0;
      do {
        const job = line.shift() ?? { files: [], source: "upload" as const, faces: false };
        stop = new AbortController();
        await sort(job, before);
        before += job.files.length;
        if (view.left) break;
      } while (line.length);
      line.length = 0;
      set({ phase: "done", name: "" });
    } catch (e) {
      line.length = 0;
      set({ phase: "done", error: asFailure(e, "images-videos/add/sort") });
    } finally {
      stop = null;
      go = null;
      await lamp?.release().catch(() => { /* already let go when the tab was hidden */ });
    }
  };
  // One tab sorts at a time; the others see it is taken.
  if (navigator.locks) {
    await navigator.locks.request(LOCK, { ifAvailable: true }, async (got) => {
      if (got) return run();
      line.length = 0;
      set({ ...IDLE, phase: "done", error: new ApiFailure("Another Shoebox tab is already sorting. Let that one finish first.", "other_tab", 0, { label: "Try again", action: "retry" }) });
    });
  } else await run();
}

async function sort({ files, source, faces }: (typeof line)[number], before: number) {
  // Fetched before sorting, so looking at the pictures needs no network at all.
  const known = faces ? await knownPeople() : [];
  const sent = new Set<string>(), placed = new Set<string>(), clips = new Set<string>();
  const ids: string[] = [];
  const seen = new Map(view.piles.map((p) => [p.id, p]));

  const box = async (upto: number) => {
    const next = files.slice(ids.length, upto), entries = [];
    for (const file of next) {
      const mediaId = await fileId(file);
      ids.push(mediaId);
      if (!uploader.items().some((i) => i.mediaId === mediaId)) entries.push({ file, mediaId });
    }
    if (next.length) changeLoose(ids.slice(-next.length));
    if (entries.length) await uploader.add(entries);
  };
  const deliver = async (batch: NewFile[], piles: NewPile[]): Promise<boolean> => {
    // A clip and its pile have to arrive together: on its own, a clip counts as picked by hand and is approved.
    const queue = handfuls(batch);
    do {
      const files = queue.shift() ?? [];
      const here = new Set(files.map((f) => f.id));
      for (let first = true; ; first = false) {
        // Only what is new in each pile, one piece per pile, and never more than the server takes at once.
        const some: NewPile[] = [];
        for (const p of piles) {
          const items = p.items.filter((i) => !placed.has(i.mediaId) && (sent.has(i.mediaId) || here.has(i.mediaId))).slice(0, 400);
          if (!items.length || some.length >= 90) continue;
          items.forEach((i) => placed.add(i.mediaId));
          some.push({ ...p, items });
        }
        if (!some.length && !(first && files.length)) break;
        const out = await send<{ piles: PileView[] }>({ files: first ? files : [], piles: some });
        if (!out) return false;
        if (first) here.forEach((id) => sent.add(id));
        for (const v of out.piles) seen.set(v.id, { id: v.id, label: v.label, count: v.count });
        changeLoose([], some.flatMap((p) => p.items.map((x) => x.mediaId)));
        if (some.length) set({ piles: [...seen.values()].sort((x, y) => y.count - x.count) });
      }
    } while (queue.length);
    return true;
  };

  let last: SortUpdate | null = null;
  if (files.length) {
    await box(HANDFUL);
    set({ phase: view.phase === "pausing" ? "pausing" : "sorting" });
    const doubles = view.doubles, problems = view.problems;
    const step = (p: { done: number; name: string }) => set({ done: before + p.done, name: p.name });
    for await (const u of sortFiles(files, step, { faceGrouping: faces, known, signal: stop!.signal, source })) {
      last = u;
      set({ done: before + u.done, doubles: doubles + u.doubles, problems: [...problems, ...u.problems], fragile: !u.resumable });
      if (u.done > ids.length) await box(u.done);
      // Photos wait for "Not sure" until the end, as they may still find a face. Clips have no faces, so they go now.
      u.files.forEach((f) => { if (f.kind === "video") clips.add(f.id); });
      const piles = u.piles.map((p) => (p.label === NOT_SURE && p.kind === "other" ? { ...p, items: p.items.filter((i) => clips.has(i.mediaId)) } : p));
      const ok = await deliver(u.files, piles);
      if (!ok || u.stopped) break;
      if (u.done < u.total) await box(u.done + HANDFUL);
      if (view.phase === "pausing") { set({ phase: "paused" }); await wait(); if (!stop!.signal.aborted) set({ phase: "sorting" }); }
    }
  }

  if (last?.stopped || stop?.signal.aborted) {
    // Not looked at: let go of the copies, so a stopped sort leaves nothing behind.
    const store = sortStore(idbKv());
    for (const id of ids) if (!sent.has(id) && !(await store.file(id))) { await uploader.cancel(id); changeLoose([], [id]); }
    set({ left: { reason: last?.stopped?.reason ?? "canceled", count: last?.stopped?.notAdded ?? files.length - (last?.done ?? 0) } });
  }
  await tidy(sent, known, deliver);
}

/** Everything looked at but in no pile yet, this time or before a tab was closed. */
async function tidy(sent: Set<string>, known: Awaited<ReturnType<typeof knownPeople>>, deliver: (f: NewFile[], p: NewPile[]) => Promise<boolean>) {
  const store = sortStore(idbKv());
  const recs = [];
  for (const id of readLoose()) {
    const r = await store.file(id);
    if (r) recs.push(r);
    else if (!(await store.queue()).some((q) => q.id === id)) changeLoose([], [id]);
  }
  if (!recs.length) return;
  const late: NewFile[] = [];
  for (const r of recs) if (!sent.has(r.id)) late.push({ ...r.file, previews: await store.previews(r.id) });
  const state = await store.state();
  const { piles } = buildPiles(recs, await store.faces(), known, state);
  await store.putState(state);
  stop = new AbortController(); // a stopped sort still puts away what it had already looked at
  if (await deliver(late, piles)) changeLoose([], recs.map((r) => r.id));
  else reportCaught(new Error("sorted photos were not filed"), "images-videos/add/tidy");
}
