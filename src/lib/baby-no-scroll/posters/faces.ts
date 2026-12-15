// ---------------------------------------------------------------------------
// Poster: Silly Faces.
//
// The game is a magic mirror, so the poster is one: a big round gold mirror
// tipped toward the camera on a warm peach-and-tangerine stage with a
// spotlight and drifting hearts. In the glass, the game's cartoon buddy (the
// face it shows when there is no camera) wearing the puppy lens — floppy ears,
// a shiny button nose and the tongue-out party trick — with a little crown
// floating above the frame and the lens carousel's other treats (hearts,
// stars) bursting round it.
//
// No photo, no text: a drawn face a child reads as "that's me being silly".
// t wags the ears and the tongue, bobs the crown and drifts the hearts; t = 0
// is already mid-giggle.
// ---------------------------------------------------------------------------

import type { PosterPainter } from "./types";

const TAU = Math.PI * 2;
const rnd = (i: number): number => {
  const x = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};
const hsl = (h: number, s: number, l: number, a = 1) => `hsl(${h} ${s}% ${l}% / ${a})`;

function sparkle(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, colour: string) {
  ctx.fillStyle = colour;
  ctx.beginPath();
  ctx.moveTo(x, y - r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.quadraticCurveTo(x, y, x, y + r);
  ctx.quadraticCurveTo(x, y, x - r, y);
  ctx.quadraticCurveTo(x, y, x, y - r);
  ctx.fill();
}

function heart(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, rot: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.beginPath();
  ctx.moveTo(0, s * 0.35);
  ctx.bezierCurveTo(-s * 1.1, -s * 0.35, -s * 0.5, -s * 1.05, 0, -s * 0.45);
  ctx.bezierCurveTo(s * 0.5, -s * 1.05, s * 1.1, -s * 0.35, 0, s * 0.35);
  ctx.fill();
  ctx.restore();
}

function crown(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, rot: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  const g = ctx.createLinearGradient(0, -s, 0, s * 0.4);
  g.addColorStop(0, "#fff3b0");
  g.addColorStop(0.5, "#ffc93a");
  g.addColorStop(1, "#d48a0a");
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(-s, s * 0.4);
  ctx.lineTo(-s * 1.05, -s * 0.55);
  ctx.lineTo(-s * 0.5, -s * 0.1);
  ctx.lineTo(0, -s * 0.85);
  ctx.lineTo(s * 0.5, -s * 0.1);
  ctx.lineTo(s * 1.05, -s * 0.55);
  ctx.lineTo(s, s * 0.4);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = "#a8650a";
  ctx.lineWidth = s * 0.06;
  ctx.lineJoin = "round";
  ctx.stroke();
  ctx.fillStyle = "#ff4d8a";
  ctx.beginPath();
  ctx.arc(0, s * 0.08, s * 0.14, 0, TAU);
  ctx.fill();
  ctx.fillStyle = "#4dc3ff";
  ctx.beginPath();
  ctx.arc(-s * 0.55, s * 0.15, s * 0.1, 0, TAU);
  ctx.arc(s * 0.55, s * 0.15, s * 0.1, 0, TAU);
  ctx.fill();
  ctx.fillStyle = "#fff8d8";
  ctx.beginPath();
  for (const [px, py] of [
    [-1.05, -0.55],
    [0, -0.85],
    [1.05, -0.55],
  ]) {
    ctx.moveTo(px * s + s * 0.1, py * s);
    ctx.arc(px * s, py * s, s * 0.1, 0, TAU);
  }
  ctx.fill();
  ctx.restore();
}

/** The cartoon buddy in the puppy lens, centred, head radius r. */
function puppyFace(ctx: CanvasRenderingContext2D, r: number, t: number) {
  const ear = Math.sin(t * 2.4) * 0.12;
  // Floppy ears behind the head.
  for (const s of [-1, 1]) {
    ctx.save();
    ctx.translate(s * r * 0.82, -r * 0.5);
    ctx.rotate(s * (0.42 + ear * s));
    ctx.scale(1.25, 1.2);
    const g = ctx.createLinearGradient(0, 0, 0, r * 1.2);
    g.addColorStop(0, hsl(28, 70, 46));
    g.addColorStop(1, hsl(22, 65, 32));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(-r * 0.22, 0);
    ctx.quadraticCurveTo(-r * 0.5, r * 0.7, -r * 0.18, r * 1.1);
    ctx.quadraticCurveTo(r * 0.12, r * 1.25, r * 0.28, r * 0.9);
    ctx.quadraticCurveTo(r * 0.38, r * 0.3, r * 0.22, 0);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = hsl(24, 60, 60, 0.6);
    ctx.beginPath();
    ctx.ellipse(0, r * 0.6, r * 0.12, r * 0.35, 0.1, 0, TAU);
    ctx.fill();
    ctx.restore();
  }
  // Head.
  const skin = ctx.createRadialGradient(-r * 0.3, -r * 0.35, r * 0.1, 0, 0, r * 1.05);
  skin.addColorStop(0, "#ffe6cc");
  skin.addColorStop(0.7, "#ffc99e");
  skin.addColorStop(1, "#e9a577");
  ctx.fillStyle = skin;
  ctx.beginPath();
  ctx.ellipse(0, 0, r, r * 0.95, 0, 0, TAU);
  ctx.fill();
  // Hair tuft.
  ctx.fillStyle = "#5a3418";
  ctx.beginPath();
  ctx.moveTo(-r * 0.62, -r * 0.68);
  ctx.quadraticCurveTo(-r * 0.1, -r * 1.25, r * 0.6, -r * 0.7);
  ctx.quadraticCurveTo(r * 0.2, -r * 0.82, r * 0.05, -r * 0.6);
  ctx.quadraticCurveTo(-r * 0.2, -r * 0.82, -r * 0.62, -r * 0.68);
  ctx.fill();
  // Big happy eyes (squeezed by the giggle).
  for (const s of [-1, 1]) {
    ctx.fillStyle = "#fff";
    ctx.beginPath();
    ctx.ellipse(s * r * 0.36, -r * 0.12, r * 0.2, r * 0.22, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = "#3b2414";
    ctx.beginPath();
    ctx.arc(s * r * 0.36 + r * 0.03, -r * 0.08, r * 0.13, 0, TAU);
    ctx.fill();
    ctx.fillStyle = "#fff";
    ctx.beginPath();
    ctx.arc(s * r * 0.36 - r * 0.02, -r * 0.14, r * 0.05, 0, TAU);
    ctx.fill();
    ctx.fillStyle = "rgba(255,120,130,0.45)";
    ctx.beginPath();
    ctx.ellipse(s * r * 0.6, r * 0.22, r * 0.15, r * 0.09, 0, 0, TAU);
    ctx.fill();
  }
  // Open mouth and the puppy tongue.
  ctx.fillStyle = "#7a1f2d";
  ctx.beginPath();
  ctx.moveTo(-r * 0.34, r * 0.3);
  ctx.quadraticCurveTo(0, r * 0.85, r * 0.34, r * 0.3);
  ctx.quadraticCurveTo(0, r * 0.4, -r * 0.34, r * 0.3);
  ctx.fill();
  const lick = Math.sin(t * 3.2) * r * 0.04;
  ctx.fillStyle = "#ff6f8e";
  ctx.beginPath();
  ctx.moveTo(-r * 0.16, r * 0.48);
  ctx.quadraticCurveTo(-r * 0.2, r * 0.95 + lick, 0, r * 0.98 + lick);
  ctx.quadraticCurveTo(r * 0.2, r * 0.95 + lick, r * 0.16, r * 0.48);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = "#e0456b";
  ctx.lineWidth = r * 0.025;
  ctx.beginPath();
  ctx.moveTo(0, r * 0.55);
  ctx.lineTo(0, r * 0.85 + lick);
  ctx.stroke();
  // The shiny puppy nose.
  const ng = ctx.createRadialGradient(-r * 0.05, r * 0.06, r * 0.01, 0, r * 0.12, r * 0.18);
  ng.addColorStop(0, "#6b5a60");
  ng.addColorStop(1, "#1d1418");
  ctx.fillStyle = ng;
  ctx.beginPath();
  ctx.ellipse(0, r * 0.14, r * 0.17, r * 0.12, 0, 0, TAU);
  ctx.fill();
  ctx.fillStyle = "rgba(255,255,255,0.8)";
  ctx.beginPath();
  ctx.ellipse(-r * 0.05, r * 0.09, r * 0.05, r * 0.03, -0.3, 0, TAU);
  ctx.fill();
  // Puppy spots on the cheeks.
  ctx.fillStyle = "#3b2414";
  ctx.beginPath();
  for (const [x, y] of [
    [-0.3, 0.3],
    [-0.38, 0.4],
    [0.3, 0.3],
    [0.38, 0.4],
  ]) {
    ctx.moveTo(x * r + r * 0.022, y * r);
    ctx.arc(x * r, y * r, r * 0.022, 0, TAU);
  }
  ctx.fill();
}

export const paint: PosterPainter = (ctx, w, h, t) => {
  const land = w > h * 1.15;
  const cx = land ? w * 0.6 : w * 0.5;
  const cy = h * (land ? 0.42 : 0.38);
  const R = Math.min(land ? w * 0.3 : w * 0.4, h * 0.29);
  const big = Math.max(w, h);

  // --- warm stage --------------------------------------------------------------
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, "#ff7a3d");
  bg.addColorStop(0.45, "#ffa45c");
  bg.addColorStop(0.75, "#e85d6c");
  bg.addColorStop(1, "#7a2448");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);
  // Burst of stripes behind the mirror, like a party backdrop.
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  const len = big * 1.1;
  const sg = ctx.createRadialGradient(cx, cy, 0, cx, cy, len);
  sg.addColorStop(0, "rgba(255,240,200,0.32)");
  sg.addColorStop(1, "rgba(255,240,200,0)");
  ctx.fillStyle = sg;
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU + t * 0.08;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, len, a, a + TAU / 24);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
  // Bokeh and floating hearts.
  for (let i = 0; i < 10; i++) {
    const x = rnd(i * 2.7 + 1) * w;
    const y = rnd(i * 1.9 + 3) * h * 0.7;
    const r = R * (0.08 + rnd(i + 30) * 0.2);
    ctx.fillStyle = `rgba(255,240,220,${0.12 + 0.05 * Math.sin(t + i)})`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.fill();
  }

  // --- the mirror ------------------------------------------------------------
  const mr = R * 0.98;
  const tilt = -0.1 + Math.sin(t * 0.9) * 0.03;
  // Handle reaching down out of frame.
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(tilt);
  const hg = ctx.createLinearGradient(-mr * 0.12, 0, mr * 0.12, 0);
  hg.addColorStop(0, "#b8770c");
  hg.addColorStop(0.5, "#ffe08a");
  hg.addColorStop(1, "#a8650a");
  ctx.fillStyle = hg;
  ctx.beginPath();
  ctx.moveTo(-mr * 0.13, mr * 0.9);
  ctx.lineTo(mr * 0.13, mr * 0.9);
  ctx.lineTo(mr * 0.1, mr * 2.0);
  ctx.quadraticCurveTo(0, mr * 2.1, -mr * 0.1, mr * 2.0);
  ctx.closePath();
  ctx.fill();
  // Drop shadow under the frame.
  ctx.fillStyle = "rgba(90,20,30,0.3)";
  ctx.beginPath();
  ctx.ellipse(mr * 0.06, mr * 0.1, mr * 1.14, mr * 1.1, 0, 0, TAU);
  ctx.fill();
  // Gold frame.
  const fg = ctx.createLinearGradient(-mr, -mr, mr, mr);
  fg.addColorStop(0, "#fff1b0");
  fg.addColorStop(0.35, "#ffc93a");
  fg.addColorStop(0.7, "#d48a0a");
  fg.addColorStop(1, "#ffd96a");
  ctx.fillStyle = fg;
  ctx.beginPath();
  ctx.ellipse(0, 0, mr * 1.12, mr * 1.08, 0, 0, TAU);
  ctx.fill();
  // Scallops round the frame.
  ctx.beginPath();
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * TAU;
    const x = Math.cos(a) * mr * 1.12;
    const y = Math.sin(a) * mr * 1.08;
    ctx.moveTo(x + mr * 0.1, y);
    ctx.arc(x, y, mr * 0.1, 0, TAU);
  }
  ctx.fill();
  // Gems at the four points.
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU - Math.PI / 2;
    ctx.fillStyle = ["#ff4d8a", "#4dc3ff", "#8aff6b", "#c77dff"][i];
    ctx.beginPath();
    ctx.arc(Math.cos(a) * mr * 1.1, Math.sin(a) * mr * 1.06, mr * 0.075, 0, TAU);
    ctx.fill();
  }
  // Glass.
  const glass = ctx.createRadialGradient(-mr * 0.3, -mr * 0.4, mr * 0.1, 0, 0, mr);
  glass.addColorStop(0, "#e9fbff");
  glass.addColorStop(0.6, "#a6e4ff");
  glass.addColorStop(1, "#5fb8f0");
  ctx.fillStyle = glass;
  ctx.beginPath();
  ctx.ellipse(0, 0, mr * 0.95, mr * 0.91, 0, 0, TAU);
  ctx.fill();
  // The face inside, clipped to the glass.
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(0, 0, mr * 0.95, mr * 0.91, 0, 0, TAU);
  ctx.clip();
  ctx.translate(0, mr * 0.12);
  ctx.rotate(0.06 + Math.sin(t * 1.6) * 0.04);
  puppyFace(ctx, mr * 0.55, t);
  ctx.restore();
  // Glare streaks across the glass.
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(0, 0, mr * 0.95, mr * 0.91, 0, 0, TAU);
  ctx.clip();
  ctx.fillStyle = "rgba(255,255,255,0.38)";
  ctx.beginPath();
  ctx.moveTo(-mr * 0.95, -mr * 0.25);
  ctx.lineTo(-mr * 0.25, -mr * 0.95);
  ctx.lineTo(-mr * 0.05, -mr * 0.95);
  ctx.lineTo(-mr * 0.95, -mr * 0.05);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "rgba(255,255,255,0.22)";
  ctx.beginPath();
  ctx.moveTo(-mr * 0.95, mr * 0.12);
  ctx.lineTo(mr * 0.12, -mr * 0.95);
  ctx.lineTo(mr * 0.22, -mr * 0.95);
  ctx.lineTo(-mr * 0.95, mr * 0.22);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  ctx.restore();

  // Crown floating over the mirror, at a jaunty angle.
  crown(ctx, cx + mr * 0.78, cy - mr * 0.92 + Math.sin(t * 1.7) * R * 0.04, R * 0.28, 0.42 + Math.sin(t * 1.2) * 0.05);

  // Hearts and stars bursting round the frame.
  const ringHues = [350, 330, 46, 300, 200, 18];
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * TAU + 0.3;
    const d = mr * (1.35 + rnd(i + 40) * 0.35) + Math.sin(t * 1.4 + i) * R * 0.04;
    const x = cx + Math.cos(a) * d * (land ? 1.25 : 1);
    const y = cy + Math.sin(a) * d * 0.9;
    if (y > h * 0.66) continue;
    if (i % 2) {
      ctx.fillStyle = hsl(ringHues[i % ringHues.length], 95, 66);
      heart(ctx, x, y, R * (0.1 + rnd(i + 50) * 0.06), Math.sin(t + i) * 0.3);
    } else {
      sparkle(ctx, x, y, R * (0.08 + rnd(i + 60) * 0.06) * (0.7 + 0.3 * Math.sin(t * 3 + i)), "rgba(255,252,230,0.95)");
    }
  }

  // --- calm bottom, vignette ---------------------------------------------------
  const shade = ctx.createLinearGradient(0, h * 0.58, 0, h);
  shade.addColorStop(0, "rgba(60,10,30,0)");
  shade.addColorStop(0.45, "rgba(60,10,30,0.55)");
  shade.addColorStop(1, "rgba(38,6,22,0.92)");
  ctx.fillStyle = shade;
  ctx.fillRect(0, h * 0.58, w, h * 0.42);
  const v = ctx.createRadialGradient(cx, cy, Math.min(w, h) * 0.4, cx, cy, big * 0.85);
  v.addColorStop(0, "rgba(60,0,20,0)");
  v.addColorStop(1, "rgba(60,0,20,0.4)");
  ctx.fillStyle = v;
  ctx.fillRect(0, 0, w, h);
};
