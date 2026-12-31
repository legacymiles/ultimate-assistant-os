// What happens to one picture, with the pixel and model work handed in. This is
// the gate for faces: `vision.faces` is the only thing that loads or runs the
// face models, and it is not touched unless the job says so.

import type { Analysis, AnalyzeJob, FoundFace, TextSigns } from "./types";

export interface Vision<P> {
  open(file: File): Promise<P>;
  basics(p: P): Promise<{ width: number; height: number; previews: Analysis["previews"]; phash: string | null; sharpness: number; text: TextSigns }>;
  scene(p: P): Promise<Record<string, number>>;
  faces(p: P): Promise<FoundFace[]>;
  close(p: P): void;
}

export async function analyzeImage<P>(job: AnalyzeJob, vision: Vision<P>): Promise<Analysis> {
  const p = await vision.open(job.file);
  try {
    const basics = await vision.basics(p);
    const scene = await vision.scene(p);
    const faces = job.faces === true ? await vision.faces(p) : [];
    return { ...basics, durationMs: null, scene, faces };
  } finally {
    vision.close(p);
  }
}
