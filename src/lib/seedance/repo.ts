// ---------------------------------------------------------------------------
// Music Video Studio — local persistence.
//
// Mirrors the hub's local-first pattern (see src/lib/repo). Only the STRUCTURE
// of a reel is persisted — prompts, deck selections, durations, lip-sync
// placement — never the heavy binaries: the song, uploaded references and
// rendered clips are session-only object URLs, so the localStorage quota is
// never at risk. A Postgres-backed repo can implement the same shape later;
// production would store media in object storage (R2); nothing does yet.
// ---------------------------------------------------------------------------

import { SETTINGS, type Setting } from "./treatment/watch";
import { cleanSelection } from "@/lib/studio/cinema";
import { saveSynced } from "@/lib/sync/appState";
import { scopedKey } from "@/lib/sync/identity";
import { nowIso, uid } from "@/lib/utils";
import { isLookId } from "./filmSetup";
import { DEFAULT_BLOCK_SEC, MAX_BLOCK_SEC, MIN_BLOCK_SEC, blankPrompt } from "./reel";
import { cleanDirection, cleanPerformer } from "./direction/vfxBlocks";
import type { LipRange, Reel, SegmentRender, UserClip, VideoPrompt } from "./types";

function lipOf(x: LipRange): LipRange {
  return {
    id: x.id,
    startSec: num(x.startSec, 0),
    durationSec: Math.max(1, num(x.durationSec, 5)),
    ...(typeof x.performerId === "string" && x.performerId ? { performerId: x.performerId } : {}),
    ...(x.enabled === false ? { enabled: false } : {}),
  };
}

function rendersOf(list: unknown): SegmentRender[] {
  return (Array.isArray(list) ? list : [])
    .filter((x): x is SegmentRender => !!x && typeof x.key === "string" && typeof x.clipId === "string" && /^[a-z0-9]+$/.test(x.clipId))
    .map((x) => ({ key: x.key, clipId: x.clipId, fromSec: num(x.fromSec, 0), toSec: num(x.toSec, 0), durationSec: num(x.durationSec, 0), at: String(x.at ?? "") }))
    .slice(-400);
}

const CLIP_ID = /^[a-z0-9]{1,40}$/;

/** The owner's videos on their PC — ids are checked, a thumbnail must be a small JPEG/PNG data URL. */
export function clipsOf(list: unknown): UserClip[] {
  return (Array.isArray(list) ? list : [])
    .filter((x): x is UserClip => !!x && typeof x.id === "string" && CLIP_ID.test(x.id))
    .map((x) => ({
      id: x.id,
      name: String(x.name ?? "video").slice(0, 120),
      durationSec: Math.max(0, num(x.durationSec, 0)),
      width: Math.max(0, num(x.width, 0)),
      height: Math.max(0, num(x.height, 0)),
      ...(typeof x.thumb === "string" && /^data:image\/(jpeg|png|webp);base64,/.test(x.thumb) && x.thumb.length < 40_000 ? { thumb: x.thumb } : {}),
      ...(typeof x.about === "string" && x.about ? { about: x.about.slice(0, 320) } : {}),
      ...(SETTINGS.includes(x.setting as Setting) ? { setting: x.setting } : {}),
      ...(x.performs === true ? { performs: true } : {}),
      ...(x.busy === true ? { busy: true } : {}),
      ...(Array.isArray(x.motion) ? { motion: x.motion.slice(0, 600).map((m) => Math.min(1, Math.max(0, num(m, 0.5)))) } : {}),
    }))
    .slice(0, 200);
}

const shotClipOf = (c: unknown): VideoPrompt["clip"] =>
  c && typeof c === "object" && typeof (c as { clipId?: unknown }).clipId === "string" && CLIP_ID.test((c as { clipId: string }).clipId)
    ? { clipId: (c as { clipId: string }).clipId, fromSec: Math.max(0, num((c as { fromSec?: unknown }).fromSec, 0)) }
    : undefined;

/** Blocks, performers and finished pieces, cleaned — shared by save and load. */
function timelineOf(r: Partial<Reel>): Pick<Reel, "directions" | "performers" | "renders" | "lastEdit" | "clips"> {
  return {
    clips: clipsOf(r.clips),
    directions: (Array.isArray(r.directions) ? r.directions : []).map(cleanDirection).filter((x): x is NonNullable<typeof x> => !!x),
    performers: (Array.isArray(r.performers) ? r.performers : []).map(cleanPerformer).filter((x): x is NonNullable<typeof x> => !!x),
    renders: rendersOf(r.renders),
    lastEdit: r.lastEdit && typeof r.lastEdit.id === "string" && /^[a-z0-9]+$/.test(r.lastEdit.id) ? { id: r.lastEdit.id, at: String(r.lastEdit.at ?? "") } : null,
  };
}

/**
 * A film-setup rail, written only when it is actually set.
 *
 * Spreading `{ look: undefined }` into the stored object leaves an explicit key
 * behind, and a block carrying `look: null` reads as an override of nothing
 * when it comes back — so it would quietly stop inheriting the reel's look.
 */
function setupOf(r: { look?: unknown; cut?: unknown }): { look?: Reel["look"]; cut?: string } {
  const out: { look?: Reel["look"]; cut?: string } = {};
  if (typeof r.look === "string" && isLookId(r.look)) out.look = r.look;
  if (typeof r.cut === "string" && r.cut) out.cut = r.cut;
  return out;
}

/** Also the app_state sync key; components pass it to useRemotePull. */
export const KEY = "seedance-studio:v3";

export function blankReel(): Reel {
  const ts = nowIso();
  return {
    id: uid("reel"),
    name: "Untitled music video",
    direction: "",
    cinema: {},
    aspectRatio: "16:9",
    song: null,
    prompts: [blankPrompt()],
    lipsync: [],
    created_at: ts,
    updated_at: ts,
  };
}

function serialize(r: Reel): Reel {
  return {
    ...r,
    cinema: cleanSelection(r.cinema),
    ...setupOf(r),
    song: r.song
      ? { name: r.song.name, type: r.song.type, durationSec: r.song.durationSec }
      : null,
    prompts: r.prompts.map((b) => ({
      id: b.id,
      prompt: b.prompt,
      cinema: cleanSelection(b.cinema),
      ...setupOf(b),
      refs: b.refs.map((x) => ({ id: x.id, name: x.name, kind: x.kind, type: x.type })),
      durationSec: b.durationSec,
      ...(shotClipOf(b.clip) ? { clip: shotClipOf(b.clip) } : {}),
      status: "idle" as const,
    })),
    lipsync: r.lipsync.map(lipOf),
    ...timelineOf(r),
  };
}

const num = (v: unknown, fallback: number) => (Number.isFinite(v) ? Number(v) : fallback);

/** Re-hydrate a stored reel, tolerating anything an older version left behind. */
function revive(raw: unknown): Reel | null {
  const r = raw as Partial<Reel> | null;
  if (!r || typeof r !== "object" || !r.id) return null;
  const base = blankReel();
  const prompts = (Array.isArray(r.prompts) ? (r.prompts as VideoPrompt[]) : [])
    .filter((b) => b && typeof b.id === "string")
    .map((b) => ({
      ...b,
      cinema: cleanSelection(b.cinema),
      look: setupOf(b).look,
      cut: setupOf(b).cut,
      refs: b.refs ?? [],
      clip: shotClipOf(b.clip),
      durationSec: Math.min(
        MAX_BLOCK_SEC,
        Math.max(MIN_BLOCK_SEC, num(b.durationSec, DEFAULT_BLOCK_SEC)),
      ),
      status: "idle" as const,
      videoUrl: undefined,
    }));
  const lipsync = (Array.isArray(r.lipsync) ? (r.lipsync as LipRange[]) : [])
    .filter((x) => x && Number.isFinite(x.startSec))
    .map(lipOf);
  return {
    ...base,
    ...r,
    cinema: cleanSelection(r.cinema),
    // Overwritten unconditionally, not spread: a stored value that is no longer
    // a real look must be dropped, not carried forward because `...r` put it
    // there first. Undefined is the inherit state and stringifies away.
    look: setupOf(r).look,
    cut: setupOf(r).cut,
    song: r.song ? { ...r.song, url: undefined, peaks: undefined } : null,
    prompts: prompts.length ? prompts : [blankPrompt()],
    lipsync,
    ...timelineOf(r),
  };
}

export function loadReels(): Reel[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(scopedKey(KEY));
    if (!raw) return [];
    const list = JSON.parse(raw) as unknown[];
    if (!Array.isArray(list)) return [];
    return list.map(revive).filter((r): r is Reel => Boolean(r));
  } catch {
    return [];
  }
}

export function saveReel(reel: Reel): Reel[] {
  const list = loadReels();
  const next = { ...serialize(reel), updated_at: nowIso() };
  const idx = list.findIndex((r) => r.id === reel.id);
  if (idx >= 0) list[idx] = next;
  else list.unshift(next);
  persist(list);
  return list;
}

export function deleteReel(id: string): Reel[] {
  const list = loadReels().filter((r) => r.id !== id);
  persist(list);
  return list;
}

function persist(list: Reel[]) {
  // Only structure lives here, never the media, so this blob is small enough to
  // also push to the signed-in owner's app_state row. Failures are non-fatal on
  // both paths; the session state is intact regardless.
  saveSynced(KEY, list.map(serialize));
}
