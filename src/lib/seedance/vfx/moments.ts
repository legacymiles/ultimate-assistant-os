// ---------------------------------------------------------------------------
// The moments people replay.
//
// A set piece takes over the whole world of a shot: the artist is a giant over
// a city, waist-deep in black water, in a hall that rolls over, one of a
// thousand of themselves. It only works if there are few of them, if the shot
// is held long enough to be seen, and if it lands where the song lands. That is
// pacing, so the VFX pacing decides all three:
//
//   which   a slow stretch opens on water and impossible places; a drop raises
//           the giant; fast cutting rolls the room
//   how long  each pacing holds its moment for its own number of beats, and the
//           short shots inside that time are joined into one so it can breathe
//   how often  the calmer the pacing, the further apart
//
// It runs on the finished cut, before the smaller techniques (plan.ts), which
// then stay off these shots. Pure and seeded.
// ---------------------------------------------------------------------------

import type { MusicMap, StructureSection } from "../audio/music-map";
import type { Edl, EdlEvent } from "../direction/edl";
import { beatOf, momentsOf } from "../direction/energy";
import { pacing, type DirectionBlock, type PacingId } from "../direction/vfxBlocks";
import { carries, type ShotLook, type Where } from "./look";
import { techniqueById } from "./techniques";

/**
 * How many times a film may leave the real world.
 *
 * None, unless something asks for it: the style is one of the few whose whole
 * idea is another world, the person named such a moment, wrote that they want it
 * surreal or magical, or gave a picture of a place. Even then it is one or two.
 * A film full of impossible places has no impossible place in it.
 */
const OTHER_WORLDS = new Set(["urban-reality-shift", "reality-rip", "liquid-reverie", "meltdown-morph", "velvet-suspension", "clone-theory", "out-of-frame"]);
const WANTS = /\b(surreal|dream ?like|dream ?(world|scape)|magic(al)?|fantasy|fairy ?tale|castle|another (world|planet)|other ?world(ly)?|impossible|trippy|psychedelic)\b/i;
export function worldsFor(input: { style?: string; words?: string; asked?: string[]; place?: string; durationSec: number }): number {
  const named = input.asked?.length ?? 0;
  const long = Math.max(1, Math.round(input.durationSec / 75));
  const wants = !!input.place || WANTS.test(input.words ?? "");
  if (!named && !wants && !OTHER_WORLDS.has(input.style ?? "")) return 0;
  return Math.max(named, Math.min(4, wants ? long + 1 : long));
}

export type MomentKind = "giant-over-city" | "black-water-mirror" | "screen-pullout" | "gravity-room" | "army-of-one" | "impossible-place";

/** What each pacing does with a moment. `beats` is how long it is held; `apart` the seconds before the next. */
export const MOMENT_PACE: Record<PacingId, { kinds: MomentKind[]; beats: number; apart: number }> = {
  "slow-burn": { kinds: ["black-water-mirror", "impossible-place", "screen-pullout"], beats: 12, apart: 26 },
  weightless: { kinds: ["black-water-mirror", "impossible-place", "giant-over-city"], beats: 10, apart: 24 },
  "flow-state": { kinds: ["impossible-place", "gravity-room", "black-water-mirror"], beats: 8, apart: 20 },
  "hypnotic-loop": { kinds: ["screen-pullout", "army-of-one", "gravity-room"], beats: 8, apart: 18 },
  pulse: { kinds: ["army-of-one", "impossible-place", "giant-over-city"], beats: 8, apart: 18 },
  "speed-ramp": { kinds: ["gravity-room", "screen-pullout", "giant-over-city"], beats: 6, apart: 16 },
  "impact-cuts": { kinds: ["giant-over-city", "army-of-one", "gravity-room"], beats: 6, apart: 15 },
  "rapid-fire": { kinds: ["gravity-room", "army-of-one", "screen-pullout"], beats: 5, apart: 14 },
  explosive: { kinds: ["giant-over-city", "army-of-one", "gravity-room"], beats: 8, apart: 14 },
  chaos: { kinds: ["gravity-room", "screen-pullout", "giant-over-city"], beats: 4, apart: 12 },
};

type Pick = [MomentKind, string?];
const P = (plate: string): Pick => ["impossible-place", plate];
const GIANT: Pick = ["giant-over-city"], WATER: Pick = ["black-water-mirror"], SCREEN: Pick = ["screen-pullout"], ROOM: Pick = ["gravity-room"], ARMY: Pick = ["army-of-one"];

/** Places any style may borrow once its own are spent. */
const PLACES = ["flooded-opera", "sky-city", "giants-dunes", "velvet-room"];

/** Each style's own moments, most typical first. A style is as much what it never does. */
export const STYLE_MOMENTS: Record<string, Pick[]> = {
  "riot-frame": [ARMY, SCREEN, P("ember-ruins")],
  "out-of-frame": [SCREEN, GIANT, P("giants-dunes")],
  "chrome-havoc": [ROOM, WATER, P("sky-city")],
  "phantom-pressure": [ARMY, ROOM, WATER],
  "detonation-theory": [GIANT, ARMY, ROOM],
  "signal-damage": [SCREEN, ROOM, P("sky-city")],
  "iced-out-illusions": [WATER, GIANT, P("flooded-opera")],
  "floating-assets": [P("cloud-palace"), GIANT, SCREEN],
  "neon-velocity": [ROOM, SCREEN, P("neon-megacity")],
  "clone-theory": [ARMY, SCREEN, P("concrete-maze")],
  "cashfall-cinema": [GIANT, P("flooded-opera"), ARMY],
  "wallbreak-typography": [GIANT, ROOM, P("concrete-maze")],
  "nightwatch-protocol": [SCREEN, GIANT, P("concrete-maze")],
  "concrete-atmosphere": [ROOM, P("concrete-maze"), GIANT],
  "laser-grid-lock": [ROOM, ARMY, WATER],
  "streetframe-collage": [SCREEN, ARMY, P("sky-city")],
  "urban-reality-shift": [P("sky-city"), GIANT, P("neon-megacity")],
  emberstorm: [P("ember-ruins"), ARMY, GIANT],
  "velvet-suspension": [P("velvet-room"), WATER, P("flooded-opera")],
  "liquid-reverie": [WATER, P("flooded-opera"), P("mirror-sea")],
  "memory-in-motion": [SCREEN, WATER, P("flooded-opera")],
  "halo-drift": [WATER, P("cloud-palace"), P("flooded-opera")],
  "frozen-in-motion": [P("giants-dunes"), WATER, ROOM],
  "afterglow-film": [SCREEN, P("mirror-sea"), P("flooded-opera")],
  "scribble-warfare": [SCREEN, P("giants-dunes"), ARMY],
  "dimension-type": [GIANT, P("giants-dunes"), ROOM],
  "prism-collision": [ROOM, WATER, P("other-world")],
  "reality-rip": [P("other-world"), SCREEN, P("sky-city")],
  "particle-invasion": [P("giants-dunes"), GIANT, P("desert-monolith")],
  "meltdown-morph": [ROOM, P("other-world"), P("velvet-room")],
};

/** The pacing in force at a time: the person's own block, else what the song itself is doing. */
export function paceAt(map: MusicMap, blocks: DirectionBlock[], sec: number): PacingId {
  const mine = blocks.filter((b) => b.enabled && sec >= b.startSec - 0.01 && sec < b.startSec + b.durationSec).sort((a, b) => b.createdAt - a.createdAt)[0];
  if (mine) return mine.pacing;
  const s = map.sections.find((x) => sec >= x.startSec - 0.01 && sec < x.endSec) ?? map.sections[map.sections.length - 1];
  return s ? paceOfSection(map, s) : "flow-state";
}

export function paceOfSection(map: MusicMap, s: StructureSection): PacingId {
  if (momentsOf(map).drops.some((d) => d.at >= s.startSec - 0.5 && d.at < s.startSec + 2)) return "explosive";
  if (s.label === "build") return "speed-ramp";
  if (s.label === "breakdown") return "weightless";
  if (s.label === "bridge") return s.arousal > 0.6 ? "hypnotic-loop" : "weightless";
  if (s.label === "chorus") return s.arousal >= 0.8 ? "impact-cuts" : "pulse";
  if (s.arousal >= 0.85) return "rapid-fire";
  if (s.arousal >= 0.66) return "pulse";
  return s.arousal >= 0.42 ? "flow-state" : "slow-burn";
}

export interface Moment {
  /** The event it sits on, by id. */
  event: string;
  atSec: number;
  durSec: number;
  technique: MomentKind;
  params: Record<string, string | number | boolean>;
  pacing: PacingId;
  why: string;
}

export interface MomentsInput {
  edl: Edl;
  map: MusicMap;
  /** The VFX editing style's id. */
  style?: string;
  blocks?: DirectionBlock[];
  look?: (e: EdlEvent) => ShotLook | null;
  where?: (e: EdlEvent) => Where | null;
  sings?: (e: EdlEvent) => boolean;
  /** Seconds of film left in this shot's clip after its in point, and how far back it may start. */
  room?: (e: EdlEvent) => { after: number; before: number };
  /** Which scene of the director's story an instant belongs to. A moment never runs from one scene into another. */
  scene?: (atSec: number) => string | null;
  /** The person's own picture of a place, when they gave one: it is used before any of ours. */
  place?: string;
  banned?: string[];
  /** Set pieces the person asked for by name: they come first, and they always get a place. */
  asked?: string[];
  /** Stretches the person set by hand: nothing is added there. */
  keep?: { fromSec: number; toSec: number }[];
  /** How many at most; 0 = none. Absent = worldsFor(). */
  most?: number;
}

const r3 = (n: number) => Math.round(n * 1000) / 1000;
/** The moment is the event: a stutter, a freeze or a rewind on the same shot is taken off it. A picture laid over it is somebody's choice and stays. */
const free = (e: EdlEvent) => !e.layer;
const rateOf = (e: EdlEvent) => (!e.speed ? 1 : e.speed.kind === "constant" ? e.speed.rate : (e.speed.from + e.speed.to) / 2);
/** Under this a world has no time to be understood. */
const MIN_HOLD = 1.5;

export function placeMoments(input: MomentsInput): { edl: Edl; moments: Moment[] } {
  const { map, blocks = [], look = () => null, where = () => null, sings = () => false, room = () => ({ after: Infinity, before: 0 }), scene = () => null, banned = [], asked = [], keep = [] } = input;
  const wished = (id: string) => asked.includes(id);
  const most = input.most ?? worldsFor({ style: input.style, asked, place: input.place, durationSec: input.edl.durationSec });
  if (!most) return { edl: input.edl, moments: [] };
  const beat = beatOf(map);
  const drops = momentsOf(map).drops;
  const seed = input.edl.seed >>> 0;
  let events = input.edl.events.map((e) => ({ ...e }));
  const moments: Moment[] = [];

  // Where the song turns, the biggest turns first.
  const anchors: { at: number; weight: number; what: string }[] = [
    ...drops.map((d, i) => ({ at: d.at, weight: 3 - i * 0.01, what: "the drop lands here" })),
    ...map.sections.map((s, i) => ({ at: s.startSec, weight: (s.label === "chorus" ? 1.6 : s.label === "breakdown" || s.label === "bridge" ? 1.45 : s.label === "intro" ? 0.7 : 1) + s.arousal * 0.4 + (i ? Math.abs(s.arousal - map.sections[i - 1].arousal) : 0.3), what: i ? "the song turns here" : "it opens the film" })),
    // A long section has a middle worth something too.
    ...map.sections.filter((s) => s.endSec - s.startSec > 22).map((s) => ({ at: s.startSec + Math.round((s.endSec - s.startSec) / 2 / (beat * 4)) * beat * 4, weight: 0.55 + s.arousal * 0.3, what: "it keeps a long section alive" })),
    // And every four bars a new phrase begins: the quietest reason, used only where nothing bigger is near.
    ...Array.from({ length: Math.floor(input.edl.durationSec / (beat * 16)) }, (_, i) => ({ at: (i + 1) * beat * 16, weight: 0.45, what: "a new phrase starts here" })),
  ];
  const seen: typeof anchors = [];
  for (const a of anchors.sort((x, y) => y.weight - x.weight)) if (a.at < input.edl.durationSec - 1.5 && !seen.some((s) => Math.abs(s.at - a.at) < 2)) seen.push(a);

  const uses = new Map<string, number>();
  const kindUses = new Map<MomentKind, number>();
  // `by`: how much the pacing outweighs the style. One the person placed there has the last word.
  const kindsFor = (pace: PacingId, turn: number, by: number): { p: Pick; r: number }[] => {
    const typical = STYLE_MOMENTS[input.style ?? ""] ?? [];
    const all: Pick[] = [...typical];
    for (const id of asked) if (!all.some((p) => p[0] === id)) all.push([id as MomentKind]);
    for (const k of MOMENT_PACE[pace].kinds) if (!all.some((p) => p[0] === k)) all.push(k === "impossible-place" ? P(PLACES[(seed + turn) % PLACES.length]) : [k]);
    // Always another place in hand, so the same one never has to come round twice.
    for (let i = 0; i < PLACES.length; i++) if (!all.some((p) => p[1] === PLACES[(seed + i) % PLACES.length])) all.push(P(PLACES[(seed + i) % PLACES.length]));
    if (input.place) all.unshift(["impossible-place", input.place]);
    const rank = (p: Pick) => {
      const s = typical.indexOf(p);
      const q = MOMENT_PACE[pace].kinds.indexOf(p[0]);
      // Seen once is a surprise. Seen twice is a habit.
      return (s < 0 ? 3 : s * 0.7) + (q < 0 ? 2.6 : q * 0.8) * by + (uses.get(p.join(":")) ?? 0) * 6 + (kindUses.get(p[0]) ?? 0) * 2.2 - (p[1] && p[1] === input.place ? 4 : 0) - (wished(p[0]) && !kindUses.get(p[0]) ? 20 : 0);
    };
    return all.map((p) => ({ p, r: rank(p) })).sort((a, b) => a.r - b.r);
  };

  /** The best a turn of the song can offer right now: which shot, held how long, as what. */
  const bestAt = (a: (typeof seen)[number]) => {
    const pace = paceAt(map, blocks, a.at + 0.05);
    const rule = MOMENT_PACE[pace];
    if (moments.some((m) => Math.abs(m.atSec - a.at) < Math.min(rule.apart, MOMENT_PACE[m.pacing].apart))) return null;
    const want = Math.min(6.5, Math.max(2.2, rule.beats * beat));
    const kinds = kindsFor(pace, moments.length, blocks.some((b) => b.enabled && a.at >= b.startSec - 0.01 && a.at < b.startSec + b.durationSec) ? 1.7 : 1);
    let best: { score: number; i: number; n: number; held: EdlEvent; kind: Pick; pace: PacingId; what: string } | null = null;
    for (let i = 0; i < events.length; i++) {
      const e = events[i];
      if (e.atSec < a.at - 0.12) continue;
      if (e.atSec > a.at + 4.2) break;
      if (!free(e) || (sings(e) && (e.reverse || e.stutter || e.freezeSec)) || keep.some((k) => e.atSec < k.toSec && e.atSec + e.durSec > k.fromSec) || moments.some((m) => m.event === e.id || Math.abs(m.atSec - e.atSec) < 12)) continue;
      // Hold: join the shots after it until the world has been seen.
      const sung = sings(e);
      const here = scene(e.atSec + 0.02);
      let dur = e.durSec;
      let n = 1;
      const film = room(e);
      const rate = rateOf(e);
      while (dur < want - 0.15 && i + n < events.length) {
        const x = events[i + n];
        if (x.layer || (sings(x) && !sung) || (sung && x.slot !== e.slot) || keep.some((k) => x.atSec < k.toSec && x.atSec + x.durSec > k.fromSec)) break;
        if (drops.some((d) => d.at > e.atSec + 0.3 && d.at >= x.atSec - 0.05 && d.at < x.atSec + x.durSec) || scene(x.atSec + 0.02) !== here || scene(x.atSec + x.durSec - 0.06) !== here || moments.some((m) => m.event === x.id)) break;
        if ((dur + x.durSec) * rate > film.after + (sung ? 0 : film.before) + 0.02) break;
        dur = r3(dur + x.durSec);
        n++;
      }
      if (dur < MIN_HOLD) continue;
      // On a sung line the picture is tied to the song: it may run on, never slide.
      const back = sung ? 0 : Math.max(0, dur * rate - film.after);
      const held: EdlEvent = { ...e, durSec: dur, inSec: r3(Math.max(0, e.inSec - back)), ...(e.speed?.kind === "ramp" ? { speed: undefined } : {}), reverse: undefined, stutter: undefined, freezeSec: undefined };
      for (const k of ["speed", "reverse", "stutter", "freezeSec"] as const) if (held[k] === undefined) delete held[k];
      const l = look(held);
      // On a drop the song itself is not quiet, whatever the story is feeling.
      const w = /drop/.test(a.what) ? { ...(where(held) ?? l), quiet: false } : where(held) ?? l;
      const fit = kinds.find(({ p: [k] }) => {
        const t = techniqueById(k);
        return !!t && !banned.includes(k) && carries(t, l, w).ok && !(k === "screen-pullout" && sung) && dur >= (k === "army-of-one" || k === "screen-pullout" ? 2 : MIN_HOLD);
      });
      if (!fit) continue;
      // A shot that already has a fire or a storm in it brings that light along into the new world: a clean one goes first.
      const score = a.weight - fit.r * 0.38 - (e.atSec - a.at) * 0.3 - (w?.busy && fit.p[0] !== "screen-pullout" ? 0.6 : 0)
        // Somebody lit deep orange or blue by their own room is hard to believe in another one.
        - (fit.p[0] !== "screen-pullout" && Math.abs(look(e)?.warm ?? 0) > 0.55 ? 0.45 : 0);
      if (!best || score > best.score) best = { score, i, n, held, kind: fit.p, pace, what: a.what };
    }
    return best;
  };

  while (moments.length < most) {
    const best = seen.map(bestAt).reduce((a, b) => (b && (!a || b.score > a.score) ? b : a), null);
    if (!best) break;
    const { i, n, held, kind, pace, what } = best;
    events = [...events.slice(0, i), held, ...events.slice(i + n)];
    const [k, plate] = kind;
    uses.set(kind.join(":"), (uses.get(kind.join(":")) ?? 0) + 1);
    kindUses.set(k, (kindUses.get(k) ?? 0) + 1);
    const n10 = pacing(pace).n;
    const params: Moment["params"] = {
      ...(plate ? { plate } : {}),
      // A quiet giant stands in the clouds; a loud one in the city. A drop raises them out of the ground; anywhere else they are already there.
      ...(k === "giant-over-city" && n10 <= 3 ? { plate: "colossus-clouds", horizon: 0.59 } : {}),
      ...(k === "giant-over-city" && !/drop/.test(what) && n10 < 6 ? { enter: "there" } : {}),
      ...(k === "gravity-room" ? { turn: n10 >= 8 ? 360 : n10 >= 5 ? 180 : 90 } : {}),
      ...(k === "screen-pullout" ? { levels: held.durSec > 4 ? 3 : held.durSec > 2.8 ? 2 : 1 } : {}),
    };
    moments.push({ event: held.id, atSec: held.atSec, durSec: held.durSec, technique: k, params, pacing: pace, why: `${what}, and ${pacing(pace).name} holds it for ${held.durSec.toFixed(1)} s` });
  }
  return { edl: { ...input.edl, events }, moments: moments.sort((x, y) => x.atSec - y.atSec) };
}
