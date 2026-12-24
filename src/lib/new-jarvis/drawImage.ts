// ---------------------------------------------------------------------------
// Jarvis chat draws a picture.
//
// Until 2026-12-23 the chat had no way to make one: forty-odd tools and not a
// single one that drew, so "make me a picture of X" ended in an apology with
// two free engines sitting idle on the owner's own machine.
//
// This is the pure half -- what the tool's arguments MEAN. The impure half is
// one branch in NewJarvis.tsx, because the drawing has to happen in the
// BROWSER: the chat's server half is a Cloudflare Worker and cannot reach
// 127.0.0.1, where both engines live. Same reason `app_builder` runs there.
//
// Everything here is testable without a browser, a PC or a model, which is the
// point: the arithmetic of "how big, how many, which pictures are references"
// is where a drawing tool goes quietly wrong.
// ---------------------------------------------------------------------------

import type { ChatMedia } from "./chatMedia";

/** The frames worth offering by name. Flow has no aspect control; the helper crops. */
export type Aspect = "square" | "portrait" | "landscape" | "wide";

const SIZES: Record<Aspect, { width: number; height: number }> = {
  square: { width: 1024, height: 1024 },
  portrait: { width: 768, height: 1024 },
  landscape: { width: 1024, height: 768 },
  wide: { width: 1024, height: 576 },
};

/** Pixels for a named frame. An unknown name is a square, never a crash. */
export function sizeFor(aspect: string | undefined): { width: number; height: number } {
  return SIZES[(aspect ?? "square") as Aspect] ?? SIZES.square;
}

/** At most this many pictures in one go, so a slip of the tongue cannot spend the day's quota. */
export const MAX_IMAGES = 4;

export function countFor(n: unknown): number {
  const v = Math.round(Number(n));
  if (!Number.isFinite(v) || v < 1) return 1;
  return Math.min(v, MAX_IMAGES);
}

/**
 * The pictures attached to THIS message, as references to draw from.
 *
 * The owner attaches a photo and says "put him on a beach" -- that photo is
 * the reference, and nobody should have to say so twice. Only images: a video
 * or a voice note is not something an image model can draw from, and passing
 * one would be dropped silently downstream.
 *
 * A reference is the ORIGINAL where there is one. The thumb is a small preview
 * built for the composer; drawing from it would throw away the likeness that
 * is the whole reason a reference was attached.
 */
export async function refsFrom(media: ChatMedia[] | undefined, max = 3): Promise<string[]> {
  const out: string[] = [];
  for (const m of media ?? []) {
    if (m.kind !== "image") continue;
    if (out.length >= max) break;
    const full = m.file ? await fileAsDataUrl(m.file) : null;
    const url = full ?? fromParts(m) ?? m.thumb;
    if (url && /^data:image\//i.test(url)) out.push(url);
  }
  return out;
}

/** The full-size picture the model was shown, when the original is gone. */
function fromParts(m: ChatMedia): string | null {
  for (const p of m.parts) {
    if (p.type === "image_url" && /^data:image\//i.test(p.image_url.url)) return p.image_url.url;
  }
  return null;
}

function fileAsDataUrl(file: File): Promise<string | null> {
  return new Promise((resolve) => {
    try {
      const r = new FileReader();
      r.onload = () => resolve(typeof r.result === "string" ? r.result : null);
      r.onerror = () => resolve(null);
      r.readAsDataURL(file);
    } catch {
      resolve(null);
    }
  });
}

export interface DrawPlan {
  prompt: string;
  count: number;
  width: number;
  height: number;
}

/** What one `draw_image` call actually asks for. */
export function planDraw(args: Record<string, unknown>): DrawPlan {
  const { width, height } = sizeFor(typeof args.aspect === "string" ? args.aspect : undefined);
  return { prompt: String(args.prompt ?? "").trim(), count: countFor(args.count), width, height };
}

/**
 * What to tell the owner when nothing on the PC answered.
 *
 * Both engines are local, so this is the one case the chat genuinely cannot
 * work around -- and the rule is that a dead end always carries the way out,
 * never just "I can't". Naming the command is the way out.
 */
export const NO_DRAWER =
  "Nothing on the PC is answering, and both picture engines live there. Start gflow " +
  "(node tools/jarvis-flow/flow-serve.mjs) or WanGP in Pinokio, then ask again.";

/** One line saying what was drawn and on what, for the model to pass on. */
export function sayDrawn(n: number, label: string, note?: string): string {
  const what = n === 1 ? "The picture is" : `All ${n} pictures are`;
  return `${what} already ON SCREEN in this answer, drawn by ${label}. Say in one short line what you made${
    note ? ` and that ${note}` : ""
  }. Do NOT paste a link, describe the picture back to them, or offer to show it — they are looking at it.`;
}
