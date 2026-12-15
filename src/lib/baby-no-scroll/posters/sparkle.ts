// ---------------------------------------------------------------------------
// Poster: Finger Paint.
//
// The game's ink-dark canvas with slow coloured nebulae, and the thing it is
// about: ribbons of neon light swooping in from the corners and curling round
// each other, every ribbon shifting colour along its length, shedding little
// stars, all meeting at one white-hot point — the fingertip that is painting.
// A firework flower blooms where a tap landed, like a tap does in the game.
//
// Each ribbon is three strokes of one smooth looping path (wide glow, mid,
// white core) with a rainbow gradient as the stroke colour, added with
// 'lighter' — so it glows like light, not paint, and costs nine strokes for
// the lot. The curves are
// pure maths on t: t = 0 is a full, finished swirl, t only breathes it.
// ---------------------------------------------------------------------------

import type { PosterPainter } from "./types";

const TAU = Math.PI * 2;
const rnd = (i: number): number => {
  const x = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};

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

type Pt = [number, number];

export const paint: PosterPainter = (ctx, w, h, t) => {
  const land = w > h * 1.15;
  const cx = land ? w * 0.6 : w * 0.5;
  const cy = h * (land ? 0.4 : 0.36);
  const R = Math.min(land ? w * 0.3 : w * 0.4, h * 0.29);
  const big = Math.max(w, h);

  // --- the dark canvas ---------------------------------------------------------
  const bg = ctx.createLinearGradient(0, 0, w, h);
  bg.addColorStop(0, "#0d0820");
  bg.addColorStop(1, "#160a26");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);
  const neb: [number, number, number, number][] = [
    [0.15, 0.2, 300, 0.75],
    [0.85, 0.25, 190, 0.7],
    [0.5, 0.65, 265, 0.8],
  ];
  neb.forEach(([nx, ny, hue, s], i) => {
    const x = w * nx + Math.sin(t * 0.3 + i) * R * 0.1;
    const y = h * ny;
    const r = big * s * 0.6;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `hsl(${hue} 85% 45% / 0.28)`);
    g.addColorStop(1, `hsl(${hue} 85% 45% / 0)`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  });
  // Faint dust of old paint.
  ctx.fillStyle = "rgba(255,230,255,0.5)";
  ctx.beginPath();
  for (let i = 0; i < 40; i++) {
    const x = rnd(i * 2.1 + 1) * w;
    const y = rnd(i * 3.3 + 2) * h * 0.7;
    const r = 0.5 + rnd(i + 7) * 1.1 * (0.6 + 0.4 * Math.sin(t * 2 + i));
    ctx.moveTo(x + r, y);
    ctx.arc(x, y, r, 0, TAU);
  }
  ctx.fill();

  // --- the ribbons -----------------------------------------------------------
  const tip: Pt = [cx + R * 0.35 + Math.sin(t * 0.9) * R * 0.05, cy - R * 0.15 + Math.cos(t * 0.7) * R * 0.04];
  const sx = land ? 1.35 : 1;
  // Each ribbon is a path of points in R units round the hero centre, ending at
  // the fingertip, and the hue it shifts through. Loops are what make it read
  // as a hand painting, not as lines.
  const SHAPES: [number[], number, number][] = [
    [[-2.6, 0.7, -1.5, -1.1, -0.2, -1.25, 0.95, -0.6, 0.75, 0.45, -0.15, 0.55, -0.45, -0.1], 305, 185],
    [[2.6, -1.3, 1.6, -1.35, 1.15, -0.45, 1.65, 0.45, 1.05, 0.9, 0.45, 0.4], 50, 335],
    [[-1.1, 1.7, -1.75, 0.85, -1.3, 0.05, -0.6, 0.45, 0.0, 0.95, 0.45, 0.45], 18, 58],
  ];
  const ribbons: [Pt[], number, number][] = SHAPES.map(([xy, h0, h1], k) => {
    const pts: Pt[] = [];
    for (let i = 0; i < xy.length; i += 2) {
      const j = i / 2;
      pts.push([
        cx + (xy[i] + Math.sin(t * 0.8 + j + k * 2) * 0.05) * R * sx,
        cy + (xy[i + 1] + Math.cos(t * 0.7 + j * 1.3 + k) * 0.05) * R,
      ]);
    }
    pts.push(tip);
    return [pts, h0, h1];
  });
  const trace = (pts: Pt[]) => {
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length - 1; i++) {
      ctx.quadraticCurveTo(pts[i][0], pts[i][1], (pts[i][0] + pts[i + 1][0]) / 2, (pts[i][1] + pts[i + 1][1]) / 2);
    }
    const last = pts[pts.length - 1];
    ctx.lineTo(last[0], last[1]);
  };
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  for (const [pts, h0, h1] of ribbons) {
    const p0 = pts[0];
    const g = ctx.createLinearGradient(p0[0], p0[1], tip[0], tip[1]);
    g.addColorStop(0, `hsl(${h0} 100% 60% / 0)`);
    g.addColorStop(0.18, `hsl(${h0} 100% 60% / 1)`);
    g.addColorStop(0.6, `hsl(${(h0 + h1) / 2} 100% 62% / 1)`);
    g.addColorStop(1, `hsl(${h1} 100% 70% / 1)`);
    const core = ctx.createLinearGradient(p0[0], p0[1], tip[0], tip[1]);
    core.addColorStop(0, "rgba(255,255,255,0)");
    core.addColorStop(0.45, "rgba(255,255,255,0.6)");
    core.addColorStop(1, "rgba(255,255,255,1)");
    for (const [width, alpha, style] of [
      [R * 0.36, 0.13, g],
      [R * 0.15, 0.6, g],
      [R * 0.05, 0.95, core],
    ] as const) {
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = style;
      ctx.lineWidth = width;
      trace(pts);
      ctx.stroke();
    }
  }
  ctx.globalAlpha = 1;

  // Stars shed along the ribbons, drifting off them.
  ribbons.forEach(([pts, h0, h1], k) => {
    for (let i = 1; i < pts.length - 1; i++) {
      for (let m = 0; m < 2; m++) {
        const j = i * 2 + m;
        const u = i / (pts.length - 1);
        const a = rnd(k * 31 + j) * TAU + t * 0.4;
        const drift = R * (0.12 + rnd(k * 20 + j) * 0.25);
        const hue = h0 + (h1 - h0) * u;
        sparkle(
          ctx,
          pts[i][0] + Math.cos(a) * drift,
          pts[i][1] + Math.sin(a) * drift,
          R * (0.03 + rnd(k * 9 + j) * 0.045) * (0.7 + 0.3 * Math.sin(t * 4 + j + k)),
          `hsl(${hue} 100% 82% / 0.95)`,
        );
      }
    }
  });

  // The fingertip: a white-hot point with a halo.
  const halo = ctx.createRadialGradient(tip[0], tip[1], 0, tip[0], tip[1], R * 0.6);
  halo.addColorStop(0, "rgba(255,255,255,0.95)");
  halo.addColorStop(0.15, "rgba(255,230,255,0.7)");
  halo.addColorStop(1, "rgba(255,120,255,0)");
  ctx.fillStyle = halo;
  ctx.fillRect(tip[0] - R * 0.6, tip[1] - R * 0.6, R * 1.2, R * 1.2);
  sparkle(ctx, tip[0], tip[1], R * (0.32 + 0.04 * Math.sin(t * 3)), "rgba(255,255,255,0.95)");

  // A firework flower where a tap landed.
  {
    const fx = cx - R * (land ? 1.35 : 0.85);
    const fy = cy - R * (land ? 0.55 : 0.85);
    const fr = R * 0.34 * (1 + Math.sin(t * 1.4) * 0.05);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU + t * 0.2;
      ctx.fillStyle = `hsl(${(i * 45 + 20) % 360} 100% 66% / 0.75)`;
      ctx.beginPath();
      ctx.ellipse(fx + Math.cos(a) * fr * 0.6, fy + Math.sin(a) * fr * 0.6, fr * 0.42, fr * 0.16, a, 0, TAU);
      ctx.fill();
    }
    const c = ctx.createRadialGradient(fx, fy, 0, fx, fy, fr * 0.5);
    c.addColorStop(0, "rgba(255,255,255,1)");
    c.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = c;
    ctx.beginPath();
    ctx.arc(fx, fy, fr * 0.5, 0, TAU);
    ctx.fill();
  }
  ctx.restore();

  // --- calm bottom, vignette -----------------------------------------------
  const shade = ctx.createLinearGradient(0, h * 0.58, 0, h);
  shade.addColorStop(0, "rgba(8,4,18,0)");
  shade.addColorStop(0.45, "rgba(8,4,18,0.6)");
  shade.addColorStop(1, "rgba(6,2,14,0.92)");
  ctx.fillStyle = shade;
  ctx.fillRect(0, h * 0.58, w, h * 0.42);
  const v = ctx.createRadialGradient(cx, cy, Math.min(w, h) * 0.4, cx, cy, big * 0.85);
  v.addColorStop(0, "rgba(0,0,0,0)");
  v.addColorStop(1, "rgba(0,0,0,0.45)");
  ctx.fillStyle = v;
  ctx.fillRect(0, 0, w, h);
};
