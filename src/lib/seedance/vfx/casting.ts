// ---------------------------------------------------------------------------
// Casting — which of the owner's shots suit this style, and never the same
// moment twice in a row.
//
// Movement alone picked the shots before: a slow R&B style opened on a
// motorbike rolling upside down, twice running, with a singer's close-up
// sitting unused in the same pile (seen in the Liquid Reverie test,
// 2026-12-27). An editor casts for the look first:
//
//   * a style whose effects wrap a performer wants shots with one in them
//   * a quiet style wants a calm camera and a face; a spinning one ruins it
//   * lettering and new worlds want a steady camera
//   * a moment already shown a few seconds ago is not shown again when
//     anything fresher will do
//
// Pure.
// ---------------------------------------------------------------------------

import type { Edl, EdlEvent } from "../direction/edl";
import { lookAt, type ClipLook } from "./look";
import type { VfxRecipe } from "./recipe";
import { techniqueById } from "./techniques";

export interface CastFor {
  recipe?: VfxRecipe | null;
  /** The style's own strength: quiet styles are cast differently from loud ones. */
  strength?: string;
}

const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));
const r3 = (n: number) => Math.round(n * 1000) / 1000;

/** How well a stretch of a clip suits the style. About −1.5 to +1; 0 = no opinion. */
export function styleFit(c: ClipLook, fromSec: number, lenSec: number, style: CastFor): number {
  const l = lookAt(c, fromSec, lenSec);
  const steps = style.recipe?.steps.filter((s) => s.role !== "finish") ?? [];
  const share = (f: (s: (typeof steps)[number]) => boolean) => (steps.length ? steps.filter(f).length / steps.length : 0);
  const people = share((s) => s.shots === "performer" || s.shots === "close" || !!techniqueById(s.technique)?.needs.includes("performer"));
  const pinned = share((s) => !!techniqueById(s.technique)?.needs.includes("steady-camera"));
  const a = Math.floor(fromSec / c.step);
  const cam = c.camera.slice(a, Math.max(a + 1, Math.ceil((fromSec + lenSec) / c.step)));
  const spin = clamp((cam.reduce((x, y) => x + y, 0) / Math.max(1, cam.length) - 0.35) / 0.65, 0, 1);
  let v = people * (l.person >= 0.6 ? 0.45 : l.person < 0.4 ? -0.5 : 0) + pinned * (l.steady ? 0.3 : -0.3);
  if (style.strength === "subtle" || style.strength === "medium") {
    const soft = style.strength === "subtle" ? 1 : 0.75;
    v += soft * (-1.3 * spin + (l.role === "performance" ? 0.7 : l.role === "action" ? -0.7 : 0) + (l.size === "close" ? 0.25 : 0));
  }
  return v;
}

export interface Fresh {
  edl: Edl;
  sources: { slot: number; clipId: string; fromSec: number }[];
  added: { slot: number; parent: number; clipId: string; fromSec: number }[];
}

/** Seconds after which seeing a moment again is a callback instead of a mistake. */
const REPEAT_SEC = 12;

/**
 * Replace every shot that replays what was on screen moments ago with another
 * moment: the best-suited stretch nobody has seen, from a different clip to its
 * neighbours when there is one. When the pile has nothing fresher the shot stays.
 */
export function freshen(edl: Edl, sourcesIn: Fresh["sources"], looks: Map<string, ClipLook>, style: CastFor): Fresh {
  const sources = [...sourcesIn];
  const src = new Map(sources.map((s) => [s.slot, s]));
  const events = edl.events.map((e) => ({ ...e }));
  const added: Fresh["added"] = [];
  const need = (e: EdlEvent) => e.durSec * Math.max(1, typeof e.speed === "number" ? e.speed : e.speed ? 1.4 : 1);
  const at = (e: EdlEvent) => {
    const s = src.get(e.slot);
    return s ? { clip: s.clipId, a: s.fromSec + (e.inSec || 0), b: s.fromSec + (e.inSec || 0) + need(e) } : null;
  };
  const shown: { clip: string; a: number; b: number; end: number }[] = [];
  const seenShare = (clip: string, a: number, b: number, when: number) =>
    Math.max(0, ...shown.filter((x) => x.clip === clip && when - x.end < REPEAT_SEC).map((x) => Math.max(0, Math.min(b, x.b) - Math.max(a, x.a)) / Math.max(0.01, b - a)));
  let next = Math.max(-1, ...sources.map((s) => s.slot), ...events.map((e) => e.slot)) + 1;

  events.forEach((e, i) => {
    let w = at(e);
    if (!w) return;
    const prev = i ? at(events[i - 1]) : null;
    // The same take running on through a cut is a jump cut, and deliberate.
    const runsOn = prev && prev.clip === w.clip && Math.abs(prev.b - w.a) < 0.1;
    if (!e.layer && !runsOn && e.durSec >= 0.4 && seenShare(w.clip, w.a, w.b, e.atSec) > 0.5) {
      const after = i + 1 < events.length ? at(events[i + 1]) : null;
      const len = w.b - w.a;
      let best: { clip: string; from: number; v: number } | null = null;
      for (const [clip, c] of looks) {
        for (let from = 0; from + len <= c.durationSec - 0.05; from += c.step) {
          if (c.cuts.some((x) => x > from + 0.05 && x < from + len - 0.05)) continue;
          const seen = seenShare(clip, from, from + len, e.atSec);
          if (seen > 0.25) continue;
          const v = styleFit(c, from, len, style) - seen - (clip === prev?.clip ? 0.8 : 0) - (clip === after?.clip ? 0.4 : 0) - shown.filter((x) => x.clip === clip).length * 0.08;
          if (!best || v > best.v) best = { clip, from: r3(from), v };
        }
      }
      if (best) {
        const slot = next++;
        const s = { slot, clipId: best.clip, fromSec: best.from };
        sources.push(s);
        src.set(slot, s);
        added.push({ ...s, parent: e.slot });
        events[i] = { ...e, slot, inSec: 0, reason: `${e.reason}; a fresh moment instead of one just shown` };
        w = at(events[i])!;
      }
    }
    shown.push({ ...w, end: e.atSec + e.durSec });
  });
  return { edl: { ...edl, events }, sources, added };
}
