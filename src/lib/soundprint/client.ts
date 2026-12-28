"use client";

// Soundprint's browser half of the wire. Every failure throws a sentence a
// person can read, and is logged (reportCaught) so it is in the error log
// before anyone has to describe it.

import { reportCaught } from "@/lib/site-errors/client";
import type { HearingNotes, SoundprintRecord, SoundprintSummary } from "./types";
import type { ListenClip } from "./measure.client";

async function call<T>(url: string, init: RequestInit, where: string): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, { ...init, headers: { "content-type": "application/json", ...(init.headers ?? {}) } });
  } catch (err) {
    if ((err as Error).name === "AbortError") throw err;
    reportCaught(err, `soundprint/${where}`);
    throw new Error("Couldn't reach the hub — check the connection and try again.");
  }
  // A reply that is not JSON falls through to the reported, worded failure below.
  const data = (await res.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!res.ok || !data) {
    const why = data?.error ?? (res.status === 401 ? "Sign in to use Soundprint." : `The server answered ${res.status}.`);
    reportCaught(new Error(why), `soundprint/${where} ${res.status}`);
    throw new Error(why);
  }
  return data;
}

export const listPrints = () => call<{ items: SoundprintSummary[] }>("/api/soundprint", { method: "GET" }, "list").then((d) => d.items);
export const getPrint = (id: string) => call<{ record: SoundprintRecord }>(`/api/soundprint?id=${encodeURIComponent(id)}`, { method: "GET" }, "open").then((d) => d.record);

function act(action: string, body: Record<string, unknown> = {}) {
  return call<{ record: SoundprintRecord }>("/api/soundprint", { method: "POST", body: JSON.stringify({ action, ...body }) }, action).then((d) => d.record);
}

export const createPrint = () => act("create");
export const putPrint = (r: Pick<SoundprintRecord, "id" | "sources" | "spec" | "chat">) => act("put", { id: r.id, sources: r.sources, spec: r.spec, chat: r.chat });
export const saveVersion = (id: string, note: string) => act("save", { id, note });
export const restoreVersion = (id: string, version: number) => act("restore", { id, version });
export const renamePrint = (id: string, name: string) => act("rename", { id, name });
export const duplicatePrint = (id: string) => act("duplicate", { id });
export const combinePrints = (ids: string[]) => act("combine", { ids });
export const deletePrint = (id: string) => call<{ ok: true }>(`/api/soundprint?id=${encodeURIComponent(id)}`, { method: "DELETE" }, "delete");

/** Store the song itself: straight to Storage with a signed link, or to the route on a laptop with no Storage. */
export async function uploadSong(recordId: string, sourceId: string, file: File): Promise<string> {
  const ext = (file.name.match(/\.([a-z0-9]{2,5})$/i)?.[1] ?? "").toLowerCase() || (file.type.split("/")[1] ?? "bin");
  const start = await call<{ key: string; uploadUrl?: string; local?: boolean }>(
    "/api/soundprint/audio",
    { method: "POST", body: JSON.stringify({ recordId, sourceId, ext, mime: file.type, bytes: file.size }) },
    "audio/start",
  );
  const target = start.uploadUrl ?? `/api/soundprint/audio?key=${encodeURIComponent(start.key)}`;
  let res: Response;
  try {
    res = await fetch(target, { method: "PUT", body: file, headers: { "Content-Type": file.type || "application/octet-stream", "x-upsert": "true" } });
  } catch (err) {
    reportCaught(err, "soundprint/audio/put");
    throw new Error("The song couldn't be uploaded — the connection dropped.");
  }
  if (!res.ok) {
    reportCaught(new Error(`upload ${res.status}`), "soundprint/audio/put");
    throw new Error(`The song couldn't be stored (${res.status}).`);
  }
  return start.key;
}

export const audioUrl = (key: string) => `/api/soundprint/audio?key=${encodeURIComponent(key)}`;

export interface ListenRequest extends ListenClip {
  durationSec: number;
  sections: { label: string; startSec: number; endSec: number }[];
  bpm?: number;
  key?: string;
  question?: string;
  fileName: string;
}

export async function listen(req: ListenRequest, signal?: AbortSignal): Promise<{ hearing: HearingNotes | null; reason?: string }> {
  return call<{ hearing: HearingNotes | null; reason?: string }>("/api/soundprint/listen", { method: "POST", body: JSON.stringify(req), signal }, "listen");
}
