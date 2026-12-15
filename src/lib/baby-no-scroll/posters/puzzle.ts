// ---------------------------------------------------------------------------
// Puzzle Adventure — the six worlds, the jigsaw cut, the world-map icons and
// the arcade poster.
//
// The world art lives here, next to the poster, rather than inside the game
// component, because both need exactly the same pictures: the poster shows the
// reef the child is about to build, and a picture the child sees on the card
// and then meets as a puzzle is a promise kept.
//
// Every world is painted in a fixed 400 x 300 space (the picture is 4:3) and
// scaled by the caller, so one painter serves a 160 px poster and a 900 px
// frame. paintWorld(ctx, world, t, live):
//   - t = 0, live = 0 is the still picture the puzzle is cut from. Everything
//     that moves is written as base + motion * t, so the still is simply the
//     first frame of the animation and the finished puzzle "wakes up" from
//     exactly the picture the child built — no jump.
//   - live 0..1 turns the scene's special moment on (the dino's roar, the
//     fireworks over the castle, the rocket's flame).
// No text anywhere, no images to download, no randomness at draw time (the
// starfield is a fixed seeded list), and nothing allocated in a hot loop
// beyond the gradients a scene needs.
// ---------------------------------------------------------------------------

import type { PosterPainter } from "./types";
import { TAU, glow, hsl, star } from "../fx";
import { edgeCurve, cutPieces, seeded, type PieceCut, type WorldId, WORLDS } from "../games/puzzle";

type Ctx = CanvasRenderingContext2D;

// --- little painting helpers ---------------------------------------------------

function lin(ctx: Ctx, x0: number, y0: number, x1: number, y1: number, stops: readonly (readonly [number, string])[]): CanvasGradient {
  const g = ctx.createLinearGradient(x0, y0, x1, y1);
  for (const [o, c] of stops) g.addColorStop(o, c);
  return g;
}

function rad(ctx: Ctx, x: number, y: number, r0: number, r1: number, stops: readonly (readonly [number, string])[]): CanvasGradient {
  const g = ctx.createRadialGradient(x, y, r0, x, y, r1);
  for (const [o, c] of stops) g.addColorStop(o, c);
  return g;
}

function circle(ctx: Ctx, x: number, y: number, r: number, fill: string | CanvasGradient): void {
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fill();
}

function ellipse(ctx: Ctx, x: number, y: number, rx: number, ry: number, rot: number, fill: string | CanvasGradient): void {
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, rot, 0, TAU);
  ctx.fill();
}

function poly(ctx: Ctx, pts: readonly number[], fill: string | CanvasGradient): void {
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.moveTo(pts[0], pts[1]);
  for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]);
  ctx.closePath();
  ctx.fill();
}

function roundRect(ctx: Ctx, x: number, y: number, w: number, h: number, r: number): void {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

/** A soft cloud of overlapping puffs. */
function cloud(ctx: Ctx, x: number, y: number, s: number, fill: string): void {
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.arc(x, y, 14 * s, 0, TAU);
  ctx.arc(x + 16 * s, y - 8 * s, 17 * s, 0, TAU);
  ctx.arc(x + 34 * s, y - 2 * s, 13 * s, 0, TAU);
  ctx.arc(x + 20 * s, y + 5 * s, 14 * s, 0, TAU);
  ctx.fill();
}

/** Wrap a moving x into [-m, 400 + m]. */
const wrap = (x: number, m = 40) => {
  const span = 400 + m * 2;
  return ((((x + m) % span) + span) % span) - m;
};

/** A fixed starfield: 90 stars from a seed, made once. */
const STARS: { x: number; y: number; r: number; p: number }[] = (() => {
  const r = seeded(4242);
  return Array.from({ length: 90 }, () => ({ x: r() * 400, y: r() * 300, r: 0.5 + r() * 1.4, p: r() * TAU }));
})();

// --- the worlds ------------------------------------------------------------------

function fish(ctx: Ctx, x: number, y: number, s: number, dir: number, body: string, fin: string, bands: boolean, wag: number): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(dir * s, s);
  // tail
  ctx.save();
  ctx.translate(-16, 0);
  ctx.rotate(wag);
  poly(ctx, [0, 0, -14, -11, -10, 0, -14, 11], fin);
  ctx.restore();
  // fins
  poly(ctx, [-4, -10, 6, -19, 10, -9], fin);
  poly(ctx, [-2, 9, 6, 16, 8, 8], fin);
  ellipse(ctx, 0, 0, 19, 11, 0, body);
  if (bands) {
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(0, 0, 19, 11, 0, 0, TAU);
    ctx.clip();
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(4, -12, 5, 24);
    ctx.fillRect(-9, -12, 5, 24);
    ctx.strokeStyle = "#2a1a1a";
    ctx.lineWidth = 1.2;
    ctx.strokeRect(4, -12, 5, 24);
    ctx.strokeRect(-9, -12, 5, 24);
    ctx.restore();
  }
  ellipse(ctx, 4, -5, 8, 3, -0.2, "rgba(255,255,255,0.35)");
  circle(ctx, 11, -2, 3.2, "#ffffff");
  circle(ctx, 11.8, -2, 1.8, "#1a1030");
  ctx.restore();
}

function paintReef(ctx: Ctx, t: number, live: number): void {
  ctx.fillStyle = lin(ctx, 0, 0, 0, 300, [[0, "#7ff0f6"], [0.4, "#26a9dc"], [1, "#0b3d88"]]);
  ctx.fillRect(0, 0, 400, 300);
  // light rays from the surface
  for (let i = 0; i < 5; i++) {
    const x = 40 + i * 85 + Math.sin(t * 0.6 + i) * 6;
    ctx.fillStyle = "rgba(255,255,255,0.08)";
    ctx.beginPath();
    ctx.moveTo(x - 12, 0);
    ctx.lineTo(x + 14, 0);
    ctx.lineTo(x + 60, 240);
    ctx.lineTo(x + 10, 240);
    ctx.closePath();
    ctx.fill();
  }
  // surface shimmer
  ctx.strokeStyle = "rgba(255,255,255,0.45)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (let x = 0; x <= 400; x += 10) ctx.lineTo(x, 8 + Math.sin(x * 0.06 + t * 2) * 3);
  ctx.stroke();
  // far reef
  ctx.fillStyle = "rgba(18,70,140,0.7)";
  ctx.beginPath();
  ctx.moveTo(0, 230);
  ctx.bezierCurveTo(40, 170, 80, 200, 120, 185);
  ctx.bezierCurveTo(170, 165, 220, 205, 270, 180);
  ctx.bezierCurveTo(320, 160, 360, 190, 400, 175);
  ctx.lineTo(400, 300);
  ctx.lineTo(0, 300);
  ctx.closePath();
  ctx.fill();
  // sand
  ctx.fillStyle = lin(ctx, 0, 235, 0, 300, [[0, "#ffe3a3"], [1, "#d9a85e"]]);
  ctx.beginPath();
  ctx.moveTo(0, 250);
  ctx.bezierCurveTo(90, 232, 180, 262, 260, 244);
  ctx.bezierCurveTo(320, 232, 370, 246, 400, 240);
  ctx.lineTo(400, 300);
  ctx.lineTo(0, 300);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = "rgba(170,120,60,0.35)";
  ctx.lineWidth = 1.5;
  for (let i = 0; i < 4; i++) {
    ctx.beginPath();
    ctx.moveTo(20 + i * 95, 272 + (i % 2) * 10);
    ctx.quadraticCurveTo(50 + i * 95, 266 + (i % 2) * 10, 80 + i * 95, 272 + (i % 2) * 10);
    ctx.stroke();
  }
  // seaweed
  const weeds: [number, number, string][] = [[24, 70, "#2fbf6b"], [44, 95, "#1f9e57"], [352, 85, "#36c977"], [378, 60, "#22a85c"]];
  ctx.lineCap = "round";
  weeds.forEach(([x, hgt, col], i) => {
    const sway = Math.sin(t * 1.8 + i) * (4 + 6 * live);
    ctx.strokeStyle = col;
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.moveTo(x, 262);
    ctx.bezierCurveTo(x - 14 + sway, 262 - hgt * 0.35, x + 14 + sway, 262 - hgt * 0.7, x + sway * 1.4, 262 - hgt);
    ctx.stroke();
  });
  // branching coral (pink)
  ctx.strokeStyle = "#ff5e8a";
  ctx.lineWidth = 9;
  const branch = (x: number, y: number, a: number, len: number, depth: number) => {
    const x2 = x + Math.cos(a) * len;
    const y2 = y + Math.sin(a) * len;
    ctx.lineWidth = 3 + depth * 2.5;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    if (depth > 0) {
      branch(x2, y2, a - 0.45, len * 0.72, depth - 1);
      branch(x2, y2, a + 0.4, len * 0.72, depth - 1);
    } else {
      circle(ctx, x2, y2, 4.5, "#ff9fbf");
    }
  };
  branch(92, 258, -Math.PI / 2, 26, 2);
  // fan coral (purple)
  ctx.save();
  ctx.translate(205, 256);
  ctx.fillStyle = lin(ctx, 0, -60, 0, 0, [[0, "#c18cff"], [1, "#7d3cd6"]]);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.arc(0, 0, 54, Math.PI * 1.08, Math.PI * 1.92);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,0.35)";
  ctx.lineWidth = 1.6;
  for (let i = 0; i < 7; i++) {
    const a = Math.PI * (1.12 + i * 0.12);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(Math.cos(a) * 50, Math.sin(a) * 50);
    ctx.stroke();
  }
  ctx.restore();
  // brain coral (orange dome)
  ellipse(ctx, 300, 258, 40, 26, 0, rad(ctx, 288, 244, 4, 44, [[0, "#ffcf7a"], [0.6, "#ff9a3c"], [1, "#d8611e"]]));
  ctx.strokeStyle = "rgba(150,60,10,0.45)";
  ctx.lineWidth = 2;
  for (let i = 0; i < 4; i++) {
    ctx.beginPath();
    ctx.ellipse(300, 262, 32 - i * 7, 18 - i * 4, 0, Math.PI, TAU);
    ctx.stroke();
  }
  // starfish + shells
  ctx.fillStyle = "#ff6a3d";
  star(ctx, 150, 276, 14, 6, 5);
  ctx.fill();
  circle(ctx, 150, 276, 3, "#ffb48a");
  ellipse(ctx, 250, 284, 9, 6, 0.3, "#fff0e0");
  ellipse(ctx, 358, 280, 7, 5, -0.4, "#ffd1e0");
  // fish
  const swim = (base: number, speed: number) => wrap(base + speed * t);
  fish(ctx, swim(110, 40), 120 + Math.sin(t * 2) * 4, 1.5, 1, "#ff8a1e", "#ff6a00", true, Math.sin(t * 9) * 0.35);
  fish(ctx, swim(300, -30), 80 + Math.sin(t * 1.6 + 1) * 5, 1.3, -1, "#2f6bff", "#ffd23c", false, Math.sin(t * 8 + 1) * 0.35);
  fish(ctx, swim(250, 55), 170 + Math.sin(t * 2.4 + 2) * 4, 1, 1, "#ffe14a", "#ffb800", false, Math.sin(t * 10 + 2) * 0.35);
  fish(ctx, swim(60, -45), 200 + Math.sin(t * 2 + 3) * 3, 0.8, -1, "#ff5fa8", "#c43c8a", false, Math.sin(t * 11) * 0.35);
  // turtle drifting
  const tx = swim(340, 18);
  ctx.save();
  ctx.translate(tx, 150 + Math.sin(t * 1.2) * 6);
  ellipse(ctx, 22, -2, 9, 7, 0, "#8fd07a");
  ellipse(ctx, -12, -14, 10, 4, -0.6, "#8fd07a");
  ellipse(ctx, -12, 14, 10, 4, 0.6, "#8fd07a");
  ellipse(ctx, 0, 0, 22, 16, 0, rad(ctx, -4, -6, 2, 24, [[0, "#b9e07a"], [1, "#3f8f3a"]]));
  ctx.strokeStyle = "rgba(30,80,30,0.5)";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(-14, 0);
  ctx.lineTo(14, 0);
  ctx.moveTo(0, -14);
  ctx.lineTo(0, 14);
  ctx.stroke();
  circle(ctx, 26, -4, 1.6, "#1a1030");
  ctx.restore();
  // bubbles
  for (let i = 0; i < 9; i++) {
    const bx = 30 + ((i * 47) % 360) + Math.sin(t * 2 + i) * 4;
    const by = 300 - ((i * 61 + t * (30 + i * 4)) % 320);
    ctx.strokeStyle = "rgba(255,255,255,0.7)";
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(bx, by, 3 + (i % 3) * 2, 0, TAU);
    ctx.stroke();
    circle(ctx, bx - 1, by - 1, 1, "rgba(255,255,255,0.9)");
  }
  if (live > 0) glow(ctx, 200, 140, 180, "rgba(160,255,255,0.25)", live);
}

function paintDino(ctx: Ctx, t: number, live: number): void {
  ctx.fillStyle = lin(ctx, 0, 0, 0, 210, [[0, "#7cc8ff"], [0.6, "#bfe6ff"], [1, "#ffd7a0"]]);
  ctx.fillRect(0, 0, 400, 300);
  glow(ctx, 318, 58, 70, "rgba(255,240,170,0.9)");
  circle(ctx, 318, 58, 22, "#fff2a8");
  // volcano
  ctx.fillStyle = lin(ctx, 0, 70, 0, 210, [[0, "#8a5a44"], [1, "#4e3328"]]);
  ctx.beginPath();
  ctx.moveTo(10, 210);
  ctx.lineTo(92, 78);
  ctx.lineTo(128, 78);
  ctx.lineTo(210, 210);
  ctx.closePath();
  ctx.fill();
  poly(ctx, [92, 78, 128, 78, 120, 92, 110, 86, 100, 94], "#ff6a1f");
  ctx.strokeStyle = "#ff8a2a";
  ctx.lineWidth = 4;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(104, 90);
  ctx.quadraticCurveTo(96, 120, 102, 140);
  ctx.moveTo(118, 90);
  ctx.quadraticCurveTo(128, 112, 122, 128);
  ctx.stroke();
  if (live > 0) glow(ctx, 110, 80, 50, "rgba(255,120,40,0.8)", live * (0.6 + 0.4 * Math.sin(t * 8)));
  for (let i = 0; i < 4; i++) {
    const k = (i / 4 + t * 0.25) % 1;
    circle(ctx, 110 + Math.sin(i * 2 + k * 3) * 10 + k * 20, 70 - k * 60, 9 + k * 14, `rgba(120,110,120,${0.55 * (1 - k)})`);
  }
  // hills
  ctx.fillStyle = "#3fae8a";
  ctx.beginPath();
  ctx.moveTo(0, 200);
  ctx.bezierCurveTo(100, 170, 160, 205, 240, 180);
  ctx.bezierCurveTo(300, 165, 360, 190, 400, 175);
  ctx.lineTo(400, 300);
  ctx.lineTo(0, 300);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = lin(ctx, 0, 200, 0, 300, [[0, "#8fd85a"], [1, "#4f9a35"]]);
  ctx.beginPath();
  ctx.moveTo(0, 225);
  ctx.bezierCurveTo(120, 205, 240, 235, 400, 210);
  ctx.lineTo(400, 300);
  ctx.lineTo(0, 300);
  ctx.closePath();
  ctx.fill();
  // lake
  ellipse(ctx, 70, 262, 56, 14, 0, lin(ctx, 0, 248, 0, 276, [[0, "#7fe0ff"], [1, "#2a8fd0"]]));
  ellipse(ctx, 60, 258, 20, 3, 0, "rgba(255,255,255,0.6)");
  // ferns
  const fern = (x: number, y: number, s: number) => {
    ctx.strokeStyle = "#6b4a2a";
    ctx.lineWidth = 5 * s;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + 4 * s, y - 30 * s, x, y - 55 * s);
    ctx.stroke();
    for (let i = 0; i < 5; i++) {
      const a = -Math.PI / 2 + (i - 2) * 0.55 + Math.sin(t * 1.5 + i) * 0.04;
      ellipse(ctx, x + Math.cos(a) * 18 * s, y - 55 * s + Math.sin(a) * 18 * s, 20 * s, 6 * s, a, i % 2 ? "#2f9e4a" : "#3cbf5a");
    }
  };
  fern(372, 238, 1);
  fern(160, 226, 0.75);
  // brachiosaurus
  ctx.save();
  ctx.translate(268, 222);
  ctx.fillStyle = "#4fae62";
  for (const lx of [-30, -12, 16, 32]) {
    roundRect(ctx, lx - 7, 6, 14, 34, 6);
    ctx.fill();
  }
  ctx.strokeStyle = "#5bbf6a";
  ctx.lineWidth = 14;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(-40, 0);
  ctx.quadraticCurveTo(-80, 10, -96, 30);
  ctx.stroke();
  ellipse(ctx, 0, 0, 50, 28, 0, rad(ctx, -10, -12, 4, 56, [[0, "#8ae08f"], [1, "#3f9e55"]]));
  ctx.save();
  ctx.translate(30, -10);
  ctx.rotate(Math.sin(t * 2.2) * 0.07 * (0.3 + live));
  ctx.strokeStyle = "#5bbf6a";
  ctx.lineWidth = 16;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.quadraticCurveTo(20, -50, 40, -95);
  ctx.stroke();
  ellipse(ctx, 50, -100, 18, 11, 0.2, "#5bbf6a");
  circle(ctx, 54, -104, 2.6, "#1a1030");
  ctx.strokeStyle = "#2f7a3e";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(58, -97, 6, 0.2, 1.2);
  ctx.stroke();
  ctx.restore();
  for (const [sx, sy, sr] of [[-20, -12, 6], [0, -18, 5], [18, -10, 6], [-8, 2, 4]] as const) circle(ctx, sx, sy, sr, "rgba(40,110,60,0.55)");
  ctx.restore();
  // t-rex (orange), roaring when alive
  ctx.save();
  ctx.translate(150, 250);
  ctx.fillStyle = "#e8692e";
  roundRect(ctx, -14, 0, 10, 24, 4);
  ctx.fill();
  roundRect(ctx, 6, 0, 10, 24, 4);
  ctx.fill();
  ctx.strokeStyle = "#f2793a";
  ctx.lineWidth = 12;
  ctx.beginPath();
  ctx.moveTo(-16, -4);
  ctx.quadraticCurveTo(-40, -2, -52, 12);
  ctx.stroke();
  ellipse(ctx, 0, -6, 24, 18, -0.3, rad(ctx, -6, -14, 2, 26, [[0, "#ffab6e"], [1, "#d8561e"]]));
  const jaw = live * (0.35 + 0.15 * Math.sin(t * 14));
  ctx.save();
  ctx.translate(18, -26);
  ellipse(ctx, 10, -2, 18, 10, -0.1, "#f2793a");
  circle(ctx, 14, -6, 2.6, "#1a1030");
  ctx.save();
  ctx.translate(-2, 4);
  ctx.rotate(jaw);
  ellipse(ctx, 12, 4, 16, 5, 0, "#d8561e");
  ctx.restore();
  ctx.fillStyle = "#ffffff";
  for (let i = 0; i < 3; i++) poly(ctx, [10 + i * 6, 5, 13 + i * 6, 5, 11.5 + i * 6, 9], "#ffffff");
  ctx.restore();
  ctx.strokeStyle = "#d8561e";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(12, -8);
  ctx.lineTo(20, -2);
  ctx.stroke();
  if (live > 0) {
    ctx.strokeStyle = `rgba(255,255,255,${0.8 * live})`;
    ctx.lineWidth = 3;
    for (let i = 0; i < 3; i++) {
      const r = 16 + i * 12 + ((t * 40) % 12);
      ctx.beginPath();
      ctx.arc(46, -22, r, -0.6, 0.6);
      ctx.stroke();
    }
  }
  ctx.restore();
  // nest + eggs
  ellipse(ctx, 222, 282, 30, 9, 0, "#8a5a2a");
  for (const [ex, c] of [[208, "#fff4d8"], [222, "#e6f7ff"], [236, "#fff0f4"]] as const) {
    ellipse(ctx, ex, 272, 8, 11, 0, c);
    circle(ctx, ex - 2, 268, 1.8, "rgba(120,160,80,0.7)");
    circle(ctx, ex + 3, 275, 1.4, "rgba(120,160,80,0.7)");
  }
  // pterodactyl
  const px = wrap(70 + t * 50, 60);
  const flap = Math.sin(t * 7) * 0.5;
  ctx.save();
  ctx.translate(px, 46 + Math.sin(t * 2) * 6);
  poly(ctx, [0, 0, -26, -10 - flap * 14, -8, 4], "#a05ac8");
  poly(ctx, [0, 0, 26, -10 - flap * 14, 8, 4], "#b86ee0");
  ellipse(ctx, 0, 2, 8, 5, 0, "#8a44b0");
  poly(ctx, [6, -2, 20, 2, 6, 4], "#ffb03a");
  ctx.restore();
}

function paintCastle(ctx: Ctx, t: number, live: number): void {
  ctx.fillStyle = lin(ctx, 0, 0, 0, 240, [[0, "#2c2170"], [0.45, "#b24a92"], [0.75, "#ff8a5a"], [1, "#ffd27a"]]);
  ctx.fillRect(0, 0, 400, 300);
  for (const s of STARS) {
    if (s.y > 120) continue;
    ctx.globalAlpha = 0.3 + 0.5 * (0.5 + 0.5 * Math.sin(t * 2 + s.p));
    circle(ctx, s.x, s.y, s.r * 0.8, "#ffffff");
  }
  ctx.globalAlpha = 1;
  glow(ctx, 200, 230, 140, "rgba(255,200,120,0.8)");
  circle(ctx, 200, 232, 46, "#ffe08a");
  cloud(ctx, wrap(40 + t * 6), 70, 1.1, "rgba(255,170,200,0.7)");
  cloud(ctx, wrap(290 + t * 4), 46, 0.9, "rgba(255,190,210,0.6)");
  // far hills
  ctx.fillStyle = "#6a3c8a";
  ctx.beginPath();
  ctx.moveTo(0, 215);
  ctx.bezierCurveTo(80, 190, 140, 220, 210, 205);
  ctx.bezierCurveTo(290, 188, 350, 210, 400, 196);
  ctx.lineTo(400, 300);
  ctx.lineTo(0, 300);
  ctx.closePath();
  ctx.fill();
  // castle hill
  ctx.fillStyle = lin(ctx, 0, 190, 0, 300, [[0, "#3f8a5a"], [1, "#1f5a3c"]]);
  ctx.beginPath();
  ctx.moveTo(0, 250);
  ctx.bezierCurveTo(90, 220, 140, 196, 200, 196);
  ctx.bezierCurveTo(260, 196, 310, 220, 400, 246);
  ctx.lineTo(400, 300);
  ctx.lineTo(0, 300);
  ctx.closePath();
  ctx.fill();
  // castle
  const stone = lin(ctx, 0, 90, 0, 205, [[0, "#f2e3d4"], [1, "#b8a090"]]);
  ctx.fillStyle = stone;
  ctx.fillRect(140, 128, 120, 74);
  for (let i = 0; i < 6; i++) ctx.fillRect(140 + i * 21, 120, 12, 10);
  const tower = (x: number, y: number, w: number, roof: string) => {
    ctx.fillStyle = stone;
    ctx.fillRect(x, y, w, 202 - y);
    poly(ctx, [x - 5, y + 2, x + w / 2, y - w * 1.15, x + w + 5, y + 2], roof);
    poly(ctx, [x + w / 2, y - w * 1.15, x + w + 5, y + 2, x + w / 2 + 4, y + 2], "rgba(0,0,0,0.18)");
    ctx.fillStyle = "#ffe27a";
    roundRect(ctx, x + w / 2 - 5, y + 16, 10, 16, 5);
    ctx.fill();
    // flag
    const fx = x + w / 2;
    const fy = y - w * 1.15;
    ctx.strokeStyle = "#5a3a2a";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(fx, fy);
    ctx.lineTo(fx, fy - 18);
    ctx.stroke();
    const wv = Math.sin(t * 6 + x) * 3;
    ctx.fillStyle = roof === "#e0475a" ? "#ffd24a" : "#ff6a8a";
    ctx.beginPath();
    ctx.moveTo(fx, fy - 18);
    ctx.quadraticCurveTo(fx + 8, fy - 16 + wv, fx + 16, fy - 13);
    ctx.lineTo(fx, fy - 9);
    ctx.closePath();
    ctx.fill();
  };
  tower(116, 96, 30, "#e0475a");
  tower(254, 96, 30, "#e0475a");
  tower(182, 62, 36, "#4a6fe0");
  // windows and gate
  ctx.fillStyle = "#ffe27a";
  for (const wx of [154, 236]) {
    roundRect(ctx, wx, 146, 10, 14, 5);
    ctx.fill();
  }
  ctx.fillStyle = "#5a3a2a";
  ctx.beginPath();
  ctx.moveTo(186, 202);
  ctx.lineTo(186, 172);
  ctx.arc(200, 172, 14, Math.PI, 0);
  ctx.lineTo(214, 202);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = "rgba(255,210,120,0.6)";
  ctx.lineWidth = 1.5;
  for (let i = 0; i < 4; i++) {
    ctx.beginPath();
    ctx.moveTo(190 + i * 7, 162);
    ctx.lineTo(190 + i * 7, 202);
    ctx.stroke();
  }
  // path
  ctx.fillStyle = "#f1d7a6";
  ctx.beginPath();
  ctx.moveTo(188, 202);
  ctx.bezierCurveTo(170, 240, 250, 250, 210, 300);
  ctx.lineTo(260, 300);
  ctx.bezierCurveTo(290, 250, 210, 236, 212, 202);
  ctx.closePath();
  ctx.fill();
  // trees
  for (const [x, y, s] of [[40, 250, 1.1], [80, 236, 0.9], [330, 240, 1], [370, 252, 1.2]] as const) {
    ctx.fillStyle = "#5a3a2a";
    ctx.fillRect(x - 3 * s, y, 6 * s, 16 * s);
    circle(ctx, x, y - 6 * s, 16 * s, "#2f7a4a");
    circle(ctx, x - 6 * s, y - 12 * s, 9 * s, "#3f9a5a");
  }
  // fireworks
  if (live > 0) {
    const spots: [number, number, number][] = [[80, 60, 330], [200, 34, 50], [320, 70, 190], [130, 100, 280], [270, 30, 120]];
    spots.forEach(([x, y, hue], k) => {
      const ph = (t * 0.7 + k * 0.21) % 1;
      if (ph < 0.18) {
        const rise = ph / 0.18;
        circle(ctx, x, y + 120 * (1 - rise), 2, `rgba(255,240,200,${live})`);
        return;
      }
      const p = (ph - 0.18) / 0.82;
      const r = 6 + p * 36;
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * TAU + k;
        circle(ctx, x + Math.cos(a) * r, y + Math.sin(a) * r + p * p * 10, 2.4 * (1 - p) + 0.6, hsl(hue + (i % 3) * 20, 100, 68, live * (1 - p)));
      }
      glow(ctx, x, y, 30 * (1 - p) + 4, hsl(hue, 100, 75, 0.7), live * (1 - p));
    });
  }
}

function paintSpace(ctx: Ctx, t: number, live: number): void {
  ctx.fillStyle = lin(ctx, 0, 0, 400, 300, [[0, "#0a0a2e"], [0.6, "#1d1655"], [1, "#2e1a5e"]]);
  ctx.fillRect(0, 0, 400, 300);
  glow(ctx, 300, 220, 160, "rgba(255,80,180,0.28)");
  glow(ctx, 90, 70, 140, "rgba(80,200,255,0.22)");
  for (const s of STARS) {
    ctx.globalAlpha = 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(t * 2.5 + s.p));
    circle(ctx, s.x, s.y, s.r, "#ffffff");
  }
  ctx.globalAlpha = 1;
  // ringed planet
  ctx.save();
  ctx.translate(76, 238);
  ctx.strokeStyle = "rgba(255,220,180,0.8)";
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.ellipse(0, 0, 108, 24, -0.25, Math.PI, TAU);
  ctx.stroke();
  circle(ctx, 0, 0, 66, rad(ctx, -22, -26, 6, 72, [[0, "#ffd0a0"], [0.6, "#ff8a6a"], [1, "#a83a6a"]]));
  ctx.save();
  ctx.beginPath();
  ctx.arc(0, 0, 66, 0, TAU);
  ctx.clip();
  ctx.fillStyle = "rgba(255,255,255,0.16)";
  ctx.fillRect(-70, -26, 140, 10);
  ctx.fillRect(-70, 4, 140, 14);
  ctx.fillRect(-70, 34, 140, 6);
  ctx.restore();
  ctx.beginPath();
  ctx.ellipse(0, 0, 108, 24, -0.25, 0, Math.PI);
  ctx.stroke();
  ctx.restore();
  // moon
  circle(ctx, 344, 56, 24, rad(ctx, 336, 48, 3, 26, [[0, "#ffffff"], [1, "#b8b8d8"]]));
  circle(ctx, 336, 50, 5, "rgba(120,120,160,0.4)");
  circle(ctx, 352, 64, 4, "rgba(120,120,160,0.4)");
  circle(ctx, 348, 44, 2.5, "rgba(120,120,160,0.4)");
  // comet
  ctx.strokeStyle = lin(ctx, 300, 120, 380, 160, [[0, "rgba(160,220,255,0)"], [1, "rgba(200,240,255,0.9)"]]);
  ctx.lineWidth = 4;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(300, 120);
  ctx.lineTo(372, 152);
  ctx.stroke();
  circle(ctx, 374, 153, 4, "#ffffff");
  // station
  ctx.save();
  ctx.translate(232, 132);
  ctx.rotate(0.15 + t * 0.35 * live);
  ctx.fillStyle = "#9aa6c8";
  ctx.fillRect(-92, -3, 184, 6);
  for (const side of [-1, 1]) {
    for (let k = 0; k < 2; k++) {
      const px = side * (54 + k * 26);
      ctx.fillStyle = lin(ctx, 0, -22, 0, 22, [[0, "#4ab0ff"], [1, "#1a5ad8"]]);
      ctx.fillRect(px - 11, -24, 22, 48);
      ctx.strokeStyle = "rgba(220,240,255,0.7)";
      ctx.lineWidth = 1;
      ctx.strokeRect(px - 11, -24, 22, 48);
      ctx.beginPath();
      ctx.moveTo(px, -24);
      ctx.lineTo(px, 24);
      ctx.moveTo(px - 11, 0);
      ctx.lineTo(px + 11, 0);
      ctx.stroke();
    }
  }
  ctx.strokeStyle = "#e8ecf8";
  ctx.lineWidth = 9;
  ctx.beginPath();
  ctx.arc(0, 0, 32, 0, TAU);
  ctx.stroke();
  ctx.strokeStyle = "#b0bad8";
  ctx.lineWidth = 3;
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU + 0.78;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * 12, Math.sin(a) * 12);
    ctx.lineTo(Math.cos(a) * 30, Math.sin(a) * 30);
    ctx.stroke();
  }
  circle(ctx, 0, 0, 14, rad(ctx, -4, -4, 1, 15, [[0, "#ffffff"], [1, "#c8d0ea"]]));
  circle(ctx, 0, 0, 7, "#3ad0ff");
  circle(ctx, -2, -2, 2.5, "#ffffff");
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU;
    const on = Math.sin(t * 5 + i * 1.7) > 0 || live === 0;
    circle(ctx, Math.cos(a) * 32, Math.sin(a) * 32, 2.6, on ? (i % 2 ? "#ff4a6a" : "#5aff8a") : "#555a70");
  }
  ctx.restore();
  // astronaut
  ctx.save();
  ctx.translate(120, 78 + Math.sin(t * 1.4) * 5);
  ctx.rotate(-0.3 + Math.sin(t) * 0.1);
  ctx.strokeStyle = "rgba(220,230,255,0.6)";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(8, 10);
  ctx.bezierCurveTo(40, 40, 70, 20, 90, 50);
  ctx.stroke();
  ctx.fillStyle = "#f4f6ff";
  roundRect(ctx, -11, -2, 22, 26, 8);
  ctx.fill();
  roundRect(ctx, -16, 0, 7, 16, 3);
  ctx.fill();
  roundRect(ctx, 9, 0, 7, 16, 3);
  ctx.fill();
  circle(ctx, 0, -12, 13, "#f4f6ff");
  ellipse(ctx, 1, -12, 9, 7, 0, lin(ctx, -8, -18, 8, -6, [[0, "#ffd27a"], [1, "#4a6fe0"]]));
  ellipse(ctx, -3, -15, 3, 1.6, -0.5, "rgba(255,255,255,0.8)");
  ctx.fillStyle = "#ff6a3d";
  ctx.fillRect(-5, 6, 10, 5);
  ctx.restore();
  // rocket
  const rx = live > 0 ? wrap(330 + t * 70, 60) : 330;
  const ry = 236 - (rx - 330) * 0.18;
  ctx.save();
  ctx.translate(rx, ry);
  ctx.rotate(-0.95);
  const flame = 10 + (live > 0 ? 8 + Math.sin(t * 30) * 4 : 4);
  poly(ctx, [-7, 22, 0, 22 + flame * 1.6, 7, 22], "#ffb83a");
  poly(ctx, [-4, 22, 0, 22 + flame, 4, 22], "#fff3a0");
  ctx.fillStyle = lin(ctx, -10, 0, 10, 0, [[0, "#d0d6ee"], [0.4, "#ffffff"], [1, "#a8b0d0"]]);
  ctx.beginPath();
  ctx.moveTo(0, -30);
  ctx.quadraticCurveTo(12, -12, 10, 22);
  ctx.lineTo(-10, 22);
  ctx.quadraticCurveTo(-12, -12, 0, -30);
  ctx.closePath();
  ctx.fill();
  poly(ctx, [0, -30, 7, -18, -7, -18], "#ff4a5a");
  poly(ctx, [-10, 10, -18, 26, -10, 22], "#ff4a5a");
  poly(ctx, [10, 10, 18, 26, 10, 22], "#ff4a5a");
  circle(ctx, 0, -4, 5, "#3ad0ff");
  circle(ctx, -1.5, -5.5, 1.6, "#ffffff");
  ctx.restore();
}

function paintFarm(ctx: Ctx, t: number, live: number): void {
  ctx.fillStyle = lin(ctx, 0, 0, 0, 180, [[0, "#5cc4ff"], [1, "#d6f2ff"]]);
  ctx.fillRect(0, 0, 400, 300);
  // sun
  ctx.save();
  ctx.translate(58, 50);
  ctx.rotate(t * 0.6 * live);
  ctx.fillStyle = "rgba(255,220,80,0.8)";
  for (let i = 0; i < 10; i++) {
    ctx.rotate(TAU / 10);
    poly(ctx, [-4, -30, 0, -42, 4, -30], "rgba(255,210,60,0.9)");
  }
  ctx.restore();
  circle(ctx, 58, 50, 24, rad(ctx, 52, 44, 2, 26, [[0, "#fff6b0"], [1, "#ffc83a"]]));
  cloud(ctx, wrap(130 + t * 8), 44, 1.1, "rgba(255,255,255,0.95)");
  cloud(ctx, wrap(300 + t * 5), 70, 0.8, "rgba(255,255,255,0.9)");
  // back hills
  ctx.fillStyle = "#9be07a";
  ctx.beginPath();
  ctx.moveTo(0, 170);
  ctx.bezierCurveTo(80, 130, 160, 160, 220, 150);
  ctx.bezierCurveTo(300, 135, 350, 150, 400, 140);
  ctx.lineTo(400, 300);
  ctx.lineTo(0, 300);
  ctx.closePath();
  ctx.fill();
  // field stripes on the back hill
  ctx.save();
  ctx.clip();
  ctx.strokeStyle = "rgba(230,200,80,0.55)";
  ctx.lineWidth = 6;
  for (let i = 0; i < 8; i++) {
    ctx.beginPath();
    ctx.moveTo(250 + i * 20, 140);
    ctx.lineTo(220 + i * 26, 200);
    ctx.stroke();
  }
  ctx.restore();
  // windmill
  poly(ctx, [80, 196, 86, 110, 98, 110, 104, 196], lin(ctx, 80, 0, 104, 0, [[0, "#ffffff"], [1, "#d0d4e4"]]));
  poly(ctx, [82, 112, 92, 96, 102, 112], "#d8423a");
  ctx.save();
  ctx.translate(92, 108);
  ctx.rotate(0.3 + t * 2.2 * (0.25 + live));
  for (let i = 0; i < 4; i++) {
    ctx.rotate(TAU / 4);
    ctx.fillStyle = "#f6efe0";
    ctx.fillRect(-3, -44, 6, 40);
    ctx.fillStyle = "#e8b04a";
    ctx.fillRect(3, -44, 10, 30);
  }
  ctx.restore();
  circle(ctx, 92, 108, 4, "#5a3a2a");
  // front hill
  ctx.fillStyle = lin(ctx, 0, 190, 0, 300, [[0, "#6ccf4a"], [1, "#3e9a30"]]);
  ctx.beginPath();
  ctx.moveTo(0, 210);
  ctx.bezierCurveTo(120, 190, 260, 215, 400, 196);
  ctx.lineTo(400, 300);
  ctx.lineTo(0, 300);
  ctx.closePath();
  ctx.fill();
  // silo
  ctx.fillStyle = lin(ctx, 286, 0, 316, 0, [[0, "#c8d4e8"], [0.5, "#f0f4fa"], [1, "#9aa8c4"]]);
  ctx.fillRect(286, 112, 30, 92);
  ctx.beginPath();
  ctx.arc(301, 112, 15, Math.PI, 0);
  ctx.fill();
  ctx.strokeStyle = "rgba(90,100,130,0.35)";
  ctx.lineWidth = 1.5;
  for (let i = 0; i < 4; i++) {
    ctx.beginPath();
    ctx.moveTo(286, 130 + i * 18);
    ctx.lineTo(316, 130 + i * 18);
    ctx.stroke();
  }
  // barn
  ctx.fillStyle = lin(ctx, 0, 120, 0, 206, [[0, "#ef5a4a"], [1, "#b8302a"]]);
  ctx.beginPath();
  ctx.moveTo(196, 206);
  ctx.lineTo(196, 150);
  ctx.lineTo(210, 128);
  ctx.lineTo(240, 114);
  ctx.lineTo(270, 128);
  ctx.lineTo(284, 150);
  ctx.lineTo(284, 206);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 4;
  ctx.lineJoin = "round";
  ctx.stroke();
  ctx.fillStyle = "#7a2a24";
  ctx.fillRect(222, 166, 36, 40);
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 3;
  ctx.strokeRect(222, 166, 36, 40);
  ctx.beginPath();
  ctx.moveTo(222, 166);
  ctx.lineTo(258, 206);
  ctx.moveTo(258, 166);
  ctx.lineTo(222, 206);
  ctx.stroke();
  ctx.fillStyle = "#ffe27a";
  ctx.fillRect(232, 134, 16, 14);
  ctx.strokeRect(232, 134, 16, 14);
  // fence
  ctx.fillStyle = "#f4e8d0";
  for (let x = 6; x < 400; x += 26) ctx.fillRect(x, 218, 6, 26);
  ctx.fillRect(0, 224, 400, 5);
  ctx.fillRect(0, 236, 400, 5);
  // cow
  const bob = Math.sin(t * 4) * 2 * live;
  ctx.save();
  ctx.translate(150, 258 + bob);
  ctx.fillStyle = "#f8f8f8";
  for (const lx of [-20, -8, 10, 22]) ctx.fillRect(lx - 3, 6, 7, 18);
  ellipse(ctx, 0, 0, 30, 17, 0, "#ffffff");
  ellipse(ctx, -10, -4, 8, 6, 0.4, "#2a2030");
  ellipse(ctx, 12, 4, 7, 5, -0.3, "#2a2030");
  ellipse(ctx, 34, -10, 12, 10, 0, "#ffffff");
  ellipse(ctx, 40, -5, 8, 6, 0, "#ffb0c0");
  circle(ctx, 31, -14, 2, "#1a1030");
  poly(ctx, [28, -20, 24, -28, 32, -22], "#e8d8b0");
  ctx.restore();
  // pig
  ctx.save();
  ctx.translate(336, 266);
  ellipse(ctx, 0, 0, 22, 15, 0, rad(ctx, -6, -6, 2, 24, [[0, "#ffd0dc"], [1, "#f08aa8"]]));
  ellipse(ctx, 20, -2, 7, 6, 0, "#ff9ab4");
  circle(ctx, 19, -3, 1.2, "#a84a6a");
  circle(ctx, 22, -1, 1.2, "#a84a6a");
  circle(ctx, 12, -7, 1.8, "#1a1030");
  poly(ctx, [6, -13, 10, -20, 13, -12], "#f08aa8");
  ctx.restore();
  // chickens
  [[54, 270], [86, 278]].forEach(([cx, cy], i) => {
    const hop = Math.abs(Math.sin(t * 6 + i * 1.3)) * 6 * live;
    ctx.save();
    ctx.translate(cx, cy - hop);
    ellipse(ctx, 0, 0, 10, 8, 0, "#ffffff");
    circle(ctx, 8, -8, 5, "#ffffff");
    poly(ctx, [7, -14, 9, -17, 11, -13], "#ff3a3a");
    poly(ctx, [12, -8, 17, -7, 12, -5], "#ffb03a");
    circle(ctx, 9, -9, 1.2, "#1a1030");
    ctx.restore();
  });
  // sunflowers
  for (const [sx, sy] of [[380, 226], [362, 236]] as const) {
    ctx.strokeStyle = "#3e9a30";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(sx, sy + 60);
    ctx.stroke();
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * TAU;
      ellipse(ctx, sx + Math.cos(a) * 8, sy + Math.sin(a) * 8, 6, 3, a, "#ffd23c");
    }
    circle(ctx, sx, sy, 5, "#7a4a1a");
  }
}

function paintPirate(ctx: Ctx, t: number, live: number): void {
  ctx.fillStyle = lin(ctx, 0, 0, 0, 170, [[0, "#3ec6f0"], [1, "#ffe9b5"]]);
  ctx.fillRect(0, 0, 400, 300);
  glow(ctx, 330, 64, 70, "rgba(255,240,170,0.9)");
  circle(ctx, 330, 64, 24, "#fff2a8");
  cloud(ctx, wrap(60 + t * 6), 50, 1, "rgba(255,255,255,0.9)");
  // gulls
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 2;
  for (let i = 0; i < 3; i++) {
    const gx = wrap(160 + i * 40 + t * 30 * (live > 0 ? 1 : 0.4));
    const gy = 40 + i * 12 + Math.sin(t * 2 + i) * 3;
    const f = Math.sin(t * 8 + i) * 3;
    ctx.beginPath();
    ctx.moveTo(gx - 8, gy - f);
    ctx.quadraticCurveTo(gx - 4, gy - 5, gx, gy);
    ctx.quadraticCurveTo(gx + 4, gy - 5, gx + 8, gy - f);
    ctx.stroke();
  }
  // far island
  ellipse(ctx, 70, 172, 50, 10, 0, "#5ab06a");
  // sea
  ctx.fillStyle = lin(ctx, 0, 168, 0, 300, [[0, "#22b5d8"], [1, "#0a5088"]]);
  ctx.fillRect(0, 170, 400, 130);
  ctx.strokeStyle = "rgba(255,255,255,0.45)";
  ctx.lineWidth = 2;
  for (let r = 0; r < 4; r++) {
    ctx.beginPath();
    for (let x = 0; x <= 400; x += 8) ctx.lineTo(x, 186 + r * 26 + Math.sin(x * 0.05 + t * 2 + r) * 3);
    ctx.stroke();
  }
  // island with palm
  ctx.fillStyle = lin(ctx, 0, 228, 0, 300, [[0, "#ffe3a3"], [1, "#e0b46a"]]);
  ctx.beginPath();
  ctx.moveTo(240, 300);
  ctx.bezierCurveTo(260, 236, 330, 226, 400, 232);
  ctx.lineTo(400, 300);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = "#8a5a2a";
  ctx.lineWidth = 8;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(350, 252);
  ctx.quadraticCurveTo(340, 200, 360, 150);
  ctx.stroke();
  for (let i = 0; i < 6; i++) {
    const a = -Math.PI / 2 + (i - 2.5) * 0.6 + Math.sin(t * 1.4 + i) * 0.05;
    ellipse(ctx, 360 + Math.cos(a) * 24, 150 + Math.sin(a) * 18 + 8, 28, 7, a, i % 2 ? "#2fae5a" : "#3fc46a");
  }
  circle(ctx, 356, 158, 5, "#7a4a1a");
  circle(ctx, 364, 160, 5, "#7a4a1a");
  // parrot on the palm
  const flapP = live > 0 ? Math.sin(t * 10) * 0.6 : 0;
  ctx.save();
  ctx.translate(336, 176);
  ellipse(ctx, 0, 0, 7, 11, 0.2, "#ff3a3a");
  ctx.save();
  ctx.rotate(-0.3 - flapP);
  ellipse(ctx, 4, 2, 4, 10, 0.3, "#3a7aff");
  ctx.restore();
  circle(ctx, -1, -12, 6, "#ff3a3a");
  poly(ctx, [-6, -12, -11, -9, -6, -8], "#ffd23c");
  circle(ctx, 0, -13, 1.4, "#1a1030");
  poly(ctx, [2, 10, 6, 24, -2, 11], "#ffd23c");
  ctx.restore();
  // treasure chest
  ctx.save();
  ctx.translate(318, 262);
  glow(ctx, 0, -10, 34, "rgba(255,220,90,0.8)", 0.6 + 0.4 * live);
  ctx.fillStyle = "#8a4a1a";
  ctx.fillRect(-20, -12, 40, 24);
  ctx.fillStyle = "#6a3410";
  ctx.beginPath();
  ctx.moveTo(-20, -12);
  ctx.lineTo(-16, -30);
  ctx.lineTo(18, -30);
  ctx.lineTo(20, -12);
  ctx.closePath();
  ctx.fill();
  for (let i = 0; i < 5; i++) circle(ctx, -12 + i * 6, -13 - (i % 2) * 3, 4, "#ffd23c");
  ctx.fillStyle = "#ffcc33";
  ctx.fillRect(-20, -2, 40, 3);
  ctx.fillRect(-2, -12, 4, 24);
  if (live > 0) {
    for (let i = 0; i < 4; i++) {
      const a = t * 2 + (i / 4) * TAU;
      ctx.fillStyle = `rgba(255,250,200,${live})`;
      star(ctx, Math.cos(a) * 26, -14 + Math.sin(a) * 16, 5, 2, 4);
      ctx.fill();
    }
  }
  ctx.restore();
  // ship
  const rock = Math.sin(t * 1.6) * (0.03 + 0.05 * live);
  ctx.save();
  ctx.translate(140, 214 + Math.sin(t * 1.6 + 1) * 2);
  ctx.rotate(rock);
  ctx.strokeStyle = "#5a3a2a";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(-14, 0);
  ctx.lineTo(-14, -110);
  ctx.moveTo(26, 0);
  ctx.lineTo(26, -86);
  ctx.stroke();
  const sail = (x: number, top: number, w: number, hgt: number) => {
    ctx.fillStyle = lin(ctx, x - w / 2, 0, x + w / 2, 0, [[0, "#fff8e8"], [1, "#e8dcc4"]]);
    ctx.beginPath();
    ctx.moveTo(x - w / 2, top);
    ctx.quadraticCurveTo(x, top + 6, x + w / 2, top);
    ctx.quadraticCurveTo(x + w / 2 + 8, top + hgt / 2, x + w / 2, top + hgt);
    ctx.quadraticCurveTo(x, top + hgt + 6, x - w / 2, top + hgt);
    ctx.quadraticCurveTo(x - w / 2 + 6, top + hgt / 2, x - w / 2, top);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#e0475a";
    ctx.fillRect(x - w / 2 + 2, top + hgt * 0.45, w - 2, 6);
  };
  sail(-14, -100, 52, 42);
  sail(-14, -54, 60, 36);
  sail(26, -78, 40, 34);
  ctx.fillStyle = "#1a1a2a";
  const fw = Math.sin(t * 6) * 2;
  ctx.beginPath();
  ctx.moveTo(-14, -110);
  ctx.lineTo(4, -106 + fw);
  ctx.lineTo(-14, -100);
  ctx.closePath();
  ctx.fill();
  circle(ctx, -8, -105, 1.8, "#ffffff");
  ctx.fillStyle = lin(ctx, 0, -14, 0, 22, [[0, "#9a5a2a"], [1, "#5a3010"]]);
  ctx.beginPath();
  ctx.moveTo(-70, -10);
  ctx.lineTo(70, -14);
  ctx.quadraticCurveTo(60, 18, 40, 22);
  ctx.lineTo(-50, 22);
  ctx.quadraticCurveTo(-66, 14, -70, -10);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "#ffd23c";
  ctx.fillRect(-66, -6, 132, 4);
  for (let i = 0; i < 5; i++) circle(ctx, -40 + i * 20, 6, 3.6, "#2a1a10");
  ctx.restore();
  // rocks + foreground waves
  ellipse(ctx, 22, 286, 30, 16, 0, "#6a7488");
  ellipse(ctx, 14, 280, 12, 6, 0, "rgba(255,255,255,0.25)");
  ctx.strokeStyle = "rgba(255,255,255,0.85)";
  ctx.lineWidth = 3;
  for (let i = 0; i < 5; i++) {
    const wx = wrap(i * 90 + t * 24);
    ctx.beginPath();
    ctx.arc(wx, 292, 10, Math.PI * 1.1, Math.PI * 1.9);
    ctx.stroke();
  }
}

/**
 * Paint a world into 400 x 300 units (the caller scales). t = 0, live = 0 is
 * the still picture the puzzle is cut from.
 */
export function paintWorld(ctx: Ctx, world: WorldId, t: number, live: number): void {
  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  switch (world) {
    case "reef":
      paintReef(ctx, t, live);
      break;
    case "dino":
      paintDino(ctx, t, live);
      break;
    case "castle":
      paintCastle(ctx, t, live);
      break;
    case "space":
      paintSpace(ctx, t, live);
      break;
    case "farm":
      paintFarm(ctx, t, live);
      break;
    case "pirate":
      paintPirate(ctx, t, live);
      break;
  }
  ctx.restore();
}

/** Each world's own colour, for its map coin and the room around the frame. */
export const WORLD_HUE: Record<WorldId, number> = {
  reef: 192,
  dino: 118,
  castle: 300,
  space: 252,
  farm: 44,
  pirate: 24,
};

/** A small glyph of a world on a glossy coin, for the world map. */
export function drawWorldIcon(ctx: Ctx, world: WorldId, x: number, y: number, r: number, dim: boolean): void {
  const hue = WORLD_HUE[world];
  ctx.save();
  ctx.translate(x, y);
  circle(ctx, 0, 0, r, rad(ctx, -r * 0.35, -r * 0.4, r * 0.1, r * 1.05, [[0, hsl(hue, dim ? 10 : 90, dim ? 60 : 78)], [0.6, hsl(hue, dim ? 10 : 80, dim ? 42 : 55)], [1, hsl(hue, dim ? 10 : 75, dim ? 28 : 34)]]));
  ctx.scale(r / 20, r / 20);
  const ink = dim ? "rgba(255,255,255,0.45)" : "#ffffff";
  switch (world) {
    case "reef":
      poly(ctx, [-12, 0, -18, -6, -18, 6], ink);
      ellipse(ctx, 2, 0, 12, 7, 0, ink);
      circle(ctx, 8, -1.5, 1.6, hsl(hue, 80, 30));
      break;
    case "dino":
      ellipse(ctx, -2, 6, 11, 6, 0, ink);
      ctx.strokeStyle = ink;
      ctx.lineWidth = 4.5;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(4, 2);
      ctx.quadraticCurveTo(8, -6, 9, -12);
      ctx.moveTo(-10, 6);
      ctx.lineTo(-16, 10);
      ctx.stroke();
      ellipse(ctx, 11, -12, 4.5, 3, 0, ink);
      break;
    case "castle":
      ctx.fillStyle = ink;
      ctx.fillRect(-10, -4, 20, 16);
      poly(ctx, [-13, -4, -6, -16, 1, -4], ink);
      poly(ctx, [-1, -4, 6, -16, 13, -4], ink);
      ctx.fillStyle = hsl(hue, 70, 35);
      ctx.fillRect(-3, 4, 6, 8);
      break;
    case "space":
      circle(ctx, 0, 0, 8, ink);
      ctx.strokeStyle = ink;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.ellipse(0, 0, 15, 4.5, -0.4, 0, TAU);
      ctx.stroke();
      break;
    case "farm":
      poly(ctx, [-11, 12, -11, -2, 0, -12, 11, -2, 11, 12], ink);
      ctx.strokeStyle = hsl(hue, 70, 40);
      ctx.lineWidth = 2;
      ctx.strokeRect(-5, 2, 10, 10);
      ctx.beginPath();
      ctx.moveTo(-5, 2);
      ctx.lineTo(5, 12);
      ctx.moveTo(5, 2);
      ctx.lineTo(-5, 12);
      ctx.stroke();
      break;
    case "pirate":
      poly(ctx, [-13, 6, 13, 6, 9, 12, -9, 12], ink);
      poly(ctx, [-1, 4, -1, -14, 10, 2], ink);
      poly(ctx, [-3, 4, -3, -10, -11, 2], ink);
      break;
  }
  ctx.restore();
  // gloss
  ctx.fillStyle = "rgba(255,255,255,0.4)";
  ctx.beginPath();
  ctx.ellipse(x - r * 0.35, y - r * 0.45, r * 0.38, r * 0.2, -0.5, 0, TAU);
  ctx.fill();
}

// --- the jigsaw cut -------------------------------------------------------------

/**
 * Trace one jigsaw piece whose cell is (x, y, cw, ch) into a context or a
 * Path2D. Tabs reach out by TAB_REACH x the shorter cell side.
 */
export function tracePiece(p: CanvasPath, x: number, y: number, cw: number, ch: number, cut: PieceCut): void {
  const m = Math.min(cw, ch);
  const side = (sx: number, sy: number, ux: number, uy: number, len: number, nx: number, ny: number, dir: PieceCut["top"]) => {
    for (const [a, b, c, d, e, f] of edgeCurve(dir)) {
      p.bezierCurveTo(
        sx + ux * a * len + nx * b * m,
        sy + uy * a * len + ny * b * m,
        sx + ux * c * len + nx * d * m,
        sy + uy * c * len + ny * d * m,
        sx + ux * e * len + nx * f * m,
        sy + uy * e * len + ny * f * m,
      );
    }
  };
  p.moveTo(x, y);
  side(x, y, 1, 0, cw, 0, -1, cut.top);
  side(x + cw, y, 0, 1, ch, 1, 0, cut.right);
  side(x + cw, y + ch, -1, 0, cw, 0, 1, cut.bottom);
  side(x, y + ch, 0, -1, ch, -1, 0, cut.left);
  p.closePath();
}

// --- the poster -------------------------------------------------------------------

const POSTER_CUT = cutPieces(4, 3, seeded(11));

export const paint: PosterPainter = (ctx, w, h, t) => {
  // Room: deep teal with light rays and floating bokeh.
  ctx.fillStyle = lin(ctx, 0, 0, w, h, [[0, "#0e6f8a"], [0.55, "#0b3f6a"], [1, "#0a1f3e"]]);
  ctx.fillRect(0, 0, w, h);
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  for (let i = 0; i < 5; i++) {
    const a = -0.9 + i * 0.22 + Math.sin(t * 0.4 + i) * 0.03;
    ctx.fillStyle = "rgba(160,255,240,0.05)";
    ctx.beginPath();
    ctx.moveTo(w * 0.85, -h * 0.1);
    ctx.lineTo(w * 0.85 + Math.cos(a + Math.PI / 2) * h * 1.4 - 30, Math.sin(a + Math.PI / 2) * h * 1.4);
    ctx.lineTo(w * 0.85 + Math.cos(a + Math.PI / 2) * h * 1.4 + 30, Math.sin(a + Math.PI / 2) * h * 1.4);
    ctx.closePath();
    ctx.fill();
  }
  for (let i = 0; i < 14; i++) {
    const s = STARS[i];
    glow(ctx, (s.x / 400) * w, ((s.y / 300) * h * 0.7 + t * 8 * (1 + (i % 3))) % (h * 0.7), 6 + (i % 4) * 4, "rgba(150,255,230,0.5)", 0.5 + 0.5 * Math.sin(t * 2 + s.p));
  }
  ctx.restore();

  // The hero: a tilted puzzle of the reef with two pieces lifted out.
  const scale = Math.min((w * 0.66) / 400, (h * 0.42) / 300);
  const cx = w * 0.5;
  const cy = h * 0.4;
  const cw = 100;
  const ch = 100;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-0.07);
  ctx.scale(scale, scale);
  ctx.translate(-200, -150);
  // frame
  ctx.fillStyle = "rgba(0,0,0,0.35)";
  roundRect(ctx, -10, 0, 420, 320, 22);
  ctx.fill();
  ctx.fillStyle = lin(ctx, 0, -16, 0, 316, [[0, "#ffe08a"], [0.5, "#e0a03a"], [1, "#9a5a1a"]]);
  roundRect(ctx, -14, -14, 428, 328, 22);
  ctx.fill();
  ctx.save();
  roundRect(ctx, 0, 0, 400, 300, 8);
  ctx.clip();
  paintWorld(ctx, "reef", t, 0);
  ctx.restore();
  // Two pieces with fish on them, floating up out of their holes.
  const lifted = [5, 6];
  for (const i of lifted) {
    const c = POSTER_CUT[i];
    ctx.beginPath();
    tracePiece(ctx, c.col * cw, c.row * ch, cw, ch, c);
    ctx.fillStyle = "rgba(4,30,60,0.78)";
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.35)";
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  // the lifted pieces, floating up and out
  lifted.forEach((i, k) => {
    const c = POSTER_CUT[i];
    const hx = c.col * cw + cw / 2;
    const hy = c.row * ch + ch / 2;
    const dx = k === 0 ? -40 : 44;
    const dy = k === 0 ? -228 + Math.sin(t * 1.6) * 8 : -200 + Math.sin(t * 1.6 + 1.5) * 8;
    const rot = k === 0 ? -0.2 + Math.sin(t) * 0.05 : 0.26 + Math.sin(t + 1) * 0.05;
    ctx.save();
    ctx.translate(hx + dx, hy + dy);
    ctx.rotate(rot);
    ctx.scale(1.12, 1.12);
    ctx.translate(-hx, -hy);
    ctx.save();
    ctx.translate(10, 16);
    ctx.beginPath();
    tracePiece(ctx, c.col * cw, c.row * ch, cw, ch, c);
    ctx.fillStyle = "rgba(0,10,30,0.4)";
    ctx.fill();
    ctx.restore();
    ctx.save();
    ctx.beginPath();
    tracePiece(ctx, c.col * cw, c.row * ch, cw, ch, c);
    ctx.clip();
    paintWorld(ctx, "reef", t, 0);
    ctx.restore();
    ctx.beginPath();
    tracePiece(ctx, c.col * cw, c.row * ch, cw, ch, c);
    ctx.strokeStyle = "rgba(255,255,255,0.85)";
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.restore();
  });
  ctx.restore();

  // Sparkles around the lifted pieces.
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  for (let i = 0; i < 7; i++) {
    const a = t * 0.8 + i * 0.9;
    const sx = cx + Math.cos(a) * 170 * scale;
    const sy = cy - 190 * scale + Math.sin(a * 1.3) * 60 * scale;
    const s = (Math.min(w, h) / 60) * (0.6 + 0.4 * Math.sin(t * 3 + i));
    ctx.fillStyle = "rgba(255,250,200,0.9)";
    star(ctx, sx, sy, s * 1.6, s * 0.4, 4);
    ctx.fill();
  }
  ctx.restore();

  // World coins arcing along under the board: the adventure ahead.
  const coinR = Math.min(w, h) * 0.045;
  WORLDS.forEach((wd, i) => {
    const x = w * (0.16 + i * 0.136);
    const y = Math.min(h * 0.66, cy + 150 * scale + coinR * 2) - Math.sin((i / 5) * Math.PI) * coinR * 0.8;
    drawWorldIcon(ctx, wd, x, y, coinR * (i === 0 ? 1.3 : 1), i > 1);
  });

  // Calm, darker bottom for the title.
  ctx.fillStyle = lin(ctx, 0, h * 0.6, 0, h, [[0, "rgba(6,16,36,0)"], [0.45, "rgba(6,16,36,0.75)"], [1, "rgba(6,16,36,0.95)"]]);
  ctx.fillRect(0, h * 0.6, w, h * 0.4);
};
