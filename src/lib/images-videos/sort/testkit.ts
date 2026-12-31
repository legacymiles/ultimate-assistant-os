// Made-up faces and files for the sort tests.
import type { Analysis, Analyzer, AnalyzeJob, FoundFace } from "./types";

/** A unit vector mostly along `who`, with its own small direction `n`. */
export function face(who: number, n = 0, spread = 0.4): number[] {
  const v = new Array(128).fill(0);
  v[who] = Math.sqrt(1 - spread * spread);
  v[20 + n] = spread;
  return v;
}

export const found = (signature: number[], who: FoundFace["who"] = { woman: 0.9 }): FoundFace => ({ signature, score: 0.95, size: 200, sharpness: 100, crop: "data:x", who });

export function photo(name: string, content = name): File {
  return new File([content], name, { type: "image/jpeg", lastModified: 1_700_000_000_000 });
}

let n = 0;
export function analysis(extra: Partial<Analysis> = {}): Analysis {
  n++;
  // Spread-out hashes, so made-up photos are never taken for doubles.
  const phash = Array.from({ length: 16 }, (_, i) => ((n * 7 + i * 5 + (n >> i)) % 16).toString(16)).join("");
  return { width: 800, height: 600, durationMs: null, previews: [{ variant: "thumb", dataUrl: "data:x", width: 4, height: 3 }], phash, sharpness: 50, scene: {}, text: { captionTop: false, captionBottom: false, bar: false }, faces: [], ...extra };
}

export function fakeAnalyzer(by: Record<string, () => Partial<Analysis>> = {}) {
  const jobs: AnalyzeJob[] = [];
  const analyzer: Analyzer = {
    async analyze(job) {
      jobs.push(job);
      return analysis(by[job.file.name]?.());
    },
    close() {},
  };
  return { analyzer, jobs };
}
