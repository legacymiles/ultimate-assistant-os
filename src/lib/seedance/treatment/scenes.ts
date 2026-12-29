// ---------------------------------------------------------------------------
// The treatment laid on the song.
//
// Every stretch of the song (direction/spans.ts) is one scene, and what kind of
// scene it is gets decided by looking at the WHOLE song: where the voice is,
// where it peaks, which passages were read as story, feeling or performance,
// how many events the story has left to tell. There are no percentages here.
// The balance of the finished video is counted afterwards and reported.
//
//   1. the ending and the unexpected pictures take their places first
//   2. each stretch says how much it wants the artist, the story, the world
//   3. the story is told in order, and the turn waits for the song's own turn
//   4. B-roll fills what is left with images nobody has seen yet; when those
//      run out an earlier image comes back on purpose, never by accident
//
// Pure and seeded: the same song and treatment give the same plan.
// ---------------------------------------------------------------------------

import type { MusicMap, StructureSection } from "../audio/music-map";
import type { Line } from "../audio/timeline";
import { clockOf, sectionAt, singsIn, spanEnds, vocalShare } from "../direction/spans";
import { ShownIdeas, isIllustration, thingsIn } from "./memory";
import { nameKey, noPerformer } from "./material";
import type { BrollIdea, Material, PlannedScene, Reading, SceneType, StoryBeat } from "./types";

export interface SceneInput {
  map: MusicMap;
  lines: Line[] | null;
  material: Material;
  brief: string;
  /** "Try another take": a different, equally valid layout. */
  variation?: number;
  /** What the person asked for more of, −1…1 each. 0 = the director decides. */
  lean?: Partial<Record<SceneType, number>>;
  /** 0 = no unexpected pictures, 1 = as many as the treatment has. */
  surprise?: number;
}

/** One stretch of the song with everything that decides what it shows. */
export interface Stretch {
  from: number;
  to: number;
  sec: StructureSection;
  vocals: number;
  sings: boolean;
  lyric: string;
  reading?: Reading;
  drop: boolean;
  /** Which appearance of this kind of section it is: the second chorus is 2. */
  pass: number;
}

const HOT = ["chorus", "drop"];
const QUIET = ["intro", "outro", "breakdown", "bridge", "instrumental"];
const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

/** Shortest scene that still reads when it is cut from filmed clips. */
const FILMED_MIN = 2.8;

/**
 * Filmed clips are a few seconds long. When the treatment has more moments than
 * the song has long stretches, the longest stretches are parted on a bar line,
 * so every moment gets its own place instead of one being held.
 */
function partFor(map: MusicMap, ends: number[], moments: number): number[] {
  const out = [...ends];
  const bars = clockOf(map).bars;
  while (out.length < moments) {
    const k = out.map((e, i) => ({ i, len: e - (i ? out[i - 1] : 0) })).sort((a, b) => b.len - a.len)[0];
    const from = k.i ? out[k.i - 1] : 0;
    if (k.len < FILMED_MIN * 2) break;
    const mid = from + k.len / 2;
    const bar = bars.filter((b) => b - from >= FILMED_MIN && out[k.i] - b >= FILMED_MIN).sort((a, b) => Math.abs(a - mid) - Math.abs(b - mid))[0];
    out.splice(k.i, 0, Math.round((bar ?? mid) * 1000) / 1000);
  }
  return out;
}

/** The treatment is told with clips that exist. */
export const isFilmed = (m: Material) => m.story.some((b) => b.clip) || m.broll.some((b) => b.clip);

export function stretches(map: MusicMap, lines: Line[] | null, readings: Reading[], moments = 0): Stretch[] {
  const ends = partFor(map, spanEnds(map), moments);
  const drops = map.events.filter((e) => e.kind === "drop" && e.strength >= 0.4).map((e) => e.atSec);
  return ends.map((to, i) => {
    const from = i ? ends[i - 1] : 0;
    const sec = sectionAt(map, (from + to) / 2);
    const over = readings
      .map((r) => ({ r, o: Math.min(to, r.toSec) - Math.max(from, r.fromSec) }))
      .filter((x) => x.o > 0.4)
      .sort((a, b) => b.o - a.o)[0]?.r;
    return {
      from, to, sec,
      vocals: vocalShare(lines, from, to),
      sings: singsIn(lines, from, to),
      lyric: (lines ?? []).filter((l) => l.endSec > from + 0.3 && l.startSec < to - 0.3).map((l) => l.text).join(" / ").slice(0, 400),
      ...(over ? { reading: over } : {}),
      drop: drops.some((d) => d >= from - 0.05 && d < to - 0.5),
      pass: map.sections.filter((s) => s.label === sec.label && s.startSec <= sec.startSec).length,
    };
  });
}

function rand(seedText: string) {
  let a = 2166136261;
  for (let i = 0; i < seedText.length; i++) a = Math.imul(a ^ seedText.charCodeAt(i), 16777619) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** How much this stretch wants the artist, the story and the world. */
function wants(x: Stretch, m: Material, canPerform: boolean, lean: SceneInput["lean"]): Record<SceneType, number> {
  const a = m.approach;
  const role = x.reading?.role;
  const hot = HOT.includes(x.sec.label);
  const performance = !canPerform || (!x.sings && !(x.drop && x.vocals > 0.05))
    ? -9
    : (a === "performance-led" ? 0.75 : a === "balanced" ? 0.4 : a === "story-led" ? 0.15 : 0.05)
      + x.vocals * 0.45 + (hot ? 0.55 : 0) + (role === "performance" ? 0.9 : 0) + (x.sec.arousal > 0.7 ? 0.15 : 0)
      + (["bridge", "breakdown"].includes(x.sec.label) && x.vocals > 0.3 ? 0.3 : 0);
  const storyline = (a === "story-led" ? 0.95 : a === "balanced" ? 0.6 : a === "performance-led" ? 0.4 : 0.35)
    + (["verse", "pre-chorus"].includes(x.sec.label) ? 0.35 : 0) + (role === "narrative" || role === "literal" ? 0.8 : 0) + (x.sec.label === "bridge" ? 0.3 : 0);
  const broll = (a === "atmosphere-led" ? 0.95 : 0.45)
    + (x.vocals < 0.1 ? 0.55 : 0) + (QUIET.includes(x.sec.label) ? 0.25 : 0) + (role && ["metaphorical", "emotional", "atmospheric", "callback"].includes(role) ? 0.6 : 0);
  return {
    performance: performance + (lean?.performance ?? 0) * 0.9,
    storyline: m.story.length ? storyline + (lean?.storyline ?? 0) * 0.9 : -9,
    broll: broll + (lean?.broll ?? 0) * 0.9,
  };
}

/** Which kind of scene every stretch is, decided across the song. */
function assign(xs: Stretch[], q: SceneInput, canPerform: boolean, rng: () => number): SceneType[] {
  const { material: m } = q;
  const w = xs.map((x) => wants(x, m, canPerform, q.lean));
  for (const v of w) for (const k of Object.keys(v) as SceneType[]) v[k] += (rng() - 0.5) * 0.3;
  const out: SceneType[] = [];
  const run = (k: SceneType) => {
    let n = 0;
    for (let i = out.length - 1; i >= 0 && out[i] === k; i--) n++;
    return n;
  };
  let brollLeft = m.broll.length + (isFilmed(m) ? 0 : m.motifs.length);
  // Each event is one scene, and a few may run on. Past that the story is only marking time.
  const storyRoom = Math.ceil(m.story.length * 1.15);
  // Left to right, each choice knowing what came just before it. A kind that has
  // run for a while gets tired; the story gets hungry when it has been away.
  xs.forEach((x, i) => {
    const v = { ...w[i] };
    v.performance -= run("performance") >= 2 ? 3 : run("performance") * 0.55;
    v.broll -= run("broll") >= 2 ? 3 : run("broll") * 0.5;
    v.storyline -= run("storyline") >= 4 ? 1.5 : run("storyline") * 0.12;
    if (brollLeft <= 0) v.broll -= 1.5;
    if (out.filter((k) => k === "storyline").length >= storyRoom) v.storyline -= 1.2;
    const away = out.length - 1 - out.lastIndexOf("storyline");
    if (m.story.length && away >= 3) v.storyline += 0.35 * (away - 2);
    // The first hook belongs to the artist when there is one: that is where a viewer meets them.
    if (x.sec.label === "chorus" && x.pass === 1 && Math.abs(x.from - x.sec.startSec) < 0.1 && v.performance > 0) v.performance += 0.4;
    const k = (Object.keys(v) as SceneType[]).sort((a, b) => v[b] - v[a])[0];
    out.push(k);
    if (k === "broll") brollLeft--;
  });
  if (!m.story.length) return out;
  // More story scenes than events: the held moments in the middle of a run become images instead, while there are any.
  let spare = Math.min(out.filter((k) => k === "storyline").length - m.story.length - 1, brollLeft);
  while (spare-- > 0) {
    const held = out.map((k, i) => ({ i, s: k === "storyline" && i > 0 && i < out.length - 1 && out[i - 1] !== "broll" && out[i + 1] !== "broll" ? w[i].broll - w[i].storyline + (out[i - 1] === "storyline" ? 0.4 : 0) : -Infinity })).sort((a, b) => b.s - a.s)[0];
    if (held.s === -Infinity) break;
    out[held.i] = "broll";
  }
  // A story needs at least an opening, a turn and an ending to be one.
  const need = Math.min(m.story.length, Math.max(3, Math.round(xs.length * 0.2)), xs.length);
  while (out.filter((k) => k === "storyline").length < need) {
    let best = -1;
    let gain = -Infinity;
    out.forEach((k, i) => {
      if (k === "storyline") return;
      const g = w[i].storyline - w[i][k];
      if (g > gain) [gain, best] = [g, i];
    });
    if (best < 0) break;
    out[best] = "storyline";
  }
  return out;
}

/**
 * Tell the story in order over `slots` scenes. Too few scenes: middle events
 * go, never the opening, the turn or the ending. Too many: events that matter
 * most run on across two scenes.
 */
export function layStory(story: StoryBeat[], slots: { mid: number }[], turnAt: number): { beat: number; again: boolean }[] {
  if (!slots.length || !story.length) return [];
  let keep = story.map((_, i) => i);
  while (keep.length > slots.length) {
    const spare = keep.filter((i, n) => n > 0 && n < keep.length - 1 && story[i].act === "development");
    const pool = spare.length ? spare : keep.filter((_, n) => n > 0 && n < keep.length - 1);
    if (!pool.length) {
      keep = keep.slice(-slots.length);
      break;
    }
    // The one closest in kind to its neighbours is the least missed: drop from the middle out.
    const mid = pool[Math.floor(pool.length / 2)];
    keep = keep.filter((i) => i !== mid);
  }
  const n = slots.length;
  const k = keep.length;
  const turn = keep.findIndex((i) => story[i].act === "turn");
  // Place beat b at slot s: order kept, cost = distance from where it wants to be.
  const want = (b: number) => (b === turn ? turnAt : b === 0 ? 0 : b === k - 1 ? 1 : (story[keep[b]].at ?? b / Math.max(1, k - 1)));
  const cost: number[][] = Array.from({ length: k }, () => Array(n).fill(Infinity));
  const from: number[][] = Array.from({ length: k }, () => Array(n).fill(-1));
  for (let b = 0; b < k; b++) {
    for (let s = b; s < n - (k - 1 - b); s++) {
      const here = (slots[s].mid - want(b)) ** 2 * (b === turn ? 3 : 1);
      if (b === 0) {
        // The story opens in its first scene.
        cost[0][s] = s === 0 ? here : Infinity;
        continue;
      }
      for (let p = b - 1; p < s; p++) {
        const gap = s - p - 1; // scenes the earlier event has to run on for
        const c = cost[b - 1][p] + here + gap * gap * 0.02;
        if (c < cost[b][s]) [cost[b][s], from[b][s]] = [c, p];
      }
    }
  }
  const at: number[] = Array(k).fill(0);
  let s = n - 1;
  for (let i = 0; i < n; i++) if (cost[k - 1][i] + (n - 1 - i) * 0.03 < cost[k - 1][s] + (n - 1 - s) * 0.03) s = i;
  for (let b = k - 1; b >= 0; b--) {
    at[b] = s;
    s = from[b][s];
  }
  return slots.map((_, i) => {
    let b = 0;
    for (let j = 0; j < k; j++) if (at[j] <= i) b = j;
    return { beat: keep[b], again: at[b] !== i };
  });
}

const lookOf = (m: Material, name: string) => m.locations.find((l) => nameKey(l.name) === nameKey(name));
const known = (m: Material, names: string[]) => names.map((n) => m.characters.find((c) => nameKey(c.name) === nameKey(n))?.name ?? n.toUpperCase());

/** What the music asks of a scene, in words an editor can use. */
function cues(map: MusicMap, x: Stretch): string {
  const inside = map.events.filter((e) => e.atSec >= x.from - 0.05 && e.atSec < x.to);
  const drop = inside.find((e) => e.kind === "drop");
  const quiet = map.silences.find((s) => s.startSec >= x.from && s.startSec < x.to);
  if (drop) return `the drop at ${fmt(drop.atSec)} lands inside this scene: let the picture change on it`;
  if (quiet) return `the music stops at ${fmt(quiet.startSec)}: hold still with it`;
  if (x.sec.rising) return "the song is building: let the movement grow with it";
  if (Math.abs(x.from - x.sec.startSec) < 0.1) return `cut in with the ${x.sec.label}`;
  if (x.sec.arousal > 0.7) return "cut on the strong beats";
  return "no need to follow the beat: let it breathe";
}

function relationAndCarry(scenes: PlannedScene[], m: Material): void {
  scenes.forEach((s, i) => {
    const prev = scenes[i - 1];
    const next = scenes[i + 1];
    s.next = next ? next.visual.slice(0, 90) : "the end";
    if (!prev) s.relation = "opens";
    else if (s.relation === "calls-back" || s.relation === "continues") void 0;
    else if (i === scenes.length - 1) s.relation = "ends";
    else if (s.type === "broll") s.relation = "cuts-away";
    else if (s.type === prev.type && s.type === "storyline") s.relation = "develops";
    else s.relation = scenes.slice(0, i).some((p) => p.type === s.type) ? "returns" : "cuts-away";
    const keep: string[] = [];
    // The story keeps its people, clothes and rooms. B-roll only has to live in the same world.
    if (s.type !== "broll") {
      for (const c of s.characters) {
        const who = m.characters.find((x) => x.name === c);
        const before = scenes.slice(0, i).reverse().find((p) => p.characters.includes(c));
        if (before) keep.push(`${c} exactly as in scene ${before.id.slice(1)}${who?.look ? `: ${who.look}` : ""}`);
      }
      const seen = s.location && scenes.slice(0, i).reverse().find((p) => p.type !== "broll" && nameKey(p.location) === nameKey(s.location));
      if (seen) keep.push(`${s.location} as in scene ${seen.id.slice(1)}`);
    }
    s.continuity = keep;
  });
}

const TYPE_WHY: Record<SceneType, string> = { performance: "the artist", storyline: "the story", broll: "the world around it" };

/** Every scene of the video, in order, covering the song from 0 to its end. */
export function layScenes(q: SceneInput): PlannedScene[] {
  const { map, material: m, brief } = q;
  const xs = stretches(map, q.lines, m.readings, isFilmed(m) ? m.story.length + m.broll.length + m.performance.length : 0);
  if (!xs.length) return [];
  const dur = map.durationSec;
  const rng = rand(`${m.concept}|${dur.toFixed(1)}|${q.variation ?? 0}`);
  const canPerform = m.performance.length > 0 && !noPerformer(brief);
  const types = assign(xs, q, canPerform, rng);
  const mid = (i: number) => (xs[i].from + xs[i].to) / 2 / dur;
  const last = xs.length - 1;

  // ----- the unexpected pictures take their places first -----
  const surprise = new Map<number, number>();
  const room = Math.max(0, Math.round((q.surprise ?? 0.5) * 2 * Math.min(m.moments.length, Math.max(1, Math.round(dur / 60)))));
  const spots: Record<string, (x: Stretch, i: number) => number> = {
    drop: (x) => (x.drop ? 2 : 0) + x.sec.arousal,
    hook: (x) => (x.sec.label === "chorus" ? 1 + Math.min(x.pass, 3) * 0.3 : 0) + (Math.abs(x.from - x.sec.startSec) < 0.1 ? 0 : 0.4),
    bridge: (x) => (["bridge", "breakdown"].includes(x.sec.label) ? 2 : x.sec.label === "instrumental" ? 1 : 0) + (1 - x.sec.arousal) * 0.3,
    ending: (_, i) => i / xs.length,
  };
  for (const [n, mo] of m.moments.entries()) {
    if (surprise.size >= Math.min(room, Math.floor(xs.length / 3))) break;
    const order = xs.map((x, i) => ({ i, s: spots[mo.where](x, i) + (types[i] === "performance" ? -0.5 : 0) + rng() * 0.1 }))
      // Never the first scene, never two together. The last belongs to the story unless the moment is the ending.
      .filter(({ i }) => i > 0 && (i < last || (mo.where === "ending" && !m.story.some((b) => b.act === "resolution"))) && ![i - 1, i, i + 1].some((j) => surprise.has(j)))
      .sort((a, b) => b.s - a.s);
    if (order.length) surprise.set(order[0].i, n);
  }

  // ----- the ending is decided, not left over -----
  if (m.story.length && !surprise.has(last)) types[last] = "storyline";

  // ----- the story, in order -----
  const storyAt = xs.map((_, i) => i).filter((i) => types[i] === "storyline" && !surprise.has(i));
  const bridge = map.sections.find((s) => ["bridge", "breakdown"].includes(s.label) && s.startSec > dur * 0.4);
  const turnAt = bridge ? bridge.startSec / dur : 0.68;
  const laid = layStory(m.story, storyAt.map((i) => ({ mid: mid(i) })), turnAt);
  const beatOf = new Map(storyAt.map((i, n) => [i, laid[n]]));

  // Words every scene shares (the subject of the brief) say nothing about sameness.
  const shown = new ShownIdeas(thingsIn(brief));
  const usedB = new Set<number>();
  const usedR = new Set<Reading>();
  const setupUse = m.performance.map(() => 0);
  let motifUse = 0;
  let firstMotif = -1;

  const base = (i: number, type: SceneType): Pick<PlannedScene, "id" | "type" | "startSec" | "durSec" | "lyric" | "section" | "sync" | "relation" | "next" | "continuity" | "transition"> => ({
    id: `s${i + 1}`, type, startSec: xs[i].from, durSec: Math.round((xs[i].to - xs[i].from) * 1000) / 1000, lyric: xs[i].lyric, section: xs[i].sec.label, sync: cues(map, xs[i]),
    relation: "cuts-away", next: "", continuity: [], transition: "",
  });
  const lightAt = (name: string) => lookOf(m, name)?.light || m.lighting;

  const fromStory = (i: number, b: number, again: boolean): PlannedScene => {
    const s = m.story[b];
    // A passage read as story can sharpen the event under it, when they are about the same thing.
    return {
      ...base(i, "storyline"), relation: again ? "continues" : "develops",
      emotion: s.emotion, purpose: s.purpose || "moves the story on", meaning: s.meaning,
      visual: again ? `${s.event.replace(/[.\s]+$/, "")}, the moment carrying on, seen closer` : s.event,
      characters: known(m, s.characters), location: s.location, camera: s.camera || m.cinematography, lighting: lightAt(s.location),
      from: { list: "story", index: b }, why: `${TYPE_WHY.storyline}: ${s.act}`, ...(s.clip ? { clip: s.clip, more: s.more } : {}),
    };
  };

  const fromBroll = (i: number): PlannedScene | null => {
    const x = xs[i];
    const r = x.reading;
    // What the lyric was read as, when that reading is a picture.
    if (r && !usedR.has(r) && r.visual && ["metaphorical", "emotional", "atmospheric"].includes(r.role) && !shown.has(r.visual) && !isIllustration(r.visual, x.lyric, brief)) {
      usedR.add(r);
      return {
        ...base(i, "broll"), emotion: r.emotion, purpose: r.deeper || "what the words mean, not what they say", meaning: r.role === "metaphorical" ? "metaphorical" : "atmospheric",
        visual: r.visual, characters: [], location: "", camera: m.cinematography, lighting: m.lighting,
        from: { list: "reading", index: m.readings.indexOf(r) }, why: `the line under it means: ${r.deeper || r.device}`,
      };
    }
    let best = -1;
    let top = -Infinity;
    m.broll.forEach((b, n) => {
      if (usedB.has(n)) return;
      // Two clips of the same couple read alike in words; a clip has only been seen when that clip has.
      const again = b.clip ? (scenes.some((p) => p.clip === b.clip) ? 1 : 0) : shown.worst(b.visual);
      const s = -(b.at === undefined ? 0.15 : Math.abs(b.at - mid(i)) * 1.2) - again * 2 - (isIllustration(b.visual, x.lyric, brief) ? 1.5 : 0) + rng() * 0.12;
      if (again < 0.5 && s > top) [top, best] = [s, n];
    });
    if (best >= 0) {
      usedB.add(best);
      const b: BrollIdea = m.broll[best];
      return {
        ...base(i, "broll"), emotion: m.atmosphere, purpose: b.purpose, meaning: b.meaning, visual: b.visual, characters: [], location: b.location, camera: b.camera || m.cinematography,
        lighting: lightAt(b.location), from: { list: "broll", index: best }, why: `${TYPE_WHY.broll}: ${b.purpose}`, ...(b.clip ? { clip: b.clip, more: b.more } : {}),
      };
    }
    return null;
  };

  const callback = (i: number): PlannedScene | null => {
    // Cut from filmed clips, an image comes back by showing its clip again (below), never as a picture nobody filmed.
    if (isFilmed(m) || !m.motifs.length || motifUse >= m.motifs.length * 2 || i < 2) return null;
    const n = motifUse % m.motifs.length;
    const mo = m.motifs[n];
    motifUse++;
    const early = scenes.find((s) => thingsIn(s.visual).size && [...thingsIn(mo.image)].some((w) => thingsIn(s.visual).has(w)));
    if (firstMotif < 0) firstMotif = i;
    return {
      ...base(i, "broll"), relation: early ? "calls-back" : "cuts-away", emotion: m.atmosphere, purpose: mo.meaning || "the image the video keeps coming back to", meaning: "symbolic",
      visual: early ? `${mo.image}, again, but changed by what has happened since` : mo.image, characters: [], location: early?.location ?? "", camera: "locked off, patient", lighting: early?.lighting ?? m.lighting,
      from: { list: "motif", index: n }, why: early ? `calls back to scene ${early.id.slice(1)}` : "plants the image that comes back later",
    };
  };

  const fromPerformance = (i: number): PlannedScene => {
    const x = xs[i];
    const kind = x.sec.arousal > 0.72 || x.drop ? "peak" : HOT.includes(x.sec.label) ? "hook" : "intimate";
    const n = m.performance.map((p, j) => ({ j, s: (p.when === kind ? 1 : p.when === "any" ? 0.4 : 0) - setupUse[j] * 0.45 - (scenes[scenes.length - 1]?.from.list === "performance" && scenes[scenes.length - 1].from.index === j ? 1.5 : 0) + rng() * 0.05 })).sort((a, b) => b.s - a.s)[0].j;
    const p = m.performance[n];
    const again = setupUse[n]++;
    return {
      ...base(i, "performance"), emotion: x.reading?.emotion || m.atmosphere, purpose: x.reading?.role === "performance" ? x.reading.deeper || "the line is strongest sung straight to us" : "the voice needs a face here",
      meaning: "literal", visual: p.setup, characters: ["THE ARTIST"], location: p.location,
      camera: [p.framing, again ? "a new angle on it: closer, or from the other side" : ""].filter(Boolean).join("; "), lighting: lightAt(p.location),
      from: { list: "performance", index: n }, why: `${TYPE_WHY.performance}: ${kind === "peak" ? "the song is at its loudest" : kind === "hook" ? "the hook" : "a line that needs a face"}`, ...(p.clip ? { clip: p.clip, more: p.more } : {}),
    };
  };

  /** Few clips on a long song: it goes back to the picture seen longest ago instead of sitting on one. */
  const goBack = (i: number): PlannedScene | null => {
    const [a, b] = scenes.slice(-2);
    if (!isFilmed(m) || i === last || !b?.clip || a.clip !== b.clip) return null;
    const lastAt = new Map<string, number>();
    scenes.forEach((p, n) => p.clip && (p.type !== "performance" || xs[i].sings) && lastAt.set(p.clip, n));
    lastAt.delete(b.clip);
    const at = [...lastAt.values()].sort((p, q) => p - q)[0];
    if (at === undefined) return null;
    const was = scenes[at];
    return {
      ...was, ...base(i, was.type), relation: "calls-back", visual: `${was.visual.replace(/[.\s]*,? (?:again, but changed by|the moment carrying on).*$/i, "")}, again, but changed by what has happened since`,
      purpose: "seen before; now it means more", why: `comes back to scene ${was.id.slice(1)} instead of sitting on one picture`, surprise: false,
    };
  };

  const scenes: PlannedScene[] = [];
  xs.forEach((x, i) => {
    let s: PlannedScene | null = null;
    const mo = surprise.get(i);
    if (mo !== undefined) {
      const v = m.moments[mo];
      s = {
        ...base(i, "broll"), emotion: m.atmosphere, purpose: v.meaning || "the picture people remember", meaning: "symbolic", visual: v.visual, characters: [], location: "",
        camera: "one bold composition, held", lighting: m.lighting, from: { list: "moment", index: mo }, why: `the unexpected picture, on the ${v.where}`, surprise: true,
      };
    } else if (types[i] === "storyline" && beatOf.has(i)) {
      const b = beatOf.get(i)!;
      // Everything they filmed is seen once before anything is seen twice.
      s = (b.again ? (isFilmed(m) ? fromBroll(i) : null) ?? goBack(i) : null) ?? fromStory(i, b.beat, b.again);
    } else if (types[i] === "performance") s = fromPerformance(i);
    if (!s) s = (mid(i) > 0.62 && !scenes.some((p) => p.relation === "calls-back") ? callback(i) : null) ?? fromBroll(i) ?? callback(i);
    if (!s) {
      // Every image has been seen. Showing one again would be filler, so the artist or the story carries on instead.
      const prev = scenes[scenes.length - 1];
      if (canPerform && x.sings && prev?.type !== "performance") s = fromPerformance(i);
      else if ((s = goBack(i))) void 0;
      else if (prev) s = { ...prev, ...base(i, prev.type), relation: "continues", visual: prev.visual.endsWith("seen closer") ? prev.visual : `${prev.visual.replace(/[.\s]+$/, "")}, the moment carrying on, seen closer`, why: "nothing new earns this place, so the scene is allowed to run", surprise: false };
      else s = { ...base(i, "broll"), emotion: m.atmosphere, purpose: "opens the world", meaning: "atmospheric", visual: m.locations[0]?.look || m.concept, characters: [], location: m.locations[0]?.name ?? "", camera: m.cinematography, lighting: m.lighting, from: { list: "place", index: 0 }, why: "the world before anything happens in it" };
    }
    s.transition = !i ? "in from black" : s.relation === "continues" ? "no cut felt" : x.drop ? "hard cut on the drop" : Math.abs(x.from - x.sec.startSec) < 0.1 ? m.transitions || "cut on the section line" : x.sec.arousal < 0.45 ? "slow dissolve" : "straight cut";
    shown.add(s.visual, i);
    scenes.push(s);
  });
  relationAndCarry(scenes, m);
  return scenes;
}

/** Fill in how each scene follows the last again, after something was swapped. */
export const relink = (scenes: PlannedScene[], m: Material) => relationAndCarry(scenes, m);

export function balanceOf(scenes: PlannedScene[]): { balance: Record<SceneType, number>; why: string[] } {
  const total = Math.max(1, scenes.reduce((a, s) => a + s.durSec, 0));
  const pct = (t: SceneType) => Math.round((scenes.filter((s) => s.type === t).reduce((a, s) => a + s.durSec, 0) / total) * 100);
  const balance = { performance: pct("performance"), storyline: pct("storyline"), broll: 0 };
  balance.broll = Math.max(0, 100 - balance.performance - balance.storyline);
  const n = (t: SceneType) => scenes.filter((s) => s.type === t).length;
  const why = [
    n("storyline") ? `${n("storyline")} scenes tell the story` : "no story: the song and the brief ask for a mood",
    n("performance") ? `${n("performance")} put the artist on screen, where the voice is strongest` : "the artist is not on screen",
    `${n("broll")} show the world around it`,
  ];
  return { balance, why };
}
