"use client";

// Asking for the real file. A ticket lasts five minutes; before handing one to
// the browser we check there is something behind it, so a failure arrives as
// words on the page and never as a broken download.

import { api, ApiFailure } from "@/lib/images-videos/client";
import type { ApiError } from "@/lib/images-videos/types";

export interface Ticket { url: string; mime: string; note?: string }

export const ticketFor = (mediaId: string, download = false) =>
  api.post<Ticket>(`play/${mediaId}`, download ? { download: true } : {});

/** Null when the bytes are there, otherwise why not. */
export async function whyNot(url: string): Promise<ApiFailure | null> {
  let res: Response;
  try {
    res = await fetch(url, { headers: { Range: "bytes=0-0" } });
  } catch {
    return new ApiFailure("We couldn't reach Drive just now.", "offline", 0, { label: "Try again", action: "retry" });
  }
  if (res.ok) { await res.body?.cancel(); return null; }
  // A body that isn't JSON still becomes a plain sentence below.
  const said = (await res.json().catch(() => null)) as ApiError | null;
  return new ApiFailure(said?.error ?? "Drive wouldn't hand this one over.", said?.code ?? "stream", res.status, said?.button ?? { label: "Try again", action: "retry" });
}

/** Sample shoebox only: a seeded video has no footage, a still picture stands in for it. */
export async function onlyAPicture(url: string): Promise<boolean> {
  const res = await fetch(url, { headers: { Range: "bytes=0-2" } });
  const b = new Uint8Array(await res.arrayBuffer());
  return b[0] === 0xff && b[1] === 0xd8;
}

/** The full-size original, saved by the browser. Throws an ApiFailure when it can't. */
export async function takeOriginal(mediaId: string, name: string): Promise<void> {
  const t = await ticketFor(mediaId, true);
  const no = await whyNot(t.url);
  if (no) throw no;
  const a = document.createElement("a");
  a.href = t.url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
}
