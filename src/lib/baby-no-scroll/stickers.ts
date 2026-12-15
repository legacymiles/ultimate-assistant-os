// The sticker book's stickers, drawn: a die-cut glossy disc with a white
// border and a picture. Twenty stickers, ten pictures, each in its own colour.

import { TAU, heart, hsl, star } from "./fx";

const ART: Record<string, { hue: number; draw: (c: CanvasRenderingContext2D, r: number) => void }> = {
  rocket: { hue: 210, draw: (c, r) => { c.fillStyle = "#fff"; c.beginPath(); c.ellipse(0, 0, r * 0.25, r * 0.55, 0, 0, TAU); c.fill(); c.fillStyle = "#ff5a3c"; c.beginPath(); c.moveTo(-r * 0.2, r * 0.45); c.lineTo(0, r * 0.85); c.lineTo(r * 0.2, r * 0.45); c.fill(); c.fillStyle = "#3fa9ff"; c.beginPath(); c.arc(0, -r * 0.1, r * 0.12, 0, TAU); c.fill(); } },
  rainbow: { hue: 195, draw: (c, r) => { [0, 40, 60, 130, 210, 270].forEach((h, i) => { c.strokeStyle = hsl(h, 90, 60); c.lineWidth = r * 0.1; c.beginPath(); c.arc(0, r * 0.3, r * (0.7 - i * 0.1), Math.PI, 0); c.stroke(); }); } },
  dino: { hue: 110, draw: (c, r) => { c.fillStyle = "#3db84a"; c.beginPath(); c.ellipse(0, r * 0.15, r * 0.5, r * 0.32, 0, 0, TAU); c.fill(); c.beginPath(); c.arc(r * 0.45, -r * 0.2, r * 0.22, 0, TAU); c.fill(); c.fillStyle = "#fff"; c.beginPath(); c.arc(r * 0.5, -r * 0.26, r * 0.07, 0, TAU); c.fill(); } },
  unicorn: { hue: 300, draw: (c, r) => { c.fillStyle = "#fff"; c.beginPath(); c.arc(0, r * 0.1, r * 0.45, 0, TAU); c.fill(); c.fillStyle = "#ffcf3a"; c.beginPath(); c.moveTo(-r * 0.1, -r * 0.3); c.lineTo(0, -r * 0.85); c.lineTo(r * 0.1, -r * 0.3); c.fill(); } },
  star: { hue: 46, draw: (c, r) => { c.fillStyle = "#fff6a8"; star(c, 0, 0, r * 0.65, r * 0.3, 5); c.fill(); } },
  sun: { hue: 38, draw: (c, r) => { c.fillStyle = "#fff3a0"; for (let i = 0; i < 8; i++) { c.save(); c.rotate((i / 8) * TAU); c.fillRect(-r * 0.06, -r * 0.75, r * 0.12, r * 0.25); c.restore(); } c.beginPath(); c.arc(0, 0, r * 0.4, 0, TAU); c.fill(); } },
  heart: { hue: 345, draw: (c, r) => { c.fillStyle = "#fff"; heart(c, 0, r * 0.05, r * 1.1); c.fill(); } },
  moon: { hue: 250, draw: (c, r) => { c.fillStyle = "#fff6c8"; c.beginPath(); c.arc(0, 0, r * 0.55, 0, TAU); c.fill(); c.fillStyle = hsl(250, 70, 45); c.beginPath(); c.arc(r * 0.25, -r * 0.15, r * 0.5, 0, TAU); c.fill(); } },
  crown: { hue: 46, draw: (c, r) => { c.fillStyle = "#fff3a8"; c.beginPath(); c.moveTo(-r * 0.6, r * 0.35); c.lineTo(-r * 0.65, -r * 0.35); c.lineTo(-r * 0.3, 0); c.lineTo(0, -r * 0.55); c.lineTo(r * 0.3, 0); c.lineTo(r * 0.65, -r * 0.35); c.lineTo(r * 0.6, r * 0.35); c.fill(); } },
  balloon: { hue: 0, draw: (c, r) => { c.fillStyle = "#fff"; c.beginPath(); c.ellipse(0, -r * 0.15, r * 0.4, r * 0.5, 0, 0, TAU); c.fill(); c.strokeStyle = "#fff"; c.lineWidth = r * 0.05; c.beginPath(); c.moveTo(0, r * 0.35); c.quadraticCurveTo(r * 0.15, r * 0.6, 0, r * 0.8); c.stroke(); } },
};

const ALIAS: Record<string, keyof typeof ART> = {
  whale: "moon", cupcake: "heart", robot: "rocket", flower: "sun", planet: "moon", car: "rocket",
  lion: "sun", octopus: "dino", icecream: "heart", trophy: "crown",
};

export function drawSticker(ctx: CanvasRenderingContext2D, id: string, x: number, y: number, r: number, index = 0): void {
  const key = (ART[id] ? id : ALIAS[id] ?? "star") as keyof typeof ART;
  const art = ART[key];
  const hue = (art.hue + index * 37) % 360;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(((index * 13) % 20 - 10) * 0.015);
  ctx.fillStyle = "rgba(0,0,0,0.25)";
  ctx.beginPath();
  ctx.arc(2, 4, r * 1.08, 0, TAU);
  ctx.fill();
  ctx.fillStyle = "#fff";
  ctx.beginPath();
  ctx.arc(0, 0, r * 1.08, 0, TAU);
  ctx.fill();
  const g = ctx.createRadialGradient(-r * 0.3, -r * 0.4, r * 0.1, 0, 0, r);
  g.addColorStop(0, hsl(hue, 90, 72));
  g.addColorStop(1, hsl(hue, 80, 48));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, TAU);
  ctx.fill();
  art.draw(ctx, r);
  ctx.fillStyle = "rgba(255,255,255,0.35)";
  ctx.beginPath();
  ctx.ellipse(-r * 0.35, -r * 0.5, r * 0.3, r * 0.12, -0.6, 0, TAU);
  ctx.fill();
  ctx.restore();
}
