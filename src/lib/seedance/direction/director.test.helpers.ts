import type { MusicMap, MusicEvent, StructureLabel, StructureSection } from "../audio/music-map";
import type { Line } from "../audio/timeline";
/**
 * A song, as the analysis would describe it. Synthetic on purpose: every
 * preset is scored against the SAME two well-understood shapes — a vocal pop
 * structure and a wordless build/drop track — so a regression in the engine
 * shows up as a score, not as "the video looks a bit off".
 */
function song(bpm: number, plan: [StructureLabel, number, number][], opts: { vocals?: boolean; drops?: boolean } = {}) {
  const beat = 60 / bpm;
  const bar = beat * 4;
  let t = 0;
  const sections: StructureSection[] = plan.map(([label, bars, energy], i) => {
    const s: StructureSection = {
      id: `sec-${i + 1}`,
      startSec: Math.round(t * 1000) / 1000,
      endSec: Math.round((t + bars * bar) * 1000) / 1000,
      label,
      confidence: 0.8,
      why: "test",
      bars,
      energy,
      arousal: energy,
      vocals: opts.vocals && ["verse", "chorus", "pre-chorus", "bridge"].includes(label) ? 0.7 : 0,
      kickDensity: 2,
      snareDensity: 2,
      rising: label === "build",
    };
    t += bars * bar;
    return s;
  });
  const duration = Math.round(t * 1000) / 1000;
  const bars = Array.from({ length: Math.round(duration / bar) }, (_, i) => Math.round(i * bar * 1000) / 1000);
  const events: MusicEvent[] = [];
  bars.forEach((b, i) => {
    events.push({ atSec: b, kind: "kick", strength: 0.5 + ((i * 7) % 5) / 10 });
    events.push({ atSec: Math.round((b + beat) * 1000) / 1000, kind: "snare", strength: 0.45 + ((i * 3) % 6) / 10 });
  });
  if (opts.drops) for (const s of sections.filter((x) => x.label === "drop")) events.push({ atSec: s.startSec, kind: "drop", strength: 1 });
  for (const s of sections) events.push({ atSec: s.startSec, kind: "section", strength: s.energy, label: s.label });
  events.sort((a, b) => a.atSec - b.atSec);
  const phrases = sections.flatMap((s) => {
    const out = [];
    for (let k = 0; k < s.bars; k += 4) {
      out.push({ startSec: Math.round((s.startSec + k * bar) * 1000) / 1000, endSec: Math.min(s.endSec, Math.round((s.startSec + (k + 4) * bar) * 1000) / 1000), bars: 4, major: k % 8 === 0, sectionId: s.id });
    }
    return out;
  });
  const map: MusicMap = {
    durationSec: duration,
    bpm,
    meter: { beatsPerBar: 4, confidence: 0.8 },
    tempo: { stable: true, windows: [] },
    bars,
    phrases,
    sections,
    events,
    energyCurve: bars.map(() => 0.5),
    silences: [],
    arc: "test arc",
  };
  const lines: Line[] = [];
  if (opts.vocals) {
    for (const s of sections) {
      if (!["verse", "chorus", "pre-chorus", "bridge"].includes(s.label)) continue;
      for (let k = 0; k < s.bars; k += 2) {
        const at = s.startSec + k * bar + 0.2;
        const text = s.label === "chorus" ? (k % 4 === 0 ? "we keep the lights on all night" : "nobody can slow us down") : `line ${lines.length} about the long road home`;
        lines.push({ startSec: Math.round(at * 1000) / 1000, endSec: Math.round((at + bar * 1.6) * 1000) / 1000, text });
      }
    }
  }
  return { map, lines };
}

export const POP = song(
  96,
  [
    ["intro", 4, 0.3],
    ["verse", 16, 0.55],
    ["pre-chorus", 4, 0.65],
    ["chorus", 8, 0.9],
    ["verse", 8, 0.55],
    ["chorus", 8, 0.95],
    ["bridge", 8, 0.45],
    ["chorus", 8, 1],
    ["outro", 4, 0.3],
  ],
  { vocals: true },
);

export const EDM = song(
  124,
  [
    ["intro", 16, 0.3],
    ["build", 8, 0.6],
    ["drop", 16, 1],
    ["breakdown", 16, 0.35],
    ["build", 8, 0.65],
    ["drop", 16, 1],
    ["outro", 8, 0.3],
  ],
  { drops: true },
);

