// ---------------------------------------------------------------------------
// The owner's three quality benchmarks for a Styleprint read (26 Dec 2026),
// and the check that a read did not simply copy one.
//
// Why a check, and not only a sentence in the prompt: the first live read of a
// surfer-in-a-lightning-wave picture came back as ELECTRIC NATURE, word for
// word — name, subtitle, all five sentences and all six traits. The model was
// shown a benchmark that matched the picture and returned the benchmark. The
// owner's brief says plainly these are "examples of the desired writing
// quality and output format, not templates to copy for every image. Every
// image must receive its own distinctive interpretation." A prompt can ask for
// that; only code can tell when it was ignored.
//
// Pure: the prompt in server/ai.ts is built from this list, and the check is
// tested in benchmarks.test.ts.
// ---------------------------------------------------------------------------

export interface Benchmark {
  /** What the reference showed — so the model knows what was style and what was subject. */
  reference: string;
  name: string;
  subtitle: string;
  description: string;
  traits: string[];
}

export const BENCHMARKS: Benchmark[] = [
  {
    reference: "A surfer inside a huge turquoise wave, lightning behind.",
    name: "ELECTRIC NATURE",
    subtitle: "Cinematic Force",
    description:
      "A powerful, high-energy cinematic photography style built around the raw force of nature. Rich blue-turquoise tones, dramatic violet-white backlighting, and explosive environmental elements create an intense visual atmosphere. Movement is captured with an almost impossibly crisp, frozen-in-time quality, balancing immense environmental motion with sharply defined subjects. Deep shadows, luminous highlights, immersive perspectives, and striking contrasts give every image a larger-than-life cinematic presence. The overall aesthetic feels wild, powerful, surreal, and hyperrealistic.",
    traits: ["Force-of-nature energy", "Deep turquoise and emerald tones", "Dramatic violet-white backlighting", "Explosive frozen motion", "High-impact cinematic contrast", "Hyperrealistic environmental detail"],
  },
  {
    reference: "A glamorous close-up portrait in a futuristic city at night, pink and electric-blue light, glossy reflections.",
    name: "NEON DREAMS",
    subtitle: "Cyber Glam",
    description:
      "A bold, futuristic photography aesthetic filled with electric pinks, vivid blues, and glowing neon illumination. Rich colors spill across subjects, creating beautiful highlights, glossy reflections, and dramatic shadows. The photography feels stylish, atmospheric, and effortlessly cinematic, with a balance of intimate portraiture and vibrant urban energy. Deep color saturation and luminous lighting give every frame a polished, high-fashion appearance with a dreamy, futuristic edge.",
    traits: ["Electric pink and blue lighting", "Glossy reflective highlights", "Deep atmospheric shadows", "Futuristic urban energy", "High-fashion cinematic portraiture", "Vibrant neon color grading"],
  },
  {
    reference: "A surreal fantasy landscape: glowing moon, floating island, vivid pink tree, cloud-filled sky.",
    name: "DREAMSCAPE",
    subtitle: "Fantasy Realism",
    description:
      "A surreal cinematic aesthetic that blends breathtaking natural scenery with imaginative fantasy elements. Dreamlike landscapes, dramatic skies, luminous highlights, and rich atmospheric colors create an extraordinary sense of scale and wonder. Soft environmental lighting contrasts with striking focal elements, while layered clouds, distant horizons, and immersive depth make each scene feel like a world beyond reality. The overall look balances beautiful photographic realism with an unmistakably magical atmosphere.",
    traits: ["Surreal environmental compositions", "Dreamlike cinematic atmosphere", "Luminous skies and dramatic lighting", "Rich fantasy color palettes", "Monumental environmental scale", "Photorealistic fantasy detail"],
  },
];

/** The benchmarks as the prompt shows them. */
export function benchmarkBlock(): string {
  return BENCHMARKS.map(
    (b, i) =>
      `${i + 1}. ${b.reference}\n   name: ${b.name} · subtitle: ${b.subtitle}\n   description: ${b.description}\n   traits: ${b.traits.join(" · ")}`,
  ).join("\n\n");
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();

function grams(text: string, n = 4): Set<string> {
  const w = norm(text).split(" ").filter(Boolean);
  const out = new Set<string>();
  for (let i = 0; i + n <= w.length; i += 1) out.add(w.slice(i, i + n).join(" "));
  return out;
}

/**
 * Did this read copy a benchmark? Returns the benchmark's name, or null.
 *
 * Three ways to copy, any one is enough: the same name; a quarter or more of
 * the description's four-word runs lifted from a benchmark's (two styles can
 * share "deep shadows" — they do not share whole clauses by accident); or
 * three or more traits identical to a benchmark's.
 */
export function echoesBenchmark(read: { name?: string; description?: string; traits?: string[] }): string | null {
  for (const b of BENCHMARKS) {
    if (read.name && norm(read.name) === norm(b.name)) return b.name;
    if (read.description) {
      const mine = grams(read.description);
      if (mine.size >= 8) {
        const theirs = grams(b.description);
        let shared = 0;
        for (const g of mine) if (theirs.has(g)) shared += 1;
        if (shared / mine.size >= 0.25) return b.name;
      }
    }
    const same = (read.traits ?? []).filter((t) => b.traits.some((bt) => norm(bt) === norm(t))).length;
    if (same >= 3) return b.name;
  }
  return null;
}
