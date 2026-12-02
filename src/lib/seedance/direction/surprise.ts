// ---------------------------------------------------------------------------
// Visual surprise — the image nobody saw coming, and nobody would cut.
//
// A professional music video occasionally shows something unexpected: a
// symbol instead of an illustration, a sudden change of scale, an impossible
// but grounded event, a moment of total stillness in a loud song. This picks a
// few such moments (about one a minute, never more than four), puts them where
// the music has earned them — the drop, the first chorus, the bridge, the last
// chorus, the beat after a silence — and writes each as a composed image.
//
// The images are SYMBOLIC: chosen from what the song is about (theme, tone,
// motifs, metaphors) rather than from its nouns, so a song about money gets
// pressure or ambition, never banknotes. Each one carries composition
// direction — negative space, one light, a strong silhouette — because a
// surprise that is badly framed is just a mistake.
//
// Never on a lip-synced shot: the performer is the anchor a surprise is a
// break FROM.
// ---------------------------------------------------------------------------

import type { MusicMap } from "../audio/music-map";
import type { LyricInterpretation } from "./lyrics";

export type SurpriseKind = "symbol" | "scale-shift" | "impossible" | "stillness" | "contrast";

export interface Surprise {
  kind: SurpriseKind;
  /** The image. */
  image: string;
  /** How it is framed. */
  composition: string;
  /** Why here, in the music. */
  why: string;
}

interface Symbol {
  /** Words in the theme / tone / motifs that call for it. */
  keys: string[];
  image: string;
  kind: SurpriseKind;
}

const SYMBOLS: Symbol[] = [
  { keys: ["pressure", "stress", "anxiety", "tension", "fear"], kind: "symbol", image: "a glass of water on a table, its surface trembling in rings though nothing touches it" },
  { keys: ["ambition", "power", "success", "hustle", "rise", "money", "fame", "win"], kind: "symbol", image: "a lone figure on a rooftop edge at dawn, the whole city below still in shadow" },
  { keys: ["freedom", "escape", "free", "fly", "leave", "run"], kind: "symbol", image: "a flock of birds lifting off a power line all at once, in slow motion" },
  { keys: ["love", "longing", "relationship", "desire", "lover", "intimate"], kind: "symbol", image: "two cups on a windowsill, one still steaming, one gone cold" },
  { keys: ["loss", "regret", "memory", "past", "grief", "nostalgia", "gone"], kind: "impossible", image: "a photograph un-developing back to white in an open palm" },
  { keys: ["time", "waiting", "forever", "late"], kind: "impossible", image: "a clock's second hand frozen while rain keeps falling around it" },
  { keys: ["identity", "self", "mirror", "who", "change", "become"], kind: "impossible", image: "a standing mirror in an empty field reflecting a different sky" },
  { keys: ["anger", "conflict", "fight", "rage", "betrayal"], kind: "contrast", image: "a single match flaring in total darkness, lighting nothing but a face" },
  { keys: ["hope", "light", "dawn", "faith", "believe"], kind: "symbol", image: "streetlights flickering on one after another down a long road, toward camera" },
  { keys: ["night", "city", "lonely", "alone", "isolation"], kind: "stillness", image: "an empty subway carriage racing through darkness, every hanging strap swaying" },
  { keys: ["home", "roots", "family", "small town"], kind: "stillness", image: "a porch light left on at the end of a dark road, moths circling it" },
  { keys: ["burn", "fire", "glow", "heat"], kind: "contrast", image: "embers rising past a dark window while the quiet room behind it stays untouched" },
  { keys: ["party", "euphoria", "dance", "celebration"], kind: "contrast", image: "one dancer completely still in the middle of a blurred, spinning crowd" },
];

/** Striking images that fit almost any song, for when nothing in the words picks one. */
const GENERAL: Symbol[] = [
  { keys: [], kind: "symbol", image: "a red umbrella alone in a sea of grey ones, seen from directly above" },
  { keys: [], kind: "impossible", image: "a paper boat sailing down a flooded street at night, lit by a shop sign" },
  { keys: [], kind: "contrast", image: "a horse standing calmly in an empty parking garage under fluorescent light" },
  { keys: [], kind: "impossible", image: "a lit chandelier lying on wet asphalt in the middle of a road" },
  { keys: [], kind: "stillness", image: "a single chair in an empty theatre, one spotlight on it" },
];

const SCALE_SHIFT = (motif: string) =>
  `the camera pulls out from an extreme macro of ${motif} in one continuous move to a vast aerial view of the place it is in`;

const COMPOSITION: Record<SurpriseKind, string> = {
  symbol: "centred, lots of negative space, a single motivated light, held still for a breath",
  "scale-shift": "one unbroken move, perfectly smooth, the scale change landing on the downbeat",
  impossible: "photographed as if real — natural light, no visible effect, the camera calm and observational",
  stillness: "locked-off, symmetrical, nothing moves but one small thing",
  contrast: "a strong silhouette against the busiest or darkest part of the frame",
};

/**
 * Pick the surprise moments for a song. `slots` are the generation slots with
 * whether each sings; `level` 0–1 scales how many (0 = none).
 */
export function pickSurprises(
  map: MusicMap,
  slots: { startSec: number; durSec: number; sings: boolean }[],
  rng: () => number,
  opts: { interpretation?: LyricInterpretation | null; level?: number } = {},
): Map<number, Surprise> {
  const level = Math.max(0, Math.min(1, opts.level ?? 0.5));
  const out = new Map<number, Surprise>();
  if (level === 0 || !slots.length) return out;
  const count = Math.min(4, Math.max(1, Math.round((map.durationSec / 70) * (0.5 + level))));

  // Where the music earns a surprise, strongest first.
  const moments: { at: number; why: string; weight: number }[] = [];
  for (const e of map.events) if (e.kind === "drop") moments.push({ at: e.atSec, why: "the drop", weight: 3 });
  const firstChorus = map.sections.find((s) => s.label === "chorus");
  if (firstChorus) moments.push({ at: firstChorus.startSec, why: "the first chorus arrives", weight: 2.5 });
  for (const s of map.sections) {
    if (s.label === "bridge" || s.label === "breakdown") moments.push({ at: s.startSec, why: `the ${s.label} turns the song`, weight: 2.4 });
  }
  const choruses = map.sections.filter((s) => s.label === "chorus");
  if (choruses.length > 1) moments.push({ at: choruses[choruses.length - 1].startSec, why: "the last chorus", weight: 2 });
  for (const q of map.silences) if (q.endSec < map.durationSec - 2) moments.push({ at: q.endSec, why: "the beat after a silence", weight: 2.2 });
  // Pad with phrase lines in long stretches so a song without big landmarks still gets one.
  for (const p of map.phrases.filter((x) => x.major)) moments.push({ at: p.startSec, why: "a phrase turns", weight: 0.8 });

  const words = !opts.interpretation?.understood ? "" : [
    opts.interpretation?.theme,
    opts.interpretation?.tone,
    ...(opts.interpretation?.motifs ?? []),
    ...(opts.interpretation?.metaphors ?? []),
  ]
    .join(" ")
    .toLowerCase();
  const matched = SYMBOLS.filter((s) => s.keys.some((k) => words.includes(k)));
  const pool = [...matched, ...GENERAL].sort(() => rng() - 0.5).sort((a, b) => (matched.includes(b) ? 1 : 0) - (matched.includes(a) ? 1 : 0));
  // Motifs only once a model has actually read the words: offline "motifs" are
  // just repeated nouns, and a surprise built on one illustrates the lyric.
  const motif = opts.interpretation?.understood ? opts.interpretation.motifs[0] : undefined;

  const minGap = map.durationSec / (count + 1) * 0.6;
  const chosenAt: number[] = [];
  for (const m of moments.sort((a, b) => b.weight - a.weight + (rng() - 0.5) * 0.3)) {
    if (out.size >= count) break;
    if (chosenAt.some((t) => Math.abs(t - m.at) < minGap)) continue;
    const idx = slots.findIndex((s) => m.at >= s.startSec - 0.05 && m.at < s.startSec + s.durSec);
    if (idx < 0 || slots[idx].sings || out.has(idx)) continue;
    const useScale = motif && rng() < 0.25 && !out.size;
    const sym = pool[out.size % Math.max(1, pool.length)];
    const kind: SurpriseKind = useScale ? "scale-shift" : sym.kind;
    out.set(idx, {
      kind,
      image: useScale ? SCALE_SHIFT(motif!) : sym.image,
      composition: COMPOSITION[kind],
      why: m.why,
    });
    chosenAt.push(m.at);
  }
  return out;
}
