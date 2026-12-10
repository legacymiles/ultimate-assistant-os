"use client";

// ---------------------------------------------------------------------------
// The browser's half: one call per thing a page or the chat needs.
//
// Jarvis chat and Website Studio both go through here, so neither has to know
// that a client project is a Client Review document with two extra fields.
// Claude Code reaches the same server functions through the memory connector.
// ---------------------------------------------------------------------------

import type { ChatMedia } from "@/lib/new-jarvis/chatMedia";
import type { ClientSignal } from "./detect";
import type { ProjectBrief, ProjectReference, WriteSource } from "@/lib/client-review/types";

export interface RoutedProject {
  id: string;
  token: string;
  name: string;
  client: string;
  brief: ProjectBrief | null;
  references: ProjectReference[];
}

export interface RouteAnswer {
  routed: boolean;
  created: boolean;
  needsClient: boolean;
  signal: ClientSignal;
  said: string;
  project: RoutedProject | null;
}

async function call<T>(body: Record<string, unknown>): Promise<T> {
  const res = await fetch("/api/client-projects", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!data) throw new Error(`The website answered ${res.status} with something that was not JSON.`);
  if (typeof data.error === "string") throw new Error(data.error);
  return data;
}

export interface RouteRequest {
  /** The owner's words, read for "this one's for a client" and for who. */
  text?: string;
  forClient?: boolean;
  client?: string;
  name?: string;
  prompt?: string;
  overview?: string;
  repo?: string;
  path?: string;
  previewUrl?: string;
  liveUrl?: string;
  /** An existing website to write to, by id or link. */
  project?: string;
  source?: WriteSource;
}

/** Recognise a client project from the owner's words and file it. */
export function route(input: RouteRequest): Promise<RouteAnswer> {
  return call<RouteAnswer>({ action: "route", source: "jarvis", ...input });
}

export interface FoundProject {
  project: (RoutedProject & { repo: string; sentToClient: boolean }) | null;
  idea?: string;
}

/** Which client a website belongs to, and what it was originally for. */
export async function find(q: { project?: string; repo?: string; path?: string; client?: string; name?: string }): Promise<FoundProject> {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(q)) if (v) params.set(k, v);
  const res = await fetch(`/api/client-projects?${params.toString()}`, { cache: "no-store" });
  const data = (await res.json().catch(() => null)) as (FoundProject & { error?: string }) | null;
  if (!data) throw new Error(`The website answered ${res.status} with something that was not JSON.`);
  if (data.error) throw new Error(data.error);
  return data;
}

export interface ClientList {
  clients: {
    client: string;
    websites: {
      id: string;
      token: string;
      name: string;
      repo: string;
      path: string;
      liveUrl: string;
      previewUrl: string;
      references: number;
      hasBrief: boolean;
      updatedAt: string;
    }[];
  }[];
  /** How many websites are the owner's own — deliberately not under a client. */
  mine: number;
  names: string[];
}

/** Every client and their websites. */
export async function list(): Promise<ClientList> {
  const res = await fetch("/api/client-projects?list=1", { cache: "no-store" });
  const data = (await res.json().catch(() => null)) as (ClientList & { error?: string }) | null;
  if (!data) throw new Error(`The website answered ${res.status} with something that was not JSON.`);
  if (data.error) throw new Error(data.error);
  return data;
}

/** Keep one reference picture or clip on a website. Returns the whole list. */
export async function keepReference(input: {
  project: string;
  file: File;
  note?: string;
  thumb?: string;
  source?: WriteSource;
}): Promise<{ reference: ProjectReference; references: ProjectReference[] }> {
  const form = new FormData();
  form.set("project", input.project);
  form.set("file", input.file, input.file.name || "reference");
  if (input.note) form.set("note", input.note);
  if (input.thumb) form.set("thumb", input.thumb);
  form.set("source", input.source ?? "jarvis");
  const res = await fetch("/api/client-projects", { method: "POST", body: form });
  const data = (await res.json().catch(() => null)) as
    | { reference?: ProjectReference; references?: ProjectReference[]; error?: string }
    | null;
  if (!data) throw new Error(`The website answered ${res.status} with something that was not JSON.`);
  if (data.error) throw new Error(data.error);
  if (!data.reference) throw new Error("That reference wasn't saved.");
  return { reference: data.reference, references: data.references ?? [] };
}

export function forgetReference(project: string, reference: string): Promise<{ references: ProjectReference[] }> {
  return call<{ references: ProjectReference[] }>({ action: "forget", project, reference });
}

/** The address of a reference's bytes, for an <img> or a <video>. */
export function referenceSrc(project: string, reference: string): string {
  return `/api/client-projects/reference?project=${encodeURIComponent(project)}&ref=${encodeURIComponent(reference)}`;
}

/**
 * One thing the owner handed over, in the least a reference needs.
 *
 * Both composers have their own media shape (Jarvis chat's `ChatMedia`, App
 * Builder's `PreparedMedia`) and neither belongs in this file, so each hands
 * over this: the ORIGINAL file where its tab still holds it, and a frame to
 * fall back on where it does not.
 */
export interface Keepable {
  kind: "image" | "video" | "audio";
  name: string;
  thumb?: string;
  file?: File;
  /** A data-URL picture, used only when the original file is gone. */
  frame?: string;
  note?: string;
}

/**
 * Keep what the owner attached as this website's references.
 *
 * The ORIGINAL file wherever the tab still has it — they asked for the
 * pictures and videos they gave, not the frames a model was shown. A clip
 * whose file has gone falls back to its first frame, which is better than
 * keeping nothing.
 *
 * Best-effort on purpose: a reference that will not upload must never stop a
 * build that is already going.
 */
export async function keepMedia(project: string, media: readonly Keepable[]): Promise<number> {
  let kept = 0;
  for (const m of media) {
    try {
      const file = m.file ?? (await frameFile(m));
      if (!file) continue;
      await keepReference({ project, file, thumb: m.thumb, note: m.note, source: "jarvis" });
      kept++;
    } catch {
      // Keep going: one unreadable attachment is not a reason to lose the rest.
    }
  }
  return kept;
}

/** Jarvis chat's attachments as references. */
export function fromChatMedia(media: readonly ChatMedia[]): Keepable[] {
  return media.flatMap((m) => {
    const first = m.parts.find((p) => p.type === "image_url");
    const frame = first && first.type === "image_url" ? first.image_url.url : "";
    if (!m.file && !frame) return [];
    return [{ kind: m.kind, name: m.name, thumb: m.thumb, file: m.file, frame }];
  });
}

/** App Builder's / Website Studio's attachments as references. */
export function fromPreparedMedia(
  media: readonly { kind: "image" | "video"; name: string; thumb?: string; frames?: string[]; file?: File }[],
): Keepable[] {
  return media.flatMap((m) => {
    const frame = m.frames?.[0] ?? "";
    if (!m.file && !frame) return [];
    return [{ kind: m.kind, name: m.name, thumb: m.thumb, file: m.file, frame }];
  });
}

/** A picture's data URL as a file, when the original is no longer in the tab. */
async function frameFile(m: Keepable): Promise<File | null> {
  const url = m.frame ?? "";
  if (!url.startsWith("data:image/")) return null;
  const blob = await (await fetch(url)).blob();
  const ext = blob.type.split("/")[1]?.split(";")[0] ?? "png";
  return new File([blob], `${m.name || "reference"}-frame.${ext}`, { type: blob.type });
}
