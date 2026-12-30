// Turning the worker's measurements into one category, or none. Pure.
// "Not sure" is always better than a wrong confident pile.

import type { Category, TextSigns } from "./types";

/** A scene group must hold this much of the probability. */
export const SCENE_AT = 0.55;

/** Softmax of 100 x likeness over every prompt, summed per group. */
export function groupScores(image: ArrayLike<number>, groups: Record<string, number[][]>): Record<string, number> {
  const logits: [string, number][] = [];
  for (const [name, prompts] of Object.entries(groups))
    for (const p of prompts) {
      let s = 0;
      for (let i = 0; i < p.length; i++) s += p[i] * image[i];
      logits.push([name, 100 * s]);
    }
  const max = Math.max(...logits.map((l) => l[1]));
  const sum = logits.reduce((a, l) => a + Math.exp(l[1] - max), 0);
  const out: Record<string, number> = {};
  for (const [name, l] of logits) out[name] = (out[name] ?? 0) + Math.exp(l - max) / sum;
  return out;
}

export interface MemeFacts {
  camera: boolean;
  text: TextSigns;
  width: number;
  height: number;
  memeScore: number;
}

/** A shape no camera produces (they shoot 4:3, 3:2, 16:9 and 1:1), or a small file. */
export function oddSize(width: number, height: number): boolean {
  if (!width || !height) return false;
  const r = Math.max(width, height) / Math.min(width, height);
  const camera = [1, 4 / 3, 3 / 2, 16 / 9].some((c) => Math.abs(r - c) / c < 0.015);
  return !camera || Math.max(width, height) < 1400;
}

/**
 * Memes: writing laid over a picture that no camera saved. The label model alone
 * is not trusted, so without caption-like text nothing is called a meme.
 */
export function isMeme(f: MemeFacts): boolean {
  if (f.camera) return false;
  const { captionTop, captionBottom, bar } = f.text;
  if (captionTop && captionBottom) return true;
  if (!(captionTop || captionBottom || bar)) return false;
  return oddSize(f.width, f.height) || f.memeScore > 0.15;
}

export function isScreenshot(q: { name: string; mime: string; camera: boolean; width: number; height: number; score: number }): boolean {
  if (q.camera) return false;
  if (/screen[ _-]?shot|^screen[ _-]?recording/i.test(q.name)) return true;
  const tall = q.width && q.height && Math.max(q.width, q.height) / Math.min(q.width, q.height) > 1.9;
  if (q.mime === "image/png" && tall) return true;
  return q.score > 0.8;
}

export function categorize(q: {
  kind: "photo" | "video"; name: string; mime: string; camera: boolean;
  width: number; height: number; scene: Record<string, number>; text: TextSigns;
}): Category | null {
  const s = q.scene;
  if (q.kind === "photo") {
    if (isScreenshot({ ...q, score: s.screenshot ?? 0 })) return "screenshot";
    if (isMeme({ camera: q.camera, text: q.text, width: q.width, height: q.height, memeScore: s.meme ?? 0 })) return "meme";
  }
  const events: Category[] = ["cooking", "christmas", "thanksgiving", "birthday", "wedding", "beach"];
  const best = events.reduce((a, b) => ((s[b] ?? 0) > (s[a] ?? 0) ? b : a));
  return (s[best] ?? 0) >= SCENE_AT ? best : null;
}

/** "Woman", "Kid", "Old man"... or "Person" when the faces do not clearly say. */
export function personWord(votes: Partial<Record<string, number>>[]): string {
  const sum: Record<string, number> = {};
  for (const v of votes) for (const [k, p] of Object.entries(v)) sum[k] = (sum[k] ?? 0) + (p ?? 0) / votes.length;
  const [best] = Object.entries(sum).sort((a, b) => b[1] - a[1]);
  const words: Record<string, string> = { woman: "Woman", man: "Man", kid: "Kid", baby: "Baby", oldman: "Old man", oldwoman: "Old woman" };
  return best && best[1] >= 0.5 ? (words[best[0]] ?? "Person") : "Person";
}
