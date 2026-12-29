// ---------------------------------------------------------------------------
// Which ten seconds of an edit to show as a style's preview.
//
// Round the first drop is where most styles show themselves, but not all: the
// effect a style is named for may land better later, on a clearer shot. So every
// bar of the song is tried, and the stretch with the most of the style in it wins.
// ---------------------------------------------------------------------------

import type { MusicMap } from "../audio/music-map";
import { momentsOf } from "../direction/energy";
import type { Edl } from "../direction/edl";
import { styleOfRecord, type MyStyleRecord } from "../vfx/mine";

const LONG = 10;

/** The techniques a style is named for. */
export const signaturesOf = (r: MyStyleRecord): string[] =>
  [...new Set((styleOfRecord(r).vfxStyle?.recipe.steps ?? []).filter((s) => s.role === "signature").map((s) => s.technique))];

export interface Showcase {
  from: number;
  to: number;
  /** The moment for the still: the middle of its best signature shot. */
  at: number;
}

export function showcase(map: MusicMap, edl?: Pick<Edl, "events">, signatures: string[] = []): Showcase {
  const bar = 240 / (map.bpm || 100);
  const drop = momentsOf(map).drops[0]?.at ?? map.sections.find((s) => s.label === "chorus")?.startSec ?? map.durationSec / 2;
  const long = Math.min(LONG, map.durationSec);
  const home = Math.max(0, Math.min(drop - bar, map.durationSec - long));
  const uses = (edl?.events ?? []).flatMap((e) => (e.vfx ?? []).map((u) => ({ id: u.technique, from: e.atSec + u.fromSec, to: e.atSec + u.toSec })));
  const inside = (u: { from: number; to: number }, a: number) => Math.max(0, Math.min(a + long, u.to) - Math.max(a, u.from));
  const worth = (a: number) => {
    const seen = new Map<string, number>();
    for (const u of uses) {
      const sec = inside(u, a);
      if (sec > 0.2) seen.set(u.id, (seen.get(u.id) ?? 0) + sec);
    }
    // Variety counts most, then time on screen; two and a half seconds of one effect is enough to know it.
    let n = 0;
    for (const [id, sec] of seen) n += (signatures.includes(id) ? 2.5 : 0.8) + Math.min(2.5, sec) * (signatures.includes(id) ? 1 : 0.2);
    const loud = map.sections.reduce((x, s) => x + (s.arousal ?? 0.5) * Math.max(0, Math.min(a + long, s.endSec) - Math.max(a, s.startSec)), 0) / long;
    return n + loud * 2;
  };
  let from = home;
  let best = worth(home) + 0.8; // the drop keeps its place unless another stretch is clearly better
  for (let a = 0; uses.length && a + long <= map.durationSec + 1e-6; a += bar) {
    const v = worth(a);
    if (v > best) [from, best] = [a, v];
  }
  const lead = uses.filter((u) => signatures.includes(u.id) && inside(u, from) > 0.2).sort((x, y) => inside(y, from) - inside(x, from))[0];
  const at = lead ? (Math.max(from, lead.from) + Math.min(from + long, lead.to)) / 2 : Math.min(from + long, drop >= from && drop < from + long ? drop + 0.35 : from + long / 2);
  return { from, to: from + long, at };
}
