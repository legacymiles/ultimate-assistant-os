// ---------------------------------------------------------------------------
// Quality control — be the critic before the GPU and before the owner.
//
// Two kinds of check:
//
//   HARD — photosensitive safety. More than 3 flashes in any one second is
//   removed (enforceFlashBudget) and, if it is ever found again, blocks the
//   render. Not a style choice.
//
//   SCORED — seven axes, 0–10 each, every deduction written as a note a person
//   can act on:
//     music       cuts on bar/phrase lines; pace follows the song's intensity;
//                 drops get a move; beats are not cut on wholesale
//     pacing      shot lengths vary; no long stretch of identical rhythm
//     restraint   effects per minute; stacked effects; the same effect or
//                 transition again and again; overlays piling up
//     continuity  one grade with deliberate shifts; one rendering style
//     performer   lip-synced shots kept clean; the artist not buried
//     originality repeated compositions and patterns; unjustified clichés;
//                 lyrics illustrated literally
//     safety      flash rate, strobe frequency
//
// The overall score is the mean, capped at 4 when anything hard fails.
// ---------------------------------------------------------------------------

import type { MusicMap } from "../audio/music-map";
import { flashCost, technique } from "../fx/catalog";
import { techniqueById } from "../vfx/techniques";
import type { DirectorPreset } from "../presets/types";
import { MAX_FLASHES_PER_SEC, type Edl, type EdlEvent } from "./edl";
import { contentWords, literalOverlap, type LyricInterpretation } from "./lyrics";
import type { Line } from "../audio/timeline";

export interface QcNote {
  axis: QcAxis;
  kind: "block" | "warn" | "info";
  atSec: number | null;
  text: string;
}

export type QcAxis = "music" | "pacing" | "restraint" | "continuity" | "performer" | "originality" | "safety";

export interface QcReport {
  score: number;
  axes: Record<QcAxis, number>;
  notes: QcNote[];
  blocked: boolean;
  stats: { cutsPerMin: number; fxPerMin: number; flashesMaxPerSec: number; onGrid: number; transitionShare: number };
}

/** Every flash in the edit, on the song clock. */
export function flashTimes(edl: Edl): { atSec: number; source: string }[] {
  const out: { atSec: number; source: string }[] = [];
  for (const ev of edl.events) {
    if (ev.transitionIn && flashCost(ev.transitionIn.id)) {
      for (let k = 0; k < flashCost(ev.transitionIn.id); k++) out.push({ atSec: ev.atSec, source: `${ev.id}:${ev.transitionIn.id}` });
    }
    for (const f of ev.fx) {
      const n = flashCost(f.id);
      const from = ev.atSec + (f.fromSec ?? 0);
      const to = ev.atSec + (f.toSec ?? ev.durSec);
      if (f.id === "strobe") {
        // A strobe flashes at 3 Hz at most inside its window.
        for (let t = from; t < to; t += 1 / 3) out.push({ atSec: t, source: `${ev.id}:strobe` });
      } else {
        for (let k = 0; k < n; k++) out.push({ atSec: from, source: `${ev.id}:${f.id}` });
      }
    }
    // The compositor's flashes count too: one limit for the whole picture.
    for (const u of ev.vfx ?? []) if (techniqueById(u.technique)?.flashes) out.push({ atSec: ev.atSec + u.fromSec, source: `${ev.id}:vfx-${u.technique}` });
    if (ev.vfxIn && techniqueById(ev.vfxIn.technique)?.flashes) out.push({ atSec: ev.atSec, source: `${ev.id}:join-${ev.vfxIn.technique}` });
  }
  return out.sort((a, b) => a.atSec - b.atSec);
}

export function maxFlashesPerSecond(edl: Edl): number {
  const t = flashTimes(edl);
  let max = 0;
  for (let i = 0, j = 0; i < t.length; i++) {
    while (t[i].atSec - t[j].atSec >= 1) j++;
    max = Math.max(max, i - j + 1);
  }
  return max;
}

/**
 * Remove flashes until no one-second window holds more than the cap. Removes the
 * LATER flash in a cluster, so the first hit of a sequence keeps its impact.
 */
export function enforceFlashBudget(edl: Edl): { edl: Edl; removed: string[] } {
  const removed: string[] = [];
  const events: EdlEvent[] = edl.events.map((e) => ({ ...e, fx: [...e.fx], ...(e.transitionIn ? { transitionIn: { ...e.transitionIn } } : {}) }));
  const copy = { ...edl, events };
  for (let guard = 0; guard < 200 && maxFlashesPerSecond(copy) > MAX_FLASHES_PER_SEC; guard++) {
    const t = flashTimes(copy);
    let offender = "";
    for (let i = 0, j = 0; i < t.length; i++) {
      while (t[i].atSec - t[j].atSec >= 1) j++;
      if (i - j + 1 > MAX_FLASHES_PER_SEC) {
        offender = t[i].source;
        break;
      }
    }
    if (!offender) break;
    const [id, fx] = offender.split(":");
    const ev = events.find((e) => e.id === id);
    if (!ev) break;
    if (fx.startsWith("vfx-")) {
      ev.vfx = ev.vfx?.filter((u) => u.technique !== fx.slice(4));
    } else if (fx.startsWith("join-")) {
      delete ev.vfxIn;
    } else if (ev.transitionIn?.id === fx) {
      ev.transitionIn = { id: "dissolve", durSec: Math.min(ev.transitionIn.durSec, 0.3) };
    } else {
      const k = ev.fx.findIndex((f) => f.id === fx);
      if (k >= 0) ev.fx.splice(k, 1);
    }
    removed.push(`${fx} at ${ev.atSec.toFixed(2)}s`);
  }
  return { edl: copy, removed };
}

/** Words in a cliché phrase that are not the cliché itself. */
const SCAFFOLD = new Set(["close", "ups", "default", "everything", "everywhere", "generic", "wallpaper", "costume", "climax", "set", "hands", "air", "backdrop", "posing", "pour", "waving", "smashing", "chorus", "every"]);

/** What the shot itself says, with quoted lyrics removed — quoting a line is not illustrating it. */
const shotText = (s: { direction: string; action?: string }) => (s.action ?? s.direction).replace(/"[^"]*"/g, " ");

const clamp10 = (n: number) => Math.max(0, Math.min(10, Math.round(n * 10) / 10));

export interface QcInput {
  edl: Edl;
  map: MusicMap;
  preset: DirectorPreset;
  /** Generation slots: composition, whether they sing, and the brief/action text. */
  /**
   * Generation slots. `action` is what is specific to the shot (the preset's
   * shared look is boilerplate and would match every check); `direction` is
   * the fallback when there is no separate action.
   */
  slots: {
    index: number;
    composition: string;
    sings: boolean;
    startSec: number;
    durSec: number;
    direction: string;
    action?: string;
    kind?: string;
    surprise?: unknown;
  }[];
  /** The coverage the direction aimed for and what it gave, when known. */
  coverage?: { target: Record<string, number>; actual: Record<string, number> };
  lines?: Line[] | null;
  interpretation?: LyricInterpretation | null;
}

export function qualityCheck({ edl, map, preset, slots, lines, interpretation, coverage }: QcInput): QcReport {
  const notes: QcNote[] = [];
  const note = (axis: QcAxis, kind: QcNote["kind"], atSec: number | null, text: string) => notes.push({ axis, kind, atSec, text });
  const minutes = Math.max(0.25, edl.durationSec / 60);
  const beat = map.bpm > 0 ? 60 / map.bpm : 0.5;
  const cuts = edl.events.slice(1).map((e) => e.atSec);

  // ----- safety
  let safety = 10;
  const maxFlash = maxFlashesPerSecond(edl);
  if (maxFlash > MAX_FLASHES_PER_SEC) {
    safety = 0;
    note("safety", "block", null, `${maxFlash} flashes inside one second — over the ${MAX_FLASHES_PER_SEC}/s photosensitivity limit.`);
  } else if (maxFlash === MAX_FLASHES_PER_SEC) {
    safety = 8;
    note("safety", "info", null, "Hits the flash limit somewhere; it is legal but intense.");
  }

  // ----- music
  let music = 10;
  const near = (list: number[], t: number, tol: number) => list.some((x) => Math.abs(x - t) <= tol);
  const beatTimes: number[] = [];
  for (const b of map.bars) for (let k = 0; k < map.meter.beatsPerBar; k++) beatTimes.push(b + k * beat);
  const onGrid = cuts.length ? cuts.filter((t) => near(beatTimes, t, 0.05) || near(map.events.filter((e) => e.kind !== "hat").map((e) => e.atSec), t, 0.05)).length / cuts.length : 1;
  if (onGrid < 0.8) {
    music -= (0.8 - onGrid) * 15;
    note("music", "warn", null, `Only ${Math.round(onGrid * 100)}% of cuts land on a beat or a measured hit.`);
  }
  const sectionStarts = map.sections.slice(1).map((s) => s.startSec);
  const missedSections = sectionStarts.filter((t) => !near(cuts, t, 0.06));
  if (missedSections.length) {
    music -= missedSections.length * 0.8;
    for (const t of missedSections) note("music", "warn", t, "The arrangement changes here and the picture doesn't.");
  }
  // Pace should follow intensity: compare cut rate between calm and intense sections.
  const rate = (s: (typeof map.sections)[number]) => cuts.filter((t) => t >= s.startSec && t < s.endSec).length / Math.max(1, s.endSec - s.startSec);
  const calm = map.sections.filter((s) => s.arousal < 0.45);
  const hot = map.sections.filter((s) => s.arousal >= 0.7);
  if (calm.length && hot.length) {
    const c = calm.reduce((a, s) => a + rate(s), 0) / calm.length;
    const h = hot.reduce((a, s) => a + rate(s), 0) / hot.length;
    if (h <= c) {
      music -= 2;
      note("music", "warn", null, "The intense sections are cut no faster than the calm ones — the edit isn't breathing with the song.");
    }
  }
  const beatCuts = cuts.filter((t, i) => i > 0 && Math.abs(t - cuts[i - 1] - beat) < 0.05).length;
  if (cuts.length && beatCuts / cuts.length > 0.3) {
    music -= 3;
    note("music", "warn", null, `${Math.round((beatCuts / cuts.length) * 100)}% of cuts are one beat apart — that is cutting on every beat.`);
  }

  // ----- pacing
  let pacing = 10;
  const lens = edl.events.map((e) => e.durSec);
  const mean = lens.reduce((a, b) => a + b, 0) / Math.max(1, lens.length);
  const cv = Math.sqrt(lens.reduce((a, b) => a + (b - mean) ** 2, 0) / Math.max(1, lens.length)) / (mean || 1);
  if (cv < 0.35) {
    pacing -= (0.35 - cv) * 15;
    note("pacing", "warn", null, "Shot lengths barely vary — the rhythm will feel mechanical.");
  }
  let run = 1;
  for (let i = 1; i < lens.length; i++) {
    run = Math.abs(lens[i] - lens[i - 1]) < 0.05 ? run + 1 : 1;
    if (run === 8) {
      pacing -= 2;
      note("pacing", "warn", edl.events[i].atSec, "Eight identical shot lengths in a row.");
    }
  }
  if (!lens.some((l) => l >= 4)) {
    pacing -= 1.5;
    note("pacing", "info", null, "No shot is ever held. Even fast videos let one image breathe.");
  }

  // ----- restraint
  let restraint = 10;
  const fxUses = edl.events.flatMap((e) => e.fx.map((f) => ({ ...f, at: e.atSec + (f.fromSec ?? 0), ev: e })));
  const fxPerMin = fxUses.filter((f) => f.fromSec !== undefined).length / minutes;
  if (fxPerMin > 14) {
    restraint -= (fxPerMin - 14) * 0.3;
    note("restraint", "warn", null, `${fxPerMin.toFixed(0)} accent effects a minute — they stop meaning anything.`);
  }
  const stacked = edl.events.filter((e) => e.fx.filter((f) => f.fromSec === undefined && technique(f.id)?.category !== "camera").length >= 3);
  if (stacked.length) {
    restraint -= stacked.length * 0.7;
    note("restraint", "warn", stacked[0].atSec, `${stacked.length} shot(s) carry three or more effects at once.`);
  }
  const transitions = edl.events.filter((e) => e.transitionIn);
  const transitionShare = edl.events.length > 1 ? transitions.length / (edl.events.length - 1) : 0;
  if (transitionShare > 0.5) {
    restraint -= (transitionShare - 0.5) * 12;
    note("restraint", "warn", null, `${Math.round(transitionShare * 100)}% of cuts have a transition. Most great cuts are clean.`);
  }
  for (let i = 2; i < transitions.length; i++) {
    if (transitions[i].transitionIn!.id === transitions[i - 1].transitionIn!.id && transitions[i - 1].transitionIn!.id === transitions[i - 2].transitionIn!.id) {
      restraint -= 1;
      note("restraint", "warn", transitions[i].atSec, `"${technique(transitions[i].transitionIn!.id)?.name}" three times running.`);
    }
  }
  // Accents only: a static second-angle punch-in on alternate cuts is coverage, not an accent.
  const accentsOnly = fxUses.filter((f) => f.fromSec !== undefined);
  const sameAccent = accentsOnly.filter((f, i) => i >= 2 && accentsOnly[i - 1].id === f.id && accentsOnly[i - 2].id === f.id);
  if (sameAccent.length) {
    restraint -= 1;
    note("restraint", "warn", sameAccent[0].at, `The same accent effect (${technique(sameAccent[0].id)?.name}) three times in a row.`);
  }
  // Accent zooms only: a static punch-in on alternate cuts is a second camera angle.
  const shakes = fxUses.filter((f) => (f.id === "camera-shake" || f.id === "punch-in") && f.fromSec !== undefined).length / minutes;
  if (shakes > 10) {
    restraint -= 2;
    note("restraint", "warn", null, "Punch-ins and shakes everywhere — random zooms read as amateur.");
  }
  for (const ev of edl.events) {
    const at = edl.overlays.filter((o) => o.fromSec <= ev.atSec && o.toSec > ev.atSec && o.id !== "vignette" && o.id !== "letterbox").length + (ev.layer ? 1 : 0);
    if (at >= 3) {
      restraint -= 1.5;
      note("restraint", "warn", ev.atSec, "Three or more overlays at once.");
      break;
    }
  }

  // ----- continuity
  let continuity = 10;
  const shifts = edl.grades.length - 1;
  if (shifts > Math.max(2, Object.keys(preset.grade.shifts).length * 2)) {
    continuity -= 2;
    note("continuity", "warn", null, `${shifts} grade changes — the film will look like several films.`);
  }
  if (!edl.grades.length || !edl.grades[0].stack.length) note("continuity", "info", null, "No base grade: generated clips will not match each other.");

  // ----- performer
  let performer = 10;
  const slotOf = (ev: EdlEvent) => slots.find((s) => s.index === ev.slot);
  for (const ev of edl.events) {
    const s = slotOf(ev);
    if (!s?.sings) continue;
    const inTime = Math.abs(ev.inSec - (ev.atSec - s.startSec)) < 0.06;
    if (!inTime && ev.durSec > 0.4) {
      performer -= 1.5;
      note("performer", "warn", ev.atSec, "Singing footage used out of its own time — the mouth won't match the words.");
    }
    if (inTime && (ev.reverse || ev.stutter || (ev.speed && !(ev.speed.kind === "constant" && ev.speed.rate === 1)))) {
      performer -= 1.5;
      note("performer", "warn", ev.atSec, "Speed effects on a lip-synced shot break the sync.");
    }
    const hidden = ev.fx.reduce((a, f) => a + (technique(f.id)?.obscures ?? 0) * f.intensity * (f.fromSec === undefined ? 1 : 0.3), 0) + (ev.layer?.mode === "double-exposure" ? 0.45 : 0);
    if (hidden >= 0.35) {
      performer -= 1;
      note("performer", "warn", ev.atSec, "Effects obscure the artist on a performance shot.");
    }
  }
  const perfShare = slots.filter((s) => s.sings).reduce((a, s) => a + s.durSec, 0) / Math.max(1, edl.durationSec);
  if (lines?.length && perfShare === 0 && preset.composition.performanceShare > 0.2) {
    performer -= 2;
    note("performer", "warn", null, "The song has vocals but nobody is ever seen singing.");
  }

  // ----- originality
  let originality = 10;
  const comps = slots.map((s) => s.composition);
  for (let i = 2; i < comps.length; i++) {
    // A story running on is continuity; five story shots in a row is still a wall.
    const runOf = comps[i] === "narrative" ? 5 : 3;
    if (i >= runOf - 1 && comps.slice(i - runOf + 1, i + 1).every((c) => c === comps[i]) && (i === runOf - 1 || comps[i - runOf] !== comps[i])) {
      originality -= 1;
      note("originality", "warn", slots[i].startSec, `${comps[i] === "narrative" ? "Five" : "Three"} generations of the same kind in a row.`);
    }
  }
  // The cliché's nouns, minus words that are only scaffolding in the phrase
  // ("close-ups", "default", "everywhere") and would match innocent shots.
  // Each cliché as its nouns. A one-noun cliché ("crowd") matches on that word;
  // a longer one needs two of its words, so "car park" is not "posing by a car".
  const cliches = preset.guidance.cliches.map((c) => contentWords(c).filter((w) => !SCAFFOLD.has(w))).filter((ws) => ws.length);
  const lyricWords = new Set((lines ?? []).flatMap((l) => contentWords(l.text)));
  for (const s of slots) {
    const words = new Set(contentWords(shotText(s)));
    const hits = cliches
      .filter((ws) => ws.filter((w) => words.has(w) && !lyricWords.has(w)).length >= Math.min(2, ws.length))
      .flatMap((ws) => ws.filter((w) => words.has(w)));
    if (hits.length) {
      originality -= 1;
      note("originality", "warn", s.startSec, `"${[...new Set(hits)].join(", ")}" — a genre cliché the song never asks for.`);
    }
  }
  if (lines?.length) {
    let literal = 0;
    let checked = 0;
    for (const s of slots) {
      const sung = lines.filter((l) => l.startSec < s.startSec + s.durSec && l.endSec > s.startSec);
      for (const l of sung) {
        checked++;
        if (literalOverlap(l.text, shotText(s)) >= 0.5) {
          literal++;
          note("originality", "info", l.startSec, `Shot restates "${l.text}" literally.`);
        }
      }
    }
    const allowed = preset.lyrics.literal + 0.1;
    if (checked && literal / checked > allowed) {
      originality -= ((literal / checked - allowed) * 10);
      note("originality", "warn", null, "Too many shots illustrate their lyric word for word. Interpret.");
    }
    const avoid = interpretation?.avoidLiteral ?? [];
    for (const s of slots) {
      const words = new Set(contentWords(shotText(s)));
      const w = avoid.find((a) => words.has(a));
      if (w) note("originality", "info", s.startSec, `"${w}" is on the do-not-show-literally list for this song.`);
    }
  }

  // ----- variety: coverage, B-roll spread, surprise
  if (coverage) {
    for (const [k, want] of Object.entries(coverage.target)) {
      const off = Math.abs((coverage.actual[k] ?? 0) - want);
      if (off > 12) {
        originality -= (off - 12) * 0.1;
        note("originality", "warn", null, `${k} is ${coverage.actual[k] ?? 0}% against a ${want}% target.`);
      }
    }
  }
  const typed = slots.filter((x) => x.kind);
  if (typed.length) {
    const world = typed.filter((x) => x.kind === "broll" || x.kind === "detail").sort((a, b) => a.startSec - b.startSec);
    const longest = Math.max(30, edl.durationSec / 3);
    let at = 0;
    for (const w of [...world, { startSec: edl.durationSec, durSec: 0 }]) {
      if (w.startSec - at > longest) {
        originality -= 1;
        note("originality", "warn", at, `No B-roll for ${Math.round(w.startSec - at)}s — the song's world disappears.`);
      }
      at = Math.max(at, w.startSec + w.durSec);
    }
    if (map.sections.length >= 3 && world.length >= 3) {
      const total = world.reduce((a, w) => a + w.durSec, 0);
      const bySection = new Map<string, number>();
      for (const w of world) {
        const sec = map.sections.find((x) => w.startSec >= x.startSec - 0.01 && w.startSec < x.endSec);
        if (sec) bySection.set(sec.id, (bySection.get(sec.id) ?? 0) + w.durSec);
      }
      const top = Math.max(...bySection.values());
      if (top / total > 0.6) {
        originality -= 1;
        note("originality", "warn", null, "Most of the B-roll sits in one section — it reads as filler, not a world.");
      }
    }
    if (edl.durationSec > 90 && !typed.some((x) => x.surprise)) {
      note("originality", "info", null, "No visual surprise anywhere — consider one unexpected, symbolic image.");
    }
  }

  const axes: Record<QcAxis, number> = {
    music: clamp10(music),
    pacing: clamp10(pacing),
    restraint: clamp10(restraint),
    continuity: clamp10(continuity),
    performer: clamp10(performer),
    originality: clamp10(originality),
    safety: clamp10(safety),
  };
  const blocked = notes.some((n) => n.kind === "block");
  const mean10 = Object.values(axes).reduce((a, b) => a + b, 0) / 7;
  const order = { block: 0, warn: 1, info: 2 };
  return {
    score: clamp10(blocked ? Math.min(4, mean10) : mean10),
    axes,
    notes: notes.sort((a, b) => order[a.kind] - order[b.kind] || (a.atSec ?? 0) - (b.atSec ?? 0)),
    blocked,
    stats: {
      cutsPerMin: Math.round((cuts.length / minutes) * 10) / 10,
      fxPerMin: Math.round(fxPerMin * 10) / 10,
      flashesMaxPerSec: maxFlash,
      onGrid: Math.round(onGrid * 100) / 100,
      transitionShare: Math.round(transitionShare * 100) / 100,
    },
  };
}
