// ---------------------------------------------------------------------------
// ONE way for any screen to draw a picture on the owner's PC.
//
// Two engines live behind it, and the screens never need to know which:
//
//   gflow  Nano Banana (3, then 2.1) through Google Flow, on the owner's free
//          Flow quota -- tools/jarvis-flow, a local endpoint on 127.0.0.1:3392.
//          The better picture: photoreal, legible text, one-camera sets.
//   flux   Flux 2 Klein in WanGP on the owner's own card -- 127.0.0.1:3391.
//          The only one that carries a reference PHOTO.
//
// Owner, 2026-12-23: "start using gflow as our main image generation method
// right now instead of flux 2 ... for all these apps in image studio until
// further notice". So gflow is the default; `setPreferredEngine("flux")` is the
// one switch back when "until further notice" ends. gflow itself steps down
// NB3 -> NB2.1 -> Flux when a daily pool is spent, so it never comes back short.
//
// Two honest limits, handled HERE rather than papered over in each screen:
//   * gflow CAN now carry an attached photo (23 Dec) -- Nano Banana uploads it
//     and draws from it, which is how a character stays the same across a set.
//     But Flow refuses uploads until the owner has accepted its "Rights to use
//     this image" dialog once, so /health reports `uploads` and a photo only
//     goes to gflow when that is true. Otherwise it goes to Flux, which keeps
//     the likeness -- never to gflow, which would silently drop the photo, the
//     exact bug fixed on 17 Dec.
//   * gflow always draws 16:9 (1344x756) and has no aspect control, so the
//     result is composed-for and centre-cropped to the frame the screen asked
//     for, instead of every shape coming back as the same landscape.
//
// Every result says WHICH engine drew it (`label`), so a screen never captions
// a Nano Banana picture "Flux 2 Klein".
//
// The BROWSER draws because it is on the owner's machine; the Cloudflare Worker
// cannot reach 127.0.0.1. Returns null -- not an error -- when neither engine is
// reachable (a phone, another computer), so adopting this never makes a screen
// worse than it was. Never charges anything.
// ---------------------------------------------------------------------------

import { drawLocally, probeLocalDrawer, type DrawerState } from "../image-studio/styleprint/localDraw";
import { reportCaught } from "../site-errors/client";
import { GFLOW_URL } from "../signin/connections";
import { askSignIn, raiseIfSignIn } from "../signin/raise";

/** WanGP takes at most this many reference pictures. */
export const MAX_PC_REFS = 3;

/**
 * Where the gflow endpoint listens. Loopback by definition.
 *
 * The value itself lives in signin/connections.ts, which imports nothing, so
 * the sign-in client can reach gflow without importing this file and this file
 * can raise the sign-in popup without importing that client.
 */
export const GFLOW = GFLOW_URL;

export type Engine = "gflow" | "flux";

export const ENGINE_LABEL: Record<Engine, string> = {
  gflow: "Nano Banana · gflow",
  flux: "Flux 2 Klein",
};

const ENGINE_KEY = "image-engine:v1";
const FLUX_CAPTION = "Flux 2 Klein on your PC";

/** Which engine the owner wants first. gflow until they say otherwise. */
export function preferredEngine(): Engine {
  try {
    return typeof localStorage !== "undefined" && localStorage.getItem(ENGINE_KEY) === "flux" ? "flux" : "gflow";
  } catch {
    return "gflow";
  }
}

export function setPreferredEngine(engine: Engine): void {
  try {
    localStorage.setItem(ENGINE_KEY, engine);
    window.dispatchEvent(new CustomEvent("image-engine-change", { detail: engine }));
  } catch {
    /* private mode: the choice just doesn't stick */
  }
}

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

// ----- reshaping gflow's fixed 16:9 to the frame that was asked for ---------

/** The largest centred box of the wanted shape inside the picture drawn. */
export function cropBox(srcW: number, srcH: number, wantW: number, wantH: number): { x: number; y: number; w: number; h: number } {
  const want = wantW / wantH;
  if (!(want > 0) || !(srcW > 0) || !(srcH > 0)) return { x: 0, y: 0, w: srcW, h: srcH };
  const have = srcW / srcH;
  if (Math.abs(have - want) < 0.02) return { x: 0, y: 0, w: srcW, h: srcH };
  if (have > want) {
    const w = Math.round(srcH * want);
    return { x: Math.round((srcW - w) / 2), y: 0, w, h: srcH };
  }
  const h = Math.round(srcW / want);
  return { x: 0, y: Math.round((srcH - h) / 2), w: srcW, h };
}

/**
 * Words that steer the picture toward the frame it will be cropped to. Flow has
 * no aspect control, so a portrait request is composed for portrait up front
 * and the crop then only trims, rather than slicing a landscape scene in half.
 */
export function frameHint(wantW: number, wantH: number): string {
  const r = wantW / wantH;
  if (r >= 1.5) return "";
  if (r <= 0.85) return " Compose it for a tall vertical portrait frame, with the main subject centred and fully in frame.";
  if (r < 1.2) return " Compose it for a square frame, with the main subject centred and fully in frame.";
  return " Compose it for a 4:3 frame, with the main subject centred.";
}

/** Crop a data URL to a shape, in the browser. A picture already that shape is returned as is. */
async function fitToFrame(dataUrl: string, wantW: number, wantH: number): Promise<string> {
  if (typeof document === "undefined") return dataUrl;
  const img = new Image();
  img.src = dataUrl;
  await img.decode();
  const box = cropBox(img.naturalWidth, img.naturalHeight, wantW, wantH);
  if (box.w === img.naturalWidth && box.h === img.naturalHeight) return dataUrl;
  const canvas = document.createElement("canvas");
  canvas.width = box.w;
  canvas.height = box.h;
  canvas.getContext("2d")?.drawImage(img, box.x, box.y, box.w, box.h, 0, 0, box.w, box.h);
  return canvas.toDataURL("image/jpeg", 0.94);
}

// ----- the gflow endpoint -----------------------------------------------------

/** A Flow render is ~1 minute warm; the first one also opens Chrome. */
const GFLOW_MS = 12 * 60 * 1000;
const PROBE_MS = 3500;
const TTL_MS = 10_000;
let gflowCache: { at: number; state: GflowState } | null = null;

/** What gflow can do right now. `uploads` is whether it may carry a photo. */
export interface GflowState {
  up: boolean;
  uploads: boolean;
  /** Google has signed the Flow profile out: gflow is up, but only its Flux lane can draw. */
  signedOut?: boolean;
}

export async function probeGflowState(force = false): Promise<GflowState> {
  if (typeof window === "undefined") return { up: false, uploads: false };
  const now = Date.now();
  if (!force && gflowCache && now - gflowCache.at < TTL_MS) return gflowCache.state;
  let state: GflowState = { up: false, uploads: false };
  try {
    const res = await fetch(`${GFLOW}/health`, { signal: AbortSignal.timeout(PROBE_MS), cache: "no-store" });
    const body = (await res.json()) as { ok?: boolean; uploads?: boolean; session?: { needsSignin?: boolean } };
    // An older gflow has no `uploads` key. Reading that as "yes" would send it
    // a photo it cannot use, so a missing key means no.
    if (res.ok && body?.ok) state = { up: true, uploads: body.uploads === true, signedOut: body.session?.needsSignin === true };
  } catch {
    state = { up: false, uploads: false };
  }
  gflowCache = { at: now, state };
  return state;
}

export async function probeGflow(force = false): Promise<boolean> {
  return (await probeGflowState(force)).up;
}

interface GflowImage {
  image: string;
  lane?: string;
  label?: string;
}

/** What one /draw call gives back: the pictures, and WHY they are what they are. */
interface GflowAnswer {
  images: GflowImage[];
  notes: string[];
}

/**
 * gflow has a ladder of its own -- Nano Banana 3, then 2.1, then Flux on the
 * owner's card -- and it explains every step down in `notes`. Those notes used
 * to be dropped here, so a picture that quietly came out of Flux was captioned
 * "Flux 2 Klein on your PC" and nothing said why. The owner reported exactly
 * that as "the image it generated was terrible... it looks nothing like me":
 * the engine had changed under them with no trace. A failure owes a reason, so
 * the reason is carried through to the thread. (2026-12-25)
 */
export function stepDownNote(notes: string[] = []): string {
  const said = notes.map((n) => String(n).trim()).filter(Boolean);
  return said.length
    ? `${said.join(" ")} Flux 2 Klein on your PC drew it instead.`
    : "gflow handed this one to Flux 2 Klein on your PC, so it will not hold a likeness as closely.";
}

/**
 * The same thing for a FAILED call. "gflow didn't return a picture." on its own
 * tells the owner nothing they can act on, and gflow nearly always said why in
 * `notes` -- it was signed out, the set collided with another job, the pool was
 * spent. Keep its words; fall back to ours only when it gave none.
 */
export function gflowFailure(data: { error?: string; notes?: string[] }, fallback: string): string {
  const said = (data.notes ?? []).map((n) => String(n).trim()).filter(Boolean);
  const first = String(data.error ?? "").trim() || fallback;
  return said.length ? `${first} ${said.join(" ")}` : first;
}

/**
 * Flow's prompt box is typed into by a script, and a line break in the text is
 * an Enter keypress -- it submits the prompt half-written. Image Studio builds
 * prompts with blank lines in them ("...\n\nAspect ratio 3:4. Generate one
 * image."), and every one of those came back "Nothing was drawn" while the same
 * words on one line drew fine. So gflow only ever gets one line.
 */
export function oneLine(prompt: string): string {
  return prompt.replace(/\s*[\r\n]+\s*/g, " ").replace(/\s{2,}/g, " ").trim();
}

async function gflowDraw(prompt: string, refs: string[] = []): Promise<GflowAnswer> {
  const res = await fetch(`${GFLOW}/draw`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ prompt: oneLine(prompt), count: 1, ...(refs.length ? { refs } : {}) }),
    signal: AbortSignal.timeout(GFLOW_MS),
    // Not swallowed: the `if (!res)` right below turns this null into a thrown
    // error with plain words, which the caller shows the person (check:errors).
  }).catch(() => null);
  if (!res) {
    gflowCache = null;
    throw new Error("gflow stopped answering part-way through the picture.");
  }
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    error?: string;
    images?: GflowImage[];
    signinWanted?: boolean;
    notes?: string[];
  };
  if (res.status === 429) throw new Error("gflow is already drawing a picture.");
  // The set finished -- on the local card, because Google signed the Flow
  // profile out. The picture is here either way, so this is not an error; it is
  // a popup with Google's own login screen in it, raised beside the result.
  // Before this, the same situation ended the draw and handed the page
  // "Run `node flow.mjs signin` first", which is the error the owner was
  // getting in his workflows.
  if (data.signinWanted) {
    askSignIn("gflow", "A picture was just drawn on your own card because Nano Banana is signed out.");
  }
  const first = data.images?.[0];
  if (!res.ok || !data.ok || !first?.image) {
    // Both halves matter: gflowFailure() turns gflow's own notes into the
    // reason, and raiseIfSignIn() still raises the Google popup when that
    // reason is a signed-out profile.
    const why = gflowFailure(data, "gflow didn't return a picture.");
    raiseIfSignIn(why);
    throw new Error(why);
  }
  return { images: [first], notes: data.notes ?? [] };
}

/**
 * A whole set in ONE request to gflow, which is the only way the set holds
 * together: the engine draws the lead, then attaches it as a reference to
 * every picture after it. Asking for N pictures with N separate calls gives N
 * unrelated pictures -- and, since 2026-12-24, only the first of the day could
 * lead on Nano Banana 3 anyway.
 */
async function gflowDrawSet(prompt: string, count: number, refs: string[] = []): Promise<GflowAnswer> {
  const res = await fetch(`${GFLOW}/draw`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ prompt: oneLine(prompt), count, ...(refs.length ? { refs } : {}) }),
    signal: AbortSignal.timeout(setTimeoutMs(count)),
    // Not swallowed: the `if (!res)` right below turns this null into a thrown
    // error with plain words, which the caller shows the person (check:errors).
  }).catch(() => null);
  if (!res) {
    gflowCache = null;
    throw new Error("gflow stopped answering part-way through the set.");
  }
  const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string; images?: GflowImage[]; notes?: string[] };
  if (res.status === 429) throw new Error("gflow is already drawing a picture.");
  const images = (data.images ?? []).filter((i) => i?.image);
  if (!res.ok || !data.ok || !images.length) throw new Error(gflowFailure(data, "gflow didn't return any pictures."));
  return { images, notes: data.notes ?? [] };
}

/** The most pictures one request may ask for. */
export const MAX_SET = 4;

/**
 * How long to wait for a set. One Flow render is about a minute and the 6 GB
 * card is slower, so the ceiling scales with the count -- a four-picture set
 * timing out at the one-picture limit would throw away work already done.
 */
export function setTimeoutMs(count: number): number {
  return Math.min(GFLOW_MS * Math.max(1, count), 30 * 60 * 1000);
}

// ----- drawing --------------------------------------------------------------

export interface PcDrawInput {
  prompt: string;
  width: number;
  height: number;
  seed?: number;
  negative?: string;
  /** Data URLs of the pictures the person attached. Extras beyond three are ignored. */
  refs?: string[];
  /**
   * "flux" skips gflow for this one picture. For a caller that needs the exact
   * size it asked for: gflow's own Flux lane draws 1280x720 and the frame is
   * then cropped out of it, while Flux asked directly draws the real shape.
   */
  engine?: "flux";
}

export interface PcDrawOutput {
  /** A data URL. */
  image: string;
  model: string;
  /** How many references actually reached the drawer. */
  refsUsed: number;
  /** Which engine drew it. */
  engine: Engine;
  /** What to caption it with -- always the engine that really drew it. */
  label: string;
  /** Said when something stepped in for what was asked (a photo, a failed draw). */
  note?: string;
}

/**
 * Draw on the PC, or return null when it cannot be reached.
 *
 * A render that STARTS and then fails throws a sentence a person can act on --
 * that is not the same as "no drawer", and falling through to a paid model
 * after a failed free render is exactly the spend the owner forbade. (A failed
 * gflow draw steps down to Flux, which is also free.)
 */
export function drawOnMyPc(input: PcDrawInput): Promise<PcDrawOutput | null> {
  // Both engines draw ONE picture at a time and answer 429 to the second.
  // Screens ask for several at once ("Generate 2 images" fires both together),
  // so the draws wait their turn here instead of every screen reinventing a
  // queue. A failed draw must not jam the ones behind it.
  const run = queue.then(() => drawNow(input));
  queue = run.then(() => undefined, () => undefined);
  return run;
}

let queue: Promise<void> = Promise.resolve();

/**
 * Draw SEVERAL pictures as one matched set.
 *
 * Use this instead of calling `drawOnMyPc` in a loop whenever more than one
 * picture is wanted: a loop makes each picture its own set, so they match
 * nothing and look like they came from different cameras. `onImage` fires as
 * each one is ready, so a screen can show them arriving instead of waiting.
 *
 * Returns what it managed to draw -- some of a set is still a result.
 */
export function drawSetOnMyPc(
  input: PcDrawInput,
  count: number,
  onImage?: (image: PcDrawOutput, index: number) => void,
): Promise<PcDrawOutput[]> {
  const want = Math.max(1, Math.min(Math.trunc(count) || 1, MAX_SET));
  const run = queue.then(() => drawSetNow(input, want, onImage));
  queue = run.then(() => undefined, () => undefined);
  return run;
}

async function drawSetNow(
  input: PcDrawInput,
  count: number,
  onImage?: (image: PcDrawOutput, index: number) => void,
): Promise<PcDrawOutput[]> {
  const done: PcDrawOutput[] = [];
  const keep = (one: PcDrawOutput) => {
    done.push(one);
    onImage?.(one, done.length - 1);
  };

  // One picture is not a set: drawNow already owns the engine choice, the
  // step down to Flux and the honest note.
  if (count === 1) {
    const one = await drawNow(input);
    if (one) keep(one);
    return done;
  }

  const refs = (input.refs ?? []).filter((r) => /^data:image\//i.test(r)).slice(0, MAX_PC_REFS);
  const wantGflow = preferredEngine() === "gflow";
  const gflow = wantGflow ? await probeGflowState(true) : { up: false, uploads: false };
  const gflowTakesRefs = !refs.length || gflow.uploads;
  let note: string | undefined;

  if (wantGflow && gflow.up && gflowTakesRefs) {
    try {
      const got = await gflowDrawSet(input.prompt + frameHint(input.width, input.height), count, refs);
      // Said once for the set, on the first picture gflow handed to Flux --
      // not once per picture, which would repeat the same line four times.
      let toldWhy = false;
      for (const g of got.images) {
        const real = g.lane === "flow";
        const sayWhy = !real && !toldWhy;
        if (sayWhy) toldWhy = true;
        keep({
          image: await fitToFrame(g.image, input.width, input.height),
          model: real ? "gflow/nano-banana" : "wangp/flux2_klein_4b",
          refsUsed: refs.length,
          engine: real ? "gflow" : "flux",
          label: real ? `${g.label || "Nano Banana"} via gflow` : FLUX_CAPTION,
          ...(sayWhy ? { note: stepDownNote(got.notes) } : {}),
        });
      }
      return done;
    } catch (err) {
      const why = err instanceof Error ? err.message : "gflow couldn't draw this set.";
      // Never swallow it: the owner would not know their main engine had stopped.
      reportCaught(err, "image-studio/gflow-set");
      console.warn("[pcDraw] gflow set failed, stepping down to Flux:", err);
      note = `${why} Flux 2 Klein drew ${count === 1 ? "it" : "them"} instead.`;
    }
  } else if (wantGflow && refs.length && gflow.up && !gflow.uploads) {
    note =
      "Your photo went to Flux 2 Klein: gflow can carry one, but Flow hasn't been " +
      "given permission to accept uploads yet. Run `node tools/jarvis-flow/flow.mjs allow-uploads` once.";
  }

  // Flux, directly -- never back round to Flow after a failed set. Flow may
  // already have charged for part of it, and re-asking would spend the daily
  // pool twice for one request.
  const state = await probeLocalDrawer(true);
  if (!state.up) {
    if (note && !done.length) throw new Error(`${note} But WanGP isn't running either — start it in Pinokio.`);
    return done;
  }
  for (let i = done.length; i < count; i += 1) {
    const out = await drawLocally({
      prompt: input.prompt,
      negative: input.negative,
      width: input.width,
      height: input.height,
      seed: input.seed,
      refs,
    });
    keep({
      image: out.image,
      model: out.model,
      refsUsed: refs.length,
      engine: "flux",
      label: FLUX_CAPTION,
      ...(note ? { note } : {}),
    });
  }
  return done;
}

async function drawNow(input: PcDrawInput): Promise<PcDrawOutput | null> {
  const refs = (input.refs ?? []).filter((r) => /^data:image\//i.test(r)).slice(0, MAX_PC_REFS);
  const wantGflow = preferredEngine() === "gflow" && input.engine !== "flux";
  let note: string | undefined;
  let gflowError = "";

  const gflow = wantGflow ? await probeGflowState(true) : { up: false, uploads: false };
  // A photo may only go to gflow once Flow's upload agreement has been given;
  // otherwise the Flow lane would draw without it and nobody would be told.
  const gflowTakesRefs = !refs.length || gflow.uploads;

  if (wantGflow && refs.length && gflow.up && !gflow.uploads) {
    note =
      "Your photo went to Flux 2 Klein: gflow can carry one, but Flow hasn't been " +
      "given permission to accept uploads yet. Run `node tools/jarvis-flow/flow.mjs allow-uploads` once.";
  } else if (wantGflow && gflow.up && gflowTakesRefs) {
    try {
      const got = await gflowDraw(input.prompt + frameHint(input.width, input.height), refs);
      const first = got.images[0];
      const real = first.lane === "flow";
      return {
        image: await fitToFrame(first.image, input.width, input.height),
        model: real ? "gflow/nano-banana" : "wangp/flux2_klein_4b",
        refsUsed: refs.length,
        engine: real ? "gflow" : "flux",
        label: real ? `${first.label || "Nano Banana"} via gflow` : FLUX_CAPTION,
        ...(real ? {} : { note: stepDownNote(got.notes) }),
      };
    } catch (err) {
      gflowError = err instanceof Error ? err.message : "gflow couldn't draw this.";
      // Never swallow it: a failure here silently becomes a Flux picture, and
      // the owner would not know their main engine had stopped working.
      reportCaught(err, "image-studio/gflow");
      console.warn("[pcDraw] gflow failed, stepping down to Flux:", err);
      note = `${gflowError} Flux 2 Klein drew it instead.`;
    }
  }

  const state = await probeLocalDrawer(true);
  if (!state.up) {
    // gflow was up and failed, and the card is not there to catch it: say so.
    if (gflowError) throw new Error(`${gflowError} And WanGP isn't running to take over — start it in Pinokio.`);
    return null;
  }
  const out = await drawLocally({
    prompt: input.prompt,
    negative: input.negative,
    width: input.width,
    height: input.height,
    seed: input.seed,
    refs,
  });
  return { image: out.image, model: out.model, refsUsed: refs.length, engine: "flux", label: FLUX_CAPTION, ...(note ? { note } : {}) };
}

/**
 * Can this tab draw ANYTHING right now? Same shape as `probeLocalDrawer`, so a
 * screen can swap one for the other. Counts gflow when it is the engine the
 * owner wants first; Flux alone otherwise.
 */
export async function probeAnyDrawer(force = false): Promise<DrawerState & { engine: Engine | null; uploads: boolean }> {
  const flux = await probeLocalDrawer(force);
  const gflow = preferredEngine() === "gflow" ? await probeGflowState(force) : { up: false, uploads: false };
  if (gflow.up) return { up: true, busy: flux.busy, model: "gflow", why: "", engine: "gflow", uploads: gflow.uploads };
  // Flux takes a photo directly, so for the banner "uploads" is true whenever Flux is the one drawing.
  if (flux.up) return { ...flux, engine: "flux", uploads: true };
  return {
    ...flux,
    engine: null,
    uploads: false,
    why: preferredEngine() === "gflow"
      ? "Nothing on your PC is answering. Start gflow (node tools/jarvis-flow/flow-serve.mjs) or WanGP in Pinokio, then press Generate again."
      : flux.why,
  };
}
