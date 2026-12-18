"use client";

// ---------------------------------------------------------------------------
// The browser's side of Motion Lab's storage.
//
// Every call here is honest about failing: the project lives on THIS DEVICE
// first (localStorage), and the server is where it goes so the owner's phone
// sees it too. A save that cannot reach the server is reported as exactly
// that — "saved here, not yet on your other devices" — and never as success,
// and never as a lost project either.
// ---------------------------------------------------------------------------

import { reportCaught } from "@/lib/site-errors/client";
import type { MotionProject, ProjectSummary, RenderJob } from "./types";

const LOCAL = "motion-lab:v1";
const CURRENT = "motion-lab:current";

const plain = (e: unknown, fallback: string) => (e instanceof Error && e.message ? e.message : fallback);

async function asJson<T>(res: Response, what: string): Promise<T> {
  const data = (await res.json().catch(() => null)) as ({ error?: string } & Record<string, unknown>) | null;
  if (!data) throw new Error(`${what} came back as something other than an answer (status ${res.status}).`);
  if (!res.ok) throw new Error(String(data.error ?? `${what} failed (status ${res.status}).`));
  return data as T;
}

// --- this device -----------------------------------------------------------

/** The project kept on this device, whatever the server says. */
export function loadLocalProject(id: string): MotionProject | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(`${LOCAL}:${id}`);
    return raw ? (JSON.parse(raw) as MotionProject) : null;
  } catch {
    return null;
  }
}

/** Keeps the project on this device. Returns false when there is no room. */
export function saveLocalProject(p: MotionProject): boolean {
  if (typeof window === "undefined") return false;
  try {
    window.localStorage.setItem(`${LOCAL}:${p.id}`, JSON.stringify(p));
    return true;
  } catch {
    // Quota. Drop the Compare take, which is the big optional half, and retry
    // once — losing "before" beats losing the project.
    try {
      window.localStorage.setItem(`${LOCAL}:${p.id}`, JSON.stringify({ ...p, previous: null }));
      return true;
    } catch {
      return false;
    }
  }
}

export function forgetLocalProject(id: string): void {
  try {
    window.localStorage.removeItem(`${LOCAL}:${id}`);
  } catch {
    /* nothing to forget */
  }
}

export function lastOpened(): string | null {
  try {
    return window.localStorage.getItem(CURRENT);
  } catch {
    return null;
  }
}

export function rememberOpened(id: string): void {
  try {
    window.localStorage.setItem(CURRENT, id);
  } catch {
    /* a reload will land on the newest project instead */
  }
}

// --- the server ------------------------------------------------------------

export async function listProjects(signal?: AbortSignal): Promise<ProjectSummary[]> {
  const res = await fetch("/api/motion-lab", { signal });
  const data = await asJson<{ items: ProjectSummary[] }>(res, "Your project list");
  return data.items ?? [];
}

export async function fetchProject(id: string, signal?: AbortSignal): Promise<MotionProject | null> {
  const res = await fetch(`/api/motion-lab?id=${encodeURIComponent(id)}`, { signal });
  if (res.status === 404) return null;
  const data = await asJson<{ project: MotionProject }>(res, "That project");
  return data.project ?? null;
}

export async function saveProject(p: MotionProject): Promise<{ onThisDevice: boolean; onTheServer: boolean; note: string }> {
  const onThisDevice = saveLocalProject(p);
  try {
    const res = await fetch("/api/motion-lab", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ project: p }),
    });
    await asJson<{ ok: true }>(res, "Saving");
    return { onThisDevice, onTheServer: true, note: "" };
  } catch (e) {
    reportCaught(e, "motion-lab/save");
    return {
      onThisDevice,
      onTheServer: false,
      note: onThisDevice
        ? `Saved on this device. It is not on your other devices yet — ${plain(e, "the server didn't answer")}`
        : `Could not save: ${plain(e, "the server didn't answer")}, and this device is out of room too. Export what you have before closing the tab.`,
    };
  }
}

export async function removeProject(id: string): Promise<void> {
  forgetLocalProject(id);
  const res = await fetch(`/api/motion-lab?id=${encodeURIComponent(id)}`, { method: "DELETE" });
  await asJson<{ ok: true }>(res, "Removing it");
}

// --- the song --------------------------------------------------------------

/**
 * Puts the song where every device can reach it.
 *
 * Deployed, that is a one-time signed PUT straight to Storage; locally it is a
 * post to the route. Returns the storage key, or "" with a reason the caller
 * shows as a note — the project still works on this device without it.
 */
export async function uploadSong(projectId: string, file: File, onProgress?: (frac: number) => void): Promise<{ key: string; note: string }> {
  try {
    const res = await fetch("/api/motion-lab/audio", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ op: "start", projectId }),
    });
    const start = await asJson<{ key: string; url?: string; local?: boolean; limitBytes?: number }>(res, "Storing the song");

    if (start.url) {
      onProgress?.(0.1);
      const put = await fetch(start.url, { method: "PUT", headers: { "Content-Type": file.type || "audio/mpeg" }, body: file });
      if (!put.ok) throw new Error(`Storage refused the upload (status ${put.status}).`);
      onProgress?.(1);
      return { key: start.key, note: "" };
    }

    // Same cap as the video: a page cannot post more than the route will take.
    if (start.limitBytes && file.size > start.limitBytes) {
      return {
        key: "",
        note: `The song stays on this device — it is ${(file.size / 1e6).toFixed(0)} MB and this site has no audio storage set up, so it will not follow you to another device. Everything here works as normal.`,
      };
    }

    const form = new FormData();
    form.set("projectId", projectId);
    form.set("file", file);
    const sent = await fetch("/api/motion-lab/audio", { method: "POST", body: form });
    await asJson<{ ok: true }>(sent, "Storing the song");
    onProgress?.(1);
    return { key: start.key, note: "" };
  } catch (e) {
    reportCaught(e, "motion-lab/upload-song");
    return { key: "", note: `The song stayed on this device — ${plain(e, "it couldn't be stored")}` };
  }
}

export const songUrl = (projectId: string) => `/api/motion-lab/audio?id=${encodeURIComponent(projectId)}`;

export async function songIsStored(projectId: string): Promise<boolean> {
  try {
    const res = await fetch(`/api/motion-lab/audio?id=${encodeURIComponent(projectId)}&check=1`);
    const data = await asJson<{ ready: boolean }>(res, "Checking the song");
    return Boolean(data.ready);
  } catch {
    return false;
  }
}

// --- the finished video ----------------------------------------------------

/** Keeps an export so Render history is the same list on the owner's phone. */
export async function uploadRender(projectId: string, render: RenderJob, blob: Blob): Promise<{ url: string; note: string }> {
  try {
    const res = await fetch("/api/motion-lab/render", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ op: "start", projectId, renderId: render.id }),
    });
    const start = await asJson<{ key: string; url?: string; local?: boolean; limitBytes?: number }>(res, "Storing the video");

    // Decline before sending rather than failing after: this site has no object
    // store configured, so the bytes would go through a route that truncates
    // them.
    if (start.local && start.limitBytes && blob.size > start.limitBytes) {
      return {
        url: "",
        note: `The video is on this device and the download worked. It is not in Render history on your other devices because this site has no video storage set up, and ${(blob.size / 1e6).toFixed(0)} MB is over the ${Math.round(start.limitBytes / 1e6)} MB a page can post without it.`,
      };
    }

    if (start.url) {
      const put = await fetch(start.url, { method: "PUT", headers: { "Content-Type": blob.type || "video/mp4" }, body: blob });
      if (!put.ok) throw new Error(`Storage refused the upload (status ${put.status}).`);
    } else {
      const form = new FormData();
      form.set("projectId", projectId);
      form.set("renderId", render.id);
      form.set("file", blob, `${render.id}.${render.format}`);
      const sent = await fetch("/api/motion-lab/render", { method: "POST", body: form });
      await asJson<{ ok: true }>(sent, "Storing the video");
    }
    return { url: renderUrl(projectId, render.id), note: "" };
  } catch (e) {
    reportCaught(e, "motion-lab/upload-render");
    return { url: "", note: `The file downloaded fine; it just isn't in Render history on your other devices — ${plain(e, "it couldn't be stored")}` };
  }
}

export const renderUrl = (projectId: string, renderId: string) =>
  `/api/motion-lab/render?id=${encodeURIComponent(projectId)}&render=${encodeURIComponent(renderId)}`;

export const renderDownloadUrl = (projectId: string, renderId: string, name: string) =>
  `${renderUrl(projectId, renderId)}&download=${encodeURIComponent(name)}`;
