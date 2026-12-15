// ---------------------------------------------------------------------------
// Poster: Shape Builder.
//
// The card sells the ending: a rocket built out of chunky glossy shapes —
// a triangle nose, a square body, a round window, two fins — blasting off at
// an angle with a fiery trail. Around it, spare shapes float in the dusk next
// to their dashed outlines, so "fit the shape in the outline" is readable
// before anyone reads the title. Light rays fan out behind the rocket; the
// bottom third settles into a deep violet for the title.
// ---------------------------------------------------------------------------

import type { PosterPainter } from "./types";

const TAU = Math.PI * 2;
const hsl = (h: number, s: number, l: number, a = 1) => `hsl(${h} ${s}% ${l}% / ${a})`;

type Kind = "rect" | "triangle" | "circle" | "rtri" | "star";

function path(ctx: CanvasRenderingContext2D, kind: Kind, w: number, h: number) {
  ctx.beginPath();
  switch (kind) {
    case "circle":
      ctx.ellipse(0, 0, w / 2, h / 2, 0, 0, TAU);
      return;
    case "rect": {
      const r = Math.min(w, h) * 0.14;
      ctx.moveTo(-w / 2 + r, -h / 2);
      ctx.arcTo(w / 2, -h / 2, w / 2, h / 2, r);
      ctx.arcTo(w / 2, h / 2, -w / 2, h / 2, r);
      ctx.arcTo(-w / 2, h / 2, -w / 2, -h / 2, r);
      ctx.arcTo(-w / 2, -h / 2, w / 2, -h / 2, r);
      break;
    }
    case "triangle":
      ctx.moveTo(0, -h / 2);
      ctx.lineTo(w / 2, h / 2);
      ctx.lineTo(-w / 2, h / 2);
      break;
    case "rtri":
      ctx.moveTo(-w / 2, -h / 2);
      ctx.lineTo(w / 2, h / 2);
      ctx.lineTo(-w / 2, h / 2);
      break;
    case "star":
      for (let i = 0; i < 10; i++) {
        const r = i % 2 === 0 ? 1 : 0.45;
        const a = (i / 10) * TAU - Math.PI / 2;
        ctx.lineTo((Math.cos(a) * w * r) / 2, (Math.sin(a) * h * r) / 2);
      }
      break;
  }
  ctx.closePath();
}

function glossy(ctx: CanvasRenderingContext2D, kind: Kind, w: number, h: number, hue: number) {
  path(ctx, kind, w, h);
  const g = ctx.createLinearGradient(-w / 2, -h / 2, w / 2, h / 2);
  g.addColorStop(0, hsl(hue, 100, 74));
  g.addColorStop(0.5, hsl(hue, 90, 58));
  g.addColorStop(1, hsl(hue, 85, 38));
  ctx.fillStyle = g;
  ctx.fill();
  ctx.lineJoin = "round";
  ctx.strokeStyle = hsl(hue, 80, 28, 0.9);
  ctx.lineWidth = Math.max(2, Math.min(w, h) * 0.06);
  ctx.stroke();
  ctx.save();
  ctx.clip();
  const s = ctx.createRadialGradient(-w * 0.3, -h * 0.35, 0, -w * 0.3, -h * 0.35, Math.max(w, h) * 0.7);
  s.addColorStop(0, "rgba(255,255,255,0.6)");
  s.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = s;
  ctx.fillRect(-w / 2, -h / 2, w, h);
  ctx.restore();
}

function dashed(ctx: CanvasRenderingContext2D, kind: Kind, w: number, h: number, t: number) {
  path(ctx, kind, w, h);
  ctx.fillStyle = "rgba(255,255,255,0.08)";
  ctx.fill();
  ctx.setLineDash([Math.max(4, w * 0.1), Math.max(4, w * 0.08)]);
  ctx.lineDashOffset = -t * 14;
  ctx.strokeStyle = "rgba(255,255,255,0.75)";
  ctx.lineWidth = Math.max(2, w * 0.04);
  ctx.stroke();
  ctx.setLineDash([]);
}

export const paint: PosterPainter = (ctx, w, h, t) => {
  const m = Math.min(w, h);

  const sky = ctx.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, "#1c0f48");
  sky.addColorStop(0.45, "#55289a");
  sky.addColorStop(0.75, "#b04ca8");
  sky.addColorStop(1, "#3a1550");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);

  // Stars.
  for (let i = 0; i < 40; i++) {
    const x = ((i * 0.6180339 + 0.11) % 1) * w;
    const y = ((i * 0.4142135 + 0.07) % 1) * h * 0.6;
    ctx.fillStyle = `rgba(255,255,255,${0.35 + 0.35 * Math.sin(t * 2 + i)})`;
    ctx.beginPath();
    ctx.arc(x, y, 1 + (i % 3) * 0.5, 0, TAU);
    ctx.fill();
  }

  // Rocket position: climbing up and to the right.
  const lift = (Math.sin(t * 1.3) * 0.5 + 0.5) * m * 0.03;
  const rx = w * 0.56;
  const ry = h * 0.4 - lift;
  const u = m * 0.085;
  const tilt = 0.45;

  // Light rays fanning from behind the rocket.
  ctx.save();
  ctx.translate(rx, ry);
  ctx.rotate(t * 0.1);
  for (let i = 0; i < 12; i++) {
    ctx.rotate(TAU / 12);
    const g = ctx.createLinearGradient(0, 0, Math.max(w, h), 0);
    g.addColorStop(0, "rgba(255,210,255,0.35)");
    g.addColorStop(1, "rgba(255,210,255,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(Math.max(w, h), -m * 0.06);
    ctx.lineTo(Math.max(w, h), m * 0.06);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
  const halo = ctx.createRadialGradient(rx, ry, 0, rx, ry, m * 0.55);
  halo.addColorStop(0, "rgba(255,190,240,0.55)");
  halo.addColorStop(1, "rgba(255,190,240,0)");
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, w, h);

  // Floating spare shapes beside their outlines.
  const spares: [Kind, number, number, number, number, number][] = [
    ["circle", 0.14, 0.2, 1.3, 1.3, 190],
    ["star", 0.86, 0.17, 1.5, 1.5, 48],
    ["triangle", 0.12, 0.52, 1.5, 1.3, 140],
  ];
  spares.forEach(([kind, fx, fy, sw, sh, hue], i) => {
    const x = fx * w;
    const y = fy * h + Math.sin(t * 1.5 + i * 2) * m * 0.012;
    ctx.save();
    ctx.translate(x + u * 0.5, y + u * 0.9);
    dashed(ctx, kind, sw * u, sh * u, t);
    ctx.restore();
    ctx.save();
    ctx.translate(x - u * 0.15, y - u * 0.1);
    ctx.rotate(Math.sin(t + i) * 0.2);
    glossy(ctx, kind, sw * u, sh * u, hue);
    ctx.restore();
  });

  // Flame trail and smoke puffs behind the rocket.
  ctx.save();
  ctx.translate(rx, ry);
  ctx.rotate(tilt);
  for (let i = 0; i < 7; i++) {
    const k = i / 7;
    const r = u * (0.6 + k * 1.1);
    const y = u * (3.4 + k * 3.6);
    ctx.fillStyle = `rgba(255,${200 - i * 18},${200 - i * 20},${0.35 - k * 0.3})`;
    ctx.beginPath();
    ctx.arc(Math.sin(t * 4 + i) * u * 0.2, y, r, 0, TAU);
    ctx.fill();
  }
  const flick = 0.85 + 0.15 * Math.sin(t * 30);
  ctx.save();
  ctx.translate(0, u * 3.3);
  ctx.rotate(Math.PI);
  glossy(ctx, "triangle", u * 1.5 * flick, u * 2.2 * flick, 38);
  ctx.restore();
  ctx.fillStyle = "rgba(255,250,210,0.8)";
  ctx.beginPath();
  ctx.ellipse(0, u * 3.2, u * 0.28 * flick, u * 0.6 * flick, 0, 0, TAU);
  ctx.fill();

  // The rocket itself: shapes, assembled.
  ctx.save();
  ctx.translate(-u * 1.85, u * 1.5);
  ctx.scale(-1, 1);
  glossy(ctx, "rtri", u * 1.3, u * 2, 0);
  ctx.restore();
  ctx.save();
  ctx.translate(u * 1.85, u * 1.5);
  glossy(ctx, "rtri", u * 1.3, u * 2, 0);
  ctx.restore();
  ctx.save();
  ctx.translate(0, 0);
  glossy(ctx, "rect", u * 2.4, u * 4, 210);
  ctx.restore();
  ctx.save();
  ctx.translate(0, -u * 3);
  glossy(ctx, "triangle", u * 2.4, u * 2, 350);
  ctx.restore();
  ctx.save();
  ctx.translate(0, -u * 0.6);
  glossy(ctx, "circle", u * 1.4, u * 1.4, 190);
  ctx.fillStyle = "rgba(20,30,70,0.35)";
  ctx.beginPath();
  ctx.arc(0, 0, u * 0.48, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,0.85)";
  ctx.lineWidth = u * 0.1;
  ctx.beginPath();
  ctx.arc(0, 0, u * 0.52, 0, TAU);
  ctx.stroke();
  ctx.restore();
  ctx.restore();

  // Sparkles.
  for (let i = 0; i < 10; i++) {
    const sx = ((i * 0.173 + 0.05) % 1) * w;
    const sy = ((i * 0.317 + 0.1) % 0.62) * h;
    const k = 0.5 + 0.5 * Math.sin(t * 3 + i * 1.3);
    const r = m * 0.012 * (0.6 + k);
    ctx.fillStyle = `rgba(255,240,255,${0.45 + 0.5 * k})`;
    ctx.beginPath();
    for (let j = 0; j < 8; j++) {
      const a = (j / 8) * TAU;
      const rr = j % 2 ? r * 0.35 : r * 1.6;
      ctx.lineTo(sx + Math.cos(a) * rr, sy + Math.sin(a) * rr);
    }
    ctx.closePath();
    ctx.fill();
  }

  // Calm, darker bottom third for the title.
  const shade = ctx.createLinearGradient(0, h * 0.62, 0, h);
  shade.addColorStop(0, "rgba(22,8,44,0)");
  shade.addColorStop(0.45, "rgba(22,8,44,0.6)");
  shade.addColorStop(1, "rgba(16,6,34,0.92)");
  ctx.fillStyle = shade;
  ctx.fillRect(0, h * 0.62, w, h * 0.38);
};
