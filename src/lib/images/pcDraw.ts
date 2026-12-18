// ---------------------------------------------------------------------------
// ONE way for any screen to draw a picture on the owner's PC, with pictures
// attached.
//
// Owner, 2026-12-17: "set it up so all my workflows can accept a image if the
// prompt asks for it". Before this, only Styleprint carried an attached photo
// to the drawer. Image Studio and Inspire attached the same photos and then
// sent them to a SERVER route that cannot reach the owner's card (it runs on
// Cloudflare), so the free lane refused any request with a reference and the
// photo either went to a paid model or was silently dropped.
//
// The rule this encodes: the BROWSER is on the owner's machine, so the browser
// draws; the server keeps deciding what to draw and where to store it. A screen
// that makes pictures calls `drawOnMyPc` and is done:
//
//   const out = await drawOnMyPc({ prompt, width, height, refs });
//   if (out) use(out.image);            // drawn free, references kept
//   else     /* drawer is off: carry on with whatever the screen did before */
//
// Never charges anything. Returns null -- not an error -- when the drawer is not
// reachable (a phone, another computer, WanGP shut), so adopting it can never
// make a screen worse than it was.
// ---------------------------------------------------------------------------

import { drawLocally, probeLocalDrawer } from "../image-studio/styleprint/localDraw";

/** WanGP takes at most this many reference pictures. */
export const MAX_PC_REFS = 3;

/**
 * Turn an aspect like "3:4" into pixel sides the card can hold: long side 1024,
 * multiples of 16, clamped. The same rule as the server's `sizeForAspect`
 * (that file is `server-only`, so a screen cannot import it).
 */
export function sizeForRatio(ratio: string | undefined): { width: number; height: number } {
  const [a, b] = String(ratio || "1:1").split(":").map((n) => Number(n));
  if (!Number.isFinite(a) || !Number.isFinite(b) || a <= 0 || b <= 0) return { width: 1024, height: 1024 };
  const round16 = (n: number) => Math.max(256, Math.min(1536, Math.round(n / 16) * 16));
  return a >= b ? { width: 1024, height: round16((1024 * b) / a) } : { width: round16((1024 * a) / b), height: 1024 };
}

export interface PcDrawInput {
  prompt: string;
  width: number;
  height: number;
  seed?: number;
  negative?: string;
  /** Data URLs of the pictures the person attached. Extras beyond three are ignored. */
  refs?: string[];
}

export interface PcDrawOutput {
  /** A data URL. */
  image: string;
  model: string;
  /** How many references actually reached the card. */
  refsUsed: number;
}

/**
 * Draw on the PC's card, or return null when it cannot be reached.
 *
 * A render that STARTS and then fails throws a sentence a person can act on --
 * that is not the same as "no drawer", and falling through to a paid model
 * after a failed free render is exactly the spend the owner forbade.
 */
export function drawOnMyPc(input: PcDrawInput): Promise<PcDrawOutput | null> {
  // WanGP draws ONE picture at a time and answers 429 to the second. Screens
  // ask for several at once ("Generate 2 images" fires both together), so the
  // draws wait their turn here instead of every screen reinventing a queue.
  // A failed draw must not jam the ones behind it.
  const run = queue.then(() => drawNow(input));
  queue = run.then(() => undefined, () => undefined);
  return run;
}

let queue: Promise<void> = Promise.resolve();

async function drawNow(input: PcDrawInput): Promise<PcDrawOutput | null> {
  const state = await probeLocalDrawer(true);
  if (!state.up) return null;
  const refs = (input.refs ?? []).filter((r) => /^data:image\//i.test(r)).slice(0, MAX_PC_REFS);
  const out = await drawLocally({
    prompt: input.prompt,
    negative: input.negative,
    width: input.width,
    height: input.height,
    seed: input.seed,
    refs,
  });
  return { image: out.image, model: out.model, refsUsed: refs.length };
}
