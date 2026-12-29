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
import { recut, type Direction, type DirectInput, type SlotPlan } from "../direction/director";
import type { Edl } from "../direction/edl";
import { pacing, type DirectionBlock } from "../direction/vfxBlocks";
import type { DirectorPreset } from "../presets/types";
import { MAX_BLOCK_SEC, MIN_BLOCK_SEC, blankPrompt } from "../reel";
import type { PlacedPrompt, UserClip, VideoPrompt } from "../types";
import { freshen, styleFit, type CastFor, type Fresh } from "../vfx/casting";
import { lookAt, type ClipLook } from "../vfx/look";
import { lockColour } from "../vfx/colour";
import type { Capability } from "../vfx/craft";
import type { RenderingStyleId } from "../taxonomy";
import { finishEdit, type VfxEdit } from "./vfxEdit";
import { pinToTime } from "./timeline";
import type { PlannedScene, VisualPlan } from "../treatment/types";
import { isQuiet, sceneAt, wantedFrom } from "../treatment/footage";
import { planFootage, bridgeClips, type FootageClip, type FootagePlan } from "./footage";

export const footageOf = (c: UserClip, look?: ClipLook, style?: CastFor): FootageClip => ({
  id: c.id,
  name: c.name,
  durationSec: c.durationSec,
  motion: c.motion ?? [],
  step: 0.5,
  portrait: c.height > c.width,
  ...(look ? { role: (from: number, len: number) => lookAt(look, from, len).role } : {}),
  ...(look && style ? { fit: (from: number, len: number) => styleFit(look, from, len, style) } : {}),
});

/** A take of the person's footage, carrying the scene it plays. */
function tellSlot(slot: SlotPlan, plan: VisualPlan): SlotPlan {
  const s = sceneAt(plan, slot.startSec);
  if (!s) return slot;
  const kind = s.type === "performance" ? "performance" : s.type === "storyline" ? "lyrical" : "broll";
  return { ...slot, planned: s, kind, scene: s.id, because: `${s.type === "broll" ? "B-roll" : s.type === "storyline" ? "Story" : "Performance"}: ${s.purpose}` };
}

/** How long a picture is held before the cut may move on: [where the song is calm, where it is loud]. */
const HOLD: Record<PlannedScene["type"], [number, number]> = { storyline: [2.6, 1.5], broll: [1.8, 0.85], performance: [1.6, 0.8] };

/**
 * A scene that means something is given time to be read. The style's cutting
 * still sets the rhythm between scenes; inside one take of a planned scene the
 * short pieces are joined until the moment has landed.
 */
export function holdScenes(edl: Edl, slots: SlotPlan[], map: MusicMap, blocks: DirectionBlock[] = []): Edl {
  const by = new Map(slots.map((s) => [s.index, s]));
  const out: Edl["events"] = [];
  // A stretch the person or the story wants fast keeps every one of its cuts.
  const fast = (at: number) => blocks.some((b) => b.enabled && pacing(b.pacing).n >= 7 && at >= b.startSec - 0.01 && at < b.startSec + b.durationSec);
  const plain = (e: Edl["events"][number]) => !e.layer && !e.reverse && !e.stutter && !e.freezeSec && (!e.speed || typeof e.speed !== "object");
  for (const e of edl.events) {
    const a = out[out.length - 1];
    const s = by.get(e.slot);
    if (a && s?.planned && a.slot === e.slot && !fast(e.atSec) && plain(a) && plain(e) && a.speed === e.speed) {
      const arousal = map.sections.find((x) => a.atSec >= x.startSec - 0.01 && a.atSec < x.endSec)?.arousal ?? 0.5;
      const [calm, loud] = HOLD[s.planned.type];
      if (a.durSec < calm + (loud - calm) * Math.min(1, arousal * 1.2) || e.durSec < 0.5) {
        const durSec = Math.round((a.durSec + e.durSec) * 1000) / 1000;
        out[out.length - 1] = { ...a, durSec, inSec: Math.max(0, Math.min(a.inSec, s.durSec - durSec)) };
        continue;
      }
    }
    out.push(e);
  }
  // One stray blink between two held shots reads as a mistake. A run of them is a montage and stays.
  const calm: Edl["events"] = [];
  for (let i = 0; i < out.length; i++) {
    const [a, e, b] = [calm[calm.length - 1], out[i], out[i + 1]];
    if (a && b && !fast(e.atSec) && e.durSec < 0.34 && a.durSec >= 0.5 && b.durSec >= 0.5 && plain(a) && !e.layer) calm[calm.length - 1] = { ...a, durSec: Math.round((a.durSec + e.durSec) * 1000) / 1000 };
    else calm.push(e);
  }
  return { ...edl, events: calm };
}

/** The longest the last picture is held for. */
const ENDING_SEC = 5;

/**
 * The film ends on the picture the story ends on. Avoiding repeats is right
 * everywhere else, but the last seconds are the ending somebody accepted, so
 * they play the last scene's own clip through, even if it has been seen before.
 */
export function landEnding(fresh: Fresh, plan: VisualPlan, clips: Pick<UserClip, "id" | "durationSec">[]): Fresh {
  const last = plan.scenes[plan.scenes.length - 1];
  const clip = clips.find((c) => c.id === last?.clip);
  const events = fresh.edl.events;
  const end = events.length ? events[events.length - 1].atSec + events[events.length - 1].durSec : 0;
  if (!last || !clip || !end) return fresh;
  const room = Math.min(ENDING_SEC, clip.durationSec - 0.1);
  let k = events.findIndex((e) => !e.layer && e.atSec >= Math.max(last.startSec, end - room) - 0.01);
  if (k < 0) k = events.length - 1;
  const of = new Map(fresh.sources.map((s) => [s.slot, s.clipId]));
  if (events.slice(k).every((e) => e.layer || of.get(e.slot) === clip.id)) return fresh;
  const from = events[k].atSec;
  const slot = Math.max(...fresh.sources.map((s) => s.slot), ...events.map((e) => e.slot)) + 1;
  const src = { slot, clipId: clip.id, fromSec: Math.round(Math.max(0, clip.durationSec - 0.1 - (end - from)) * 1000) / 1000 };
  return {
    edl: { ...fresh.edl, events: events.map((e, i) => {
      if (i < k || e.layer) return e;
      const { speed: _s, reverse: _r, stutter: _t, freezeSec: _f, ...plain } = e; // it plays through once, at its own speed
      return { ...plain, slot, inSec: Math.round((e.atSec - from) * 1000) / 1000 };
    }) },
    sources: [...fresh.sources, src],
    added: [...fresh.added, { ...src, parent: events[k].slot }],
  };
}

export interface ClipEdit {
  plan: FootagePlan;
  direction: Direction;
  /** What /edit takes as `clips`: per slot, which clip on the PC and from where. */
  sources: { slot: number; clipId: string; fromSec: number }[];
  /** B-roll and VFX as planned onto the cut (`direction.edl` already carries them). */
  finish: VfxEdit;
  /** Moments shown a second time swapped for new ones: where they sit and what they are. */
  swaps: { slot: number; atSec: number; durSec: number; clipId: string; fromSec: number; title: string }[];
  freshSlots: number[];
}

/**
 * Nobody uploads a clip to see it for half a second. The re-cut lends a take's
 * time to other takes (cross-cuts, montages); when that leaves a clip with less
 * than half of the time planned for it, the clip gets its own turn back.
 */
export function everyClipItsTurn(edl: Edl, plan: FootagePlan): Edl {
  const clipOf = new Map(plan.sources.map((s) => [s.slot, s.clipId]));
  const add = (m: Map<string, number>, k: string | undefined, v: number) => k !== undefined && m.set(k, (m.get(k) ?? 0) + v);
  const due = new Map<string, number>();
  const got = new Map<string, number>();
  for (const s of plan.slots) add(due, clipOf.get(s.index), s.durSec);
  for (const e of edl.events) if (!e.layer) add(got, clipOf.get(e.slot), e.durSec);
  const short = new Set([...due].filter(([id, sec]) => (got.get(id) ?? 0) < sec / 2).map(([id]) => id));
  if (!short.size) return edl;
  const mine = pinToTime(edl, plan.slots).events;
  return { ...edl, events: edl.events.map((e, i) => (!e.layer && short.has(clipOf.get(mine[i].slot) ?? "") ? mine[i] : e)) };
}

/**
 * The whole song cut from the owner's clips. `variation` lays the footage out
 * differently (another take of the same style); `blocks` are Director's Custom
 * VFX pacing and lip sync, when there are any.
 */
export function editFromClips(
  input: Omit<DirectInput, "coverage"> & { clips: UserClip[]; looks?: Map<string, ClipLook>; strength?: number; place?: string; cannot?: Capability[]; film?: { look: RenderingStyleId; palette?: string[] } },
): ClipEdit | null {
  const usable = input.clips.filter((c) => c.durationSec >= 1);
  if (!usable.length) return null;
  const style: CastFor = { recipe: input.preset.vfxStyle?.recipe, strength: input.preset.vfxStyle?.strength };
  // With a director's plan the clips tell its story: each scene gets the clip that shows it (treatment/footage.ts).
  const told = input.plan?.scenes.some((s) => s.clip) ? input.plan : null;
  const plan = planFootage(input.map, input.preset, usable.map((c) => footageOf(c, input.looks?.get(c.id), style)), input.variation ?? 0,
    told ? { wanted: wantedFrom(told, usable), ends: told.scenes.map((s) => s.startSec + s.durSec) } : undefined);
  if (!plan.slots.length) return null;
  if (told) plan.slots = plan.slots.map((s) => tellSlot(s, told));
  const made = recut({ ...input }, plan.slots);
  const turned = everyClipItsTurn(made.edl, plan);
  const cut = { ...made, edl: told ? holdScenes(turned, plan.slots, input.map, input.blocks?.directions) : turned };
  const ids = Object.fromEntries(usable.map((c) => [c.id, c.id]));
  const seen = new Map([...(input.looks ?? [])].filter(([id]) => id in ids));
  const varied = freshen(cut.edl, bridgeClips(plan, ids), seen, style);
  const fresh = told ? landEnding(varied, told, usable) : varied;
  const finish = finishEdit({
    edl: fresh.edl, map: input.map, preset: input.preset, sources: fresh.sources, looks: seen, lines: input.lines, title: input.title,
    names: Object.fromEntries(usable.map((c) => [c.id, c.name])), watched: Object.fromEntries(usable.map((c) => [c.id, { setting: c.setting, busy: c.busy }])), words: input.vision, strength: input.strength, blocks: input.blocks?.directions, place: input.place, cannot: input.cannot,
    ...(told ? { told: (at: number) => ({ quiet: isQuiet(sceneAt(told, at)), scene: sceneAt(told, at)?.id ?? null }) } : {}),
  });
  // The art style is locked over everything: one colour, whatever day each clip was filmed on.
  if (input.film) finish.edl = lockColour(finish.edl, { ...input.film, sources: finish.sources, looks: seen });
  // A cutaway is a new piece of coverage; it borrows its place from the shot it covers.
  const slots = [...plan.slots];
  for (const a of fresh.added) {
    const parent = slots.find((s) => s?.index === a.parent) ?? plan.slots[0];
    slots[a.slot] = { ...parent, index: a.slot, title: usable.find((c) => c.id === a.clipId)?.name ?? parent.title, because: "a fresh moment instead of one just shown" };
  }
  for (const a of finish.broll?.added ?? []) {
    const parent = slots.find((s) => s?.index === a.parent) ?? plan.slots[0];
    slots[a.slot] = { ...parent, index: a.slot, title: a.title, composition: "b-roll", kind: "broll", because: "a cutaway from your own footage" };
  }
  const swaps = finish.edl.events.flatMap((e) => {
    const a = fresh.added.find((x) => x.slot === e.slot);
    return a ? [{ slot: a.slot, atSec: e.atSec, durSec: e.durSec, clipId: a.clipId, fromSec: a.fromSec + (e.inSec || 0), title: slots[a.slot].title }] : [];
  });
  return { plan: { ...plan, slots }, direction: { ...cut, edl: finish.edl, slots }, sources: finish.sources, finish, swaps, freshSlots: fresh.added.map((a) => a.slot) };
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
  const plan = planFootage(map, preset, usable.map((c) => footageOf(c)), variation);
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
export function shotsFromClips(edit: ClipEdit, songSec: number, clips: Pick<UserClip, "id" | "about">[] = []): VideoPrompt[] {
  const about = new Map(clips.map((c) => [c.id, c.about]));
  // A shot says what happens in it: the story's own line where the clip was chosen for that scene, else what the clip shows.
  const words = (s: SlotPlan, clipId: string) => (s.planned && (s.planned.clip === clipId || s.planned.more?.includes(clipId)) ? s.planned.visual : about.get(clipId) || s.action || "");
  const src = new Map(edit.sources.map((x) => [x.slot, x]));
  const out: VideoPrompt[] = [];
  let pending: { start: number; dur: number; clipId: string; fromSec: number; action: string } | null = null;
  const flush = () => {
    if (!pending) return;
    const b = blankPrompt(Math.min(MAX_BLOCK_SEC, Math.max(MIN_BLOCK_SEC, Math.round(pending.dur * 10) / 10)));
    out.push({ ...b, prompt: pending.action, clip: { clipId: pending.clipId, fromSec: Math.round(pending.fromSec * 1000) / 1000 } });
    pending = null;
  };
  // A fresh moment and a cutaway both sit inside a shot already counted: adding
  // them to the row as well would run the cut past the end of the song.
  const laid = new Set([...(edit.finish.broll?.added ?? []).map((a) => a.slot), ...edit.freshSlots]);
  for (const s of edit.plan.slots) {
    if (laid.has(s.index)) continue; // a cutaway sits over a shot; it is let in below
    if (s.startSec >= songSec) break;
    const from = src.get(s.index);
    if (!from) continue;
    const dur = Math.min(s.durSec, songSec - s.startSec);
    if (pending && (pending.dur < MIN_BLOCK_SEC || pending.dur + dur <= MIN_BLOCK_SEC * 2) && pending.dur + dur <= MAX_BLOCK_SEC) {
      pending.dur += dur;
      continue;
    }
    flush();
    pending = { start: s.startSec, dur, clipId: from.clipId, fromSec: from.fromSec, action: words(s, from.clipId) };
  }
  flush();
  // Each cutaway becomes a shot of its own inside the one it covers, so it can
  // be seen, moved and changed on the timeline like any other.
  const inside = [
    ...(edit.finish.broll?.cutaways ?? []).map((c) => ({ ...c, say: `Cutaway: ${c.why}` })),
    ...edit.swaps.map((c) => ({ ...c, say: `Your clip "${c.title}"` })),
  ].sort((a, b) => a.atSec - b.atSec);
  for (const c of inside) {
    let at = 0;
    const k = out.findIndex((b) => (at += b.durationSec) > c.atSec);
    const b = out[k];
    if (!b?.clip) continue;
    const start = at - b.durationSec;
    const lead = Math.round((c.atSec - start) * 10) / 10;
    const dur = Math.round(Math.max(MIN_BLOCK_SEC, c.durSec) * 10) / 10;
    const tail = Math.round((b.durationSec - lead - dur) * 10) / 10;
    if ((lead > 0 && lead < MIN_BLOCK_SEC) || lead < 0 || (tail > 0 && tail < MIN_BLOCK_SEC) || tail < 0) continue;
    out.splice(k, 1,
      ...(lead > 0 ? [{ ...b, durationSec: lead }] : []),
      { ...blankPrompt(dur), prompt: c.say, clip: { clipId: c.clipId, fromSec: Math.round(c.fromSec * 1000) / 1000 } },
      ...(tail > 0 ? [{ ...blankPrompt(tail), prompt: b.prompt, clip: { clipId: b.clip.clipId, fromSec: Math.round((b.clip.fromSec + lead + dur) * 1000) / 1000 } }] : []));
  }
  return out;
}
