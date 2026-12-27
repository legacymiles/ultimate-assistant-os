// ---------------------------------------------------------------------------
// Your videos → a music video. The one place both doors (the Create chat and
// Director mode) turn the owner's own clips into an edit, so the two never cut
// the same pile of footage two different ways.
//
//   footageOf      UserClip (what the PC measured) → FootageClip (what planFootage reads)
//   editFromClips  the whole song cut from the clips in a VFX editing style —
//                  busiest footage on the drops, calm takes while the song breathes
//   layOnShots     Director: give every shot without a video one of the clips,
//                  the take that suits where that shot falls in the song
//
// Pure; the upload and the render are timeline.client.ts.
// ---------------------------------------------------------------------------

import type { MusicMap } from "../audio/music-map";
import { recut, type Direction, type DirectInput } from "../direction/director";
import type { DirectorPreset } from "../presets/types";
import { MAX_BLOCK_SEC, MIN_BLOCK_SEC, blankPrompt } from "../reel";
import type { PlacedPrompt, UserClip, VideoPrompt } from "../types";
import { planFootage, bridgeClips, type FootageClip, type FootagePlan } from "./footage";

export const footageOf = (c: UserClip): FootageClip => ({
  id: c.id,
  name: c.name,
  durationSec: c.durationSec,
  motion: c.motion ?? [],
  step: 0.5,
  portrait: c.height > c.width,
});

export interface ClipEdit {
  plan: FootagePlan;
  direction: Direction;
  /** What /edit takes as `clips`: per slot, which clip on the PC and from where. */
  sources: { slot: number; clipId: string; fromSec: number }[];
}

/**
 * The whole song cut from the owner's clips. `variation` lays the footage out
 * differently (another take of the same style); `blocks` are Director's Custom
 * VFX pacing and lip sync, when there are any.
 */
export function editFromClips(
  input: Omit<DirectInput, "coverage"> & { clips: UserClip[] },
): ClipEdit | null {
  const usable = input.clips.filter((c) => c.durationSec >= 1);
  if (!usable.length) return null;
  const plan = planFootage(input.map, input.preset, usable.map(footageOf), input.variation ?? 0);
  if (!plan.slots.length) return null;
  const direction = recut({ ...input }, plan.slots);
  const ids = Object.fromEntries(usable.map((c) => [c.id, c.id]));
  return { plan, direction, sources: bridgeClips(plan, ids) };
}

/**
 * Director: shots that have no video of their own get one, chosen for where the
 * shot sits in the song (planFootage's take for that moment). Shots that
 * already have a video, or a rendered clip, are left exactly as they are.
 * Returns the patch per shot id — nothing when there is nothing to give.
 */
export function layOnShots(
  placed: PlacedPrompt[],
  clips: UserClip[],
  map: MusicMap,
  preset: DirectorPreset,
  variation = 0,
): Record<string, NonNullable<VideoPrompt["clip"]>> {
  const usable = clips.filter((c) => c.durationSec >= 1);
  if (!usable.length) return {};
  const plan = planFootage(map, preset, usable.map(footageOf), variation);
  const out: Record<string, NonNullable<VideoPrompt["clip"]>> = {};
  let k = 0;
  for (const p of placed) {
    if (p.block.clip || p.block.videoUrl) continue;
    // The take planned for the moment this shot starts; failing that, deal the clips in turn.
    const slot = plan.slots.find((s) => p.startSec >= s.startSec - 1e-6 && p.startSec < s.startSec + s.durSec);
    const src = slot ? plan.sources.find((x) => x.slot === slot.index) : null;
    if (src) {
      const clip = usable.find((c) => c.id === src.clipId)!;
      const into = Math.max(0, p.startSec - slot!.startSec);
      out[p.block.id] = { clipId: src.clipId, fromSec: Math.round(Math.max(0, Math.min(src.fromSec + into, clip.durationSec - p.durationSec)) * 1000) / 1000 };
    } else {
      const clip = usable[k++ % usable.length];
      out[p.block.id] = { clipId: clip.id, fromSec: 0 };
    }
  }
  return out;
}

/** "3 videos · 2:41" — what the tray and the chat say about a pile of clips. */
export function clipsLine(clips: UserClip[]): string {
  const total = clips.reduce((a, c) => a + c.durationSec, 0);
  return `${clips.length} video${clips.length === 1 ? "" : "s"} · ${Math.floor(total / 60)}:${String(Math.round(total % 60)).padStart(2, "0")}`;
}

/**
 * Director, on a timeline that is still empty: the clips become the shots. Each
 * planned take is one shot carrying its clip and where in it the take starts;
 * takes shorter than a block can be are joined to the next, and the last shot
 * is trimmed to end on the song's last second.
 */
export function shotsFromClips(edit: ClipEdit, songSec: number): VideoPrompt[] {
  const src = new Map(edit.sources.map((x) => [x.slot, x]));
  const out: VideoPrompt[] = [];
  let pending: { start: number; dur: number; clipId: string; fromSec: number; action: string } | null = null;
  const flush = () => {
    if (!pending) return;
    const b = blankPrompt(Math.min(MAX_BLOCK_SEC, Math.max(MIN_BLOCK_SEC, Math.round(pending.dur * 10) / 10)));
    out.push({ ...b, prompt: pending.action, clip: { clipId: pending.clipId, fromSec: Math.round(pending.fromSec * 1000) / 1000 } });
    pending = null;
  };
  for (const s of edit.plan.slots) {
    if (s.startSec >= songSec) break;
    const from = src.get(s.index);
    if (!from) continue;
    const dur = Math.min(s.durSec, songSec - s.startSec);
    if (pending && (pending.dur < MIN_BLOCK_SEC || pending.dur + dur <= MIN_BLOCK_SEC * 2) && pending.dur + dur <= MAX_BLOCK_SEC) {
      pending.dur += dur;
      continue;
    }
    flush();
    pending = { start: s.startSec, dur, clipId: from.clipId, fromSec: from.fromSec, action: s.action ?? "" };
  }
  flush();
  return out;
}
