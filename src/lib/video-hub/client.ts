"use client";

// ---------------------------------------------------------------------------
// The hub in the browser: one copy of its records for every screen and for
// Jarvis, and the jobs that keep the library and registry honest.
//
//   · filing    every finished Studio video becomes a library record by itself,
//               and its bytes go to storage so any device, and the posting
//               queue, can reach them
//   · testing   a registry render test is a real render on the owner's PC,
//               decoded and measured here before it may count as a pass
// ---------------------------------------------------------------------------

import { create } from "zustand";
import { api } from "@/components/social-personas/api";
import { boardNow, mutatePersona } from "@/components/social-personas/useBoard";
import { getBlob, listGallery, onGalleryChange, saveToGallery, type GalleryItem } from "@/lib/studio/gallery";
import { bridgeStatus, runRender, type RenderState } from "@/lib/studio/render";
import { insightLines } from "./analytics";
import type { HubItem } from "./catalog";
import { recordFromGallery } from "./library";
import type { ChannelConfig, ChannelProfile, HubIdea, HubSnapshot, Recipe, VideoRecord } from "./types";
import { EMPTY_REGISTRY } from "./types";
import type { Persona } from "@/lib/social-personas/types";

export interface DeckLoad {
  nonce: number;
  recipe: Recipe;
  prompt: string;
  channelId?: string | null;
  ideaId?: string;
  draftId?: string;
}

export interface TestRun {
  id: string;
  name: string;
  note: string;
  phase: "queued" | "checking" | "writing" | "rendering" | "saving" | "done" | "failed";
}

interface HubState extends HubSnapshot {
  loaded: boolean;
  error: string | null;
  /** Channels writing ideas right now. */
  thinking: string[];
  /** A video being put into storage, 0–1. */
  filing: { id: string; title: string; progress: number } | null;
  tests: TestRun[];
  /** What the command deck should pick up next. */
  deck: DeckLoad | null;
}

export const useHub = create<HubState>(() => ({
  channels: [],
  ideas: [],
  videos: [],
  registry: EMPTY_REGISTRY,
  ai: false,
  storage: false,
  persistence: null,
  loaded: false,
  error: null,
  thinking: [],
  filing: null,
  tests: [],
  deck: null,
}));

const set = useHub.setState;
const get = useHub.getState;

export type Out<T> = { ok: true; data: T } | { ok: false; error: string };

async function call<T>(path: string, body?: unknown): Promise<Out<T>> {
  try {
    const res = await fetch(`/api/video-hub${path}`, body === undefined ? { cache: "no-store" } : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const json = (await res.json().catch(() => null)) as (T & { error?: string }) | null;
    if (!res.ok || !json) return { ok: false, error: json?.error || (res.status === 401 ? "Sign in to use Video Studio." : `That didn't go through (${res.status}). Try again.`) };
    return { ok: true, data: json };
  } catch {
    return { ok: false, error: "Couldn't reach Jarvis. Check your connection and try again." };
  }
}

export async function loadHub(): Promise<void> {
  const r = await call<HubSnapshot>("");
  if (r.ok) set({ ...r.data, loaded: true, error: null });
  else set({ loaded: true, error: r.error });
}

// --- channels and ideas ------------------------------------------------------------

export function profileOf(p: Persona): ChannelProfile {
  return { name: p.name, niche: p.niche, audience: p.audience, tone: p.tone, aboutMe: p.aboutMe.slice(0, 4000), avoid: p.avoid, contentTypes: p.contentTypes, insights: insightLines(p, get().videos) };
}

export async function saveChannel(id: string, patch: Partial<ChannelConfig>): Promise<Out<unknown>> {
  const p = boardNow().personas.find((x) => x.id === id);
  const r = await call<{ channels: ChannelConfig[] }>("", { action: "channel", id, patch: { ...patch, ...(p ? { profile: profileOf(p) } : {}) } });
  if (r.ok) set({ channels: r.data.channels });
  return r;
}

export async function removeChannel(id: string): Promise<Out<unknown>> {
  const r = await call<{ channels: ChannelConfig[] }>("", { action: "channel-remove", id });
  if (r.ok) set({ channels: r.data.channels });
  return r;
}

export async function generateIdeas(channelId: string, opts: { count?: number; direction?: string; by?: "owner" | "jarvis" } = {}): Promise<Out<{ ideas: HubIdea[] }>> {
  if (get().thinking.includes(channelId)) return { ok: false, error: "It's already writing ideas for that channel." };
  set({ thinking: [...get().thinking, channelId] });
  // What the channel's numbers say goes with the ask, so it is never a visit old.
  await saveChannel(channelId, {});
  const r = await call<{ ideas: HubIdea[] }>("/generate", { channelId, ...opts });
  set({ thinking: get().thinking.filter((x) => x !== channelId) });
  await loadHub();
  return r;
}

/** Timers that came due while this page is open; the scheduler covers the rest. */
export async function runDueNow(): Promise<number> {
  const r = await call<{ made: number }>("/generate", { due: true });
  if (r.ok && r.data.made) await loadHub();
  return r.ok ? r.data.made : 0;
}

export async function setIdea(id: string, status: HubIdea["status"], draftId?: string): Promise<Out<unknown>> {
  const before = get().ideas;
  set({ ideas: before.map((i) => (i.id === id ? { ...i, status, ...(draftId ? { draftId } : {}) } : i)) });
  const r = await call<{ ideas: HubIdea[] }>("", { action: "idea", id, status, draftId });
  set({ ideas: r.ok ? r.data.ideas : before });
  return r;
}

export async function editIdea(id: string, patch: Partial<Pick<HubIdea, "title" | "hook" | "story" | "recipe">>): Promise<Out<unknown>> {
  const r = await call<{ ideas: HubIdea[] }>("", { action: "idea-edit", id, ...patch });
  if (r.ok) set({ ideas: r.data.ideas });
  return r;
}

export function loadDeck(d: Omit<DeckLoad, "nonce">): void {
  set({ deck: { ...d, nonce: Date.now() } });
}

// --- library -------------------------------------------------------------------------

export const mediaUrl = (key: string, download?: string) => `/api/video-hub/media?key=${encodeURIComponent(key)}${download ? `&download=${encodeURIComponent(download)}` : ""}`;

export const posterOf = (v: VideoRecord): string | null => (v.posterKey ? mediaUrl(v.posterKey) : (v.poster ?? listGallery().find((g) => g.id === v.id)?.poster ?? null));

/** Something a <video> can play: this device's copy, else the stored one. Revoke blob: URLs when done. */
export async function playableUrl(v: VideoRecord): Promise<string | null> {
  const blob = await getBlob(v.id);
  if (blob) return URL.createObjectURL(blob);
  return v.mediaKey ? mediaUrl(v.mediaKey) : null;
}

export async function sendVideos(videos: VideoRecord[]): Promise<Out<{ videos: VideoRecord[] }>> {
  const r = await call<{ videos: VideoRecord[] }>("", { action: "videos", videos });
  if (r.ok) set({ videos: r.data.videos });
  return r;
}

export async function editVideo(id: string, patch: Partial<VideoRecord>): Promise<Out<unknown>> {
  const r = await call<{ videos: VideoRecord[] }>("", { action: "video", id, patch });
  if (r.ok) set({ videos: r.data.videos });
  return r;
}

/** Takes it out of the library and deletes its stored copy. The caller has asked first. */
export async function removeVideo(v: VideoRecord): Promise<Out<unknown>> {
  const r = await call<{ videos: VideoRecord[] }>("", { action: "video-remove", id: v.id });
  if (!r.ok) return r;
  set({ videos: r.data.videos });
  for (const k of [v.mediaKey, v.posterKey]) if (k) await fetch(mediaUrl(k), { method: "DELETE" }).catch(() => null);
  return r;
}

export interface Probe {
  seconds: number;
  width: number;
  height: number;
  black: boolean;
}

/** Decode a clip: how long it really is, and whether there is a picture in it. */
export async function probe(blob: Blob): Promise<Probe | null> {
  const url = URL.createObjectURL(blob);
  const v = document.createElement("video");
  v.muted = true;
  v.playsInline = true;
  v.preload = "auto";
  try {
    const ready = await new Promise<boolean>((res) => {
      v.onloadeddata = () => res(true);
      v.onerror = () => res(false);
      setTimeout(() => res(v.readyState >= 2), 15_000);
      v.src = url;
    });
    if (!ready || !v.videoWidth) return null;
    let seconds = v.duration;
    if (!Number.isFinite(seconds)) {
      // MediaRecorder files carry no duration until they are sought past the end.
      await new Promise<void>((res) => {
        v.ondurationchange = () => Number.isFinite(v.duration) && res();
        setTimeout(res, 4000);
        v.currentTime = 1e6;
      });
      seconds = v.duration;
    }
    let brightest = 0;
    for (const at of [0.15, 0.5, 0.85]) {
      await new Promise<void>((res) => {
        v.onseeked = () => res();
        setTimeout(res, 4000);
        v.currentTime = (Number.isFinite(seconds) ? seconds : 1) * at;
      });
      const c = document.createElement("canvas");
      c.width = c.height = 24;
      const ctx = c.getContext("2d", { willReadFrequently: true });
      if (!ctx) break;
      ctx.drawImage(v, 0, 0, 24, 24);
      const { data } = ctx.getImageData(0, 0, 24, 24);
      let sum = 0;
      for (let i = 0; i < data.length; i += 4) sum += data[i] + data[i + 1] + data[i + 2];
      brightest = Math.max(brightest, sum / (data.length / 4) / 3);
    }
    return { seconds: Number.isFinite(seconds) ? seconds : 0, width: v.videoWidth, height: v.videoHeight, black: brightest < 6 };
  } catch {
    return null;
  } finally {
    v.removeAttribute("src");
    URL.revokeObjectURL(url);
  }
}

/** A few frames in time order, small, for the check that looks at the clip. */
async function framesOf(blob: Blob, n = 6): Promise<string[]> {
  const url = URL.createObjectURL(blob);
  const v = document.createElement("video");
  v.muted = true;
  v.playsInline = true;
  v.preload = "auto";
  const out: string[] = [];
  try {
    await new Promise<void>((res, rej) => {
      v.onloadeddata = () => res();
      v.onerror = () => rej(new Error("unplayable"));
      setTimeout(() => rej(new Error("slow")), 15_000);
      v.src = url;
    });
    const k = Math.min(1, 512 / Math.max(v.videoWidth, v.videoHeight));
    for (let i = 0; i < n; i += 1) {
      await new Promise<void>((res) => {
        v.onseeked = () => res();
        setTimeout(res, 4000);
        v.currentTime = v.duration * ((i + 0.5) / n);
      });
      const c = document.createElement("canvas");
      c.width = Math.round(v.videoWidth * k);
      c.height = Math.round(v.videoHeight * k);
      c.getContext("2d")!.drawImage(v, 0, 0, c.width, c.height);
      out.push(c.toDataURL("image/jpeg", 0.72));
    }
  } catch {
    // Too few frames: the server says the clip couldn't be read, and it doesn't pass.
  } finally {
    v.removeAttribute("src");
    URL.revokeObjectURL(url);
  }
  return out;
}

async function smallPoster(src: string): Promise<{ dataUrl: string; blob: Blob } | null> {
  try {
    const img = new Image();
    img.src = src;
    await img.decode();
    const k = Math.min(1, 320 / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(img.naturalWidth * k));
    c.height = Math.max(1, Math.round(img.naturalHeight * k));
    c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
    const dataUrl = c.toDataURL("image/jpeg", 0.72);
    return { dataUrl, blob: await (await fetch(dataUrl)).blob() };
  } catch {
    return null;
  }
}

const ext = (mime: string) => (/webm/.test(mime) ? "webm" : /quicktime/.test(mime) ? "mov" : "mp4");
const uploadable = (mime: string) => (/webm/.test(mime) ? "video/webm" : /quicktime/.test(mime) ? "video/quicktime" : "video/mp4");

/** File one gallery clip: the record first, so it is never lost, then its bytes. */
export async function fileClip(item: GalleryItem): Promise<VideoRecord | null> {
  const blob = await getBlob(item.id);
  const have = get().videos.find((v) => v.id === item.id);
  let rec = have ?? recordFromGallery(item, item.hub ?? {});
  if (blob && !rec.durationSec) {
    const p = await probe(blob);
    if (p) rec = { ...rec, durationSec: p.seconds, width: p.width, height: p.height };
  }
  const poster = item.poster && !rec.posterKey ? await smallPoster(item.poster) : null;
  if (poster) rec = { ...rec, poster: poster.dataUrl };
  const r = await sendVideos([rec]);
  if (!r.ok) return null;
  if (!r.data.videos.some((v) => v.id === rec.id)) {
    // Deleted from the library on another device: not filed, and not uploaded again.
    gone.add(rec.id);
    return null;
  }
  if (blob && !rec.mediaKey && (get().storage || /^(localhost|127\.)/.test(location.hostname))) {
    set({ filing: { id: rec.id, title: rec.title, progress: 0 } });
    const type = uploadable(item.mime);
    const up = await api.upload(new File([blob], `${rec.id}.${ext(item.mime)}`, { type }), (progress) => set({ filing: { id: rec.id, title: rec.title, progress } }));
    if (up.ok) {
      rec = { ...rec, mediaKey: up.media.key, bytes: blob.size, mime: type };
      if (poster) {
        const pu = await api.upload(new File([poster.blob], `${rec.id}.jpg`, { type: "image/jpeg" }));
        if (pu.ok) rec = { ...rec, posterKey: pu.media.key };
      }
      await sendVideos([rec]);
    }
    set({ filing: null });
  }
  return get().videos.find((v) => v.id === item.id) ?? rec;
}

/** Clips the library refused because the owner deleted them there. */
const gone = new Set<string>();
let filingNow = false;
let again = false;

/** Bring the library up to date with this device's gallery. One pass at a time. */
export async function fileGallery(): Promise<void> {
  if (filingNow) {
    again = true;
    return;
  }
  filingNow = true;
  try {
    do {
      again = false;
      const known = new Map(get().videos.map((v) => [v.id, v]));
      const canStore = get().storage || /^(localhost|127\.)/.test(location.hostname);
      for (const item of listGallery()) {
        if (item.medium !== "video" || gone.has(item.id)) continue;
        const v = known.get(item.id);
        if (v && (v.mediaKey || !canStore)) continue;
        if (!v || (await getBlob(item.id))) await fileClip(item);
      }
    } while (again);
  } finally {
    filingNow = false;
  }
}

/** A finished video from anywhere, into the gallery and the library. */
export async function importVideo(file: File, extra: { channelId?: string | null; title?: string } = {}): Promise<Out<VideoRecord>> {
  if (!/^video\/(mp4|webm|quicktime)$/.test(file.type)) return { ok: false, error: "Add an MP4, MOV or WebM video." };
  const p = await probe(file);
  if (!p) return { ok: false, error: "That file wouldn't play, so it wasn't added." };
  const item = await saveToGallery(file, { medium: "video", title: extra.title || file.name.replace(/\.[^.]+$/, ""), prompt: "", workflows: [], spec: "", hub: { source: "upload", channelId: extra.channelId ?? null } });
  if (!item) return { ok: false, error: "That file is empty." };
  const rec = await fileClip(item);
  return rec ? { ok: true, data: rec } : { ok: false, error: "It's on this device, but the library couldn't be updated. It'll file itself next time this page opens." };
}

/** Make a library video the one its planned post goes out with. */
export function assignVideo(v: VideoRecord, personaId: string, draftId: string): Out<null> {
  if (!v.mediaKey) return { ok: false, error: "This video is only on the device that made it. Open Video Studio there once so it can be stored." };
  mutatePersona(personaId, (p) => ({
    ...p,
    drafts: p.drafts.map((d) =>
      d.id === draftId
        ? { ...d, videoId: v.id, media: { key: v.mediaKey!, name: `${v.title}.${ext(v.mime)}`, size: v.bytes, type: v.mime }, stage: d.stage === "posted" || d.stage === "scheduled" ? d.stage : "ready", recipe: d.recipe ?? v.recipe, updatedAt: new Date().toISOString() }
        : d,
    ),
  }));
  void editVideo(v.id, { channelId: personaId, draftId });
  return { ok: true, data: null };
}

// --- registry ------------------------------------------------------------------------

export async function reg<T = { registry: HubSnapshot["registry"] }>(action: string, id: string, extra: Record<string, unknown> = {}): Promise<Out<T>> {
  const r = await call<T & { registry?: HubSnapshot["registry"] }>("/registry", { action, id, ...extra });
  if (r.ok && r.data.registry) set({ registry: r.data.registry });
  return r;
}

const step = (id: string, p: Partial<TestRun>) => set({ tests: get().tests.map((t) => (t.id === id ? { ...t, ...p } : t)) });

let testChain: Promise<unknown> = Promise.resolve();

/** Queue a real test. They run one at a time: there is one GPU. */
export function testItem(item: HubItem): void {
  if (get().tests.some((t) => t.id === item.id && t.phase !== "done" && t.phase !== "failed")) return;
  set({ tests: [...get().tests.filter((t) => t.id !== item.id), { id: item.id, name: item.name, note: "Waiting its turn", phase: "queued" }] });
  testChain = testChain.then(() => runTest(item)).catch((e) => step(item.id, { phase: "failed", note: e instanceof Error ? e.message : "It failed." }));
}

async function runTest(item: HubItem): Promise<void> {
  if (!get().tests.some((t) => t.id === item.id && t.phase === "queued")) return; // cancelled while waiting
  step(item.id, { phase: "checking", note: "Running its checks" });
  const c = await reg("check", item.id);
  if (!c.ok) return step(item.id, { phase: "failed", note: c.error });
  const checks = get().registry.entries[item.id]?.tests.find((t) => t.kind === "checks");
  if (!checks?.ok) return step(item.id, { phase: "failed", note: checks?.detail ?? "Its checks don't pass." });
  if (item.engine === "pc-code" || item.engine === "pc-swap") {
    return step(item.id, { phase: "failed", note: "Checks passed. This one renders on its own screen, so make a video with it once and attach that as its proof." });
  }
  let up = false;
  for (let i = 0; i < 4 && !up; i += 1) {
    up = (await bridgeStatus()).ok;
    if (!up) await new Promise((r) => setTimeout(r, 2000));
  }
  if (!up) {
    return step(item.id, { phase: "failed", note: "Checks passed. The render half needs your PC's renderer: run tools/studio-bridge/install-autostart.cmd once, then test again." });
  }
  step(item.id, { phase: "writing", note: "Writing its test shot" });
  const pr = await reg<{ title: string; prompt: string }>("prompt", item.id);
  if (!pr.ok) return step(item.id, { phase: "failed", note: pr.error });
  await reg("start", item.id);
  step(item.id, { phase: "rendering", note: "Rendering 5 seconds on your PC" });
  const began = Date.now();
  let last: RenderState | undefined;
  await runRender({ medium: "video", engine: "local", jobs: [{ title: pr.data.title, prompt: pr.data.prompt, duration_sec: 5, aspect_ratio: "16:9", use_references: false }] }, { subjects: [], characters: [] }, (states) => {
    last = states[0];
    if (last?.note) step(item.id, { note: last.note });
  });
  const seconds = Math.round((Date.now() - began) / 1000);
  const fail = async (detail: string) => {
    await reg("render", item.id, { ok: false, detail, seconds, engine: "MiniMax H3 (local)" });
    step(item.id, { phase: "failed", note: detail });
  };
  if (last?.status !== "done" || !last.blob) return fail(last?.error ?? "The render didn't finish.");
  step(item.id, { phase: "saving", note: "Checking the clip" });
  const p = await probe(last.blob);
  if (!p) return fail("The file came back but wouldn't play.");
  if (p.black) return fail("The clip is black all the way through.");
  if (p.seconds < 3) return fail(`The clip is only ${p.seconds.toFixed(1)} s long.`);
  const recipe: Recipe = item.system === "workflow" ? { workflow: item.id, skills: [] } : item.system === "style" ? { style: item.id, skills: [] } : { skills: [item.id] };
  const saved = await saveToGallery(last.blob, { medium: "video", title: pr.data.title, prompt: pr.data.prompt, workflows: [item.name], spec: "Registry test", hub: { source: "test", recipe } });
  const rec = saved ? await fileClip(saved) : null;
  if (!rec) return fail("The clip rendered but couldn't be filed in the library, so it doesn't count yet.");
  step(item.id, { note: "Looking for the skill in the picture" });
  const done = await reg("render", item.id, { ok: true, videoId: rec.id, frames: await framesOf(last.blob), seconds, engine: "MiniMax H3 (local)", detail: `${p.width}x${p.height}, ${p.seconds.toFixed(1)} s, rendered in ${Math.floor(seconds / 60)}m ${seconds % 60}s.` });
  const result = get().registry.entries[item.id]?.tests.find((t) => t.kind === "render");
  step(item.id, !done.ok ? { phase: "failed", note: done.error } : result?.ok ? { phase: "done", note: "Passed. Watch it, then approve it." } : { phase: "failed", note: result?.detail ?? "It didn't pass." });
}

/** A video already made with this entry, offered as its render proof. */
export async function proveWith(item: HubItem, v: VideoRecord): Promise<Out<unknown>> {
  const c = await reg("check", item.id);
  if (!c.ok) return c;
  return reg("render", item.id, { ok: true, owner: true, videoId: v.id, engine: item.engine === "h3" ? "MiniMax H3" : "Your PC", detail: `You chose "${v.title}" as its proof.` });
}

export function clearTest(id: string): void {
  set({ tests: get().tests.filter((t) => t.id !== id) });
}

// --- keeping it live -----------------------------------------------------------------

/** Is this PC's renderer there? Busy rendering it can miss a beat, so only three misses in a row mean off. */
export function watchRenderer(onChange: (s: { ok: boolean; queue?: number }) => void): () => void {
  let alive = true;
  let misses = 0;
  let everOn = false;
  const check = async () => {
    // Mid-render it answers job polls but can miss a health check; the render is the proof it is there.
    const s = get().tests.some((t) => t.phase === "rendering") ? { ok: true } : await bridgeStatus();
    if (!alive) return;
    misses = s.ok ? 0 : misses + 1;
    if (s.ok) everOn = true;
    if (s.ok || !everOn || misses >= 3) onChange(s);
  };
  void check();
  const t = window.setInterval(() => void check(), 15_000);
  return () => {
    alive = false;
    window.clearInterval(t);
  };
}

let started = false;

/** Start the background jobs once per page. */
export function startHub(): () => void {
  void loadHub().then(() => fileGallery());
  const offGallery = onGalleryChange(() => void fileGallery());
  const beat = async () => {
    if (document.visibilityState !== "visible") return;
    await loadHub();
    const now = Date.now();
    if (get().ai && get().channels.some((c) => c.on && (!c.nextRunAt || Date.parse(c.nextRunAt) <= now) && get().ideas.filter((i) => i.channelId === c.id && i.status === "new").length < c.maxWaiting)) await runDueNow();
  };
  const t = window.setInterval(() => void beat(), 60_000);
  const vis = () => document.visibilityState === "visible" && void loadHub();
  document.addEventListener("visibilitychange", vis);
  if (!started) {
    started = true;
    // Give the first load a moment, then catch up on anything due.
    window.setTimeout(() => void beat(), 4000);
  }
  return () => {
    offGallery();
    window.clearInterval(t);
    document.removeEventListener("visibilitychange", vis);
  };
}
