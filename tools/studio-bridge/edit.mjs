// ---------------------------------------------------------------------------
// The edit renderer — an EDL (src/lib/seedance/direction/edl.ts) turned into a
// finished film with ffmpeg.
//
// Generation makes coverage; this makes the CUT. Every post-realised technique
// in src/lib/seedance/fx/catalog.ts is implemented here for real, and
// edit.test.mjs fails if one is listed there and missing here — a technique the
// board offers and the render quietly skips is exactly the kind of promise the
// catalog exists to stop.
//
// Three passes, on purpose. One giant filter graph would be one encode cheaper,
// and when it breaks ffmpeg says "Invalid argument" about a graph three hundred
// statements long. Split, every pass leaves a file you can open:
//
//   1. events   each EDL event rendered on its own into a normalised clip:
//               24 fps, the film's size, yuv420p, no audio. Speed, reverse,
//               stutter, freeze, layers, per-event effects and the two sides of
//               any transition all happen here. Each clip runs `durSec` PLUS the
//               next event's transition length — the handle xfade needs to have
//               something to fade out of.
//   2. join     hard cuts by concat, transitions by xfade. Each xfade's offset is
//               the incoming event's start on the song, so every cut lands on
//               the frame the EDL put it on, however many transitions came first.
//   3. finish   grades, overlays and type on the song clock, and the song laid
//               underneath as the master track.
//
// Everything that turns an EDL into a filter graph is a pure function with no
// I/O, so the arithmetic can be unit-tested without ffmpeg. Only renderEdit()
// touches disk. Graphs go to files (`-/filter_complex file`) and ffmpeg runs
// inside the job directory, so nothing in a graph is ever a Windows path — a
// drive letter's colon is a filter-option separator, and escaping it through a
// shell and a template literal is how an afternoon disappears.
// ---------------------------------------------------------------------------

import { spawn } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { cpus } from "node:os";
import { join, resolve } from "node:path";
import { compositeEvents, vfxReady, wantsVfx } from "./vfx.mjs";

const FFMPEG = process.env.FFMPEG_PATH || "ffmpeg";
const FFPROBE = process.env.FFPROBE_PATH || "ffprobe";

/** The edit's frame rate. Matches EDL_FPS and the bridge's H3 clips. */
export const FPS = 24;

/** Same sizes the bridge renders clips at, so real footage is never rescaled for no reason. */
export const SIZES = { "16:9": [832, 480], "9:16": [480, 832], "1:1": [640, 640] };

/** The user's own footage is usually sharper than a generated clip: cut it at 720p. */
export const HD_SIZES = { "16:9": [1280, 720], "9:16": [720, 1280], "1:1": [960, 960] };

/** Photosensitive ceiling: flashes in any one-second window (MAX_FLASHES_PER_SEC in edl.ts). */
export const MAX_FLASHES_PER_SEC = 3;

/**
 * Flashes per use, copied from the catalog's `flash` numbers. Duplicated rather
 * than imported because this file runs under plain Node, which cannot load the
 * catalog's TypeScript; edit.test.mjs checks the two agree.
 *
 * Strobe is the exception at render time: it is counted by the pulses it
 * actually makes (see strobePulses), never fewer than this.
 */
export const FLASH = {
  "flash-white": 1,
  "film-burn": 1,
  strobe: 2,
  "flash-frame": 1,
  "invert-flash": 1,
  "light-burst": 1,
};

/** Strobe can never pulse faster than this, whatever intensity asks for. */
export const STROBE_MAX_HZ = 3;

// ----- small helpers ---------------------------------------------------------

/** A number for a filter graph: fixed precision, never exponent notation. */
export const num = (x) => {
  const v = Number(x);
  if (!Number.isFinite(v)) return "0";
  const s = v.toFixed(4).replace(/\.?0+$/, "");
  return s === "-0" ? "0" : s;
};
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const clamp01 = (x) => clamp(Number.isFinite(Number(x)) ? Number(x) : 0.5, 0, 1);
const even = (x) => Math.max(2, 2 * Math.round(x / 2));
/** An option value with commas in it (an expression) must be quoted inside a graph. */
const q = (s) => `'${s}'`;
const between = (a, b) => `between(t,${num(a)},${num(b)})`;
const enableT = (a, b) => `enable=${q(between(a, b))}`;

/**
 * A filter graph being built. Each technique takes a label in and hands a label
 * out, so techniques compose in any order without knowing about each other.
 */
class Graph {
  constructor(prefix) {
    this.prefix = prefix;
    this.n = 0;
    this.lines = [];
  }
  label() {
    return `${this.prefix}${this.n++}`;
  }
  /** `[in]f1,f2,...[out]` — returns the out label. */
  chain(inL, filters) {
    const fs = filters.filter(Boolean);
    if (!fs.length) return inL;
    const out = this.label();
    this.lines.push(`[${inL}]${fs.join(",")}[${out}]`);
    return out;
  }
  /** Split a stream into `n` copies. */
  split(inL, n = 2) {
    const outs = Array.from({ length: n }, () => this.label());
    this.lines.push(`[${inL}]split=${n}${outs.map((o) => `[${o}]`).join("")}`);
    return outs;
  }
  raw(line) {
    this.lines.push(line);
  }
  toString() {
    return this.lines.join(";\n");
  }
}

/**
 * Run `build` on a copy of the stream and mix the result back over the
 * original, only inside [a, b]. This is how techniques with no timeline
 * support of their own (fps tricks, mirrors, anything stacked) still respect an
 * effect window — `blend` has timeline support even when the filter inside does
 * not. `opacity` 1 is a straight replacement.
 *
 * Measured, because the docs do not say: in `normal` mode all_opacity is the
 * weight of the FIRST (top) input — 50 over 255 at 0.25 gives 204, not 101 —
 * while every other mode mixes from the top toward the blended result. The
 * original stays on top regardless, because a disabled blend passes the top
 * input through, so the effect's weight is written as 1 − opacity.
 */
function windowed(g, inL, a, b, opacity, build) {
  const [base, fx] = g.split(inL, 2);
  const done = build(fx);
  const out = g.label();
  g.raw(`[${base}][${done}]blend=all_mode=normal:all_opacity=${num(1 - clamp(opacity, 0, 1))}:${enableT(a, b)}[${out}]`);
  return out;
}

/**
 * Zoom (z ≥ 1) and offset the picture, sub-pixel, per frame. perspective with
 * `sense=source` names the four source points that become the corners, so a
 * zoom is just four points pulled toward the centre. It is used instead of
 * zoompan (which rounds to whole pixels and visibly judders on a slow push) and
 * instead of scale+crop (crop cannot change its window size per frame).
 * Expressions see `in` (frames into the event); they are given `tt`, replaced
 * here by seconds.
 */
function perspectiveZoom(z, dx = "0", dy = "0", extra = "") {
  const T = (s) => String(s).replaceAll("tt", "(in/24)");
  const Z = `(${T(z)})`;
  const DX = `(${T(dx)})`;
  const DY = `(${T(dy)})`;
  const l = `W/2-W/(2*${Z})+${DX}`;
  const r = `W/2+W/(2*${Z})+${DX}`;
  const t = `H/2-H/(2*${Z})+${DY}`;
  const b = `H/2+H/(2*${Z})+${DY}`;
  return `perspective=x0=${q(l)}:y0=${q(t)}:x1=${q(r)}:y1=${q(t)}:x2=${q(l)}:y2=${q(b)}:x3=${q(r)}:y3=${q(b)}:eval=frame:interpolation=linear${extra}`;
}

/** Curves control points pulled toward the identity by intensity. */
function curvePts(points, I) {
  return points.map(([x, y]) => `${num(x)}/${num(clamp(x + (y - x) * I, 0, 1))}`).join(" ");
}

/** Frames for the 2-frame pulses of a strobe across [a, b), never faster than 3 Hz. */
export function strobePulses(a, b, intensity) {
  const hz = Math.min(STROBE_MAX_HZ, 1.5 + 1.5 * clamp01(intensity));
  const period = Math.ceil(FPS / hz); // whole frames, so 3 Hz is exactly every 8
  const out = [];
  const first = Math.round(a * FPS);
  const last = Math.round(b * FPS);
  for (let f = first; f < last; f += period) out.push(f);
  // A strobe is at least a pair. If the window is too short for two at the safe
  // rate, it stays one pulse — never squeezes the second one in faster.
  return out.length ? out : [first];
}

/** The window of a light burst: it swells and falls over at most 0.8 s. */
export function lightBurstSpan(a, b) {
  const len = clamp(b - a, 0.2, 0.8);
  return { a, b: a + len, peak: a + 0.4 * len };
}

// ----- techniques ------------------------------------------------------------
//
// Every post technique, by id. `kind` says where it may appear:
//
//   structural  realised by the EDL's own shape (a jump cut IS two slices of one
//               take with a hard cut between them). Nothing to draw; the
//               renderer supports it by rendering the events it is made of.
//   transition  only as an event's transitionIn (see TRANSITIONS below).
//   motion      the event's own timing fields (speed / reverse / stutter /
//               freezeSec). Listed in `fx` they fill in a missing field.
//   layer       an event's `layer` (another slot inside the frame).
//   text        a TextLayer style.
//   fx/grade/overlay  a filter on the picture over a window [a, b] of the
//               stream it sits on: event-local seconds inside an event, song
//               seconds in the finishing pass. Same code either way.
//
// `apply(g, inL, I, a, b, ctx)` returns the out label. I is intensity 0–1.

const TECH = {};
const def = (kind, ids, apply) => {
  for (const id of [].concat(ids)) TECH[id] = { kind, apply };
};

def("structural", ["hard-cut", "jump-cut", "hold", "cross-cut", "flash-cut", "rapid-montage", "rhythmic-montage"]);
def("motion", ["speed-ramp", "slow-motion", "fast-motion", "freeze-frame", "reverse", "stutter", "optical-flow-slowmo"]);
def("layer", ["double-exposure", "split-screen", "triptych"]);
def("text", ["lyric-line", "word-pop", "title-card", "kinetic-slide"]);

// ----- camera & lens -----

// A sudden digital push. Held for the window, so it reads as a punch on the
// accent rather than a zoom.
def("fx", "punch-in", (g, inL, I, a, b) =>
  g.chain(inL, [perspectiveZoom(num(1.12 + 0.25 * I), "0", "0", `:${enableT(a, b)}`)]));

// A creep in across the window, linear, from nothing to 6–20 %.
def("fx", "slow-push", (g, inL, I, a, b) => {
  const p = `clip((tt-${num(a)})/${num(Math.max(0.04, b - a))},0,1)`;
  return g.chain(inL, [perspectiveZoom(`1+${num(0.06 + 0.14 * I)}*${p}`, "0", "0", `:${enableT(a, b)}`)]);
});

// An impact: big at the start of the window, decaying to nothing. Two
// incommensurate sines per axis so it never looks like a loop. The zoom is
// exactly enough to keep the frame edges out of shot at full swing.
def("fx", "camera-shake", (g, inL, I, a, b) => {
  const A = 0.01 + 0.025 * I;
  const env = `exp(-3.5*(tt-${num(a)})/${num(Math.max(0.1, b - a))})`;
  const dx = `W*${num(A)}*${env}*(0.6*sin(tt*41)+0.4*sin(tt*67+1.3))`;
  const dy = `H*${num(A)}*${env}*(0.6*sin(tt*53+0.7)+0.4*sin(tt*29+2.1))`;
  return g.chain(inL, [perspectiveZoom(num(1 + 2.2 * A), dx, dy, `:${enableT(a, b)}`)]);
});

// The breathing float of a handheld operator: slow, low, never still.
def("fx", "handheld-drift", (g, inL, I, a, b) => {
  const A = 0.005 + 0.012 * I;
  const dx = `W*${num(A)}*(0.6*sin(tt*0.9)+0.4*sin(tt*1.7+1.1))`;
  const dy = `H*${num(A)}*(0.6*sin(tt*1.3+0.4)+0.4*sin(tt*0.7+2.3))`;
  return g.chain(inL, [perspectiveZoom(num(1 + 2.2 * A), dx, dy, `:${enableT(a, b)}`)]);
});

/** How far to push in AFTER a barrel bend so its black rim is off the frame: the crop whose corner still lands on the picture. */
export function barrelZoom(k1, k2 = 0) {
  let lo = 0.4, hi = 1;
  for (let n = 0; n < 40; n++) {
    const s = (lo + hi) / 2;
    if (s * (1 + k1 * s * s + k2 * s ** 4) <= 1) lo = s; else hi = s;
  }
  return 1.004 / lo;
}

// Barrel distortion. lenscorrection samples from further out at the edges, which
// leaves a black rim. Pushing in first cannot help (what is outside the frame is
// already gone), so the bend comes first and the push-in crops its rim away.
def("fx", "fisheye", (g, inL, I, a, b) => {
  const k1 = 0.22 + 0.3 * I;
  const k2 = 0.04 + 0.08 * I;
  return g.chain(inL, [
    `lenscorrection=k1=${num(k1)}:k2=${num(k2)}:i=bilinear:${enableT(a, b)}`,
    perspectiveZoom(num(barrelZoom(k1, k2)), "0", "0", `:${enableT(a, b)}`),
  ]);
});

// Barrel ↔ pincushion breathing. lenscorrection's k1 cannot be an expression,
// but it accepts runtime commands, so a sendcmd file steps it every two frames
// along a 2-second sine. Pushed in afterwards by the barrel end's reach so no black shows.
def("fx", "lens-distortion", (g, inL, I, a, b, ctx) => {
  const amp = 0.04 + 0.1 * I;
  const name = `ld${ctx.uid}${g.n}`;
  const file = `${ctx.uid}-${name}.cmd`;
  const lines = [];
  for (let f = Math.round(a * FPS); f <= Math.round(b * FPS); f += 2) {
    const t = f / FPS;
    lines.push(`${num(t)} lenscorrection@${name} k1 ${num(amp * Math.sin((2 * Math.PI * (t - a)) / 2))};`);
  }
  ctx.files[file] = lines.join("\n") + "\n";
  return g.chain(inL, [
    `sendcmd=f=${file}`,
    `lenscorrection@${name}=k1=0:i=bilinear:${enableT(a, b)}`,
    perspectiveZoom(num(barrelZoom(amp)), "0", "0", `:${enableT(a, b)}`),
  ]);
});

// A rolled horizon. Zoomed by exactly what keeps a rotated rectangle covering
// the frame, so no corner ever shows background.
def("fx", "dutch-tilt", (g, inL, I, a, b, ctx) => {
  const th = 0.06 + 0.12 * I;
  const ratio = Math.max(ctx.W / ctx.H, ctx.H / ctx.W);
  const z = Math.cos(th) + ratio * Math.sin(th);
  return g.chain(inL, [
    perspectiveZoom(num(z), "0", "0", `:${enableT(a, b)}`),
    `rotate=a=${num(th)}:fillcolor=black:${enableT(a, b)}`,
  ]);
});

// ----- motion & time (the ones that are filters, not timing) -----

// Staccato: hold every k-th frame for k frames. fps down then back up keeps
// the timeline identical, so it can be mixed back in by window.
def("fx", "frame-skip", (g, inL, I, a, b) => {
  const k = 2 + Math.round(3 * I);
  return windowed(g, inL, a, b, 1, (s) => g.chain(s, [`fps=${num(FPS / k)}`, `fps=${FPS}`]));
});

// Bright moving things leave fading ghosts. lagfun keeps the max of the decayed
// past and the present; in RGB so the ghosts keep their colour.
def("fx", "motion-trail", (g, inL, I, a, b) =>
  g.chain(inL, ["format=gbrp", `lagfun=decay=${num(0.82 + 0.15 * I)}:${enableT(a, b)}`, "format=yuv420p"]));

// Average neighbouring frames: smeared, dreamy motion.
def("fx", "frame-blend", (g, inL, I, a, b) =>
  g.chain(inL, [`tmix=frames=${3 + Math.round(4 * I)}:${enableT(a, b)}`]));

// ----- VFX -----

def("fx", "rgb-split", (g, inL, I, a, b) => {
  const k = Math.round(2 + 10 * I);
  return g.chain(inL, ["format=gbrp", `rgbashift=rh=${-k}:bh=${k}:edge=smear:${enableT(a, b)}`, "format=yuv420p"]);
});

// A digital tear: channels yanked apart, noise, and blocks that come and go on
// alternate frames so it reads as a burst rather than a filter.
def("fx", "glitch", (g, inL, I, a, b) => {
  const k = Math.round(6 + 14 * I);
  const flick = (m, on) => `enable=${q(`${between(a, b)}*lt(mod(n,${m}),${on})`)}`;
  return g.chain(inL, [
    "format=gbrp",
    `rgbashift=rh=${k}:bh=${-k}:gv=${Math.round(k / 3)}:edge=wrap:${flick(4, 3)}`,
    "format=yuv420p",
    `noise=alls=${Math.round(20 + 30 * I)}:allf=t+u:${enableT(a, b)}`,
    `pixelize=w=${Math.round(12 + 20 * I)}:h=${Math.round(4 + 6 * I)}:${flick(5, 2)}`,
  ]);
});

// Catalog id "pixelate"; the ffmpeg filter that does it is called pixelize.
def("fx", "pixelate", (g, inL, I, a, b) => {
  const k = Math.round(4 + 28 * I);
  return g.chain(inL, [`pixelize=w=${k}:h=${k}:${enableT(a, b)}`]);
});

// Four-way mirror: the top-left quarter, flipped into the other three.
def("fx", "kaleidoscope", (g, inL, I, a, b, ctx) =>
  windowed(g, inL, a, b, 0.4 + 0.6 * I, (s) => {
    const qd = g.chain(s, [`crop=${ctx.W / 2}:${ctx.H / 2}:0:0`]);
    const [tl, tr, bl, br] = g.split(qd, 4);
    const top = g.label();
    const bot = g.label();
    const out = g.label();
    g.raw(`[${tr}]hflip[${tr}f];[${bl}]vflip[${bl}f];[${br}]hflip,vflip[${br}f]`);
    g.raw(`[${tl}][${tr}f]hstack[${top}];[${bl}f][${br}f]hstack[${bot}];[${top}][${bot}]vstack[${out}]`);
    return out;
  }));

// Left half reflected onto the right.
def("fx", "mirror", (g, inL, I, a, b, ctx) =>
  windowed(g, inL, a, b, 0.4 + 0.6 * I, (s) => {
    const half = g.chain(s, [`crop=${ctx.W / 2}:${ctx.H}:0:0`]);
    const [l, r] = g.split(half, 2);
    const out = g.label();
    g.raw(`[${r}]hflip[${r}f];[${l}][${r}f]hstack[${out}]`);
    return out;
  }));

// True video feedback needs each output frame fed back in, which a filter graph
// cannot do. What it LOOKS like can: two delayed copies, each pushed further in,
// lightened over the present, then lagfun's recursive decay for the tail.
def("fx", "feedback", (g, inL, I, a, b, ctx) =>
  windowed(g, inL, a, b, 0.5 + 0.5 * I, (s) => {
    const [e0, e1, e2] = g.split(s, 3);
    const d1 = g.chain(e1, [`tpad=start=3:start_mode=clone`, `trim=end_frame=${ctx.frames}`, perspectiveZoom("1.07")]);
    const d2 = g.chain(e2, [`tpad=start=6:start_mode=clone`, `trim=end_frame=${ctx.frames}`, perspectiveZoom("1.15")]);
    const m1 = g.label();
    const m2 = g.label();
    g.raw(`[${e0}][${d1}]blend=all_mode=lighten[${m1}];[${m1}][${d2}]blend=all_mode=lighten[${m2}]`);
    return g.chain(m2, ["format=gbrp", `lagfun=decay=${num(0.85 + 0.1 * I)}`, "format=yuv420p"]);
  }));

// Two-frame brightness pulses, at most 3 Hz (strobePulses). Counted pulse by
// pulse in the flash budget.
def("fx", "strobe", (g, inL, I, a, b) => {
  const pulses = strobePulses(a, b, I);
  const on = pulses.map((f) => `between(n,${f},${f + 1})`).join("+");
  return g.chain(inL, [`eq=brightness=${num(0.3 + 0.45 * I)}:contrast=${num(1 + 0.2 * I)}:enable=${q(on)}`]);
});

// One blown-out frame on the accent.
def("fx", "flash-frame", (g, inL, I, a) => {
  const f = Math.round(a * FPS);
  return g.chain(inL, [`eq=gamma=${num(1.4 + 0.5 * I)}:contrast=${num(1.3 + 0.3 * I)}:brightness=${num(0.1 + 0.1 * I)}:saturation=0.75:enable=${q(`eq(n,${f})`)}`]);
});

// Two inverted frames on a hit.
def("fx", "invert-flash", (g, inL, I, a) => {
  const f = Math.round(a * FPS);
  return g.chain(inL, [`negate=enable=${q(`between(n,${f},${f + 1})`)}`]);
});

// Light swelling out of the centre and falling away. The mask is a white field
// through a vignette, i.e. bright in the middle, fading out; it is screened over
// the picture with a strength that rises and falls across the burst.
def("fx", "light-burst", (g, inL, I, a, b, ctx) => {
  const span = lightBurstSpan(a, b);
  const len = span.b - span.a;
  const env = `${num(0.55 + 0.45 * I)}*sin(PI*clip((T-${num(span.a)})/${num(len)},0,1))`;
  const mask = g.label();
  g.raw(`color=c=white:s=${ctx.W}x${ctx.H}:r=${FPS}:d=${num(ctx.frames / FPS + 1)},format=gbrp,vignette=angle=${num(Math.PI / 3)}[${mask}]`);
  const pic = g.chain(inL, ["format=gbrp"]);
  const out = g.label();
  g.raw(`[${pic}][${mask}]blend=all_expr=${q(`A+(255-A)*B/255*${env}`)}:shortest=1:${enableT(span.a, span.b)},format=yuv420p[${out}]`);
  return out;
});

// ----- overlays -----

// Moving luma grain with a whisper of chroma, regenerated every frame.
def("overlay", "film-grain", (g, inL, I, a, b) =>
  g.chain(inL, [`noise=c0s=${Math.round(6 + 16 * I)}:c0f=t+u:c1s=${Math.round(2 + 3 * I)}:c1f=t+u:c2s=${Math.round(2 + 3 * I)}:c2f=t+u:${enableT(a, b)}`]));

// Warm blobs drifting across black, screened over the picture: black does
// nothing under screen, so only the warm patches show.
// Light getting in past the camera door: it spills from outside ONE edge and falls
// off to nothing. Colours alternating with black drew a bullseye over the picture.
def("overlay", "light-leak", (g, inL, I, a, b, ctx) => {
  const leak = g.label();
  const seed = Math.abs(ctx.seed | 0);
  const right = seed % 2 === 0;
  const y = ctx.H * (0.15 + 0.7 * ((seed * 37) % 100) / 100);
  const x = right ? ctx.W - 1 : 0; // a start point past the frame is ignored and lands anywhere
  g.raw(
    `gradients=s=${ctx.W}x${ctx.H}:r=${FPS}:d=${num(ctx.frames / FPS + 1)}:c0=0xffc070:c1=0xff6a1c:c2=0x8a1c04:c3=0x000000:nb_colors=4`
    + `:x0=${Math.round(x)}:y0=${Math.round(y)}:x1=${Math.round(right ? ctx.W * 0.5 : ctx.W * 0.54)}:y1=${Math.round(ctx.H * 0.5)}`
    + `:speed=${right ? 0.003 : 0.0035}:type=radial:seed=${seed},format=gbrp[${leak}]`,
  );
  const pic = g.chain(inL, ["format=gbrp"]);
  const out = g.label();
  g.raw(`[${pic}][${leak}]blend=all_mode=screen:all_opacity=${num(0.25 + 0.5 * I)}:shortest=1:${enableT(a, b)},format=yuv420p[${out}]`);
  return out;
});

// Interlace lines: a grid whose cells are as wide as the frame, so only the
// horizontal lines are drawn.
def("overlay", "scanlines", (g, inL, I, a, b) =>
  g.chain(inL, [`drawgrid=w=iw:h=${I > 0.6 ? 4 : 3}:t=1:c=black@${num(0.2 + 0.4 * I)}:${enableT(a, b)}`]));

def("overlay", "vignette", (g, inL, I, a, b) =>
  g.chain(inL, [`vignette=angle=${num(Math.PI / 12 + (I * Math.PI) / 6)}:${enableT(a, b)}`]));

// Cinema bars. Full intensity is a true 2.39:1 picture inside the frame.
def("overlay", "letterbox", (g, inL, I, a, b, ctx) => {
  const bar = Math.round((I * Math.max(0, ctx.H - ctx.W / 2.39)) / 2);
  if (bar < 1) return inL;
  return g.chain(inL, [
    `drawbox=x=0:y=0:w=iw:h=${bar}:color=black:t=fill:${enableT(a, b)}`,
    `drawbox=x=0:y=ih-${bar}:w=iw:h=${bar}:color=black:t=fill:${enableT(a, b)}`,
  ]);
});

// Fades from and to black over the window. ffmpeg's own fade works on the
// stream's timestamps, which are the song's in the finishing pass.
def("overlay", "fade-in", (g, inL, I, a, b) =>
  g.chain(inL, [`fade=t=in:st=${num(a)}:d=${num(Math.max(1 / FPS, b - a))}`]));
def("overlay", "fade-out", (g, inL, I, a, b) =>
  g.chain(inL, [`fade=t=out:st=${num(a)}:d=${num(Math.max(1 / FPS, b - a))}`]));

// ----- grades -----
//
// Each grade's parameters are scaled by intensity toward "no change", rather
// than mixing a graded copy back over the original: one pass, no split, and a
// half-strength grade is a genuinely gentler grade instead of a double exposure
// of two grades.

const eqG = (I, { c = 1, s = 1, b = 0, gm = 1 }) =>
  `eq=contrast=${num(1 + (c - 1) * I)}:saturation=${num(1 + (s - 1) * I)}:brightness=${num(b * I)}:gamma=${num(1 + (gm - 1) * I)}`;
const cbG = (I, v) =>
  `colorbalance=${Object.entries(v).map(([k, x]) => `${k}=${num(x * I)}`).join(":")}`;

def("grade", "cinematic-contrast", (g, inL, I, a, b) =>
  g.chain(inL, [`curves=all=${q(curvePts([[0, 0.05], [0.25, 0.2], [0.5, 0.5], [0.75, 0.8], [1, 0.95]], I))}:${enableT(a, b)}`]));

def("grade", "film-emulation", (g, inL, I, a, b) =>
  g.chain(inL, [
    `curves=r=${q(curvePts([[0, 0.03], [0.5, 0.54], [1, 0.97]], I))}:g=${q(curvePts([[0, 0.03], [0.5, 0.51], [1, 0.96]], I))}`
    + `:b=${q(curvePts([[0, 0.05], [0.5, 0.46], [1, 0.92]], I))}:${enableT(a, b)}`,
    `${eqG(I, { s: 0.92 })}:${enableT(a, b)}`,
  ]));

def("grade", "vintage", (g, inL, I, a, b) =>
  g.chain(inL, [
    `curves=r=${q(curvePts([[0, 0.1], [0.5, 0.56], [1, 0.94]], I))}:g=${q(curvePts([[0, 0.1], [0.5, 0.52], [1, 0.9]], I))}`
    + `:b=${q(curvePts([[0, 0.08], [0.5, 0.43], [1, 0.8]], I))}:${enableT(a, b)}`,
    `${cbG(I, { gs: 0.06, bs: -0.03 })}:${enableT(a, b)}`,
    `${eqG(I, { s: 0.75 })}:${enableT(a, b)}`,
  ]));

// VHS: chroma smeared sideways and offset from the luma, detail softened.
def("grade", "analog-video", (g, inL, I, a, b) =>
  g.chain(inL, [
    "format=yuv420p",
    `gblur=sigma=${num(0.5 + 0.8 * I)}:planes=1:${enableT(a, b)}`,
    `gblur=sigma=${num(1.5 + 4 * I)}:sigmaV=${num(0.3 + 0.4 * I)}:planes=6:${enableT(a, b)}`,
    `chromashift=cbh=${Math.round(2 + 3 * I)}:crh=${-Math.round(1 + 3 * I)}:edge=smear:${enableT(a, b)}`,
    `${eqG(I, { s: 1.2, c: 0.92, b: 0.02 })}:${enableT(a, b)}`,
  ]));

def("grade", "bleach-bypass", (g, inL, I, a, b) =>
  g.chain(inL, [
    `${eqG(I, { s: 0.45, c: 1.35 })}:${enableT(a, b)}`,
    `curves=all=${q(curvePts([[0, 0], [0.25, 0.18], [0.75, 0.85], [1, 1]], I))}:${enableT(a, b)}`,
  ]));

def("grade", "desaturated", (g, inL, I, a, b) => g.chain(inL, [`${eqG(I, { s: 0.5 })}:${enableT(a, b)}`]));

def("grade", "high-saturation", (g, inL, I, a, b) => g.chain(inL, [`${eqG(I, { s: 1.7, c: 1.05 })}:${enableT(a, b)}`]));

def("grade", "neon", (g, inL, I, a, b) =>
  g.chain(inL, [
    `${cbG(I, { rs: -0.15, bs: 0.18, rh: 0.15, gh: -0.12, bh: 0.12 })}:${enableT(a, b)}`,
    `${eqG(I, { s: 1.35, c: 1.08 })}:${enableT(a, b)}`,
  ]));

def("grade", "warm", (g, inL, I, a, b) => g.chain(inL, [`colortemperature=temperature=4200:mix=${num(I)}:${enableT(a, b)}`]));

def("grade", "cold", (g, inL, I, a, b) => g.chain(inL, [`colortemperature=temperature=9800:mix=${num(I)}:${enableT(a, b)}`]));

def("grade", "teal-orange", (g, inL, I, a, b) =>
  g.chain(inL, [
    `${cbG(I, { rs: -0.12, gs: 0.02, bs: 0.14, rh: 0.14, gh: 0.03, bh: -0.12 })}:${enableT(a, b)}`,
    `${eqG(I, { s: 1.12 })}:${enableT(a, b)}`,
  ]));

def("grade", "monochrome", (g, inL, I, a, b) => g.chain(inL, [`hue=s=${num(1 - I)}:${enableT(a, b)}`]));

def("grade", "bw-contrast", (g, inL, I, a, b) =>
  g.chain(inL, [
    `hue=s=${num(1 - I)}:${enableT(a, b)}`,
    `${eqG(I, { c: 1.5 })}:${enableT(a, b)}`,
    `curves=all=${q(curvePts([[0, 0], [0.3, 0.12], [0.7, 0.88], [1, 1]], I))}:${enableT(a, b)}`,
  ]));

/** Highlights only, blurred, screened back: the shared body of bloom and halation. */
function glow(g, inL, a, b, opacity, sigma, keepAbove, tint) {
  const [base, hi] = g.split(g.chain(inL, ["format=gbrp"]), 2);
  const halo = g.chain(hi, [
    `curves=all=${q(`0/0 ${num(keepAbove)}/0 1/1`)}`,
    tint,
    `gblur=sigma=${num(sigma)}`,
  ]);
  const out = g.label();
  g.raw(`[${base}][${halo}]blend=all_mode=screen:all_opacity=${num(opacity)}:${enableT(a, b)},format=yuv420p[${out}]`);
  return out;
}

def("grade", "bloom", (g, inL, I, a, b) => glow(g, inL, a, b, 0.35 + 0.45 * I, 8 + 10 * I, 0.6, null));

// Film's red halo: the same glow, but only the red-orange of it, and tighter.
def("grade", "halation", (g, inL, I, a, b) =>
  glow(g, inL, a, b, 0.4 + 0.5 * I, 3 + 5 * I, 0.65, "colorchannelmixer=rr=1:gg=0.35:bb=0.08:gr=0:br=0:rg=0:bg=0:rb=0:gb=0"));

/** Every post technique id this renderer makes; the transitions are added below, after their recipes. */
export const SUPPORTED = Object.keys(TECH);

// ----- transitions -----------------------------------------------------------
//
// A transition is an xfade between the outgoing event's handle and the
// incoming event's first frames, plus optionally something done to BOTH sides
// of the join in pass 1 (`edge`): the blur of a whip, the warm wash of a leak.
// The edge runs over the outgoing clip's handle and the incoming clip's head —
// the very frames xfade is mixing — so it is inside the transition, not around
// it.

/** Stepped levels across a window, rising (outgoing) or falling (incoming). */
function steps(a, b, levels, rising, make) {
  const n = levels.length;
  const w = (b - a) / n;
  return levels.map((_, i) => {
    const lv = levels[rising ? i : n - 1 - i];
    return make(lv, a + i * w, i === n - 1 ? b : a + (i + 1) * w);
  });
}

const sideBlur = (sizes) => (side, a, b) =>
  steps(a, b, sizes, side === "out", (s, x, y) => `avgblur=sizeX=${s}:sizeY=1:${enableT(x, y)}`);

// The envelope peaks at the join: rising across the outgoing handle, falling
// across the incoming head.
const envelope = (side, a, b) =>
  side === "out" ? `clip((t-${num(a)})/${num(b - a)},0,1)` : `clip(1-(t-${num(a)})/${num(b - a)},0,1)`;

/** A camera's own flash: the exposure opens up and closes again. Highlights go first, shadows stay down. */
const overexpose = (side, a, b) => {
  const e = envelope(side, a, b);
  return `eq=gamma=${q(`1+0.75*${e}`)}:contrast=${q(`1+0.55*${e}`)}:brightness=${q(`0.16*${e}`)}:saturation=${q(`1-0.35*${e}`)}:eval=frame:${enableT(a, b)}`;
};

export const TRANSITIONS = {
  dissolve: { xfade: "fade" },
  "dip-black": { xfade: "fadeblack" },
  // Overexposure, not a white card: the picture blows out and comes back, and can still be read at its brightest.
  "flash-white": { xfade: "fade", edge: (side, a, b) => [overexpose(side, a, b)] },
  "whip-pan": { xfade: "slideleft", edge: sideBlur([12, 28, 48]) },
  "swish-pan": { xfade: "coverleft", edge: sideBlur([24, 48, 72]) },
  // Not xfade's own "zoomin": that one zooms until the picture is a single flat colour, a blank frame in the middle of the cut.
  // The camera drives in and lands: the zoom only ever covers a real part of the picture, and the blur hides the change.
  "zoom-in": {
    xfade: "fade",
    edge: (side, a, b) => [
      perspectiveZoom(side === "out" ? `1+1.1*pow(${envelope(side, a, b).replaceAll("(t-", "(tt-")},2)` : `1+0.3*pow(${envelope(side, a, b).replaceAll("(t-", "(tt-")},2)`, "0", "0", `:${enableT(a, b)}`),
      ...steps(a, b, [1.5, 4, 8], side === "out", (s, x, y) => `gblur=sigma=${s}:${enableT(x, y)}`),
    ],
  },
  push: { xfade: "slideleft" },
  squeeze: { xfade: "squeezev" },
  "glitch-cut": {
    xfade: "pixelize",
    edge: (side, a, b) => [
      "format=gbrp",
      `rgbashift=rh=12:bh=-12:gv=4:edge=wrap:enable=${q(`${between(a, b)}*lt(mod(n,3),2)`)}`,
      "format=yuv420p",
      `noise=alls=40:allf=t+u:${enableT(a, b)}`,
    ],
  },
  iris: { xfade: "circleopen" },
  "radial-wipe": { xfade: "radial" },
  "split-reveal": { xfade: "vertopen" },
  // vdslice, not hrslice: the catalog says horizontal slats, and hr/hl slice draw vertical ones.
  slice: { xfade: "vdslice" },
  "morph-dissolve": { xfade: "distance" },
  "light-leak-in": {
    xfade: "fade",
    edge: (side, a, b) => [
      `colortemperature=temperature=3000:mix=0.8:${enableT(a, b)}`,
      `eq=brightness=${q(`0.22*${envelope(side, a, b)}`)}:saturation=1.15:eval=frame:${enableT(a, b)}`,
    ],
  },
  "film-burn": {
    xfade: "fade",
    edge: (side, a, b) => [
      `colortemperature=temperature=3000:mix=0.75:${enableT(a, b)}`,
      overexpose(side, a, b),
    ],
  },
  "blur-through": {
    xfade: "fade",
    edge: (side, a, b) => steps(a, b, [2, 6, 12, 20], side === "out", (s, x, y) => `gblur=sigma=${s}:${enableT(x, y)}`),
  },
};

/** The recipe for a transition id, or null for anything that is not one we make. */
export function transitionFor(id) {
  return TRANSITIONS[id] ?? null;
}

SUPPORTED.push(...Object.keys(TRANSITIONS));

// ----- the edit's timeline ---------------------------------------------------

/**
 * Where every event sits, in whole frames.
 *
 * Frames, not seconds, because the join is frame-based: an event's length is
 * the gap between its rounded start and the NEXT event's rounded start, so the
 * lengths always sum to the film and rounding can never accumulate into drift.
 * A transition's frames are clamped to the event it opens (it must finish before
 * the next cut) and become the previous event's handle.
 */
export function timeline(edl) {
  const events = edl.events ?? [];
  const warnings = [];
  const total = Math.max(1, Math.round((edl.durationSec ?? 0) * FPS)) || 1;
  const starts = events.map((e, i) => (i === 0 ? 0 : Math.round(e.atSec * FPS)));
  if (events.length && Math.abs(events[0].atSec) > 0.5 / FPS) {
    warnings.push(`The first event starts at ${events[0].atSec.toFixed(2)}s; the cut starts it at 0.`);
  }
  const lastEnd = events.length ? Math.round((events.at(-1).atSec + events.at(-1).durSec) * FPS) : total;
  if (Math.abs(lastEnd - total) > 1) {
    warnings.push(`The events end at ${(lastEnd / FPS).toFixed(2)}s against a ${(total / FPS).toFixed(2)}s song; the last event is stretched or cut to fit.`);
  }
  const out = events.map((e, i) => {
    const start = starts[i];
    const next = i + 1 < events.length ? starts[i + 1] : total;
    if (Math.abs(e.atSec * FPS - start) > 1 && i > 0) warnings.push(`Event ${e.id} does not start where the previous one ends.`);
    return { index: i, id: e.id, start, frames: Math.max(1, next - start), handle: 0, transIn: null };
  });
  out.forEach((ev, i) => {
    const t = events[i].transitionIn;
    if (!t || i === 0) return;
    const recipe = transitionFor(t.id);
    if (!recipe) {
      warnings.push(`Event ${ev.id}: "${t.id}" is not a transition the renderer makes — cut hard instead.`);
      return;
    }
    const frames = clamp(Math.round((t.durSec || 0) * FPS), 1, ev.frames);
    ev.transIn = { id: t.id, frames };
    out[i - 1].handle = frames;
  });
  return { fps: FPS, frames: total, events: out, warnings };
}

/**
 * How the clips join: runs of hard cuts concatenated, transitions between runs.
 * `offset` is the SONG time the incoming run starts at — the cut stays exactly
 * where the EDL put it; the transition happens across the frames after it.
 */
export function joinPlan(tl) {
  const groups = [];
  for (const ev of tl.events) {
    if (!groups.length || ev.transIn) groups.push({ events: [], transIn: ev.transIn, start: ev.start });
    groups.at(-1).events.push(ev.index);
  }
  return groups.map((g) => ({
    ...g,
    xfade: g.transIn
      ? { transition: transitionFor(g.transIn.id).xfade, offsetSec: g.start / FPS, durationSec: g.transIn.frames / FPS }
      : null,
  }));
}

/** The pass-2 graph: inputs 0..N-1 are the event clips, output [vout]. */
export function joinGraph(tl) {
  const g = new Graph("j");
  const plan = joinPlan(tl);
  // Each clip re-clocked to exact frame numbers at 1/24, so concat and xfade
  // see identical time bases and frame rates (xfade refuses anything else).
  const ins = tl.events.map((ev) => g.chain(`${ev.index}:v`, ["settb=1/24", "setpts=N", "format=yuv420p"]));
  let acc = null;
  for (const grp of plan) {
    let run = ins[grp.events[0]];
    if (grp.events.length > 1) {
      run = g.label();
      g.raw(`${grp.events.map((i) => `[${ins[i]}]`).join("")}concat=n=${grp.events.length}:v=1:a=0,settb=1/24,setpts=N[${run}]`);
    }
    if (acc === null) {
      acc = run;
      continue;
    }
    const out = g.label();
    if (grp.xfade) {
      g.raw(
        `[${acc}][${run}]xfade=transition=${grp.xfade.transition}:duration=${num(grp.xfade.durationSec)}:offset=${num(grp.xfade.offsetSec)}`
        + `,settb=1/24,setpts=N[${out}]`,
      );
    } else {
      g.raw(`[${acc}][${run}]concat=n=2:v=1:a=0,settb=1/24,setpts=N[${out}]`);
    }
    acc = out;
  }
  g.raw(`[${acc}]trim=end_frame=${tl.frames},settb=1/24,setpts=N,format=yuv420p[vout]`);
  return g.toString();
}

// ----- motion fields from fx ids ----------------------------------------------

/**
 * The EDL carries timing as fields (speed, reverse, stutter, freezeSec). If a
 * motion technique arrives as an fx id instead, it fills in the field it stands
 * for — never overriding one the director set explicitly. Returns a copy.
 */
export function motionFromFx(event) {
  const e = { ...event, fx: [] };
  let opticalFlow = false;
  for (const use of event.fx ?? []) {
    const I = clamp01(use.intensity);
    switch (use.id) {
      case "slow-motion":
        e.speed ??= { kind: "constant", rate: 0.5 - 0.25 * I };
        break;
      case "fast-motion":
        e.speed ??= { kind: "constant", rate: 1.5 + 1.5 * I };
        break;
      case "speed-ramp":
        e.speed ??= { kind: "ramp", from: 0.5 - 0.25 * I, to: 1.5 + I };
        break;
      case "optical-flow-slowmo":
        opticalFlow = true;
        e.speed ??= { kind: "constant", rate: 0.5 - 0.25 * I };
        break;
      case "freeze-frame":
        e.freezeSec ??= Math.min(event.durSec * 0.5, 0.25 + 0.75 * I);
        break;
      case "reverse":
        e.reverse ??= true;
        break;
      case "stutter":
        e.stutter ??= { sliceSec: 3 / FPS, repeats: 2 + Math.round(2 * I) };
        break;
      default:
        e.fx.push(use);
    }
  }
  e.opticalFlow = opticalFlow;
  return e;
}

// ----- pass 1: one event -------------------------------------------------------

/** Normalise any picture to the film's frame: fill, centre-crop, 24 fps, frame-numbered. */
function normChain(W, H, gain = 1) {
  return [
    `fps=${FPS}`,
    `scale=${W}:${H}:force_original_aspect_ratio=increase`,
    `crop=${W}:${H}`,
    "setsar=1",
    Math.abs(gain - 1) > 0.005 ? `colorchannelmixer=rr=${num(gain)}:gg=${num(gain)}:bb=${num(gain)}` : null,
    "format=yuv420p",
    "settb=1/24",
    "setpts=N",
  ];
}

/** Frames to keep `n` frames long: clone the last frame on (a source that ran short), then trim. */
const exactly = (n) => [`tpad=stop_mode=clone:stop=${n}`, `trim=end_frame=${n}`, "settb=1/24", "setpts=N"];

/**
 * The pass-1 graph for one event.
 *
 * ctx: { W, H, frames, handle, transIn: {id, frames}|null, transOut: {id, frames}|null,
 *        uid, seed, vertical }
 *
 * Returns { graph, inputs, files, warnings, timing } where `inputs[k]` is
 * { slot, inSec, durSec } for ffmpeg input k (k = 0 is the event's own slot).
 *
 * The event's own clock: stutter first (the slice from inSec, repeated), then
 * the moving part at its speed, then the freeze. The handle — the frames the
 * NEXT event's transition fades out of — extends the moving part when it is
 * ordinary playback and holds the last frame when the event ends frozen,
 * reversed or ramping, where carrying on would change what the event is.
 */
export function eventFilters(event, ctx) {
  const { W, H, frames: F, handle: Hf = 0, uid = "e" } = ctx;
  const ev = motionFromFx(event);
  const g = new Graph(`${uid}_`);
  const files = {};
  const warnings = [];
  const Ftot = F + Hf;
  const ramp = ev.speed?.kind === "ramp";

  // --- how the event's frames are spent
  const sliceF = ev.stutter ? clamp(Math.round(ev.stutter.sliceSec * FPS), 1, F) : 0;
  let reps = ev.stutter ? Math.max(1, Math.round(ev.stutter.repeats)) : 0;
  if (sliceF && sliceF * reps > F) reps = Math.max(1, Math.floor(F / sliceF));
  const S = sliceF * reps;
  let Z = ev.freezeSec ? clamp(Math.round(ev.freezeSec * FPS), 0, F - S) : 0;
  let M = F - S - Z;
  if (S === 0 && M === 0) {
    // Frozen from the first frame: one real frame to hold.
    M = 1;
    Z = F - 1;
  }
  const hold = Z > 0 || Boolean(ev.reverse) || ramp || M === 0;
  if (hold) Z += Hf;
  else M += Hf;

  // --- how much source the moving part eats
  let rate = 1;
  let r0 = 1;
  let r1 = 1;
  if (ev.speed?.kind === "constant") rate = clamp(Number(ev.speed.rate) || 1, 0.05, 16);
  if (ramp) {
    r0 = clamp(Number(ev.speed.from) || 1, 0.05, 16);
    r1 = clamp(Number(ev.speed.to) || 1, 0.05, 16);
  }
  const moveSrcSec = M > 0 ? (M / FPS) * (ramp ? (r0 + r1) / 2 : rate) : 0;
  const needF = M > 0 ? Math.ceil(moveSrcSec * FPS) + 1 : 0;
  const srcStart = sliceF; // the moving part picks up where the stutter slice ends
  const inputs = [{ slot: ev.slot, inSec: Math.max(0, ev.inSec || 0), needSec: (srcStart + needF) / FPS, durSec: (srcStart + needF) / FPS + 1 }];

  const src = g.chain("0:v", [...normChain(W, H, ctx.gain?.[ev.slot] ?? 1), ...matchFilter(ctx.match?.[ev.slot])]);
  const parts = [];
  const [stutSrc, moveSrc] = S > 0 && M > 0 ? g.split(src, 2) : [src, src];

  if (S > 0) {
    // The slice, guarded against a source shorter than itself, then looped:
    // loop=N-1 repeats the first `sliceF` frames N-1 more times.
    parts.push(g.chain(stutSrc, [`trim=end_frame=${sliceF}`, ...exactly(sliceF), `loop=loop=${reps - 1}:size=${sliceF}:start=0`, "settb=1/24", "setpts=N"]));
  }
  if (M > 0) {
    const slow = ramp ? Math.min(r0, r1) < 1 : rate < 1;
    const resample = ev.opticalFlow && slow
      // Interpolated in-betweens: real slow motion rather than repeated frames.
      ? `minterpolate=fps=${FPS}:mi_mode=mci:mc_mode=aobmc:me_mode=bidir:vsbmc=1`
      : `fps=${FPS}`;
    let speed = null;
    if (ramp) {
      // The rate changes linearly across the moving part's D seconds of OUTPUT:
      // r(τ) = r0 + bτ, so the source position is S(τ) = r0τ + bτ²/2. setpts
      // needs the inverse — output time for a source time T — which is the
      // root below. Exact at every frame: no stepping, no seams in the ramp.
      const D = M / FPS;
      const bRate = (r1 - r0) / D;
      speed = Math.abs(bRate) < 1e-6
        ? `setpts=PTS/${num(r0)}`
        : `setpts=${q(`(sqrt(max(0,${num(r0 * r0)}+2*${num(bRate)}*T))-${num(r0)})/${num(bRate)}/TB`)}`;
    } else if (Math.abs(rate - 1) > 1e-4) {
      speed = `setpts=PTS/${num(rate)}`;
    }
    parts.push(
      g.chain(moveSrc, [
        `trim=start_frame=${srcStart}:end_frame=${srcStart + needF}`,
        "settb=1/24",
        "setpts=N",
        ...exactly(needF),
        ev.reverse ? "reverse" : null,
        ev.reverse ? "setpts=N" : null,
        // Fine time base so a slowed frame's time is not rounded back onto the 1/24 grid.
        speed ? "settb=1/1000000" : null,
        speed ? "setpts=N/24/TB" : null,
        speed,
        speed ? resample : null,
        ...exactly(M),
      ]),
    );
  }
  let cur = parts.length === 2 ? g.label() : parts[0];
  if (parts.length === 2) g.raw(`[${parts[0]}][${parts[1]}]concat=n=2:v=1:a=0,settb=1/24,setpts=N[${cur}]`);
  cur = g.chain(cur, [Z > 0 ? `tpad=stop_mode=clone:stop=${Z}` : null, ...exactly(Ftot)]);

  // --- layers: another slot inside the frame
  if (ev.layer && Array.isArray(ev.layer.slots) && ev.layer.slots.length) {
    const L = ev.layer;
    const layerInput = (slotRef, w, h) => {
      const k = inputs.length;
      inputs.push({ slot: slotRef.slot, inSec: Math.max(0, slotRef.inSec || 0), needSec: Ftot / FPS, durSec: Ftot / FPS + 1 });
      return g.chain(`${k}:v`, [...normChain(w, h, ctx.gain?.[slotRef.slot] ?? 1), ...exactly(Ftot)]);
    };
    if (L.mode === "double-exposure") {
      const other = layerInput(L.slots[0], W, H);
      const a = g.chain(cur, ["format=gbrp"]);
      const b = g.chain(other, ["format=gbrp"]);
      const out = g.label();
      g.raw(`[${a}][${b}]blend=all_mode=screen:all_opacity=${num(clamp01(L.opacity ?? 0.5))},format=yuv420p[${out}]`);
      cur = out;
    } else if (L.mode === "split-screen" || L.mode === "triptych") {
      const n = L.mode === "triptych" ? 3 : 2;
      const vertical = H > W;
      // Panel sizes: even numbers (yuv420p) that add up to the frame exactly.
      const along = vertical ? H : W;
      const sizes = n === 2 ? [even(along / 2), along - even(along / 2)] : [even(along / 3), along - 2 * even(along / 3), even(along / 3)];
      const dims = sizes.map((s) => (vertical ? [W, s] : [s, H]));
      // The event's own picture is the first panel of two, the middle of three.
      const own = n === 2 ? 0 : 1;
      const others = L.slots.slice(0, n - 1);
      while (others.length < n - 1) others.push({ slot: ev.slot, inSec: ev.inSec });
      const panels = [];
      let o = 0;
      for (let i = 0; i < n; i++) {
        const [pw, ph] = dims[i];
        if (i === own) {
          panels.push(g.chain(cur, [`scale=${pw}:${ph}:force_original_aspect_ratio=increase`, `crop=${pw}:${ph}`, "setsar=1"]));
        } else {
          panels.push(layerInput(others[o++], pw, ph));
        }
      }
      const out = g.label();
      g.raw(`${panels.map((p) => `[${p}]`).join("")}${vertical ? "vstack" : "hstack"}=inputs=${n}[${out}]`);
      cur = out;
    } else {
      warnings.push(`Event ${ev.id}: unknown layer mode "${L.mode}" — ignored.`);
    }
  }

  // --- per-event effects, in the order the EDL lists them
  const fxCtx = { W, H, frames: Ftot, uid, files, seed: ctx.seed ?? 0 };
  for (const use of ev.fx) {
    const t = TECH[use.id];
    if (!t) {
      warnings.push(`Event ${ev.id}: "${use.id}" is not a post technique the renderer knows — skipped.`);
      continue;
    }
    if (!t.apply) {
      if (t.kind === "structural") continue; // already realised by the cut itself
      if (t.kind === "layer") warnings.push(`Event ${ev.id}: "${use.id}" needs the event's layer (another slot) — skipped.`);
      else if (t.kind === "text") warnings.push(`Event ${ev.id}: "${use.id}" is a text style; put it in edl.text — skipped.`);
      continue;
    }
    const a = clamp(use.fromSec ?? 0, 0, Ftot / FPS);
    const b = clamp(use.toSec ?? (use.fromSec !== undefined ? F / FPS : Ftot / FPS), a, Ftot / FPS);
    if (b - a < 0.5 / FPS) continue;
    cur = t.apply(g, cur, clamp01(use.intensity), a, b, fxCtx);
  }
  for (const id of (event.fx ?? []).map((u) => u.id)) {
    if (TRANSITIONS[id]) warnings.push(`Event ${ev.id}: "${id}" is a transition; put it in transitionIn — skipped as an effect.`);
  }

  // --- both sides of the joins this event takes part in
  if (ctx.transIn) {
    const r = transitionFor(ctx.transIn.id);
    if (r?.edge) cur = g.chain(cur, r.edge("in", 0, ctx.transIn.frames / FPS));
  }
  if (ctx.transOut && Hf > 0) {
    const r = transitionFor(ctx.transOut.id);
    if (r?.edge) cur = g.chain(cur, r.edge("out", F / FPS, Ftot / FPS));
  }

  g.raw(`[${cur}]trim=end_frame=${Ftot},settb=1/24,setpts=N,format=yuv420p[out]`);
  return {
    graph: g.toString(),
    inputs,
    files,
    warnings,
    timing: { frames: Ftot, stutterFrames: S, movingFrames: M, freezeFrames: Z, sourceFrames: srcStart + needF },
  };
}

// ----- flash safety ----------------------------------------------------------

/** Every flash an EDL would make: which use, and the song frames it lands on. */
export function flashUses(edl, tl = timeline(edl)) {
  const uses = [];
  (edl.events ?? []).forEach((e, i) => {
    const ev = tl.events[i];
    if (ev.transIn && FLASH[ev.transIn.id]) {
      uses.push({ kind: "transition", event: i, id: ev.transIn.id, frames: [ev.start + Math.floor(ev.transIn.frames / 2)] });
    }
    (e.fx ?? []).forEach((use, k) => {
      if (!FLASH[use.id]) return;
      const len = (ev.frames + ev.handle) / FPS;
      const a = clamp(use.fromSec ?? 0, 0, len);
      const b = clamp(use.toSec ?? ev.frames / FPS, a, len);
      let local;
      if (use.id === "strobe") local = strobePulses(a, b, clamp01(use.intensity));
      else if (use.id === "light-burst") local = [Math.round(lightBurstSpan(a, b).peak * FPS)];
      else local = [Math.round(a * FPS)];
      // A strobe is never counted as fewer flashes than the catalog says it costs.
      const frames = local.map((f) => ev.start + f);
      while (frames.length < FLASH[use.id]) frames.push(frames.at(-1));
      uses.push({ kind: "fx", event: i, fx: k, id: use.id, frames });
    });
  });
  return uses.sort((x, y) => x.frames[0] - y.frames[0]);
}

/** True if no one-second window (24 frames, half-open) holds more than `max` flashes. */
export function withinBudget(frames, max = MAX_FLASHES_PER_SEC) {
  const s = [...frames].sort((a, b) => a - b);
  for (let i = 0; i < s.length; i++) {
    let n = 0;
    for (let j = i; j < s.length && s[j] < s[i] + FPS; j++) n++;
    if (n > max) return false;
  }
  return true;
}

/**
 * Enforce the flash ceiling: walk the flashes in film order, keep each use that
 * still fits, drop the ones that would push any second past three. A dropped
 * transition becomes a plain dissolve (same length, so the edit's timing is
 * untouched); a dropped effect is removed. Returns a corrected copy and one
 * warning per drop — the plan's QC should have caught these, and this is the
 * backstop that makes sure a photosensitive viewer never sees what it missed.
 */
export function flashBudget(edl, max = MAX_FLASHES_PER_SEC) {
  const out = structuredClone(edl);
  const tl = timeline(edl);
  const kept = [];
  const warnings = [];
  const dropFx = new Map();
  for (const use of flashUses(edl, tl)) {
    const trial = kept.concat(use.frames);
    if (withinBudget(trial, max)) {
      kept.push(...use.frames);
      continue;
    }
    const e = out.events[use.event];
    const at = (use.frames[0] / FPS).toFixed(2);
    if (use.kind === "transition") {
      e.transitionIn = { ...e.transitionIn, id: "dissolve" };
      warnings.push(`Flash safety: "${use.id}" into ${e.id} at ${at}s would put more than ${max} flashes in one second — made a dissolve.`);
    } else {
      if (!dropFx.has(use.event)) dropFx.set(use.event, new Set());
      dropFx.get(use.event).add(use.fx);
      warnings.push(`Flash safety: "${use.id}" on ${e.id} at ${at}s would put more than ${max} flashes in one second — dropped.`);
    }
  }
  for (const [i, set] of dropFx) out.events[i].fx = out.events[i].fx.filter((_, k) => !set.has(k));
  return { edl: out, warnings, flashes: kept.sort((a, b) => a - b) };
}

// ----- pass 3: finishing -------------------------------------------------------

/** Grades over a range of the film, applied in order. Exported for tests. */
export function gradeChain(g, inL, grade, ctx) {
  let cur = inL;
  for (const use of grade.stack ?? []) {
    const t = TECH[use.id];
    if (!t?.apply || t.kind !== "grade") {
      ctx.warnings.push(`Grade "${use.id}" is not a grade the renderer makes — skipped.`);
      continue;
    }
    cur = t.apply(g, cur, clamp01(use.intensity), grade.fromSec, grade.toSec, ctx);
  }
  return cur;
}

// Bottom of the stack first: a leak is light in the scene, grain is on the
// film, bars are on the screen.
const OVERLAY_ORDER = ["light-leak", "vignette", "scanlines", "film-grain", "letterbox", "fade-in", "fade-out"];

export function overlayChain(g, inL, overlays, ctx) {
  let cur = inL;
  const sorted = [...overlays].sort((x, y) => OVERLAY_ORDER.indexOf(x.id) - OVERLAY_ORDER.indexOf(y.id));
  for (const use of sorted) {
    const t = TECH[use.id];
    if (!t?.apply) {
      ctx.warnings.push(
        t?.kind === "layer"
          ? `Overlay "${use.id}" needs another slot — set it as an event's layer. Skipped.`
          : `Overlay "${use.id}" is not something the renderer draws — skipped.`,
      );
      continue;
    }
    cur = t.apply(g, cur, clamp01(use.intensity), use.fromSec, use.toSec, ctx);
  }
  return cur;
}

/** Break a line so it fits the frame: drawtext never wraps by itself. */
export function wrapText(text, maxChars) {
  const words = String(text).replace(/\s+/g, " ").trim().split(" ");
  const lines = [];
  let line = "";
  for (const w of words) {
    if (line && (line + " " + w).length > maxChars) {
      lines.push(line);
      line = w;
    } else line = line ? `${line} ${w}` : w;
  }
  if (line) lines.push(line);
  return lines.join("\n");
}

/**
 * Type layers as drawtext filters. Text always goes through a file
 * (`textfile=`, `expansion=none`) so a lyric with a colon, quote, comma or
 * percent sign is drawn as written instead of breaking the graph.
 *
 * Returns { filters, files }.
 */
export function textFilters(texts, ctx) {
  const { W, H } = ctx;
  const minDim = Math.min(W, H);
  const font = ctx.font ? `fontfile=${ctx.font}:` : "";
  const files = {};
  const filters = [];
  const yFor = (pos) => (pos === "upper" ? "h*0.1" : pos === "center" ? "(h-text_h)/2" : "h*0.86-text_h");
  const fade = (a, b, f) => q(`if(lt(t,${num(a + f)}),(t-${num(a)})/${num(f)},if(gt(t,${num(b - f)}),(${num(b)}-t)/${num(f)},1))`);
  const base = (fs) => `${font}expansion=none:fontcolor=white:borderw=${Math.max(1, Math.round(fs / 14))}:bordercolor=black@0.55:text_align=C`;
  (texts ?? []).forEach((t, k) => {
    const a = Number(t.fromSec) || 0;
    const b = Math.max(a + 1 / FPS, Number(t.toSec) || 0);
    const len = b - a;
    const f = Math.min(0.3, len / 3);
    const id = `t${k}`;
    if (t.style === "word-pop") {
      // One word at a time, centred, landing big and settling in 0.12 s.
      const fs = Math.round(minDim * 0.11);
      let words = (t.words ?? []).filter((w) => w && String(w.text).trim());
      if (!words.length) {
        const parts = String(t.text).split(/\s+/).filter(Boolean);
        words = parts.map((w, i) => ({ text: w, atSec: a + (len * i) / parts.length }));
      }
      words.forEach((w, i) => {
        const wa = Math.max(a, Number(w.atSec) || a);
        const wb = Math.min(b, i + 1 < words.length ? Number(words[i + 1].atSec) || b : b);
        if (wb - wa < 0.5 / FPS) return;
        const file = `${id}w${i}.txt`;
        files[file] = String(w.text).trim();
        filters.push(
          `drawtext=${base(fs)}:textfile=${file}:fontsize=${q(`${fs}*(1+0.35*max(0,1-(t-${num(wa)})/0.12))`)}`
          + `:x=(w-text_w)/2:y=${yFor(t.position ?? "center")}:${enableT(wa, wb)}`,
        );
      });
      return;
    }
    const fs = Math.round(minDim * (t.style === "title-card" ? 0.105 : t.style === "kinetic-slide" ? 0.075 : 0.06));
    const file = `${id}.txt`;
    files[file] = wrapText(t.text, Math.max(8, Math.floor((W * 0.88) / (0.56 * fs))));
    const common = `${base(fs)}:textfile=${file}:fontsize=${fs}:line_spacing=${Math.round(fs * 0.2)}:${enableT(a, b)}`;
    if (t.style === "title-card") {
      const ff = Math.min(0.45, len / 3);
      filters.push(`drawtext=${common}:box=1:boxcolor=black@0.35:boxborderw=${Math.round(fs * 0.4)}:x=(w-text_w)/2:y=${yFor(t.position ?? "center")}:alpha=${fade(a, b, ff)}`);
    } else if (t.style === "kinetic-slide") {
      // In from the right with an ease-out, hold, out to the left with an ease-in.
      const fi = Math.min(0.35, len / 3);
      const pin = `clip((t-${num(a)})/${num(fi)},0,1)`;
      const pout = `clip((t-${num(b - fi)})/${num(fi)},0,1)`;
      const cx = "(w-text_w)/2";
      const x = `${cx}+(w-${cx})*pow(1-${pin},3)-(${cx}+text_w)*pow(${pout},3)`;
      filters.push(`drawtext=${common}:x=${q(x)}:y=${yFor(t.position ?? "lower")}`);
    } else {
      // lyric-line, and anything unknown falls back to the plainest style.
      if (t.style !== "lyric-line") ctx.warnings?.push(`Text style "${t.style}" unknown — drawn as a lyric line.`);
      filters.push(`drawtext=${common}:x=(w-text_w)/2:y=${yFor(t.position ?? "lower")}:alpha=${fade(a, b, f)}`);
    }
  });
  return { filters, files };
}

/**
 * A tint that leaves brightness alone. ffmpeg's own "preserve lightness" (pl=1) turns strong yellows and
 * oranges grey, so the brightness is taken out of the tint here instead.
 */
const tint = ([r, g, b]) => { const y = 0.2126 * r + 0.7152 * g + 0.0722 * b; return [r - y, g - y, b - y]; };

/** A take brought to the film's own light and warmth before anything is put on it (src/lib/seedance/vfx/colour.ts). */
export function matchFilter(m) {
  if (!m) return [];
  const gamma = clamp(Number(m.gamma) || 1, 0.7, 1.4);
  const w = clamp(Number(m.warm) || 0, -0.12, 0.12);
  return [
    ...(Math.abs(gamma - 1) > 0.01 ? [`eq=gamma=${num(gamma)}`] : []),
    ...(Math.abs(w) > 0.004 ? [((m, h) => `colorbalance=rm=${num(m[0])}:gm=${num(m[1])}:bm=${num(m[2])}:rh=${num(h[0])}:gh=${num(h[1])}:bh=${num(h[2])}`)(tint([w, 0, -w]), tint([w * 0.6, 0, -w * 0.6]))] : []),
  ];
}

/** The locked colour of the whole film: its palette in the darks and the lights, skin left alone between them. */
export function filmFilter(c) {
  if (!c || !Array.isArray(c.shadows) || !Array.isArray(c.lights)) return [];
  const v = num;
  const [s, h] = [c.shadows, c.lights].map((x) => tint([0, 1, 2].map((i) => clamp(Number(x[i]) || 0, -0.3, 0.3))));
  return [
    `colorbalance=rs=${v(s[0])}:gs=${v(s[1])}:bs=${v(s[2])}:rh=${v(h[0])}:gh=${v(h[1])}:bh=${v(h[2])}`,
    `eq=contrast=${num(clamp(Number(c.contrast) || 1, 0.7, 1.4))}:saturation=${num(clamp(Number(c.saturation) || 1, 0, 1.6))}`,
  ];
}

/** The pass-3 graph: input 0 is the joined picture, input 1 the song (if any). Outputs [vout] and [aout]. */
export function finishGraph(edl, ctx) {
  const g = new Graph("f");
  const fctx = { ...ctx, files: {}, warnings: [], seed: edl.seed ?? 0 };
  let cur = g.chain("0:v", ["settb=1/24", "setpts=N", "format=yuv420p"]);
  cur = g.chain(cur, filmFilter(edl.colour));
  for (const grade of edl.grades ?? []) cur = gradeChain(g, cur, grade, fctx);
  cur = overlayChain(g, cur, edl.overlays ?? [], fctx);
  const text = textFilters(edl.text ?? [], fctx);
  cur = g.chain(cur, text.filters);
  g.raw(`[${cur}]trim=end_frame=${ctx.frames},settb=1/24,setpts=N,format=yuv420p[vout]`);
  // The song is the master: its own level, from its first sample, padded with
  // silence if it is shorter than the picture rather than ending the film early.
  g.raw(ctx.hasAudio ? `[1:a]aresample=48000,apad[aout]` : `anullsrc=r=48000:cl=stereo[aout]`);
  return { graph: g.toString(), files: { ...fctx.files, ...text.files }, warnings: fctx.warnings };
}

// ----- the animatic's stand-in cards -------------------------------------------

/** A distinct, mid-toned colour per slot (golden-angle hues, so neighbours never match). */
export function slotColour(i) {
  const h = (i * 137.508) % 360;
  const s = 0.55;
  const v = 0.6;
  const c = v * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = v - c;
  const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return "0x" + [r, g, b].map((u) => Math.round((u + m) * 255).toString(16).padStart(2, "0")).join("");
}

/**
 * The graph for one stand-in card: a colour field (or the slot's storyboard
 * panel, slowly pushing in), a faint test pattern and a sweeping bar so motion
 * effects have something to move, the slot's name, and a running timecode of
 * the CLIP's own clock — so a reverse, a stutter or a freeze is visible as the
 * timecode running backwards, repeating or stopping.
 */
export function cardGraph({ index, title, durSec, W, H, font, panel }) {
  const F = Math.max(1, Math.round(durSec * FPS));
  const fontOpt = font ? `fontfile=${font}:` : "";
  const minDim = Math.min(W, H);
  const bw = Math.round(W * 0.06);
  const lines = [];
  if (panel) {
    lines.push(
      `[0:v]scale=${W * 2}:${H * 2}:force_original_aspect_ratio=increase,crop=${W * 2}:${H * 2},setsar=1,`
      + `zoompan=z=${q(`1+0.12*on/${F}`)}:x=${q("iw/2-iw/zoom/2")}:y=${q("ih/2-ih/zoom/2")}:d=1:s=${W}x${H}:fps=${FPS},format=yuv420p,trim=end_frame=${F},setpts=N/24/TB[bg]`,
    );
  } else {
    lines.push(`color=c=${slotColour(index)}:s=${W}x${H}:r=${FPS}:d=${num(F / FPS)},format=yuv420p[bg]`);
  }
  lines.push(`testsrc2=s=${W}x${H}:r=${FPS}:d=${num(F / FPS)},format=yuv420p[ts]`);
  lines.push(
    // all_opacity in `normal` mode weights the TOP input (see windowed()), so
    // this keeps 84–94 % of the card and lets the pattern show through faintly.
    `[bg][ts]blend=all_mode=normal:all_opacity=${panel ? 0.94 : 0.84}:shortest=1,`
    + `drawbox=x=${q(`mod(t*${W / 2},${W + bw})-${bw}`)}:y=0:w=${bw}:h=ih:color=white@0.3:t=fill,`
    + `drawtext=${fontOpt}textfile=card-${index}.txt:expansion=none:fontsize=${Math.round(minDim * 0.075)}:fontcolor=white:borderw=2:bordercolor=black@0.5`
    + `:text_align=C:line_spacing=6:x=(w-text_w)/2:y=${panel ? "h*0.72" : "h*0.26"},`
    + `drawtext=${fontOpt}textfile=card-tc.txt:expansion=normal:fontsize=${Math.round(minDim * 0.07)}:fontcolor=white:box=1:boxcolor=black@0.45:boxborderw=8`
    + `:x=(w-text_w)/2:y=${panel ? "h*0.08" : "h*0.6"},trim=end_frame=${F},format=yuv420p[out]`,
  );
  return {
    graph: lines.join(";\n"),
    files: {
      [`card-${index}.txt`]: `SLOT ${index + 1}${title ? `\n${wrapText(title, Math.floor((W * 0.85) / (0.56 * minDim * 0.075)))}` : ""}`,
      "card-tc.txt": "%{pts:hms}",
    },
    frames: F,
  };
}

// ----- running it ------------------------------------------------------------

/**
 * Run ffmpeg inside the job directory. `-progress pipe:1` gives out_time as it
 * goes, which is the only honest progress a CPU encode has.
 */
function ffmpeg(args, { cwd, onTime } = {}) {
  return new Promise((ok, fail) => {
    const p = spawn(FFMPEG, ["-hide_banner", "-loglevel", "error", "-nostats", "-progress", "pipe:1", ...args], { cwd, windowsHide: true });
    let err = "";
    let buf = "";
    p.stdout.on("data", (c) => {
      buf += c;
      const lines = buf.split("\n");
      buf = lines.pop();
      for (const l of lines) {
        const m = /^out_time_us=(\d+)/.exec(l);
        if (m && onTime) onTime(Number(m[1]) / 1e6);
      }
    });
    p.stderr.on("data", (c) => (err = (err + c).slice(-4000)));
    p.on("error", (e) =>
      fail(new Error(e.code === "ENOENT" ? `${FFMPEG} isn't on this PC's PATH, so the edit can't be rendered. Install ffmpeg, or set FFMPEG_PATH.` : e.message)));
    p.on("close", (code) => (code === 0 ? ok() : fail(new Error(`ffmpeg failed (${code}): ${err.trim().split("\n").slice(-3).join(" | ") || "no output"}`))));
  });
}

export async function probeDuration(file) {
  return new Promise((ok) => {
    const p = spawn(FFPROBE, ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file], { windowsHide: true });
    let out = "";
    p.stdout.on("data", (c) => (out += c));
    p.on("error", () => ok(0));
    p.on("close", () => {
      const n = Number(out.trim());
      ok(Number.isFinite(n) && n > 0 ? n : 0);
    });
  });
}

/** The font drawtext uses: MV_FONT, else Arial Bold, else anything Windows has. */
export function findFont() {
  const candidates = [process.env.MV_FONT, "C:/Windows/Fonts/arialbd.ttf", "C:/Windows/Fonts/arial.ttf", "C:/Windows/Fonts/segoeuib.ttf"].filter(Boolean);
  for (const f of candidates) if (existsSync(f)) return f;
  try {
    const any = readdirSync("C:/Windows/Fonts").find((f) => /\.ttf$/i.test(f));
    if (any) return `C:/Windows/Fonts/${any}`;
  } catch {
    /* not Windows: fall through to fontconfig's default */
  }
  return null;
}

async function pool(items, limit, work) {
  let next = 0;
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      await work(items[i], i);
    }
  });
  await Promise.all(runners);
}

const X264 = (crf) => ["-c:v", "libx264", "-preset", "veryfast", "-crf", String(crf), "-pix_fmt", "yuv420p", "-r", String(FPS)];

/**
 * How much sooner a shot may start so it does not run off the end of its clip:
 * all of the shortfall when the footage before the take covers it, nothing
 * otherwise. Only for shots cut from an uploaded video: a generated
 * take's own offset skips its warm-up and keeps it in step with the lyric.
 */
export const startSooner = (short, inSec, fromSec) => (short > 0 && fromSec > 0 && fromSec + inSec >= short ? short : 0);

/**
 * Render an EDL.
 *
 *   edl         the Edl (edl.ts)
 *   sources     per slot: a file path, or { file, fromSec, gain } (fromSec = where
 *               the slot's usable clip starts inside the file — past H3's warm-up
 *               or a chained shot's duplicated head), or null. null, or a file
 *               that is not there, becomes a stand-in card. footage: true marks
 *               an uploaded video, which may start sooner to fill its shot. Pass null for the
 *               whole array to render the animatic.
 *   coverage    CoverageSlot[] — titles and lengths for the cards
 *   panels      optional per-slot still images (file paths) for the cards
 *   soundtrack  the song, laid as the master track, or null for silence
 *   dir         the job directory (created)
 *   hd          true: 720p (the user's own footage); false: the generator's own size
 *   onProgress  ({ stage, progress }) progress 0–1 across the whole render
 *
 * When the cut carries VFX (events[].vfx / vfxIn, written by the studio's
 * planner) a compositing pass runs between 1 and 2, and the same cut without the
 * effects is rendered too, so the page can show one against the other.
 *
 * Returns { file, warnings, seconds, before?, vfx? }: before = the cut without
 * its effects, vfx = what the compositor really did (vfx.mjs › vfxOutcome).
 */
export async function renderEdit({ edl, sources = null, coverage = [], panels = null, soundtrack = null, dir, hd = false, onProgress = () => {} }) {
  const started = Date.now();
  mkdirSync(dir, { recursive: true });
  const table = hd ? HD_SIZES : SIZES;
  const [W, H] = table[edl.aspectRatio] ?? table["16:9"];
  const warnings = [];
  // Each stage owns a slice of the bar, sized by what it usually costs: the
  // per-event renders are most of the work, the cards and the join are quick.
  // With effects to composite, that pass is most of the wait.
  const fxPass = wantsVfx(edl);
  const SPAN = fxPass
    ? { cards: [0, 0.05], events: [0.05, 0.25], vfx: [0.25, 0.88], join: [0.88, 0.92], finish: [0.92, 1], done: [1, 1] }
    : { cards: [0, 0.1], events: [0.1, 0.75], join: [0.75, 0.85], finish: [0.85, 1], done: [1, 1] };
  const report = (stage, p, say) => {
    const [lo, hi] = SPAN[stage];
    onProgress({ stage, progress: lo + (hi - lo) * clamp(Number(p) || 0, 0, 1), ...(say ? { say } : {}) });
  };

  // Font copied in, so graphs name it by a bare relative path.
  const fontSrc = findFont();
  let font = null;
  if (fontSrc) {
    copyFileSync(fontSrc, join(dir, "font.ttf"));
    font = "font.ttf";
  } else warnings.push("No font file found (set MV_FONT): text uses ffmpeg's default font.");

  // Flash safety first: everything after this renders the corrected EDL.
  const safe = flashBudget(edl);
  warnings.push(...safe.warnings);
  const cut = safe.edl;
  const tl = timeline(cut);
  warnings.push(...tl.warnings);
  if (!tl.events.length) throw new Error("The EDL has no events.");

  // --- sources: real clips where we have them, stand-in cards everywhere else
  report("cards", 0);
  const used = new Set();
  for (const e of cut.events) {
    used.add(e.slot);
    for (const s of e.layer?.slots ?? []) used.add(s.slot);
  }
  const src = new Map(); // slot → { file, fromSec, durSec }
  const gain = {};
  const cards = [];
  for (const slot of used) {
    const given = Array.isArray(sources) ? sources[slot] : null;
    const file = typeof given === "string" ? given : given?.file;
    if (file && existsSync(file)) {
      const fromSec = Math.max(0, Number(given?.fromSec) || 0);
      const durSec = Math.max(0, (await probeDuration(file)) - fromSec);
      src.set(slot, { file, fromSec, durSec, footage: given?.footage === true });
      if (Number.isFinite(given?.gain)) gain[slot] = given.gain;
      continue;
    }
    if (Array.isArray(sources)) warnings.push(`Slot ${slot + 1} has no finished clip — a stand-in card is used.`);
    cards.push(slot);
  }
  for (const [n, slot] of cards.entries()) {
    const cov = coverage[slot] ?? coverage.find((c) => c.index === slot);
    // A card is exactly as long as the slot's clip will be, so an event that
    // asks for more than the clip has holds its last frame in the animatic just
    // as it will in the real film — the animatic is where that should be seen.
    // Only with no coverage at all does it fall back to what the EDL asks for.
    const asked = Math.max(
      1,
      ...cut.events.filter((e) => e.slot === slot).map((e) => (e.inSec || 0) + (e.durSec || 0) + 1),
      ...cut.events.flatMap((e) => (e.layer?.slots ?? []).filter((s) => s.slot === slot).map((s) => (s.inSec || 0) + e.durSec + 1)),
    );
    const durSec = cov?.durSec > 0 ? cov.durSec : Math.min(asked, 30);
    const panel = panels?.[slot] && existsSync(panels[slot]) ? panels[slot] : null;
    const card = cardGraph({ index: slot, title: cov?.title ?? "", durSec, W, H, font, panel });
    for (const [name, body] of Object.entries(card.files)) writeFileSync(join(dir, name), body);
    writeFileSync(join(dir, `card-${slot}.fg`), card.graph);
    const out = `card-${slot}.mp4`;
    await ffmpeg(
      [
        "-y",
        ...(panel ? ["-loop", "1", "-framerate", String(FPS), "-t", num(card.frames / FPS), "-i", panel] : []),
        "-/filter_complex", `card-${slot}.fg`,
        "-map", "[out]", "-an", ...X264(14), out,
      ],
      { cwd: dir },
    );
    src.set(slot, { file: join(dir, out), fromSec: 0, durSec: card.frames / FPS });
    report("cards", (n + 1) / cards.length);
  }

  // --- pass 1: every event to its own clip
  const evFiles = [];
  let doneEvents = 0;
  const workers = Math.max(1, Math.min(4, Math.floor(cpus().length / 4)));
  await pool(tl.events, workers, async (ev, i) => {
    const e = cut.events[i];
    const next = tl.events[i + 1];
    const built = eventFilters(e, {
      W,
      H,
      frames: ev.frames,
      handle: ev.handle,
      transIn: ev.transIn,
      transOut: next?.transIn ?? null,
      uid: `e${i}`,
      seed: cut.seed ?? 0,
      gain,
      match: cut.colour?.match,
    });
    warnings.push(...built.warnings);
    for (const [name, body] of Object.entries(built.files)) writeFileSync(join(dir, name), body);
    writeFileSync(join(dir, `ev-${i}.fg`), built.graph);
    const inputArgs = [];
    for (const inp of built.inputs) {
      const s = src.get(inp.slot);
      // A slice that starts past the end of its clip would hand ffmpeg no frames
      // at all, and there would be nothing to hold. Start on the clip's last
      // frame instead and let the hold carry it.
      // Asking for more than the clip has is not an error (validateEdl warns
      // about it too): the slice plays what there is and holds the last frame.
      // A shortfall of a couple of frames is frame rounding (an event's length
      // is rounded UP to whole frames), not a real hold: start that much
      // earlier instead, invisibly, and only report a real shortfall.
      const short = inp.inSec + inp.needSec - s.durSec;
      // A take cut out of an uploaded video has more footage in front of it:
      // start sooner rather than freeze on the last frame.
      const spare = s.footage && s.durSec > 0 && inp.inSec < s.durSec ? startSooner(short, inp.inSec, s.fromSec) : 0;
      if (spare) inp.inSec -= spare;
      else if (s.durSec > 0 && short > 0 && short <= 3 / FPS) inp.inSec = Math.max(0, inp.inSec - short);
      else if (s.durSec > 0 && inp.inSec < s.durSec && short > 3 / FPS) {
        warnings.push(`Event ${e.id}: needs ${(inp.inSec + inp.needSec).toFixed(2)}s of slot ${inp.slot + 1}'s ${s.durSec.toFixed(2)}s clip — holding its last frame.`);
      }
      let seek = s.fromSec + inp.inSec;
      const lastFrame = s.fromSec + Math.max(0, s.durSec - 2 / FPS);
      if (s.durSec > 0 && seek > lastFrame) {
        warnings.push(`Event ${e.id}: starts ${inp.inSec.toFixed(2)}s into slot ${inp.slot + 1}, past its ${s.durSec.toFixed(2)}s clip — holding its last frame.`);
        seek = lastFrame;
      }
      inputArgs.push("-ss", num(seek), "-t", num(inp.durSec + 1), "-i", s.file);
    }
    const out = `ev-${i}.mp4`;
    await ffmpeg(["-y", ...inputArgs, "-/filter_complex", `ev-${i}.fg`, "-map", "[out]", "-an", ...X264(14), out], { cwd: dir });
    evFiles[i] = out;
    doneEvents++;
    report("events", doneEvents / tl.events.length);
  });

  // --- passes 2 and 3, over any set of event clips: the join, then the grades,
  // overlays, type and the song underneath.
  // ffmpeg runs inside the job's own folder, where a relative path would point nowhere.
  if (soundtrack) soundtrack = resolve(soundtrack);
  const hasSong = Boolean(soundtrack && existsSync(soundtrack));
  writeFileSync(join(dir, "join.fg"), joinGraph(tl));
  const fin = finishGraph(cut, { W, H, frames: tl.frames, font, hasAudio: hasSong });
  warnings.push(...fin.warnings);
  for (const [name, body] of Object.entries(fin.files)) writeFileSync(join(dir, name), body);
  writeFileSync(join(dir, "finish.fg"), fin.graph);
  const assemble = async (files, joined, out, tell) => {
    tell("join", 0);
    await ffmpeg(
      ["-y", ...files.flatMap((f) => ["-i", f]), "-/filter_complex", "join.fg", "-map", "[vout]", "-an", ...X264(14), joined],
      { cwd: dir, onTime: (t) => tell("join", t / (tl.frames / FPS)) },
    );
    tell("finish", 0);
    await ffmpeg(
      [
        "-y",
        "-i", joined,
        ...(hasSong ? ["-i", soundtrack] : []),
        "-/filter_complex", "finish.fg",
        "-map", "[vout]", "-map", "[aout]",
        ...X264(18),
        "-c:a", "aac", "-b:a", "256k",
        // Exactly the film's length: the picture is already exact, and the song
        // either runs on past it (cut here) or was padded with silence to reach it.
        "-t", num(tl.frames / FPS),
        "-movflags", "+faststart",
        out,
      ],
      { cwd: dir, onTime: (t) => tell("finish", t / (tl.frames / FPS)) },
    );
    return join(dir, out);
  };

  // --- the VFX pass: the style's techniques, composited into the shots
  let vfx;
  let before;
  if (fxPass) {
    report("vfx", 0, "finding the performer");
    const ready = vfxReady();
    if (!ready.ok) vfx = { ok: false, why: ready.why };
    else {
      if (ready.why) warnings.push(ready.why);
      try {
        vfx = await compositeEvents({ edl: cut, tl, dir, w: W, h: H, fps: FPS, onProgress: (p, say) => report("vfx", p, say) });
        if (!vfx.ok) vfx.why = "None of this style's effects could be put into these shots.";
      } catch (e) {
        // The cut is still a cut. It is handed over as one, never as the effect.
        vfx = { ok: false, why: `The effects engine stopped: ${e instanceof Error ? e.message : e}` };
        tl.events.forEach((_, i) => existsSync(join(dir, `raw-${i}.mp4`)) && copyFileSync(join(dir, `raw-${i}.mp4`), join(dir, `ev-${i}.mp4`)));
      }
      // The comparison is a copy beside the edit. Losing it must never cost the effects.
      if (vfx.ok) {
        try {
          before = await assemble(tl.events.map((_, i) => `raw-${i}.mp4`), "before-joined.mp4", "before.mp4", () => {});
        } catch (e) {
          warnings.push(`The before-and-after copy couldn't be made: ${e instanceof Error ? e.message : e}`);
        }
      }
    }
    if (vfx.why) warnings.push(vfx.why);
  }

  await assemble(evFiles, "joined.mp4", "edit.mp4", report);
  report("done", 1);
  return {
    file: join(dir, "edit.mp4"),
    warnings: [...new Set(warnings)],
    seconds: Math.round((Date.now() - started) / 100) / 10,
    ...(before ? { before } : {}),
    ...(vfx ? { vfx } : {}),
  };
}
