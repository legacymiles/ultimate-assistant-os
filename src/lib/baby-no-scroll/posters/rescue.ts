// ---------------------------------------------------------------------------
// Poster: Animal Rescue.
//
// The card has to say "take the puppy home" to someone who cannot read. So the
// hero is a big happy puppy mid-hop, tilted toward a little red house whose
// windows glow warm, with sunset light rays fanning out from behind the roof.
// A duck and a bunny wait further back so the card reads as "lots of animals",
// and a dotted path from puppy to door draws the whole game in one line.
// The bottom third fades to a deep evening green for the title.
// ---------------------------------------------------------------------------

import type { PosterPainter } from "./types";

const TAU = Math.PI * 2;
const hsl = (h: number, s: number, l: number, a = 1) => `hsl(${h} ${s}% ${l}% / ${a})`;

function ball(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, hue: number, sat: number, light: number) {
  const g = ctx.createRadialGradient(x - rx * 0.35, y - ry * 0.4, Math.min(rx, ry) * 0.1, x, y, Math.max(rx, ry) * 1.1);
  g.addColorStop(0, hsl(hue, sat, Math.min(96, light + 18)));
  g.addColorStop(0.55, hsl(hue, sat, light));
  g.addColorStop(1, hsl(hue, sat * 0.85, light - 24));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, TAU);
  ctx.fill();
}

function eye(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
  ctx.fillStyle = "#2a1b38";
  ctx.beginPath();
  ctx.ellipse(x, y, r, r * 1.12, 0, 0, TAU);
  ctx.fill();
  ctx.fillStyle = "#fff";
  ctx.beginPath();
  ctx.arc(x - r * 0.32, y - r * 0.38, r * 0.38, 0, TAU);
  ctx.fill();
}

function puppy(ctx: CanvasRenderingContext2D, r: number, t: number) {
  // Tail wagging.
  ctx.save();
  ctx.translate(-r * 0.5, r * 0.15);
  ctx.rotate(-0.8 + Math.sin(t * 10) * 0.35);
  ctx.strokeStyle = hsl(32, 55, 60);
  ctx.lineWidth = r * 0.17;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.quadraticCurveTo(-r * 0.15, -r * 0.35, -r * 0.05, -r * 0.55);
  ctx.stroke();
  ctx.restore();
  // Legs tucked in a hop.
  for (const [x, y] of [[-0.42, 0.62], [-0.18, 0.7], [0.18, 0.7], [0.42, 0.6]] as const) ball(ctx, x * r, y * r, r * 0.15, r * 0.12, 34, 60, 70);
  ball(ctx, 0, r * 0.3, r * 0.58, r * 0.44, 32, 55, 62);
  ball(ctx, 0, r * 0.4, r * 0.3, r * 0.24, 40, 70, 86);
  const hx = r * 0.06;
  const hy = -r * 0.3;
  ball(ctx, hx, hy, r * 0.56, r * 0.52, 32, 55, 64);
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.translate(hx + side * r * 0.45, hy - r * 0.25);
    ctx.rotate(side * (0.55 + Math.sin(t * 6) * 0.08));
    ball(ctx, 0, r * 0.22, r * 0.16, r * 0.3, 25, 45, 38);
    ctx.restore();
  }
  ctx.fillStyle = "rgba(255,255,255,0.55)";
  ctx.beginPath();
  ctx.ellipse(hx - r * 0.22, hy - r * 0.28, r * 0.14, r * 0.08, -0.6, 0, TAU);
  ctx.fill();
  eye(ctx, hx - r * 0.2, hy - r * 0.06, r * 0.09);
  eye(ctx, hx + r * 0.2, hy - r * 0.06, r * 0.09);
  ctx.fillStyle = "rgba(255,105,140,0.5)";
  ctx.beginPath();
  ctx.ellipse(hx - r * 0.33, hy + r * 0.1, r * 0.09, r * 0.055, 0, 0, TAU);
  ctx.ellipse(hx + r * 0.33, hy + r * 0.1, r * 0.09, r * 0.055, 0, 0, TAU);
  ctx.fill();
  ball(ctx, hx, hy + r * 0.2, r * 0.22, r * 0.16, 40, 70, 88);
  ctx.fillStyle = "#2a1b20";
  ctx.beginPath();
  ctx.ellipse(hx, hy + r * 0.12, r * 0.08, r * 0.045, 0, 0, TAU);
  ctx.fill();
  // Open happy mouth with a tongue.
  ctx.fillStyle = "#5a1830";
  ctx.beginPath();
  ctx.ellipse(hx, hy + r * 0.24, r * 0.1, r * 0.08, 0, 0, Math.PI);
  ctx.fill();
  ctx.fillStyle = "#ff7d9a";
  ctx.beginPath();
  ctx.ellipse(hx, hy + r * 0.3, r * 0.06, r * 0.05, 0, 0, TAU);
  ctx.fill();
}

function duck(ctx: CanvasRenderingContext2D, r: number) {
  ball(ctx, 0, r * 0.26, r * 0.62, r * 0.42, 50, 100, 60);
  ball(ctx, r * 0.2, -r * 0.3, r * 0.42, r * 0.4, 50, 100, 62);
  ball(ctx, r * 0.5, -r * 0.2, r * 0.22, r * 0.1, 28, 100, 55);
  eye(ctx, r * 0.1, -r * 0.38, r * 0.08);
  eye(ctx, r * 0.32, -r * 0.38, r * 0.08);
}

function bunny(ctx: CanvasRenderingContext2D, r: number) {
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.translate(side * r * 0.22, -r * 0.72);
    ctx.rotate(side * 0.18);
    ball(ctx, 0, -r * 0.32, r * 0.15, r * 0.42, 30, 20, 90);
    ctx.fillStyle = "rgba(255,140,170,0.8)";
    ctx.beginPath();
    ctx.ellipse(0, -r * 0.3, r * 0.07, r * 0.3, 0, 0, TAU);
    ctx.fill();
    ctx.restore();
  }
  ball(ctx, 0, r * 0.3, r * 0.58, r * 0.44, 30, 20, 90);
  ball(ctx, 0, -r * 0.3, r * 0.56, r * 0.52, 30, 20, 92);
  eye(ctx, -r * 0.2, -r * 0.36, r * 0.085);
  eye(ctx, r * 0.2, -r * 0.36, r * 0.085);
  ctx.fillStyle = "#ff7d9a";
  ctx.beginPath();
  ctx.ellipse(0, -r * 0.18, r * 0.05, r * 0.04, 0, 0, TAU);
  ctx.fill();
}

export const paint: PosterPainter = (ctx, w, h, t) => {
  const m = Math.min(w, h);

  // Sunset sky.
  const sky = ctx.createLinearGradient(0, 0, 0, h * 0.66);
  sky.addColorStop(0, "#3d8bff");
  sky.addColorStop(0.55, "#8fd3ff");
  sky.addColorStop(1, "#ffd9a0");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);

  // Light rays fanning out from behind the house.
  const hx = w * 0.74;
  const hy = h * 0.5;
  const S = m * 0.5;
  ctx.save();
  ctx.translate(hx, hy - S * 0.6);
  ctx.rotate(t * 0.12);
  for (let i = 0; i < 14; i++) {
    ctx.rotate(TAU / 14);
    const g = ctx.createLinearGradient(0, 0, Math.max(w, h), 0);
    g.addColorStop(0, "rgba(255,245,200,0.55)");
    g.addColorStop(1, "rgba(255,245,200,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(Math.max(w, h), -m * 0.07);
    ctx.lineTo(Math.max(w, h), m * 0.07);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
  const halo = ctx.createRadialGradient(hx, hy - S * 0.6, 0, hx, hy - S * 0.6, S * 1.1);
  halo.addColorStop(0, "rgba(255,240,190,0.8)");
  halo.addColorStop(1, "rgba(255,240,190,0)");
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, w, h);

  // Rolling hills.
  const hill = (base: number, amp: number, freq: number, phase: number, color: string) => {
    ctx.beginPath();
    ctx.moveTo(0, h);
    for (let x = 0; x <= w + 10; x += 10) ctx.lineTo(x, base - amp * (0.5 + 0.5 * Math.sin(x * freq + phase)));
    ctx.lineTo(w, h);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
  };
  hill(h * 0.5, h * 0.06, 0.012, 1, "#93d7a8");
  const grass = ctx.createLinearGradient(0, h * 0.5, 0, h);
  grass.addColorStop(0, "#8ddc5e");
  grass.addColorStop(0.4, "#4fae46");
  grass.addColorStop(1, "#1d5a33");
  hill(h * 0.56, h * 0.04, 0.008, 2.4, "#6cc56a");
  ctx.beginPath();
  ctx.moveTo(0, h);
  for (let x = 0; x <= w + 10; x += 10) ctx.lineTo(x, h * 0.6 - h * 0.02 * Math.sin(x * 0.006));
  ctx.lineTo(w, h);
  ctx.closePath();
  ctx.fillStyle = grass;
  ctx.fill();

  // The red house with glowing windows.
  ctx.save();
  ctx.translate(hx, hy + S * 0.18);
  ctx.fillStyle = "rgba(20,60,20,0.3)";
  ctx.beginPath();
  ctx.ellipse(0, 0, S * 0.5, S * 0.07, 0, 0, TAU);
  ctx.fill();
  const body = ctx.createLinearGradient(0, -S * 0.54, 0, 0);
  body.addColorStop(0, hsl(4, 88, 62));
  body.addColorStop(1, hsl(4, 80, 44));
  ctx.fillStyle = body;
  ctx.fillRect(-S * 0.4, -S * 0.54, S * 0.8, S * 0.54);
  ctx.fillStyle = hsl(354, 75, 36);
  ctx.strokeStyle = hsl(354, 75, 36);
  ctx.lineWidth = S * 0.06;
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo(-S * 0.48, -S * 0.52);
  ctx.lineTo(0, -S * 0.95);
  ctx.lineTo(S * 0.48, -S * 0.52);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = hsl(4, 65, 28);
  ctx.beginPath();
  ctx.moveTo(-S * 0.13, 0);
  ctx.lineTo(-S * 0.13, -S * 0.2);
  ctx.arc(0, -S * 0.2, S * 0.13, Math.PI, 0);
  ctx.lineTo(S * 0.13, 0);
  ctx.closePath();
  ctx.fill();
  for (const side of [-1, 1]) {
    const wx = side * S * 0.25;
    const wy = -S * 0.36;
    const pulse = 0.85 + 0.15 * Math.sin(t * 3 + side);
    const g = ctx.createRadialGradient(wx, wy, 0, wx, wy, S * 0.3 * pulse);
    g.addColorStop(0, "rgba(255,220,120,0.9)");
    g.addColorStop(1, "rgba(255,220,120,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(wx, wy, S * 0.3, 0, TAU);
    ctx.fill();
    ctx.fillStyle = "#fff3c4";
    ctx.beginPath();
    ctx.arc(wx, wy, S * 0.075, 0, TAU);
    ctx.fill();
  }
  ctx.restore();

  // Friends waiting further back.
  ctx.save();
  ctx.translate(w * 0.42, h * 0.56);
  duck(ctx, m * 0.07);
  ctx.restore();
  ctx.save();
  ctx.translate(w * 0.55, h * 0.6);
  bunny(ctx, m * 0.065);
  ctx.restore();

  // Dotted path from the puppy to the door.
  const px = w * 0.26;
  const py = h * 0.42 - Math.abs(Math.sin(t * 2.2)) * m * 0.04;
  ctx.strokeStyle = "rgba(255,255,255,0.9)";
  ctx.lineWidth = Math.max(3, m * 0.012);
  ctx.lineCap = "round";
  ctx.setLineDash([1, m * 0.04]);
  ctx.lineDashOffset = -t * 30;
  ctx.beginPath();
  ctx.moveTo(px + m * 0.12, py);
  ctx.quadraticCurveTo((px + hx) / 2, h * 0.18, hx, hy + S * 0.02);
  ctx.stroke();
  ctx.setLineDash([]);

  // The hero puppy, big and mid-hop, leaning toward home.
  const pr = m * 0.2;
  ctx.fillStyle = "rgba(20,60,20,0.3)";
  ctx.beginPath();
  ctx.ellipse(px, h * 0.62, pr * 0.7, pr * 0.14, 0, 0, TAU);
  ctx.fill();
  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(0.14 + Math.sin(t * 2.2) * 0.04);
  puppy(ctx, pr, t);
  ctx.restore();

  // Sparkles.
  for (let i = 0; i < 9; i++) {
    const sx = ((i * 0.137 + 0.08) % 1) * w;
    const sy = ((i * 0.291 + 0.05) % 0.55) * h;
    const k = 0.5 + 0.5 * Math.sin(t * 3 + i * 1.7);
    const r = m * 0.012 * (0.6 + k);
    ctx.fillStyle = `rgba(255,255,255,${0.5 + 0.5 * k})`;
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
  shade.addColorStop(0, "rgba(10,40,30,0)");
  shade.addColorStop(0.45, "rgba(10,40,30,0.55)");
  shade.addColorStop(1, "rgba(8,28,24,0.9)");
  ctx.fillStyle = shade;
  ctx.fillRect(0, h * 0.62, w, h * 0.38);
};
