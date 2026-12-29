"use client";

// ---------------------------------------------------------------------------
// My styles, from the browser: making one, and giving it its identity.
//
//   a video or a sentence → read (/api/seedance/style) → saved on the PC →
//   a preview REALLY rendered by the style's own recipe → a promo poster drawn
//   on the PC. The original video stays there, byte for byte.
//
// The records live on the PC (tools/studio-bridge/styles.mjs). The last list is
// remembered here so the styles still show while the PC is off; they just can't
// be rendered then, and the page says so.
// ---------------------------------------------------------------------------

import { drawOnMyPc } from "@/lib/images/pcDraw";
import { reportCaught } from "@/lib/site-errors/client";
import { BRIDGE } from "@/lib/studio/render";
import { loadLocal, saveLocal } from "@/lib/sync/appState";
import type { MusicMap } from "../audio/music-map";
import type { UserClip } from "../types";
import type { ClipLook } from "../vfx/look";
import { newStyleId, styleOfRecord, type MyStyleRecord } from "../vfx/mine";
import { BRIDGE_HELP, looksOf, startEdit, vfxState, watchEditFull } from "./bridge";
import { songSliceWav, uploadClip } from "./timeline.client";
import { coverageOf, sliceEdl } from "./timeline";
import { showcase, signaturesOf } from "./showcase";
import { editFromClips } from "./yourVideos";

export interface MyStyle {
  record: MyStyleRecord;
  /** Whether the uploaded video is still beside it. */
  original: boolean;
  /** When each was made, 0 = not yet. */
  preview: number;
  poster: number;
  art: number;
}

const CACHE = "mv-my-styles:v1";
export const cachedStyles = (): MyStyle[] => loadLocal<MyStyle[]>(CACHE, []).filter((s) => s?.record?.id);

async function ask<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${BRIDGE}${path}`, init);
  } catch {
    throw new Error(BRIDGE_HELP.offline);
  }
  // An answer that is not JSON is told to the person just below, as an old helper or a job that broke.
  const data = (await res.json().catch(() => null)) as (T & { error?: string }) | null;
  if (res.status === 404 && !data?.error) throw new Error(BRIDGE_HELP.outdated);
  if (!res.ok || !data) throw new Error(data?.error ?? "Your PC couldn't finish that. Try it again.");
  return data;
}

/** Every style of theirs, newest first. `live` is false when the PC could not be asked. */
export async function listStyles(): Promise<{ styles: MyStyle[]; live: boolean; why?: string }> {
  try {
    const { styles } = await ask<{ styles: MyStyle[] }>("/styles");
    if (!Array.isArray(styles)) throw new Error(BRIDGE_HELP.outdated);
    saveLocal(CACHE, styles);
    return { styles, live: true };
  } catch (e) {
    // A PC that is off is normal on a phone; anything else is worth a line in the log.
    if (!(e instanceof Error && e.message === BRIDGE_HELP.offline)) reportCaught(e, "seedance-studio/my-styles/list");
    return { styles: cachedStyles(), live: false, why: e instanceof Error ? e.message : undefined };
  }
}

/** A style's own picture, clip or original, straight off the PC. */
export const styleMedia = (s: MyStyle, what: "original" | "preview" | "poster" | "art"): string | null =>
  (what === "original" ? s.original : s[what]) ? `${BRIDGE}/styles/${s.record.id}/${what}${what === "original" ? "" : `?v=${s[what]}`}` : null;

const save = (record: MyStyleRecord) =>
  ask<MyStyle>(`/styles/${record.id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ record }) });

/** Moves it to the PC's _removed folder; nothing is erased. */
export const removeStyle = (id: string) => ask<{ ok: true }>(`/styles/${id}`, { method: "DELETE" });

export type MakeStep = "copying" | "watching" | "naming" | "saving";
export const MAKE_SAYS: Record<MakeStep, string> = {
  copying: "Copying your video to your PC, untouched",
  watching: "Finding its cuts and its strongest frames",
  naming: "Working out what the edit really does",
  saving: "Saving it to My styles",
};

interface StyleRead {
  pace?: MyStyleRecord["pace"] & { cuts: number };
  frames: { at: number; image: string }[];
  durationSec: number;
}

async function describe(body: Record<string, unknown>): Promise<MyStyleRecord> {
  const res = await fetch("/api/seedance/style", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  // An answer that is not JSON has no record in it, and the next line says so to the person.
  const data = (await res.json().catch(() => null)) as { record?: MyStyleRecord; error?: string } | null;
  if (!data?.record) throw new Error(data?.error ?? "The style couldn't be written up just now. Press it again.");
  return data.record;
}

/** From a video whose editing they love, from a sentence, or both. */
export async function makeStyle(input: { file?: File | null; words?: string; taken: string[] }, onStep: (s: MakeStep, progress: number) => void): Promise<MyStyle> {
  const words = input.words?.trim() ?? "";
  if (!input.file) {
    onStep("naming", 0.4);
    const record = await describe({ words, taken: input.taken });
    onStep("saving", 0.9);
    return save(record);
  }
  onStep("copying", 0);
  const clip = await uploadClip(input.file, (p) => onStep("copying", p * 0.4));
  onStep("watching", 0.45);
  const id = newStyleId(input.file.name.replace(/\.[^.]+$/, ""), input.taken);
  const seen = await ask<StyleRead>(`/styles/${id}/read?clip=${clip.id}`, { method: "POST" });
  onStep("naming", 0.65);
  const record = await describe({ id, words, frames: seen.frames, pace: seen.pace, durationSec: seen.durationSec, taken: input.taken });
  onStep("saving", 0.95);
  return save(record);
}

interface Demo {
  ok: boolean;
  why?: string;
  clips: UserClip[];
  map: MusicMap;
  title: string;
}

/**
 * The style's preview, made by its own recipe on real footage: theirs and their
 * song when they have added some, the PC's demo clips otherwise. Never faked:
 * if the PC cannot composite, this throws and the card keeps saying "concept".
 */
export async function renderStylePreview(
  s: MyStyle,
  own: { clips: UserClip[]; map: MusicMap; song: Blob; title: string } | null,
  onSay: (say: string, progress: number) => void,
): Promise<MyStyle> {
  const can = await vfxState();
  if (!can.ok) throw new Error(can.why);
  let src = own && own.clips.length > 2 ? own : null;
  if (!src) {
    const demo = await ask<Demo>("/demo");
    if (!demo.ok) throw new Error(demo.why ?? "There is no footage to show this style on yet. Add your videos and a song first.");
    src = { clips: demo.clips, map: demo.map, title: demo.title, song: await (await fetch(`${BRIDGE}/demo/song`)).blob() };
  }
  onSay("Watching the footage", 0.02);
  const looks: Map<string, ClipLook> = await looksOf(src.clips.map((c) => c.id), (d, t) => onSay(`Watching the footage, ${d} of ${t}`, 0.02 + (d / Math.max(1, t)) * 0.1));
  const edit = editFromClips({ map: src.map, preset: styleOfRecord(s.record), title: src.title, aspectRatio: "16:9", clips: src.clips, looks });
  if (!edit) throw new Error("None of that footage could be used.");
  const { from, to, at: peak } = showcase(src.map, edit.direction.edl, signaturesOf(s.record));
  const cut = sliceEdl(edit.direction.edl, from, to);
  const id = await startEdit({ edl: cut.edl, coverage: coverageOf(edit.plan.slots), clips: edit.sources, soundtrack: await songSliceWav(src.song, cut.t0, cut.t1 + 0.3) });
  await watchEditFull(id, (v) => onSay(v.say ? `Making its preview: ${v.say}` : "Making its preview", 0.12 + v.progress * 0.84), 40, false);
  // The still is the moment the style shows itself.
  const at = Math.max(0.2, Math.min(cut.t1 - cut.t0 - 0.2, peak - cut.t0));
  return ask<MyStyle>(`/styles/${s.record.id}/preview?edit=${id}&at=${at.toFixed(2)}`, { method: "POST" });
}

/** Its promo poster, drawn free on their PC. Null when nothing there can draw right now: the rendered still stands in. */
export async function drawStylePoster(s: MyStyle): Promise<MyStyle | null> {
  const r = s.record;
  const colours = r.palette.slice(0, 3).join(", ");
  const drawn = await drawOnMyPc({
    width: 704, height: 1056,
    prompt: `One performer mid-movement, seen from a low angle: ${r.description.replace(/\s+/g, " ").slice(0, 300)} Shot on a 35mm lens, hard key light from one side, deep falloff into black${colours ? `, colours ${colours}` : ""}, fine film grain, the lower third empty and dark for a title, cinematic key art, movie poster, no text, no letters, no logo`,
  });
  return drawn ? ask<MyStyle>(`/styles/${r.id}/art`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ image: drawn.image }) }) : null;
}
