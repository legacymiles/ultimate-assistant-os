"use client";

// ---------------------------------------------------------------------------
// Video Director Chat in the browser: the routes, and the render → file → look
// path every clip takes. Rendering reuses the Studio's runRender (the studio
// bridge on the owner's GPU — free and local); nothing here renders by itself.
// ---------------------------------------------------------------------------

import { bridgeStatus, runRender, type CharacterRef, type RenderState } from "@/lib/studio/render";
import { filmstrip, frameAt } from "@/lib/studio/video-swap/frame";
import { reportCaught } from "@/lib/site-errors/client";
import type { DirectorWorkflow, LabFolder, Production, ProductionSummary } from "./types";

async function json<T>(res: Response): Promise<T> {
  const where = `video-director ${new URL(res.url || "http://x/unknown").pathname}`;
  const data = (await res.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!data) {
    // A crash page, a memory kill or a timeout: the only place that ever sees it is here.
    const e = new Error(res.status === 504 ? "That took too long and the site gave up. Try again." : `The site answered ${res.status}.`);
    reportCaught(`not JSON, status ${res.status}`, where);
    throw e;
  }
  if (!res.ok) {
    if (res.status >= 500) reportCaught(`${res.status}: ${data.error ?? ""}`, where);
    throw Object.assign(new Error(data.error ?? `The site answered ${res.status}.`), { data });
  }
  // A streamed slow step that failed still arrives as 200, with failed:true.
  if ((data as { failed?: boolean }).failed) {
    reportCaught(data.error ?? "failed", where);
    throw Object.assign(new Error(data.error ?? "That couldn't be done."), { data });
  }
  return data;
}

const post = (url: string, b: unknown) => fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(b) });

export const api = {
  workflows: () => fetch("/api/video-director/workflows").then((r) => json<{ workflows: DirectorWorkflow[] }>(r)),
  author: (sentence: string) =>
    post("/api/video-director/workflows", { action: "author", sentence }).then((r) => json<{ workflow: DirectorWorkflow; research: { title: string; url: string }[]; filled: string[]; by: "ai" | "starter" }>(r)),
  removeWorkflow: (id: string) => post("/api/video-director/workflows", { action: "delete", id }).then((r) => json<{ ok: true }>(r)),
  productions: () => fetch("/api/video-director/projects").then((r) => json<{ items: ProductionSummary[] }>(r)),
  production: (id: string) => fetch(`/api/video-director/projects?id=${encodeURIComponent(id)}`).then((r) => json<{ production: Production }>(r)),
  save: (production: Production) => post("/api/video-director/projects", { production }).then((r) => json<{ production: Production }>(r)),
  remove: (id: string) => fetch(`/api/video-director/projects?id=${encodeURIComponent(id)}`, { method: "DELETE" }).then((r) => json<{ ok: true }>(r)),
  lab: (wf: string) => fetch(`/api/video-director/lab?wf=${encodeURIComponent(wf)}`).then((r) => json<{ folder: LabFolder }>(r)),
  labAction: <T = { folder: LabFolder }>(b: Record<string, unknown>) => post("/api/video-director/lab", b).then((r) => json<T>(r)),
  reverse: <T>(b: Record<string, unknown>) => post("/api/video-director/reverse", b).then((r) => json<T>(r)),
};

export const mediaUrl = (key: string) => `/api/video-director/media?key=${encodeURIComponent(key)}`;

/** File one blob in the app's storage: a signed PUT when Storage is set up, else this machine. */
export async function storeFile(scope: "lab" | "prod", folder: string, name: string, file: Blob): Promise<string> {
  const signed = await post("/api/video-director/media", { action: "sign", scope, folder, name }).then((r) => json<{ url: string | null; key: string }>(r));
  if (signed.url) {
    const put = await fetch(signed.url, { method: "PUT", headers: { "Content-Type": file.type || "application/octet-stream" }, body: file });
    if (!put.ok) throw new Error("The clip couldn't be uploaded to storage.");
    return signed.key;
  }
  const form = new FormData();
  form.set("scope", scope);
  form.set("folder", folder);
  form.set("name", name);
  form.set("file", file);
  return (await fetch("/api/video-director/media", { method: "POST", body: form }).then((r) => json<{ key: string }>(r))).key;
}

/** A small data-URL picture of a file the owner picked, for previews and references. */
export function shrinkImage(file: File, edge = 640, quality = 0.84): Promise<string> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const s = Math.min(1, edge / Math.max(img.width, img.height));
      const c = document.createElement("canvas");
      c.width = Math.round(img.width * s);
      c.height = Math.round(img.height * s);
      c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL("image/jpeg", quality));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error(`${file.name} isn't a picture this browser can read.`));
    };
    img.src = url;
  });
}

export interface ShotJob {
  id: string;
  title: string;
  prompt: string;
  durationSec: number;
  aspect: string;
}

export interface ShotResult {
  id: string;
  ok: boolean;
  error?: string;
  blob?: Blob;
  url?: string;
}

export interface ShotRefs {
  subjects: string[];
  characters: CharacterRef[];
}

/**
 * Render shots on the owner's GPU through the Studio's render path, each shot
 * with its OWN references (its cast's faces, then the pictures it uses), so a
 * two-hander never borrows a face from another scene. The bridge queues them.
 */
export async function renderShots(jobs: (ShotJob & { refs: ShotRefs })[], onState: (s: RenderState[]) => void): Promise<ShotResult[]> {
  const states: RenderState[][] = jobs.map(() => []);
  const results = await Promise.all(
    jobs.map(async (j, i) => {
      for (let attempt = 0; attempt < 2; attempt++) {
      if (attempt) {
        // The renderer fell over mid-batch (it runs out of memory on long batches).
        // Wait for it to come back — up to 4 minutes — and try this shot once more.
        let back = false;
        for (let k = 0; k < 16 && !back; k++) {
          await new Promise((r) => setTimeout(r, 15_000));
          back = (await bridgeStatus().catch(() => ({ ok: false }))).ok;
        }
        if (!back) break;
        states[i] = [{ id: j.id, title: j.title, medium: "video", status: "rendering" }];
        onState(states.flat());
      }
      try {
        await runRender(
          { medium: "video", engine: "local", jobs: [{ title: j.title, prompt: j.prompt, duration_sec: j.durationSec, aspect_ratio: j.aspect, use_references: j.refs.subjects.length + j.refs.characters.length > 0 }] },
          { subjects: j.refs.subjects, characters: j.refs.characters },
          (s) => {
            states[i] = s;
            onState(states.flat());
          },
        );
      } catch (e) {
        states[i] = [{ id: j.id, title: j.title, medium: "video", status: "error", error: e instanceof Error ? e.message : "It failed." }];
        onState(states.flat());
      }
      if (states[i][0]?.status === "done") break;
      }
      const s = states[i][0];
      if (s?.status !== "done") reportCaught(`shot ${j.title}: ${s?.error ?? "the render didn't finish"}`, "video-director/render");
      return s?.status === "done" ? { id: j.id, ok: true, blob: s.blob, url: s.url } : { id: j.id, ok: false, error: s?.error ?? "The render didn't finish." };
    }),
  );
  return results;
}

/** The frames a reviewer looks at, and a poster for the card. */
export async function looksOf(url: string): Promise<{ frames: string[]; poster: string }> {
  const frames = await filmstrip(url, 8, 384);
  const poster = await frameAt(url, 0.4, 320).catch(() => frames[2] ?? "");
  return { frames, poster };
}

export function newId(prefix: string): string {
  return `${prefix}-${crypto.randomUUID().replace(/-/g, "").slice(0, 12)}`;
}
