// ---------------------------------------------------------------------------
// Hungry Monster — the counting rules, the level table and the painters.
//
// The monster asks for N snacks. The child feeds it one at a time and hears
// every one counted out loud. Exactly N and it dances; feed it more while it
// is dancing and it burps the extra one back out — a giggle, not a penalty.
//
// The decisions that matter:
//   - Level 1 asks for one or two of ONE snack kind, with the number on a big
//     glowing sign AND the same number of dots that light up as it eats.
//     A child who cannot count yet can still match "dots lit = dots shown".
//   - Up to five from level 3 (a hand's worth), and from level 5 the tray has
//     two kinds while the sign shows which one it wants: "three apples" is a
//     second idea on top of "three". Feeding the other kind is burped back
//     too, gently — it does not count and it does not hurt.
//   - Level 8 goes up to ten and the sign drops its dots: now the numeral has
//     to mean something on its own. The counting voice still helps.
//   - The tray never runs out (an eaten snack is replaced), so there is no way
//     to get stuck, and "too many" is always possible to try.
//
// The painters live here (not in the component) so the arcade poster draws
// the very same monster and snacks as the game.
// ---------------------------------------------------------------------------

export type Rng = () => number;

export const SNACKS = ["apple", "cookie", "strawberry"] as const;
export type SnackKind = (typeof SNACKS)[number];

export interface CountLevel {
  /** The smallest and largest number the monster asks for. */
  min: number;
  max: number;
  /** Snacks on the tray at once (refilled as they are eaten). */
  slots: number;
  /** Two kinds on the tray and only the asked kind counts. */
  askKind: boolean;
  /** Show N dots on the sign under the numeral. */
  dots: boolean;
}

const TABLE: readonly CountLevel[] = [
  { min: 1, max: 2, slots: 3, askKind: false, dots: true },
  { min: 1, max: 3, slots: 4, askKind: false, dots: true },
  { min: 2, max: 5, slots: 5, askKind: false, dots: true },
  { min: 3, max: 5, slots: 5, askKind: false, dots: true },
  { min: 2, max: 4, slots: 6, askKind: true, dots: true },
  { min: 3, max: 5, slots: 6, askKind: true, dots: true },
  { min: 4, max: 5, slots: 6, askKind: true, dots: true },
  { min: 4, max: 7, slots: 6, askKind: true, dots: false },
  { min: 5, max: 9, slots: 6, askKind: true, dots: false },
  { min: 6, max: 10, slots: 6, askKind: true, dots: false },
];

export function clampLevel(level: number): number {
  if (!Number.isFinite(level)) return 1;
  return Math.max(1, Math.min(10, Math.round(level)));
}

export function countLevel(level: number): CountLevel {
  return TABLE[clampLevel(level) - 1];
}

export interface Round {
  target: number;
  /** The kind the monster wants, or null when every snack counts (one kind on the tray). */
  ask: SnackKind | null;
  /** The kind every slot on the tray holds (and refills with). */
  tray: SnackKind[];
}

/** A whole round from the level: the number, the kind, the tray. */
export function planRound(level: number, rng: Rng = Math.random): Round {
  const L = countLevel(level);
  const target = L.min + Math.floor(rng() * (L.max - L.min + 1));
  const kinds = SNACKS.slice();
  const want = kinds[Math.floor(rng() * kinds.length)];
  if (!L.askKind) {
    return { target, ask: null, tray: Array.from({ length: L.slots }, () => want) };
  }
  const others = kinds.filter((k) => k !== want);
  const other = others[Math.floor(rng() * others.length)];
  // Alternate the two kinds so neither is all on one side, asked kind first.
  const tray = Array.from({ length: L.slots }, (_, i) => (i % 2 === 0 ? want : other));
  return { target, ask: want, tray };
}

export interface Belly {
  target: number;
  ask: SnackKind | null;
  eaten: number;
}

export type FeedResult =
  | { type: "count"; n: number; full: boolean }
  | { type: "tooMany" }
  | { type: "wrongKind" };

/** What the monster does with one snack. Pure: returns the new belly. */
export function feed(b: Belly, snack: SnackKind): { belly: Belly; result: FeedResult } {
  if (b.eaten >= b.target) return { belly: b, result: { type: "tooMany" } };
  if (b.ask && snack !== b.ask) return { belly: b, result: { type: "wrongKind" } };
  const n = b.eaten + 1;
  return { belly: { ...b, eaten: n }, result: { type: "count", n, full: n === b.target } };
}

/** 3 stars for a clean feed, 2 for a couple of burps, else 1. */
export function countStars(misses: number): 1 | 2 | 3 {
  if (misses <= 0) return 3;
  if (misses <= 2) return 2;
  return 1;
}

export function isStruggling(misses: number): boolean {
  return misses >= 4;
}

const WORDS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"] as const;

export function numberWord(n: number): string {
  return WORDS[Math.max(0, Math.min(10, Math.round(n)))];
}

const SINGULAR: Record<SnackKind, string> = { apple: "apple", cookie: "cookie", strawberry: "strawberry" };
const PLURAL: Record<SnackKind, string> = { apple: "apples", cookie: "cookies", strawberry: "strawberries" };

export function snackName(kind: SnackKind, n: number): string {
  return n === 1 ? SINGULAR[kind] : PLURAL[kind];
}

/** What the monster says at the start of a round. */
export function askLine(target: number, ask: SnackKind | null): string {
  const num = numberWord(target);
  return ask ? `Feed me ${num} ${snackName(ask, target)}!` : `Feed me ${num}!`;
}

/**
 * Where N dots sit on the sign, in a unit box from -1 to 1. Dice faces up to
 * six (the patterns children already know), two rows of five above that —
 * a ten-frame, the way counting is taught.
 */
export function dotLayout(n: number): { x: number; y: number }[] {
  const c = Math.max(0, Math.min(10, Math.round(n)));
  const D: Record<number, [number, number][]> = {
    0: [],
    1: [[0, 0]],
    2: [[-0.55, -0.55], [0.55, 0.55]],
    3: [[-0.6, -0.6], [0, 0], [0.6, 0.6]],
    4: [[-0.55, -0.55], [0.55, -0.55], [-0.55, 0.55], [0.55, 0.55]],
    5: [[-0.6, -0.6], [0.6, -0.6], [0, 0], [-0.6, 0.6], [0.6, 0.6]],
    6: [[-0.55, -0.65], [0.55, -0.65], [-0.55, 0], [0.55, 0], [-0.55, 0.65], [0.55, 0.65]],
  };
  if (c <= 6) return D[c].map(([x, y]) => ({ x, y }));
  const out: { x: number; y: number }[] = [];
  for (let i = 0; i < c; i++) {
    const row = i < 5 ? 0 : 1;
    const col = i % 5;
    out.push({ x: -0.8 + col * 0.4, y: row === 0 ? -0.4 : 0.4 });
  }
  return out;
}

// ===================================================================================
// Painters
// ===================================================================================

const TAU = Math.PI * 2;
const OUTLINE = "rgba(60,25,30,0.55)";

function oval(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, fill: string | CanvasGradient, rot = 0): void {
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, rot, 0, TAU);
  ctx.fill();
}

const hash = (i: number) => {
  const s = Math.sin(i * 91.7 + 47.3) * 43758.5453;
  return s - Math.floor(s);
};

/** One snack centred on (x, y), radius r. */
export function drawSnack(ctx: CanvasRenderingContext2D, kind: SnackKind, x: number, y: number, r: number): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  if (kind === "apple") {
    ctx.strokeStyle = "#6a3a18";
    ctx.lineWidth = r * 0.12;
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.55);
    ctx.quadraticCurveTo(r * 0.05, -r * 0.85, r * 0.18, -r * 0.98);
    ctx.stroke();
    ctx.save();
    ctx.translate(r * 0.08, -r * 0.78);
    ctx.rotate(-0.5);
    const lg = ctx.createLinearGradient(0, -r * 0.2, 0, r * 0.2);
    lg.addColorStop(0, "#8be05a");
    lg.addColorStop(1, "#2f9a3a");
    ctx.fillStyle = lg;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(r * 0.28, -r * 0.26, r * 0.56, 0);
    ctx.quadraticCurveTo(r * 0.28, r * 0.26, 0, 0);
    ctx.fill();
    ctx.restore();
    const g = ctx.createRadialGradient(-r * 0.3, -r * 0.2, r * 0.05, 0, r * 0.05, r * 1.0);
    g.addColorStop(0, "#ff9a8a");
    g.addColorStop(0.5, "#ee2a2a");
    g.addColorStop(1, "#9c0f1c");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.5);
    ctx.bezierCurveTo(r * 0.65, -r * 0.95, r * 1.2, -r * 0.12, r * 0.68, r * 0.66);
    ctx.bezierCurveTo(r * 0.4, r * 1.02, r * 0.1, r * 0.86, 0, r * 0.82);
    ctx.bezierCurveTo(-r * 0.1, r * 0.86, -r * 0.4, r * 1.02, -r * 0.68, r * 0.66);
    ctx.bezierCurveTo(-r * 1.2, -r * 0.12, -r * 0.65, -r * 0.95, 0, -r * 0.5);
    ctx.fill();
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = Math.max(1.5, r * 0.05);
    ctx.stroke();
    oval(ctx, -r * 0.42, -r * 0.2, r * 0.17, r * 0.1, "rgba(255,255,255,0.75)", -0.6);
  } else if (kind === "cookie") {
    const g = ctx.createRadialGradient(-r * 0.3, -r * 0.3, r * 0.1, 0, 0, r);
    g.addColorStop(0, "#ffd99a");
    g.addColorStop(0.6, "#e0a050");
    g.addColorStop(1, "#a8642a");
    ctx.fillStyle = g;
    ctx.beginPath();
    const n = 18;
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * TAU;
      const rr = r * (0.92 + hash(i) * 0.08);
      if (i === 0) ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
      else ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
    }
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = Math.max(1.5, r * 0.05);
    ctx.stroke();
    const chips: [number, number, number][] = [[-0.35, -0.3, 0.13], [0.3, -0.38, 0.11], [0.05, 0.05, 0.14], [-0.4, 0.32, 0.11], [0.42, 0.28, 0.12], [0.1, 0.55, 0.09]];
    for (const [cx, cy, cr] of chips) {
      oval(ctx, cx * r, cy * r, cr * r, cr * r * 0.85, "#4a2412", hash(cx * 10) * 2);
      oval(ctx, cx * r - cr * r * 0.3, cy * r - cr * r * 0.3, cr * r * 0.3, cr * r * 0.2, "rgba(255,255,255,0.35)");
    }
    oval(ctx, -r * 0.45, -r * 0.5, r * 0.18, r * 0.08, "rgba(255,255,255,0.45)", -0.6);
  } else {
    const g = ctx.createRadialGradient(-r * 0.25, -r * 0.1, r * 0.05, 0, r * 0.1, r);
    g.addColorStop(0, "#ff8a9a");
    g.addColorStop(0.5, "#f2233f");
    g.addColorStop(1, "#a80c26");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.55);
    ctx.bezierCurveTo(r * 0.92, -r * 0.7, r * 1.0, r * 0.08, r * 0.4, r * 0.7);
    ctx.quadraticCurveTo(0, r * 1.08, -r * 0.4, r * 0.7);
    ctx.bezierCurveTo(-r * 1.0, r * 0.08, -r * 0.92, -r * 0.7, 0, -r * 0.55);
    ctx.fill();
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = Math.max(1.5, r * 0.05);
    ctx.stroke();
    for (let row = 0; row < 4; row++) {
      const y = -r * 0.2 + row * r * 0.26;
      const cnt = 4 - Math.floor(row / 2);
      for (let i = 0; i < cnt; i++) {
        const x = (i - (cnt - 1) / 2) * r * 0.28 * (1 - row * 0.15);
        oval(ctx, x, y, r * 0.04, r * 0.065, "#ffe98a");
      }
    }
    ctx.fillStyle = "#3fae3a";
    for (let i = 0; i < 5; i++) {
      const a = -Math.PI / 2 + (i - 2) * 0.6;
      ctx.save();
      ctx.translate(0, -r * 0.55);
      ctx.rotate(a);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(r * 0.2, -r * 0.16, r * 0.42, 0);
      ctx.quadraticCurveTo(r * 0.2, r * 0.16, 0, 0);
      ctx.fill();
      ctx.restore();
    }
    oval(ctx, -r * 0.38, -r * 0.12, r * 0.13, r * 0.08, "rgba(255,255,255,0.7)", -0.6);
  }
  ctx.restore();
}

export interface MonsterPose {
  x: number;
  /** The monster stands with its feet on y. */
  y: number;
  /** Body half-width. */
  r: number;
  t: number;
  /** 0 shut … 1 wide open. */
  mouth: number;
  /** 0…1 how hard it is chewing. */
  chew: number;
  /** Where the eyes look, -1…1 each way. */
  lookX: number;
  lookY: number;
  /** 0 open … 1 shut. */
  blink: number;
  /** 0…1 how much it is dancing. */
  dance: number;
  /** 0…1 a "no thanks" head shake. */
  shake: number;
  /** 0…1 cheeks puffed (just before a burp). */
  puff: number;
  hue: number;
}

export interface SignInfo {
  n: number;
  /** How many dots are lit (snacks eaten so far). */
  lit: number;
  dots: boolean;
  kind: SnackKind | null;
  /** 0…1 extra glow on the numeral. */
  glow: number;
  /** Draw the numeral (default true). The arcade poster leaves it off: posters carry no text. */
  numeral?: boolean;
}

/** The body's motion this frame: bounce, lean and squash, shared by drawing and hit-testing. */
export function monsterBody(p: MonsterPose): { cx: number; cy: number; rot: number; sx: number; sy: number } {
  const beat = p.t * 7.5;
  const bounce = Math.abs(Math.sin(beat)) * p.r * 0.22 * p.dance;
  const breathe = Math.sin(p.t * 2.2) * 0.015;
  const squash = p.dance * (Math.cos(beat * 2) * 0.06);
  return {
    cx: p.x + Math.sin(p.t * 40) * p.r * 0.04 * p.shake,
    cy: p.y - p.r * 1.15 - bounce,
    rot: Math.sin(beat) * 0.14 * p.dance + Math.sin(p.t * 40) * 0.05 * p.shake,
    sx: 1 + breathe - squash + p.puff * 0.06,
    sy: 1 - breathe + squash,
  };
}

/** The mouth, in screen space: where snacks go in. */
export function monsterMouth(p: MonsterPose): { x: number; y: number; rx: number; ry: number } {
  const b = monsterBody(p);
  const ry = p.r * (0.06 + p.mouth * 0.2);
  return { x: b.cx, y: b.cy - p.r * 0.2, rx: p.r * (0.4 + p.mouth * 0.12), ry };
}

/** The friendly fuzzy monster, belly sign and all. */
export function drawMonster(ctx: CanvasRenderingContext2D, p: MonsterPose, sign: SignInfo): void {
  const { r, t, hue } = p;
  const b = monsterBody(p);
  ctx.save();
  ctx.lineJoin = "round";
  ctx.lineCap = "round";

  // ground shadow
  oval(ctx, p.x, p.y + r * 0.02, r * 1.05 * (1 - p.dance * 0.1), r * 0.16, "rgba(20,30,10,0.3)");

  ctx.translate(b.cx, b.cy);
  ctx.rotate(b.rot);
  ctx.scale(b.sx, b.sy);

  const furDark = `hsl(${hue} 60% 30%)`;
  const furMid = `hsl(${hue} 70% 48%)`;
  const furLight = `hsl(${hue} 85% 68%)`;

  // feet
  for (const s of [-1, 1]) {
    const lift = p.dance * Math.max(0, Math.sin(t * 7.5 + (s > 0 ? Math.PI : 0))) * r * 0.12;
    oval(ctx, s * r * 0.45, r * 1.08 - lift, r * 0.3, r * 0.16, furDark);
    for (let k = -1; k <= 1; k++) oval(ctx, s * r * 0.45 + k * r * 0.13, r * 1.16 - lift, r * 0.07, r * 0.05, "#fff3e0");
  }

  // arms: hang at the sides, wave in the air when dancing
  for (const s of [-1, 1]) {
    const wave = p.dance * (1.9 + Math.sin(t * 7.5 + (s > 0 ? 0 : Math.PI)) * 0.4);
    ctx.save();
    ctx.translate(s * r * 0.9, r * 0.1);
    ctx.rotate(s * (0.5 - wave * 1.0));
    oval(ctx, 0, r * 0.32, r * 0.17, r * 0.38, furMid);
    oval(ctx, 0, r * 0.66, r * 0.15, r * 0.12, furDark);
    ctx.restore();
  }

  // horns
  for (const s of [-1, 1]) {
    const hg = ctx.createLinearGradient(0, -r * 1.5, 0, -r * 0.9);
    hg.addColorStop(0, "#fff8e0");
    hg.addColorStop(1, "#e0b870");
    ctx.fillStyle = hg;
    ctx.beginPath();
    ctx.moveTo(s * r * 0.3, -r * 0.92);
    ctx.quadraticCurveTo(s * r * 0.4, -r * 1.45, s * r * 0.72, -r * 1.48);
    ctx.quadraticCurveTo(s * r * 0.55, -r * 1.25, s * r * 0.58, -r * 0.85);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = Math.max(1.5, r * 0.025);
    ctx.stroke();
  }

  // body: a furry egg — the outline is many little tufts that sway
  const body = ctx.createRadialGradient(-r * 0.35, -r * 0.55, r * 0.1, 0, 0, r * 1.25);
  body.addColorStop(0, furLight);
  body.addColorStop(0.55, furMid);
  body.addColorStop(1, furDark);
  ctx.fillStyle = body;
  ctx.beginPath();
  const N = 60;
  for (let i = 0; i <= N; i++) {
    const a = (i / N) * TAU;
    const tuft = i % 2 === 0 ? 1.06 + hash(i) * 0.05 + Math.sin(t * 3 + i) * 0.012 : 0.97;
    const x = Math.cos(a) * r * tuft;
    const y = Math.sin(a) * r * 1.15 * tuft;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fill();

  // fur texture
  ctx.strokeStyle = `hsl(${hue} 85% 74% / 0.55)`;
  ctx.lineWidth = Math.max(1, r * 0.018);
  ctx.beginPath();
  for (let i = 0; i < 34; i++) {
    const a = hash(i + 100) * TAU;
    const d = Math.sqrt(hash(i + 200)) * 0.9;
    const x = Math.cos(a) * r * d;
    const y = Math.sin(a) * r * 1.1 * d;
    if (Math.abs(x) < r * 0.62 && y > -r * 0.05 && y < r * 0.85) continue; // keep the sign clean
    ctx.moveTo(x, y);
    ctx.lineTo(x + r * 0.04, y - r * 0.07);
  }
  ctx.stroke();

  // cheeks
  const puff = p.puff + p.chew * 0.3;
  for (const s of [-1, 1]) oval(ctx, s * r * 0.55, -r * 0.18, r * (0.13 + puff * 0.1), r * (0.09 + puff * 0.07), "rgba(255,120,150,0.5)");

  // eyes
  const blink = Math.max(0, Math.min(1, p.blink));
  for (const s of [-1, 1]) {
    const ex = s * r * 0.34;
    const ey = -r * 0.66;
    const er = r * 0.24;
    oval(ctx, ex, ey, er, er * 1.05, "#ffffff");
    ctx.strokeStyle = furDark;
    ctx.lineWidth = Math.max(2, r * 0.04);
    ctx.beginPath();
    ctx.ellipse(ex, ey, er, er * 1.05, 0, 0, TAU);
    ctx.stroke();
    const ix = ex + p.lookX * er * 0.38;
    const iy = ey + p.lookY * er * 0.38;
    const happy = p.dance > 0.3;
    if (happy) {
      // ^ ^ eyes while dancing
      ctx.strokeStyle = "#2a1a22";
      ctx.lineWidth = r * 0.07;
      ctx.beginPath();
      ctx.arc(ex, ey + er * 0.25, er * 0.5, Math.PI * 1.15, Math.PI * 1.85);
      ctx.stroke();
    } else {
      oval(ctx, ix, iy, er * 0.56, er * 0.6, `hsl(${(hue + 120) % 360} 70% 45%)`);
      oval(ctx, ix, iy, er * 0.32, er * 0.36, "#1a1020");
      oval(ctx, ix - er * 0.2, iy - er * 0.24, er * 0.16, er * 0.14, "#ffffff");
      oval(ctx, ix + er * 0.18, iy + er * 0.16, er * 0.07, er * 0.06, "rgba(255,255,255,0.8)");
    }
    if (blink > 0.02) {
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(ex, ey, er * 1.04, er * 1.09, 0, 0, TAU);
      ctx.clip();
      ctx.fillStyle = furMid;
      ctx.fillRect(ex - er * 1.2, ey - er * 1.2, er * 2.4, er * 2.3 * blink);
      ctx.restore();
    }
    // a fuzzy brow
    ctx.strokeStyle = furDark;
    ctx.lineWidth = r * 0.07;
    ctx.beginPath();
    ctx.moveTo(ex - er * 0.7, ey - er * 1.3 - p.mouth * er * 0.2);
    ctx.quadraticCurveTo(ex, ey - er * 1.6 - p.mouth * er * 0.25, ex + er * 0.7, ey - er * 1.3 - p.mouth * er * 0.2);
    ctx.stroke();
  }

  // mouth
  const my = -r * 0.2;
  const chewing = p.chew > 0.05 && p.mouth < 0.2;
  if (chewing) {
    const k = Math.abs(Math.sin(t * 14)) * p.chew;
    oval(ctx, 0, my, r * 0.3, r * (0.04 + k * 0.08), "#5a0f22");
  } else if (p.mouth < 0.06) {
    ctx.strokeStyle = "#3a0a18";
    ctx.lineWidth = r * 0.06;
    ctx.beginPath();
    ctx.arc(0, my - r * 0.22, r * 0.34, Math.PI * 0.22, Math.PI * 0.78);
    ctx.stroke();
  } else {
    const rx = r * (0.4 + p.mouth * 0.12);
    const ry = r * (0.06 + p.mouth * 0.2);
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(0, my, rx, ry, 0, 0, TAU);
    const inside = ctx.createRadialGradient(0, my, 0, 0, my, rx);
    inside.addColorStop(0, "#2a0510");
    inside.addColorStop(1, "#6a1428");
    ctx.fillStyle = inside;
    ctx.fill();
    ctx.clip();
    oval(ctx, 0, my + ry * 0.85, rx * 0.6, ry * 0.55, "#ff7a9a");
    ctx.fillStyle = "#fffaf0";
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(s * rx * 0.55, my - ry - 2);
      ctx.lineTo(s * rx * 0.3, my - ry - 2);
      ctx.lineTo(s * rx * 0.42, my - ry + Math.min(ry * 0.7, r * 0.14));
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
    ctx.strokeStyle = furDark;
    ctx.lineWidth = Math.max(2, r * 0.035);
    ctx.beginPath();
    ctx.ellipse(0, my, rx, ry, 0, 0, TAU);
    ctx.stroke();
  }

  drawSign(ctx, r, sign, t);
  ctx.restore();
}

function drawSign(ctx: CanvasRenderingContext2D, r: number, s: SignInfo, t: number): void {
  const w = r * 1.18;
  const h = r * 0.62;
  const cx = 0;
  const cy = r * 0.5;
  ctx.save();
  // the rope it hangs from
  ctx.strokeStyle = "#7a4a22";
  ctx.lineWidth = Math.max(1.5, r * 0.025);
  ctx.beginPath();
  ctx.moveTo(-w * 0.35, cy - h / 2);
  ctx.lineTo(-w * 0.18, cy - h / 2 - r * 0.12);
  ctx.lineTo(w * 0.18, cy - h / 2 - r * 0.12);
  ctx.lineTo(w * 0.35, cy - h / 2);
  ctx.stroke();
  // board
  const k = Math.min(w, h) * 0.22;
  ctx.beginPath();
  ctx.moveTo(cx - w / 2 + k, cy - h / 2);
  ctx.arcTo(cx + w / 2, cy - h / 2, cx + w / 2, cy + h / 2, k);
  ctx.arcTo(cx + w / 2, cy + h / 2, cx - w / 2, cy + h / 2, k);
  ctx.arcTo(cx - w / 2, cy + h / 2, cx - w / 2, cy - h / 2, k);
  ctx.arcTo(cx - w / 2, cy - h / 2, cx + w / 2, cy - h / 2, k);
  ctx.closePath();
  const wood = ctx.createLinearGradient(0, cy - h / 2, 0, cy + h / 2);
  wood.addColorStop(0, "#3a2560");
  wood.addColorStop(1, "#1e1238");
  ctx.fillStyle = wood;
  ctx.fill();
  ctx.strokeStyle = "#ffcf4a";
  ctx.lineWidth = Math.max(2, r * 0.035);
  ctx.stroke();

  // the row: [kind] [numeral] [dots]
  const parts: ("kind" | "num" | "dots")[] = [];
  if (s.kind) parts.push("kind");
  if (s.numeral !== false) parts.push("num");
  if (s.dots) parts.push("dots");
  const widths = { kind: w * 0.24, num: w * 0.3, dots: w * 0.4 };
  const total = parts.reduce((a, p) => a + widths[p], 0);
  let x = cx - total / 2;
  for (const part of parts) {
    const pw = widths[part];
    const px = x + pw / 2;
    if (part === "kind" && s.kind) {
      drawSnack(ctx, s.kind, px, cy, Math.min(pw, h) * 0.36);
    } else if (part === "num") {
      const size = h * 0.82;
      const pulse = 1 + s.glow * 0.15 + Math.sin(t * 3) * 0.02;
      const g = ctx.createRadialGradient(px, cy, 0, px, cy, size * 0.75);
      g.addColorStop(0, `rgba(255,220,90,${0.45 + s.glow * 0.4})`);
      g.addColorStop(1, "rgba(255,220,90,0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(px, cy, size * 0.75, 0, TAU);
      ctx.fill();
      ctx.save();
      ctx.translate(px, cy + size * 0.04);
      ctx.scale(pulse, pulse);
      ctx.font = `900 ${size}px ui-rounded, "Nunito", "Arial Rounded MT Bold", system-ui, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.lineWidth = size * 0.12;
      ctx.strokeStyle = "#b8560a";
      ctx.strokeText(String(s.n), 0, 0);
      const ng = ctx.createLinearGradient(0, -size / 2, 0, size / 2);
      ng.addColorStop(0, "#fff7c0");
      ng.addColorStop(1, "#ffb81a");
      ctx.fillStyle = ng;
      ctx.fillText(String(s.n), 0, 0);
      ctx.restore();
    } else if (part === "dots") {
      const pts = dotLayout(s.n);
      const half = Math.min(pw, h) * 0.38;
      const big = s.n > 6 ? half * 0.17 : half * 0.24;
      const sx = s.n > 6 ? pw * 0.46 : half;
      for (let i = 0; i < pts.length; i++) {
        const dx = px + pts[i].x * sx;
        const dy = cy + pts[i].y * half;
        if (i < s.lit) {
          const dg = ctx.createRadialGradient(dx - big * 0.3, dy - big * 0.3, 0, dx, dy, big * 1.6);
          dg.addColorStop(0, "#fffbe0");
          dg.addColorStop(0.45, "#ffd23a");
          dg.addColorStop(1, "rgba(255,180,20,0)");
          ctx.fillStyle = dg;
          ctx.beginPath();
          ctx.arc(dx, dy, big * 1.6, 0, TAU);
          ctx.fill();
        } else {
          ctx.fillStyle = "rgba(255,255,255,0.22)";
          ctx.beginPath();
          ctx.arc(dx, dy, big, 0, TAU);
          ctx.fill();
          ctx.strokeStyle = "rgba(255,230,160,0.7)";
          ctx.lineWidth = Math.max(1, big * 0.18);
          ctx.stroke();
        }
      }
    }
    x += pw;
  }
  ctx.restore();
}
