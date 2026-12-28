// ---------------------------------------------------------------------------
// Soundprint — the moments in a song you can click.
//
// Two kinds, kept apart all the way to the screen:
//
//   measured — DSP found it in the samples: a section boundary, a drop, the
//              loudest bar, a silence, a vocal entrance.
//   heard    — the listening model placed it. Its clock is approximate, so a
//              heard moment within SNAP_SEC of a measured one is moved onto the
//              measured time (the model heard the right thing; the DSP knows
//              exactly when). One that lands outside what the model was sent,
//              or outside the song, is dropped — that is an invented time.
//
// Pure, so the rule "never invent a timestamp" is a tested function and not a
// line in a prompt.
// ---------------------------------------------------------------------------

import type { MusicMap } from "@/lib/seedance/audio/music-map";
import type { HeardObservation, MeasuredSection, MeasuredSummary, Moment } from "./types";

/** How far a heard time may sit from a measured one and still be the same moment. */
export const SNAP_SEC = 2.5;
/** How many moments a song shows. Past this a timeline is noise. */
export const MAX_MOMENTS = 18;

const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
export { fmt as fmtTime };

const SECTION_NAME: Record<string, string> = {
  intro: "Intro",
  verse: "Verse",
  "pre-chorus": "Pre-chorus",
  chorus: "Chorus",
  bridge: "Bridge",
  breakdown: "Breakdown",
  build: "Build-up",
  drop: "Drop",
  instrumental: "Instrumental",
  outro: "Outro",
};

/** Sections numbered the way a person says them: "Chorus 2". */
export function namedSections(sections: { label: string }[]): string[] {
  const seen: Record<string, number> = {};
  const totals: Record<string, number> = {};
  for (const s of sections) totals[s.label] = (totals[s.label] ?? 0) + 1;
  return sections.map((s) => {
    seen[s.label] = (seen[s.label] ?? 0) + 1;
    const base = SECTION_NAME[s.label] ?? s.label;
    return totals[s.label] > 1 ? `${base} ${seen[s.label]}` : base;
  });
}

/** The measured summary of a song, from the engine's music map and its whole-track features. */
export function summarise(
  map: MusicMap,
  f: { bpm: number; bpmConfidence: number; key: string; keyConfidence: number; brightness: string; brightnessHz: number; percussion: string; dynamics: string; density: string; stereo: string },
): MeasuredSummary {
  const names = namedSections(map.sections);
  const sections: MeasuredSection[] = map.sections.map((s, i) => ({
    id: s.id,
    label: names[i],
    startSec: round1(s.startSec),
    endSec: round1(s.endSec),
    energy: round2(s.energy),
    vocals: Number.isFinite(s.vocals) && s.vocals > 0 ? round2(s.vocals) : null,
    confidence: round2(s.confidence),
    rising: s.rising,
  }));
  return {
    bpm: Math.round(map.bpm || f.bpm),
    bpmConfidence: round2(f.bpmConfidence),
    key: f.key,
    keyConfidence: round2(f.keyConfidence),
    brightness: f.brightness,
    // Centroid of ~500 Hz reads as dark, ~4 kHz as very bright.
    brightness01: round2(Math.max(0, Math.min(1, (f.brightnessHz - 500) / 3500))),
    percussion: f.percussion,
    dynamics: f.dynamics,
    density: f.density,
    stereo: f.stereo,
    meter: map.meter.beatsPerBar,
    tempoStable: map.tempo.stable,
    arc: map.arc,
    sections,
    energyCurve: map.energyCurve.map(round2),
  };
}

const round1 = (n: number) => Math.round(n * 10) / 10;
const round2 = (n: number) => Math.round(n * 100) / 100;

/** Everything the DSP can point at, ranked so the ones worth clicking survive the cap. */
export function measuredMoments(map: MusicMap, summary: MeasuredSummary): Moment[] {
  const out: (Moment & { rank: number })[] = [];
  summary.sections.forEach((s, i) => {
    out.push({
      id: `m-sec-${i}`,
      atSec: s.startSec,
      endSec: s.endSec,
      label: s.label,
      kind: s.label.toLowerCase().startsWith("build") ? "build" : "section",
      detail: `${fmt(s.startSec)}–${fmt(s.endSec)} · energy ${Math.round(s.energy * 10)}/10${s.rising ? " · climbing" : ""}`,
      evidence: "measured",
      confidence: s.confidence,
      rank: 3 + s.energy,
    });
  });

  // The loudest bar is the song's peak, whatever section it sits in.
  if (map.energyCurve.length && map.bars.length) {
    let best = 0;
    map.energyCurve.forEach((e, i) => {
      if (e > map.energyCurve[best]) best = i;
    });
    const at = map.bars[best];
    if (Number.isFinite(at)) out.push({ id: "m-peak", atSec: round1(at), label: "The biggest bar", kind: "peak", detail: "the loudest point in the song", evidence: "measured", confidence: 0.9, rank: 4 });
  }

  let drops = 0;
  let ins = 0;
  for (const e of map.events) {
    // A drop the sections already name ("Drop 1" at 0:38) is one moment, not two.
    const named = (word: RegExp) => summary.sections.some((x) => word.test(x.label) && Math.abs(x.startSec - e.atSec) <= SNAP_SEC);
    if (e.kind === "drop" && drops < 4) {
      if (named(/^drop/i)) continue;
      drops++;
      out.push({ id: `m-drop-${drops}`, atSec: round1(e.atSec), label: "Drop", kind: "drop", detail: "energy falls away, then the hit returns", evidence: "measured", confidence: round2(e.strength), rank: 2.5 + e.strength });
    } else if (e.kind === "vocal-in" && ins < 4) {
      ins++;
      out.push({ id: `m-vox-${ins}`, atSec: round1(e.atSec), label: "Vocal comes in", kind: "vocal-in", evidence: "measured", confidence: round2(e.strength), rank: 2 + e.strength });
    }
  }
  map.silences.slice(0, 3).forEach((s, i) => {
    out.push({ id: `m-sil-${i}`, atSec: round1(s.startSec), endSec: round1(s.endSec), label: "Silence", kind: "silence", detail: `${(s.endSec - s.startSec).toFixed(1)}s of near-nothing`, evidence: "measured", confidence: 0.85, rank: 2.4 });
  });

  return out
    .sort((a, b) => b.rank - a.rank)
    .slice(0, MAX_MOMENTS)
    .sort((a, b) => a.atSec - b.atSec)
    .map(({ rank: _rank, ...m }) => m);
}

/** The measured moment a heard time is really talking about, if one is close enough. */
function nearest(moments: Moment[], at: number): Moment | null {
  let best: Moment | null = null;
  for (const m of moments) {
    if (m.evidence !== "measured") continue;
    const d = Math.abs(m.atSec - at);
    if (d <= SNAP_SEC && (!best || d < Math.abs(best.atSec - at))) best = m;
  }
  return best;
}

/**
 * Fold what the listener placed into the measured timeline.
 *
 * `window` is the stretch of the song the listener was actually sent. A time
 * outside it cannot have been heard, so it is dropped rather than shown.
 */
export function mergeHeard(
  measured: Moment[],
  heard: HeardObservation[],
  window: { from: number; to: number },
  durationSec: number,
): { moments: Moment[]; dropped: number } {
  const out = [...measured];
  let dropped = 0;
  // A relisten folds into a list that already holds heard moments: number on from them.
  let n = measured.reduce((max, m) => Math.max(max, Number(/^h-(\d+)$/.exec(m.id)?.[1] ?? 0)), 0);
  for (const h of heard) {
    if (typeof h.atSec !== "number" || !Number.isFinite(h.atSec)) continue;
    const at = h.atSec;
    if (at < 0 || at > durationSec || at < window.from - 1 || at > window.to + 1) {
      dropped++;
      continue;
    }
    const snap = nearest(measured, at);
    const end = typeof h.endSec === "number" && h.endSec > at && h.endSec <= durationSec ? h.endSec : undefined;
    n++;
    out.push({
      id: `h-${n}`,
      atSec: round1(snap ? snap.atSec : at),
      ...(end ? { endSec: round1(end) } : {}),
      label: h.what.length > 60 ? `${h.what.slice(0, 57).replace(/\s+\S*$/, "")}…` : h.what,
      kind: "heard",
      detail: h.what,
      evidence: "heard",
      // Agreeing with the DSP is the best evidence a heard time can have.
      confidence: round2(Math.min(1, h.confidence + (snap ? 0.15 : 0))),
    });
  }
  return { moments: out.sort((a, b) => a.atSec - b.atSec), dropped };
}

/** Which measured section a time falls in — how the chat turns "around the second chorus" into a time. */
export function sectionAt(summary: MeasuredSummary, sec: number): MeasuredSection | null {
  return summary.sections.find((s) => sec >= s.startSec && sec < s.endSec) ?? null;
}

/** "the second chorus", "chorus 2", "last chorus", "the bridge" → a measured section. */
export function findSection(summary: MeasuredSummary, phrase: string): MeasuredSection | null {
  const p = phrase.toLowerCase();
  const ordinals: Record<string, number> = { first: 1, "1st": 1, second: 2, "2nd": 2, third: 3, "3rd": 3, fourth: 4, "4th": 4 };
  const kinds = ["pre-chorus", "chorus", "verse", "bridge", "intro", "outro", "breakdown", "build", "drop", "instrumental"];
  const kind = kinds.find((k) => p.includes(k));
  if (!kind) return null;
  const pool = summary.sections.filter((s) => s.label.toLowerCase().startsWith(kind === "build" ? "build" : kind) && !(kind === "chorus" && s.label.toLowerCase().startsWith("pre")));
  if (!pool.length) return null;
  if (/\b(last|final)\b/.test(p)) return pool[pool.length - 1];
  const ord = Object.entries(ordinals).find(([w]) => new RegExp(`\\b${w}\\b`).test(p));
  const num = p.match(new RegExp(`${kind}\\s*(\\d)`));
  const idx = ord ? ord[1] : num ? Number(num[1]) : 1;
  return pool[idx - 1] ?? null;
}
