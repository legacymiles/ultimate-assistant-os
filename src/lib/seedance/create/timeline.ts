// ---------------------------------------------------------------------------
// The cutting room's timeline → the PC: which pieces to make, which to keep,
// and how the finished pieces become one cut.
//
// planSegments (vfxBlocks.ts) splits the song at every block edge and gives
// each piece its own brief. This file decides, per piece:
//
//   footage   the performer's own video plays in sync — nothing generated
//   ready     made before with the same brief → reused (its clip is on the PC)
//   generate  new, changed, or the owner asked to regenerate it
//
// so "regenerate this section" re-makes exactly the pieces under it and the
// rest of the film is left as it was. Pure — the fetching is in
// timeline.client.ts.
// ---------------------------------------------------------------------------

import type { MusicMap, StructureLabel } from "../audio/music-map";
import type { SlotPlan } from "../direction/director";
import type { CoverageSlot, Edl, EdlEvent } from "../direction/edl";
import { followPrompts, planSegments, type DirectionBlock, type Segment } from "../direction/vfxBlocks";
import { lookPrompt } from "../filmSetup";
import type { PlacedPrompt, Reel, SegmentRender } from "../types";

export type PieceState = "footage" | "ready" | "stale" | "missing";

export interface Piece {
  segment: Segment;
  state: PieceState;
  /** The render this piece reuses (ready) or would replace (stale). */
  render: SegmentRender | null;
}

const r3 = (n: number) => Math.round(n * 1000) / 1000;

/** What each piece of the timeline is right now. */
export function piecesOf(segments: Segment[], renders: SegmentRender[]): Piece[] {
  const byKey = new Map(renders.map((r) => [r.key, r]));
  return segments.map((segment) => {
    if (segment.engine === "footage" && (segment.footage?.clipId || segment.performer?.clipId)) return { segment, state: "footage", render: null };
    const hit = byKey.get(segment.key);
    if (hit) return { segment, state: "ready", render: hit };
    // Same stretch, different brief → it was made, but the owner changed it since.
    const old = renders.find((r) => Math.abs(r.fromSec - segment.fromSec) < 0.01 && Math.abs(r.toSec - segment.toSec) < 0.01);
    return { segment, state: old ? "stale" : "missing", render: old ?? null };
  });
}

/**
 * The pieces to send to the PC. `only` limits it to a stretch of the song
 * (regenerate this section); `force` re-makes pieces even if they are ready.
 */
export function piecesToMake(pieces: Piece[], opts: { only?: { fromSec: number; toSec: number } | null; force?: boolean } = {}): Piece[] {
  const inside = (p: Piece) => !opts.only || (p.segment.fromSec < opts.only.toSec - 0.01 && p.segment.toSec > opts.only.fromSec + 0.01);
  return pieces.filter((p) => p.state !== "footage" && inside(p) && (opts.force ? true : p.state !== "ready"));
}

/** H3 makes 4–15 s; a piece shorter than 4 s is made at 4 and trimmed by the cut. */
export const H3_MIN_SEC = 4;
export const H3_MAX_SEC = 15;
export const shotSecFor = (s: Segment) => Math.min(H3_MAX_SEC, Math.max(H3_MIN_SEC, s.toSec - s.fromSec));

/** Minutes the PC will take for these pieces, from its measured seconds per frame. */
export function etaMinutes(pieces: Piece[], secondsPerFrame: number, fps = 24): number {
  const frames = pieces.reduce((a, p) => a + Math.ceil(shotSecFor(p.segment) * fps), 0);
  return Math.ceil((frames * secondsPerFrame) / 60);
}

export interface ShotPayload {
  title: string;
  prompt: string;
  durationSec: number;
  link: "cut" | "continuous";
  refs: { label: string; dataUrl: string }[];
  audioGuide?: string;
}

/**
 * One /film shot per piece. A sung piece carries the performer's picture (so
 * the face is theirs) and that exact slice of the song as H3's audio guide (so
 * the mouth moves to it). A cinematic piece that follows another cinematic
 * piece under the same direction continues from its real frames — the bridge's
 * chained shots — so a block reads as one moving scene, not a slideshow.
 */
export function shotsFor(pieces: Piece[], ctx: { guide: (s: Segment) => string | null }): ShotPayload[] {
  return pieces.map((p, i) => {
    const s = p.segment;
    const sung = s.engine === "h3-lipsync";
    const prev = pieces[i - 1]?.segment;
    const sameScene = !!prev && !sung && prev.engine === "h3" && Math.abs(prev.toSec - s.fromSec) < 0.01 && (prev.directions[0]?.id ?? "") === (s.directions[0]?.id ?? "");
    const guide = sung ? ctx.guide(s) : null;
    return {
      title: `${fmt(s.fromSec)}–${fmt(s.toSec)} ${sung ? "performance" : s.directions[0]?.name ?? "scene"}`.slice(0, 90),
      prompt: s.brief,
      durationSec: shotSecFor(s),
      link: sameScene ? "continuous" : "cut",
      refs: sung && s.performer?.image ? [{ label: s.performer.name || "the performer", dataUrl: s.performer.image }] : [],
      ...(guide ? { audioGuide: guide } : {}),
    };
  });
}

/** Coverage for the cut: one slot per piece, sung pieces marked so the director pins them to the song. */
export function segmentSlots(segments: Segment[], map: Pick<MusicMap, "sections"> | null): SlotPlan[] {
  const labelAt = (t: number): StructureLabel => map?.sections.find((x) => t >= x.startSec && t < x.endSec)?.label ?? "verse";
  return segments.map((s, index) => {
    const sung = s.kind === "performance" || s.kind === "performance+vfx";
    const footageSec = s.engine === "footage" && s.performer && !s.footage ? Math.max(0, s.performer.durationSec - (s.fromSec + s.performer.offsetSec)) : s.engine === "footage" ? s.toSec - s.fromSec : 0;
    return {
      index,
      title: `${fmt(s.fromSec)} ${sung ? s.performer?.name ?? "Performance" : s.directions[0]?.name ?? "Scene"}`,
      startSec: r3(s.fromSec),
      // A generated piece is at least 4 s long; footage runs as long as the video does.
      durSec: r3(Math.max(s.toSec - s.fromSec, s.engine === "footage" ? footageSec : shotSecFor(s))),
      composition: sung ? "performance" : "b-roll",
      section: labelAt((s.fromSec + s.toSec) / 2),
      because: sung ? "a lip-sync block" : s.directions.length ? `your ${s.directions.map((d) => d.name).join(" + ")} block` : "between your blocks",
      sings: sung,
      shoot: [],
      action: s.brief.slice(0, 200),
      kind: sung ? "performance" : "broll",
      scene: s.directions[0]?.id ?? (sung ? `perf-${s.performer?.id ?? "x"}` : "film"),
      continuous: false,
      direction: s.brief,
    };
  });
}

/** Per slot, where its picture comes from on the PC. Pieces with nothing yet are left out (the cut shows a card). */
export function clipSources(pieces: Piece[]): { slot: number; clipId: string; fromSec: number }[] {
  return pieces.flatMap((p, slot) => {
    const s = p.segment;
    if (p.state === "footage" && s.footage) return [{ slot, clipId: s.footage.clipId, fromSec: r3(Math.max(0, s.fromSec + s.footage.offsetSec)) }];
    if (p.state === "footage" && s.performer?.clipId) return [{ slot, clipId: s.performer.clipId, fromSec: r3(Math.max(0, s.fromSec + s.performer.offsetSec)) }];
    if ((p.state === "ready" || p.state === "stale") && p.render) return [{ slot, clipId: p.render.clipId, fromSec: 0 }];
    return [];
  });
}

/** Renders after a run: new pieces replace old ones on the same stretch. */
export function mergeRenders(old: SegmentRender[], fresh: SegmentRender[]): SegmentRender[] {
  const out = old.filter((r) => !fresh.some((f) => f.key === r.key || (Math.abs(f.fromSec - r.fromSec) < 0.01 && Math.abs(f.toSec - r.toSec) < 0.01)));
  return [...out, ...fresh].sort((a, b) => a.fromSec - b.fromSec).slice(-400);
}

/**
 * A window of a cut, on its own clock — for "preview this section". Events are
 * kept whole from the first one that starts in the window; grades, overlays and
 * text are clipped and moved.
 */
export function sliceEdl(edl: Edl, fromSec: number, toSec: number): { edl: Edl; t0: number; t1: number } {
  const first = edl.events.find((e) => e.atSec + e.durSec > fromSec + 1e-6) ?? edl.events[0];
  const t0 = Math.min(first.atSec, fromSec);
  const t1 = Math.min(edl.durationSec, Math.max(toSec, t0 + 1));
  const inside = (e: EdlEvent) => e.atSec >= t0 - 1e-6 && e.atSec < t1 - 0.02;
  // An effect that shows another shot names it by its place in the cut, which moves.
  const lead = Math.max(0, edl.events.findIndex(inside));
  const count = edl.events.filter(inside).length;
  const events = edl.events
    .filter(inside)
    .map((e, i) => {
      const end = Math.min(e.atSec + e.durSec, t1);
      const ev = { ...e, atSec: r3(e.atSec - t0), durSec: r3(end - e.atSec) };
      if (i === 0) delete ev.transitionIn;
      if (ev.transitionIn && ev.transitionIn.durSec > ev.durSec * 0.8) delete ev.transitionIn;
      ev.fx = e.fx.filter((f) => (f.fromSec ?? 0) < ev.durSec);
      if (e.vfx) ev.vfx = e.vfx.filter((v) => v.fromSec < ev.durSec - 0.05).map((v) => ({ ...v, toSec: Math.min(v.toSec, ev.durSec), ...(v.with !== undefined ? { with: v.with - lead } : {}) })).filter((v) => v.with === undefined || (v.with >= 0 && v.with < count));
      if (!ev.transitionIn) delete ev.vfxIn;
      if (ev.freezeSec && ev.freezeSec > ev.durSec) delete ev.freezeSec;
      return ev;
    });
  const clip = <T extends { fromSec: number; toSec: number }>(list: T[]) =>
    list.filter((x) => x.toSec > t0 && x.fromSec < t1).map((x) => ({ ...x, fromSec: r3(Math.max(0, x.fromSec - t0)), toSec: r3(Math.min(t1, x.toSec) - t0) }));
  const dur = r3(events.reduce((a, e) => Math.max(a, e.atSec + e.durSec), 0));
  return { edl: { ...edl, durationSec: dur, events, grades: clip(edl.grades), overlays: clip(edl.overlays), text: clip(edl.text) }, t0, t1: t0 + dur };
}

/** Coverage with the slots a sliced cut uses, unchanged (slot indices stay valid). */
export const coverageOf = (slots: SlotPlan[]): CoverageSlot[] => slots.map(({ index, title, startSec, durSec, composition }) => ({ index, title, startSec, durSec, composition }));

const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

/**
 * Director mode's whole timeline as pieces: the shots' own words and videos,
 * Custom VFX pacing (pacing set from a shot follows that shot), lip sync and
 * who sings it. What "Make the video" sends, and what "Preview" cuts.
 */
export function reelSegments(reel: Reel, placed: PlacedPrompt[], map: Pick<MusicMap, "sections" | "durationSec"> | null): { segments: Segment[]; directions: DirectionBlock[] } {
  const durationSec = map?.durationSec ?? reel.song?.durationSec ?? placed.reduce((a, p) => Math.max(a, p.startSec + p.durationSec), 0);
  const directions = followPrompts(reel.directions ?? [], placed.map((p) => ({ id: p.block.id, startSec: p.startSec, durationSec: p.durationSec })));
  const at = (t: number) => placed.find((p) => t >= p.startSec && t < p.startSec + p.durationSec) ?? null;
  const clipName = (id: string) => reel.clips?.find((c) => c.id === id)?.name ?? "your video";
  const segments = planSegments({
    durationSec,
    directions,
    lips: reel.lipsync,
    performers: reel.performers ?? [],
    film: reel.direction ?? "",
    style: lookPrompt(reel.look) ?? undefined,
    promptAt: (t) => at(t)?.block.prompt ?? "",
    sectionAt: (t) => map?.sections.find((x) => t >= x.startSec && t < x.endSec)?.label ?? null,
    cuts: placed.slice(1).map((p) => p.startSec),
    footageAt: (t) => {
      const p = at(t);
      const c = p?.block.clip;
      return p && c ? { clipId: c.clipId, offsetSec: c.fromSec - p.startSec, name: clipName(c.clipId) } : null;
    },
  });
  return { segments, directions };
}

/**
 * Every moment plays the piece that owns it on the timeline.
 *
 * The director's re-cut treats coverage as a pool — fine for a song cut from
 * one plan, wrong for the owner's timeline, where shot 2 IS "the boxer clip,
 * 3.4 s in". Measured before this: a 25-shot reel cut from three videos never
 * showed the boxer once, because the re-cut drew every stretch from the party
 * and bull-riding pieces. So after the re-cut, an event takes the slot under
 * its own middle; where it starts inside that piece is kept from the re-cut
 * (that is what makes a jump cut inside one shot), held inside the piece.
 */
export function pinToTime(edl: Edl, slots: CoverageSlot[]): Edl {
  const at = (t: number) => slots.find((s) => t >= s.startSec - 1e-6 && t < s.startSec + s.durSec - 1e-6) ?? slots[slots.length - 1];
  return {
    ...edl,
    events: edl.events.map((e) => {
      const s = slots.length ? at(e.atSec + e.durSec / 2) : null;
      if (!s) return e;
      if (s.index === e.slot) return e;
      // The re-cut's own offset, held inside the owner's piece.
      const room = Math.max(0, s.durSec - e.durSec);
      const inSec = Math.min(Math.max(0, e.inSec ?? e.atSec - s.startSec), room);
      return { ...e, slot: s.index, inSec: Math.round(inSec * 1000) / 1000 };
    }),
  };
}
