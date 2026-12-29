// ---------------------------------------------------------------------------
// B-roll with a reason.
//
// A stretch of performance that never leaves the performer goes flat, and a
// cutaway dropped in at random is worse. This pass finds the performance runs
// in a finished cut and puts the owner's OWN footage of places, details and
// texture into them, each for a stated reason:
//
//   establishing  opens the film or a new section: where are we?
//   detail insert lands on a hit: the chain, the hands, the shoes
//   atmosphere    while nobody sings and the song is quiet
//   cutaway       breaks a run of the same performer, near them in light and colour
//
// The cut is not touched: same events, same frames, same song underneath, so a
// lip-synced line carries straight on under the picture. Only which clip an
// event shows changes, the replaced shot is remembered on the event, and
// nothing is ever invented — with no such footage the pass does nothing and
// `missing` says what to film.
//
// Pure and seeded by the cut itself.
// ---------------------------------------------------------------------------

import type { MusicMap } from "../audio/music-map";
import type { Edl, EdlEvent } from "../direction/edl";
import { momentsOf } from "../direction/energy";
import { lookAt, missingCoverage, type ClipLook, type ShotLook, type ShotRole } from "./look";

export interface SourceRef {
  slot: number;
  clipId: string;
  fromSec: number;
}

/** What an event is doing in the film, for the timeline and the receipt. */
export type TimelineRole = "primary performance" | "secondary performance" | "action" | "establishing B-roll" | "detail insert" | "atmosphere" | "cutaway";

export interface Cutaway {
  event: number;
  atSec: number;
  durSec: number;
  clipId: string;
  fromSec: number;
  role: TimelineRole;
  /** Why this shot, here. */
  why: string;
}

export interface CutawayPlan {
  edl: Edl;
  sources: SourceRef[];
  /** Coverage for the slots this pass added: parent slot + title. */
  added: { slot: number; parent: number; title: string }[];
  cutaways: Cutaway[];
  roles: TimelineRole[];
  missing: { need: string; without: string }[];
}

interface Window {
  clipId: string;
  from: number;
  len: number;
  look: ShotLook;
  used: boolean;
}

const r3 = (n: number) => Math.round(n * 1000) / 1000;
const BROLL: ShotRole[] = ["establishing", "detail", "atmosphere"];
/** B-roll never takes more of the film than this, or it stops being the performer's video. */
const MAX_SHARE = 0.3;
const GAP_SEC = 4;

/** Stretches of a clip with nobody leading them, inside one take (never across the clip's own cuts). */
export function brollWindows(c: ClipLook): Window[] {
  const out: Window[] = [];
  const edges = [0, ...c.cuts, c.durationSec];
  for (let k = 0; k + 1 < edges.length; k++) {
    let start: number | null = null;
    const close = (end: number) => {
      if (start !== null && end - start >= 0.8) out.push({ clipId: c.id, from: r3(start), len: r3(end - start), look: lookAt(c, start, end - start), used: false });
      start = null;
    };
    for (let t = edges[k]; t < edges[k + 1] - 0.05; t += c.step) {
      const l = lookAt(c, t, c.step);
      if (BROLL.includes(l.role)) start ??= t;
      else close(t);
    }
    close(edges[k + 1]);
  }
  return out.filter((w) => BROLL.includes(w.look.role));
}

const ROLE: Record<string, TimelineRole> = { establishing: "establishing B-roll", detail: "detail insert", atmosphere: "atmosphere" };

export function planCutaways(input: {
  edl: Edl;
  map: MusicMap;
  sources: SourceRef[];
  looks: Map<string, ClipLook>;
  /** Where words are sung (a cutaway may sit on them, but would rather not). */
  lines?: { startSec: number; endSec?: number }[] | null;
  /** Names, for the timeline. */
  names?: Record<string, string>;
}): CutawayPlan {
  const { map, looks, names = {} } = input;
  const src = new Map(input.sources.map((s) => [s.slot, s]));
  const events: EdlEvent[] = input.edl.events.map((e) => ({ ...e }));
  const lookOfEvent = (e: EdlEvent): { clip: string; look: ShotLook } | null => {
    const s = src.get(e.slot);
    const c = s && looks.get(s.clipId);
    return s && c ? { clip: s.clipId, look: lookAt(c, s.fromSec + (e.inSec || 0), e.durSec) } : null;
  };
  const seen = events.map(lookOfEvent);

  // The clip that carries most of the performance is the primary one.
  const lead = new Map<string, number>();
  seen.forEach((s, i) => s && s.look.role === "performance" && lead.set(s.clip, (lead.get(s.clip) ?? 0) + events[i].durSec));
  const primary = [...lead].sort((a, b) => b[1] - a[1])[0]?.[0];
  const roleOf = (s: (typeof seen)[number]): TimelineRole =>
    !s ? "primary performance" : s.look.role === "performance" ? (s.clip === primary ? "primary performance" : "secondary performance") : s.look.role === "action" ? "action" : ROLE[s.look.role];
  const roles = seen.map(roleOf);
  const missing = missingCoverage([...looks.values()]);

  // The key is the clip the PC can play; a look's own id is only a label.
  const windows = [...looks].flatMap(([clipId, l]) => brollWindows(l).map((w) => ({ ...w, clipId })));
  const cutaways: Cutaway[] = [];
  const sources = [...input.sources];
  const added: CutawayPlan["added"] = [];
  const same = { edl: { ...input.edl, events }, sources, added, cutaways, roles, missing };
  if (!windows.length) return same;

  // What the cut already shows of the B-roll is spent.
  const isBroll = (r: TimelineRole) => r === "establishing B-roll" || r === "detail insert" || r === "atmosphere" || r === "cutaway";
  events.forEach((e, i) => {
    const s = src.get(e.slot);
    if (!s || !isBroll(roles[i])) return;
    const a = s.fromSec + (e.inSec || 0);
    for (const w of windows) if (w.clipId === s.clipId && a < w.from + w.len && a + e.durSec > w.from) w.used = true;
  });

  const total = input.edl.durationSec;
  let spent = events.reduce((a, e, i) => a + (isBroll(roles[i]) ? e.durSec : 0), 0);
  let lastAt = -Infinity;
  events.forEach((e, i) => isBroll(roles[i]) && e.atSec < 0.1 && (lastAt = e.atSec));
  const drops = momentsOf(map).drops;
  const sung = (e: EdlEvent) => !!input.lines?.some((l) => l.startSec < e.atSec + e.durSec - 0.1 && (l.endSec ?? l.startSec + 2) > e.atSec + 0.1);
  let next = Math.max(-1, ...input.sources.map((s) => s.slot), ...events.map((e) => e.slot)) + 1;

  events.forEach((e, i) => {
    if (isBroll(roles[i])) return void (lastAt = e.atSec + e.durSec);
    if (!seen[i] || e.layer || e.durSec < 0.45 || e.durSec > 4) return;
    if (e.atSec - lastAt < GAP_SEC || (spent + e.durSec) / total > MAX_SHARE) return;
    // The performer lands the drop, always.
    if (drops.some((d) => Math.abs(d.at - e.atSec) < 0.1)) return;
    const s = map.sections.find((x) => e.atSec >= x.startSec - 0.05 && e.atSec < x.endSec - 0.05);
    const opens = i === 0 || (s && Math.abs(s.startSec - e.atSec) < 0.12);
    const hook = s && (s.label === "chorus" || s.label === "drop");
    // The first shot of a hook belongs to whoever is singing it.
    if (opens && hook) return;
    // A cutaway goes BETWEEN two looks at the performer, or opens the film.
    const run = i > 0 && i < events.length - 1 && !isBroll(roles[i - 1]) && !!seen[i - 1];
    if (!opens && !run) return;
    const voice = sung(e);
    const hit = map.events.some((x) => x.strength >= 0.6 && Math.abs(x.atSec - e.atSec) < 0.07 && x.kind !== "hat");
    const quiet = (s?.arousal ?? 0.5) < 0.45;
    const want: ShotRole[] = opens ? ["establishing", "atmosphere"] : hit ? ["detail", "establishing"] : quiet ? ["atmosphere", "establishing", "detail"] : ["detail", "establishing", "atmosphere"];
    // Mid-line, only a hit is reason enough to leave the singer.
    if (voice && !hit && !opens) return;
    const near = seen[i]!.look;
    const need = e.durSec * Math.max(1, typeof e.speed === "number" ? e.speed : 1);
    let best: { w: Window; v: number } | null = null;
    for (const w of windows) {
      if (w.used || w.len + 0.02 < Math.min(need, e.durSec) || !want.includes(w.look.role)) continue;
      const v = 1 - want.indexOf(w.look.role) * 0.35 - (w.look.dark !== near.dark ? 0.25 : 0) - Math.min(0.3, Math.abs(w.look.warm - near.warm) * 0.3) - (w.clipId === seen[i]!.clip ? 0.4 : 0) + Math.min(0.2, w.len * 0.03);
      if (!best || v > best.v) best = { w, v };
    }
    if (!best || best.v < 0.2) return;
    const { w } = best;
    w.used = true;
    const role: TimelineRole = opens || w.look.role !== "establishing" ? ROLE[w.look.role] : "cutaway";
    const why = opens
      ? i === 0 ? "opens the film on the place before anyone is in it" : `says the song has moved on: ${s!.label} starts here`
      : w.look.role === "detail" ? (hit ? "a close detail on the hit" : "a close detail to break the run of performance")
        : quiet ? "room to breathe while nobody is singing" : "looks away from the performer and comes straight back";
    const slot = next++;
    const name = names[w.clipId] ?? "your clip";
    sources.push({ slot, clipId: w.clipId, fromSec: w.from });
    added.push({ slot, parent: e.slot, title: `${role[0].toUpperCase()}${role.slice(1)} · ${name}` });
    events[i] = { ...e, slot, inSec: 0, composition: "b-roll", covers: e.slot, reason: `${e.reason}; ${why}` };
    roles[i] = role;
    cutaways.push({ event: i, atSec: e.atSec, durSec: e.durSec, clipId: w.clipId, fromSec: w.from, role, why });
    spent += e.durSec;
    lastAt = e.atSec + e.durSec;
  });
  return { ...same, edl: { ...input.edl, events } };
}
