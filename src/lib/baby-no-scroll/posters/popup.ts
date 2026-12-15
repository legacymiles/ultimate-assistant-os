// ---------------------------------------------------------------------------
// Pop-Up Pals — the arcade poster.
//
// A sunny meadow of flowers and grass with five burrows, a bunny, a frog and a
// chick popping out of three of them, and one burst of stars where a fourth has
// just been tapped. The bottom third runs dark for the title.
// ---------------------------------------------------------------------------

import type { PosterPainter } from "./types";
import { TAU, glow, hsl, star } from "../fx";

type Pal = "bunny" | "frog" | "chick" | "mole";

function pal(ctx: CanvasRenderingContext2D, which: Pal, x: number, y: number, r: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  const eyes = (ey: number, my: number, mr = r * 0.2) => {
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(-r * 0.26, ey, r * 0.17, 0, TAU);
    ctx.arc(r * 0.26, ey, r * 0.17, 0, TAU);
    ctx.fill();
    ctx.fillStyle = "#231726";
    ctx.beginPath();
    ctx.arc(-r * 0.26, ey, r * 0.09, 0, TAU);
    ctx.arc(r * 0.26, ey, r * 0.09, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = "#231726";
    ctx.lineWidth = Math.max(1.5, r * 0.06);
    ctx.beginPath();
    ctx.arc(0, my, mr, 0.25, Math.PI - 0.25);
    ctx.stroke();
  };

  if (which === "bunny") {
    ctx.fillStyle = "#f6ecdf";
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.rotate(side * 0.16);
      ctx.beginPath();
      ctx.ellipse(side * r * 0.3, -r * 0.92, r * 0.17, r * 0.46, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = "#ffc3d4";
      ctx.beginPath();
      ctx.ellipse(side * r * 0.3, -r * 0.92, r * 0.08, r * 0.3, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = "#f6ecdf";
      ctx.restore();
    }
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.68, 0, TAU);
    ctx.fill();
    eyes(-r * 0.12, r * 0.14);
    ctx.fillStyle = "#ffa5bd";
    ctx.beginPath();
    ctx.arc(0, r * 0.03, r * 0.08, 0, TAU);
    ctx.fill();
  } else if (which === "frog") {
    ctx.fillStyle = hsl(110, 80, 56);
    ctx.beginPath();
    ctx.arc(0, r * 0.08, r * 0.7, 0, TAU);
    ctx.fill();
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(side * r * 0.36, -r * 0.5, r * 0.26, 0, TAU);
      ctx.fill();
    }
    ctx.fillStyle = "#ffffff";
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(side * r * 0.36, -r * 0.52, r * 0.17, 0, TAU);
      ctx.fill();
    }
    ctx.fillStyle = "#231726";
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(side * r * 0.36, -r * 0.52, r * 0.09, 0, TAU);
      ctx.fill();
    }
    ctx.strokeStyle = "#1b5a2a";
    ctx.lineWidth = Math.max(2, r * 0.07);
    ctx.beginPath();
    ctx.arc(0, r * 0.1, r * 0.34, 0.2, Math.PI - 0.2);
    ctx.stroke();
  } else if (which === "chick") {
    ctx.fillStyle = "#ffd84a";
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 0.66, r * 0.7, 0, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = "#ffc21f";
    ctx.lineWidth = Math.max(2.4, r * 0.1);
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.66);
    ctx.quadraticCurveTo(r * 0.14, -r * 0.92, -r * 0.04, -r * 1.02);
    ctx.stroke();
    ctx.fillStyle = "#ffc21f";
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(side * r * 0.6, r * 0.08, r * 0.18, r * 0.34, side * 0.3, 0, TAU);
      ctx.fill();
    }
    eyes(-r * 0.16, r * 0.3, r * 0.01);
    ctx.fillStyle = "#ff9a3a";
    ctx.beginPath();
    ctx.moveTo(-r * 0.14, r * 0.14);
    ctx.lineTo(r * 0.14, r * 0.14);
    ctx.lineTo(0, r * 0.34);
    ctx.closePath();
    ctx.fill();
  } else {
    ctx.fillStyle = "#8a7a8f";
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.7, 0, TAU);
    ctx.fill();
    ctx.fillStyle = "#ffb0c4";
    ctx.beginPath();
    ctx.ellipse(0, r * 0.14, r * 0.26, r * 0.19, 0, 0, TAU);
    ctx.fill();
    eyes(-r * 0.2, r * 0.42, r * 0.12);
  }
  ctx.restore();
}

function burrow(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
  ctx.fillStyle = "rgba(70,45,25,0.95)";
  ctx.beginPath();
  ctx.ellipse(x, y, r, r * 0.42, 0, 0, TAU);
  ctx.fill();
  ctx.fillStyle = "rgba(25,14,8,0.85)";
  ctx.beginPath();
  ctx.ellipse(x, y - r * 0.03, r * 0.86, r * 0.32, 0, 0, TAU);
  ctx.fill();
}

function rim(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
  ctx.strokeStyle = "#4fa84f";
  ctx.lineWidth = Math.max(4, r * 0.16);
  ctx.beginPath();
  ctx.ellipse(x, y, r, r * 0.42, 0, 0, TAU);
  ctx.stroke();
}

export const paint: PosterPainter = (ctx, w, h, t) => {
  const S = Math.min(w, h);

  // Meadow.
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, "#9fe0ff");
  g.addColorStop(0.3, "#cdf0b8");
  g.addColorStop(1, "#4da252");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  glow(ctx, w * 0.86, h * 0.1, S * 0.36, "rgba(255,245,180,0.7)");

  // Hills.
  ctx.fillStyle = "rgba(90,190,100,0.55)";
  ctx.beginPath();
  ctx.moveTo(0, h * 0.4);
  for (let x = 0; x <= w; x += w * 0.08) ctx.lineTo(x, h * 0.4 - Math.sin(x * 0.012) * S * 0.05);
  ctx.lineTo(w, h);
  ctx.lineTo(0, h);
  ctx.closePath();
  ctx.fill();

  // Grass tufts.
  ctx.strokeStyle = "rgba(50,130,55,0.5)";
  ctx.lineCap = "round";
  ctx.lineWidth = Math.max(2.4, S * 0.008);
  for (let i = 0; i < 24; i++) {
    const x = ((i * 97.3) % (w + 30)) - 15;
    const y = h * (0.3 + ((i * 0.1) % 0.64));
    const sway = Math.sin(t * 1.2 + i) * S * 0.014;
    ctx.beginPath();
    ctx.moveTo(x, y + S * 0.03);
    ctx.quadraticCurveTo(x + sway, y + S * 0.006, x + sway * 1.6, y - S * 0.024);
    ctx.stroke();
  }

  // Flowers.
  for (let i = 0; i < 8; i++) {
    const x = ((i * 181.7) % (w + 24)) - 12;
    const y = h * (0.34 + ((i * 0.12) % 0.56));
    const hue = [330, 52, 280, 12][i % 4];
    ctx.fillStyle = hsl(hue, 85, 68);
    for (let p = 0; p < 5; p++) {
      const a = (p / 5) * TAU;
      ctx.beginPath();
      ctx.arc(x + Math.cos(a) * S * 0.014, y + Math.sin(a) * S * 0.014, S * 0.009, 0, TAU);
      ctx.fill();
    }
    ctx.fillStyle = "#ffd23a";
    ctx.beginPath();
    ctx.arc(x, y, S * 0.008, 0, TAU);
    ctx.fill();
  }

  // Five burrows: three with an animal up, one empty, one just tapped.
  const holes: [number, number, number, Pal | null][] = [
    [0.22, 0.44, 0.095, "bunny"],
    [0.62, 0.42, 0.085, "chick"],
    [0.42, 0.62, 0.105, "frog"],
    [0.82, 0.6, 0.085, null],
    [0.12, 0.68, 0.09, "mole"],
  ];
  // Back row first, so a nearer burrow covers the one behind it.
  for (const [fx, fy, fr, which] of [...holes].sort((a, b) => a[1] - b[1])) {
    const x = w * fx;
    const y = h * fy;
    const r = S * fr;
    burrow(ctx, x, y, r);
    if (which) {
      const bob = Math.sin(t * 1.6 + fx * 7) * r * 0.05;
      ctx.save();
      ctx.beginPath();
      ctx.rect(x - r * 1.6, 0, r * 3.2, y + r * 0.1);
      ctx.clip();
      pal(ctx, which, x, y - r * 1.02 + bob, r * 0.78);
      ctx.restore();
    }
    rim(ctx, x, y, r);
  }

  // A burst of stars over the empty burrow — the one just tapped.
  const bx = w * 0.82;
  const by = h * 0.6 - S * 0.06;
  glow(ctx, bx, by, S * 0.16, "rgba(255,214,58,0.42)");
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * TAU + t * 0.6;
    const d = S * (0.05 + (i % 3) * 0.022);
    ctx.fillStyle = hsl([52, 330, 95][i % 3], 92, 68, 0.9);
    star(ctx, bx + Math.cos(a) * d, by + Math.sin(a) * d * 0.8, S * 0.016, S * 0.007, 5);
    ctx.fill();
  }

  // The dark band the title sits on.
  const fade = ctx.createLinearGradient(0, h * 0.66, 0, h);
  fade.addColorStop(0, "rgba(10,34,16,0)");
  fade.addColorStop(0.55, "rgba(8,28,14,0.6)");
  fade.addColorStop(1, "rgba(4,18,9,0.92)");
  ctx.fillStyle = fade;
  ctx.fillRect(0, h * 0.66, w, h * 0.34);
};
