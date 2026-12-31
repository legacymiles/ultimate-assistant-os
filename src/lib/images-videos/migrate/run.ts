"use client";

// Copies the old Photos tab across, 25 at a time, from this device. The old tab
// is only read. An original that lives in this browser is handed to the
// uploader; one that lives on another device waits for that device.

import { getFile } from "@/lib/recall/files";
import { getData } from "@/lib/recall/store";
import { getPhotos } from "@/lib/recall/photos/store";
import { api } from "../client";
import type { LegacyResult } from "../server/legacy";
import { uploader } from "../upload";
import { planLegacy, type LegacyPlan } from "./plan";

export interface MoveReport { found: number; done: number; inDrive: number; uploading: number; notFound: string[]; elsewhere: number; inShoebox: number | null }

export function oldPhotos(): LegacyPlan {
  const names = Object.fromEntries(getPhotos().people.flatMap((p) => (p.identityId ? [[p.identityId, p.name]] : [])));
  return planLegacy(getData(), names);
}

export async function bringOver(plan: LegacyPlan, onProgress: (r: MoveReport) => void, stopped: () => boolean): Promise<MoveReport> {
  const r: MoveReport = { found: plan.items.length, done: 0, inDrive: 0, uploading: 0, notFound: [], elsewhere: plan.elsewhere, inShoebox: null };
  for (let i = 0; i < plan.items.length && !stopped(); i += 25) {
    const part = plan.items.slice(i, i + 25), byId = new Map(part.map((p) => [p.legacyId, p]));
    // Look on this device first, so the server is told the truth about what can be uploaded.
    const here = new Map<string, Blob>();
    for (const p of part) { const b = p.localKey ? await getFile(p.localKey) : null; if (b) here.set(p.legacyId, b); }
    const res = await api.post<LegacyResult>("legacy", { items: part.map((p) => ({ ...p, localKey: here.has(p.legacyId) ? "here" : null })) });
    for (const x of res.items) {
      const p = byId.get(x.legacyId)!;
      if (x.original === "in_drive") r.inDrive++;
      else if (x.original === "needs_upload") { await uploader.hold(x.mediaId, here.get(x.legacyId)!, p.name); r.uploading++; }
      else r.notFound.push(p.name);
      r.done++;
    }
    onProgress({ ...r, notFound: [...r.notFound] });
  }
  if (r.done === r.found) r.inShoebox = (await api.post<{ inShoebox: number }>("legacy", { report: { ...r, notFound: r.notFound.length } })).inShoebox;
  return r;
}
