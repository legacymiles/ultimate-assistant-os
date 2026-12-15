// ---------------------------------------------------------------------------
// The character painter — one function every game uses to draw the child's
// character: a big bobblehead (their own photo, or a drawn kid or animal) on
// a small body wearing the chosen outfit, hat and accessory.
//
// Funny faces on a real photo come from moving the photo, not from painting
// over it: squash and stretch, a jelly wobble sliced through it, a tilt, a
// tongue poking out underneath. Babies and toddlers find their own face
// stretched like taffy far funnier than any cartoon, and it never looks like
// a scary filter.
//
// Units: the whole character is 1 tall, feet at (0, 0), y up is negative.
// drawCharacter() scales it to `size` pixels at (x, y).
// ---------------------------------------------------------------------------

import { TAU, hsl, star, heart } from "./fx";
import { SKINS, type Look } from "./kid";
import type { CharacterId, HatId, OutfitId } from "./cosmetics";

export type Expression = "happy" | "silly" | "wow" | "tongue" | "wink" | "laugh";

export const EXPRESSIONS: readonly Expression[] = ["happy", "silly", "wow", "tongue", "wink", "laugh"];

export interface DrawCharacterOptions {
  /** Feet position in px. */
  x: number;
  y: number;
  /** Total height in px. */
  size: number;
  /** Seconds, for idle motion. */
  t: number;
  look: Look;
  /** The child's decoded photo, used when look.base is "me". */
  photo?: CanvasImageSource | null;
  expression?: Expression;
  /** Force a crown on, whatever hat is chosen — the winner's crown. */
  crown?: boolean;
  /** 0..1: how much the body bounces and the arms wave. */
  dance?: number;
  /** Mirror left-right (facing the other way). */
  flip?: boolean;
  /** Draw the head only (for avatars, cars and lens bubbles). */
  headOnly?: boolean;
}

const HEAD_R = 0.25;
const HEAD_Y = -0.71;

export function drawCharacter(ctx: CanvasRenderingContext2D, o: DrawCharacterOptions): void {
  const { look, t } = o;
  const expr = o.expression ?? "happy";
  const dance = o.dance ?? 0;
  ctx.save();
  ctx.translate(o.x, o.y);
  const s = o.size;
  ctx.scale(o.flip ? -s : s, s);
  ctx.lineJoin = "round";
  ctx.lineCap = "round";

  if (o.headOnly) {
    ctx.translate(0, -HEAD_Y);
    drawHead(ctx, o, expr, t);
    ctx.restore();
    return;
  }

  const bounce = Math.abs(Math.sin(t * 6)) * 0.05 * dance;
  ctx.translate(0, -bounce);

  // shadow
  ctx.save();
  ctx.translate(0, bounce);
  ctx.fillStyle = "rgba(0,0,0,0.18)";
  ctx.beginPath();
  ctx.ellipse(0, 0.01, 0.2 - bounce, 0.035, 0, 0, TAU);
  ctx.fill();
  ctx.restore();

  if (look.accessory === "wings") drawWings(ctx, t);
  if (look.accessory === "cape" || look.outfit === "hero") drawCape(ctx, t, look.outfit === "hero" ? 0 : 355);

  drawLegs(ctx, look.outfit, t, dance);
  drawBody(ctx, look.outfit);
  drawArms(ctx, look, t, dance);
  if (look.accessory === "bowtie") drawBowtie(ctx);
  if (look.accessory === "medal") drawMedal(ctx, t);

  drawHead(ctx, o, expr, t);
  ctx.restore();
}

// --- head ------------------------------------------------------------------------

function drawHead(ctx: CanvasRenderingContext2D, o: DrawCharacterOptions, expr: Expression, t: number) {
  const { look } = o;
  ctx.save();
  ctx.translate(0, HEAD_Y);
  // Expression body language: the whole head moves.
  let sx = 1;
  let sy = 1;
  let rot = Math.sin(t * 1.7) * 0.04;
  if (expr === "wow") {
    sy = 1.18 + Math.sin(t * 10) * 0.03;
    sx = 0.88;
  } else if (expr === "laugh") {
    const k = Math.abs(Math.sin(t * 9));
    sx = 1.08 + k * 0.08;
    sy = 0.92 - k * 0.06;
    rot = Math.sin(t * 9) * 0.08;
  } else if (expr === "wink") {
    rot = 0.22 + Math.sin(t * 3) * 0.03;
  } else if (expr === "tongue") {
    rot = -0.15 + Math.sin(t * 4) * 0.05;
  } else if (expr === "silly") {
    rot = Math.sin(t * 5) * 0.18;
  }
  ctx.rotate(rot);
  ctx.scale(sx, sy);

  if (look.base === "me") {
    if (o.photo) drawPhotoHead(ctx, o.photo, expr, t);
    else drawDrawnKid(ctx, look.skin, expr, t);
  } else {
    drawAnimalHead(ctx, look.base, expr, t);
  }

  if (expr === "tongue" || expr === "silly") drawTongue(ctx, t);
  if (look.accessory === "glasses") drawGlasses(ctx, false);
  if (look.accessory === "star-glasses") drawGlasses(ctx, true);
  drawHat(ctx, o.crown ? "crown" : look.hat, t);
  if (expr === "wow") drawWowLines(ctx, t);
  ctx.restore();
}

function drawPhotoHead(ctx: CanvasRenderingContext2D, photo: CanvasImageSource, expr: Expression, t: number) {
  const r = HEAD_R;
  // ring
  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.arc(0, 0, r + 0.022, 0, TAU);
  ctx.fill();
  ctx.save();
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, TAU);
  ctx.clip();
  const wobble = expr === "silly" ? 0.035 : expr === "laugh" ? 0.012 : 0.004;
  const slices = 18;
  const size = r * 2.08;
  for (let i = 0; i < slices; i++) {
    const v0 = i / slices;
    const y = -size / 2 + v0 * size;
    const dx = Math.sin(t * 7 + v0 * 9) * wobble;
    // Source rect in the image's own pixels.
    const iw = (photo as HTMLImageElement).naturalWidth || (photo as HTMLCanvasElement).width || 1;
    const ih = (photo as HTMLImageElement).naturalHeight || (photo as HTMLCanvasElement).height || 1;
    ctx.drawImage(photo, 0, v0 * ih, iw, ih / slices + 1, -size / 2 + dx, y, size, size / slices + 0.002);
  }
  // soft rim light so the photo sits in the cartoon world
  const g = ctx.createRadialGradient(-r * 0.4, -r * 0.5, r * 0.1, 0, 0, r * 1.05);
  g.addColorStop(0, "rgba(255,255,255,0.18)");
  g.addColorStop(0.6, "rgba(255,255,255,0)");
  g.addColorStop(1, "rgba(0,0,0,0.18)");
  ctx.fillStyle = g;
  ctx.fillRect(-r, -r, r * 2, r * 2);
  ctx.restore();
  ctx.strokeStyle = "rgba(0,0,0,0.12)";
  ctx.lineWidth = 0.008;
  ctx.beginPath();
  ctx.arc(0, 0, r + 0.022, 0, TAU);
  ctx.stroke();
}

function drawDrawnKid(ctx: CanvasRenderingContext2D, skin: number, expr: Expression, t: number) {
  const r = HEAD_R;
  const tone = SKINS[skin] ?? SKINS[1];
  // hair back
  ctx.fillStyle = skin >= 3 ? "#1d130c" : "#5a3a22";
  ctx.beginPath();
  ctx.arc(0, -0.02, r * 1.04, Math.PI, 0);
  ctx.fill();
  ctx.fillStyle = tone;
  ctx.beginPath();
  ctx.ellipse(0, 0.01, r * 0.96, r, 0, 0, TAU);
  ctx.fill();
  // fringe
  ctx.fillStyle = skin >= 3 ? "#1d130c" : "#5a3a22";
  ctx.beginPath();
  ctx.moveTo(-r * 0.95, -r * 0.2);
  ctx.quadraticCurveTo(-r * 0.4, -r * 0.55, 0, -r * 0.35);
  ctx.quadraticCurveTo(r * 0.5, -r * 0.6, r * 0.95, -r * 0.2);
  ctx.quadraticCurveTo(r * 0.9, -r * 1.05, 0, -r * 1.02);
  ctx.quadraticCurveTo(-r * 0.9, -r * 1.05, -r * 0.95, -r * 0.2);
  ctx.fill();
  drawFace(ctx, expr, t, "#2b1f2a", "rgba(255,110,130,0.35)");
}

function drawAnimalHead(ctx: CanvasRenderingContext2D, base: CharacterId, expr: Expression, t: number) {
  const r = HEAD_R;
  const ear = (x: number, y: number, rx: number, ry: number, rot: number, c1: string, c2: string) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.fillStyle = c1;
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = c2;
    ctx.beginPath();
    ctx.ellipse(0, ry * 0.12, rx * 0.55, ry * 0.65, 0, 0, TAU);
    ctx.fill();
    ctx.restore();
  };
  let fur = "#b07a4f";
  let face = "#e9c29a";
  let ink = "#2b1f2a";
  switch (base) {
    case "bear":
      fur = "#9a6238";
      face = "#dcae82";
      ear(-r * 0.78, -r * 0.78, r * 0.32, r * 0.32, 0, fur, face);
      ear(r * 0.78, -r * 0.78, r * 0.32, r * 0.32, 0, fur, face);
      break;
    case "bunny":
      fur = "#f6f0ec";
      face = "#ffffff";
      ear(-r * 0.38, -r * 1.35, r * 0.24, r * 0.7, -0.15 + Math.sin(t * 2) * 0.05, fur, "#ffb3c8");
      ear(r * 0.38, -r * 1.35, r * 0.24, r * 0.7, 0.15 - Math.sin(t * 2 + 1) * 0.05, fur, "#ffb3c8");
      break;
    case "puppy":
      fur = "#c9925c";
      face = "#f3d7b5";
      break;
    case "kitty":
      fur = "#b58ee6";
      face = "#efe2ff";
      for (const side of [-1, 1]) {
        ctx.fillStyle = fur;
        ctx.beginPath();
        ctx.moveTo(side * r * 0.95, -r * 0.25);
        ctx.lineTo(side * r * 0.75, -r * 1.25);
        ctx.lineTo(side * r * 0.2, -r * 0.85);
        ctx.fill();
        ctx.fillStyle = "#ffc1df";
        ctx.beginPath();
        ctx.moveTo(side * r * 0.78, -r * 0.45);
        ctx.lineTo(side * r * 0.7, -r * 1.02);
        ctx.lineTo(side * r * 0.38, -r * 0.8);
        ctx.fill();
      }
      break;
    case "robot":
      fur = "#8fb7d6";
      face = "#dcecf7";
      ink = "#13324a";
      ctx.strokeStyle = "#5d8db2";
      ctx.lineWidth = 0.014;
      ctx.beginPath();
      ctx.moveTo(0, -r);
      ctx.lineTo(0, -r * 1.45);
      ctx.stroke();
      ctx.fillStyle = hsl((t * 120) % 360, 95, 60);
      ctx.beginPath();
      ctx.arc(0, -r * 1.5, r * 0.13, 0, TAU);
      ctx.fill();
      ctx.fillStyle = fur;
      ctx.beginPath();
      ctx.roundRect(-r, -r * 0.95, r * 2, r * 1.9, r * 0.35);
      ctx.fill();
      ctx.fillStyle = face;
      ctx.beginPath();
      ctx.roundRect(-r * 0.78, -r * 0.65, r * 1.56, r * 1.3, r * 0.25);
      ctx.fill();
      drawFace(ctx, expr, t, ink, "rgba(255,120,150,0.3)");
      return;
    case "dino":
      fur = "#5fbf5a";
      face = "#a9e39b";
      for (let i = -2; i <= 2; i++) {
        ctx.fillStyle = "#f2a93b";
        ctx.beginPath();
        const a = -Math.PI / 2 + i * 0.42;
        const bx = Math.cos(a) * r * 0.92;
        const by = Math.sin(a) * r * 0.92;
        ctx.moveTo(bx - Math.sin(a) * r * 0.16, by + Math.cos(a) * r * 0.16);
        ctx.lineTo(Math.cos(a) * r * 1.3, Math.sin(a) * r * 1.3);
        ctx.lineTo(bx + Math.sin(a) * r * 0.16, by - Math.cos(a) * r * 0.16);
        ctx.fill();
      }
      break;
    case "unicorn":
      fur = "#fff4fb";
      face = "#ffffff";
      // mane
      for (let i = 0; i < 6; i++) {
        ctx.fillStyle = hsl(300 + i * 30, 85, 70);
        ctx.beginPath();
        ctx.arc(-r * 0.95 + i * 0.03, -r * 0.6 + i * r * 0.28, r * 0.28, 0, TAU);
        ctx.fill();
      }
      ctx.fillStyle = "#ffd54a";
      ctx.beginPath();
      ctx.moveTo(-r * 0.15, -r * 0.88);
      ctx.lineTo(0, -r * 1.65);
      ctx.lineTo(r * 0.15, -r * 0.88);
      ctx.fill();
      break;
  }
  ctx.fillStyle = fur;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, TAU);
  ctx.fill();
  if (base === "puppy") {
    ear(-r * 0.92, -r * 0.05, r * 0.26, r * 0.55, 0.35 + Math.sin(t * 3) * 0.08, "#7a4b2a", "#8e5a33");
    ear(r * 0.92, -r * 0.05, r * 0.26, r * 0.55, -0.35 - Math.sin(t * 3 + 1) * 0.08, "#7a4b2a", "#8e5a33");
  }
  ctx.fillStyle = face;
  ctx.beginPath();
  ctx.ellipse(0, r * 0.28, r * 0.62, r * 0.5, 0, 0, TAU);
  ctx.fill();
  // nose
  ctx.fillStyle = base === "bunny" || base === "kitty" ? "#ff7fae" : "#2b1a14";
  ctx.beginPath();
  ctx.ellipse(0, r * 0.12, r * 0.13, r * 0.09, 0, 0, TAU);
  ctx.fill();
  drawFace(ctx, expr, t, ink, "rgba(255,120,150,0.32)", true);
}

/** Eyes, cheeks and mouth for any drawn head. */
function drawFace(ctx: CanvasRenderingContext2D, expr: Expression, t: number, ink: string, cheek: string, muzzle = false) {
  const r = HEAD_R;
  const blink = Math.sin(t * 1.3) > 0.97 ? 0.15 : 1;
  const ey = -r * 0.18;
  for (const side of [-1, 1]) {
    const ex = side * r * 0.38;
    ctx.fillStyle = ink;
    if (expr === "laugh" || (expr === "wink" && side === 1)) {
      ctx.strokeStyle = ink;
      ctx.lineWidth = 0.016;
      ctx.beginPath();
      ctx.arc(ex, ey + 0.012, r * 0.13, Math.PI * 1.15, Math.PI * 1.85);
      ctx.stroke();
      continue;
    }
    const big = expr === "wow" ? 1.45 : 1;
    ctx.beginPath();
    ctx.ellipse(ex, ey, r * 0.12 * big, r * 0.15 * big * blink, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = "#fff";
    ctx.beginPath();
    ctx.arc(ex - r * 0.04, ey - r * 0.06, r * 0.045 * big * blink, 0, TAU);
    ctx.fill();
  }
  ctx.fillStyle = cheek;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(side * r * 0.62, r * 0.18, r * 0.16, r * 0.1, 0, 0, TAU);
    ctx.fill();
  }
  const my = muzzle ? r * 0.38 : r * 0.36;
  ctx.fillStyle = "#7a2a3a";
  ctx.strokeStyle = ink;
  ctx.lineWidth = 0.014;
  ctx.beginPath();
  if (expr === "wow") {
    ctx.ellipse(0, my + r * 0.05, r * 0.12, r * 0.17, 0, 0, TAU);
    ctx.fill();
  } else if (expr === "laugh" || expr === "silly" || expr === "tongue") {
    ctx.moveTo(-r * 0.28, my - r * 0.04);
    ctx.quadraticCurveTo(0, my + r * 0.38, r * 0.28, my - r * 0.04);
    ctx.closePath();
    ctx.fill();
  } else {
    ctx.arc(0, my - r * 0.1, r * 0.24, 0.2 * Math.PI, 0.8 * Math.PI);
    ctx.stroke();
  }
}

function drawTongue(ctx: CanvasRenderingContext2D, t: number) {
  const r = HEAD_R;
  ctx.save();
  ctx.translate(0, r * 0.55);
  ctx.rotate(Math.sin(t * 8) * 0.25);
  ctx.fillStyle = "#ff6f8e";
  ctx.strokeStyle = "#d94a6c";
  ctx.lineWidth = 0.008;
  ctx.beginPath();
  ctx.moveTo(-r * 0.16, 0);
  ctx.lineTo(r * 0.16, 0);
  ctx.quadraticCurveTo(r * 0.2, r * 0.42, 0, r * 0.46);
  ctx.quadraticCurveTo(-r * 0.2, r * 0.42, -r * 0.16, 0);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(0, r * 0.04);
  ctx.lineTo(0, r * 0.3);
  ctx.stroke();
  ctx.restore();
}

function drawGlasses(ctx: CanvasRenderingContext2D, stars: boolean) {
  const r = HEAD_R;
  const ey = -r * 0.16;
  for (const side of [-1, 1]) {
    const ex = side * r * 0.4;
    if (stars) {
      ctx.fillStyle = "rgba(255,210,60,0.92)";
      star(ctx, ex, ey, r * 0.34, r * 0.16, 5);
      ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,0.6)";
      ctx.beginPath();
      ctx.arc(ex - r * 0.08, ey - r * 0.08, r * 0.05, 0, TAU);
      ctx.fill();
    } else {
      ctx.fillStyle = "rgba(120,220,255,0.35)";
      ctx.strokeStyle = "#ff3b7f";
      ctx.lineWidth = 0.022;
      ctx.beginPath();
      ctx.arc(ex, ey, r * 0.26, 0, TAU);
      ctx.fill();
      ctx.stroke();
    }
  }
  ctx.strokeStyle = stars ? "#e7a400" : "#ff3b7f";
  ctx.lineWidth = 0.018;
  ctx.beginPath();
  ctx.moveTo(-r * 0.16, ey);
  ctx.quadraticCurveTo(0, ey - r * 0.1, r * 0.16, ey);
  ctx.stroke();
}

function drawWowLines(ctx: CanvasRenderingContext2D, t: number) {
  const r = HEAD_R;
  ctx.strokeStyle = "rgba(255,230,90,0.95)";
  ctx.lineWidth = 0.016;
  for (let i = 0; i < 5; i++) {
    const a = -Math.PI / 2 + (i - 2) * 0.42;
    const k = 1.25 + Math.sin(t * 12 + i) * 0.06;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * r * k, Math.sin(a) * r * k);
    ctx.lineTo(Math.cos(a) * r * (k + 0.28), Math.sin(a) * r * (k + 0.28));
    ctx.stroke();
  }
}

// --- hats ---------------------------------------------------------------------------

function drawHat(ctx: CanvasRenderingContext2D, hat: HatId, t: number) {
  const r = HEAD_R;
  ctx.save();
  switch (hat) {
    case "crown": {
      ctx.translate(0, -r * 0.92);
      const g = ctx.createLinearGradient(0, -r * 0.6, 0, r * 0.1);
      g.addColorStop(0, "#fff3a8");
      g.addColorStop(0.5, "#ffc928");
      g.addColorStop(1, "#c98a0b");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(-r * 0.78, r * 0.08);
      ctx.lineTo(-r * 0.86, -r * 0.42);
      ctx.lineTo(-r * 0.42, -r * 0.12);
      ctx.lineTo(0, -r * 0.62);
      ctx.lineTo(r * 0.42, -r * 0.12);
      ctx.lineTo(r * 0.86, -r * 0.42);
      ctx.lineTo(r * 0.78, r * 0.08);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = "#a86f00";
      ctx.lineWidth = 0.008;
      ctx.stroke();
      for (const [x, h] of [[-0.42, 340], [0, 200], [0.42, 140]] as const) {
        ctx.fillStyle = hsl(h, 90, 55);
        ctx.beginPath();
        ctx.arc(x * r, -r * 0.05, r * 0.09, 0, TAU);
        ctx.fill();
      }
      for (let i = 0; i < 3; i++) {
        const a = t * 2 + (i / 3) * TAU;
        ctx.fillStyle = `rgba(255,245,180,${0.5 + 0.5 * Math.sin(t * 6 + i)})`;
        star(ctx, Math.cos(a) * r * 1.1, -r * 0.3 + Math.sin(a) * r * 0.25, r * 0.12, r * 0.05, 4);
        ctx.fill();
      }
      break;
    }
    case "cap": {
      ctx.translate(0, -r * 0.55);
      ctx.fillStyle = "#2f7cf6";
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.92, Math.PI, 0);
      ctx.fill();
      ctx.fillStyle = "#1e5ed0";
      ctx.beginPath();
      ctx.ellipse(r * 0.55, 0, r * 0.65, r * 0.13, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = "#fff";
      ctx.beginPath();
      ctx.arc(0, -r * 0.9, r * 0.1, 0, TAU);
      ctx.fill();
      break;
    }
    case "helmet": {
      ctx.translate(0, -r * 0.25);
      ctx.fillStyle = "#ff3b30";
      ctx.beginPath();
      ctx.arc(0, 0, r * 1.12, Math.PI * 1.02, Math.PI * 1.98);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = "#fff";
      ctx.fillRect(-r * 0.12, -r * 1.12, r * 0.24, r * 1.0);
      break;
    }
    case "party": {
      ctx.translate(0, -r * 0.8);
      ctx.rotate(0.2);
      ctx.fillStyle = "#ff4fa3";
      ctx.beginPath();
      ctx.moveTo(-r * 0.45, r * 0.1);
      ctx.lineTo(0, -r * 1.1);
      ctx.lineTo(r * 0.45, r * 0.1);
      ctx.fill();
      ctx.fillStyle = "#ffe14a";
      for (let i = 0; i < 3; i++) {
        ctx.beginPath();
        ctx.arc(-r * 0.15 + i * r * 0.12, -r * 0.15 - i * r * 0.28, r * 0.07, 0, TAU);
        ctx.fill();
      }
      ctx.fillStyle = hsl((t * 90) % 360, 90, 65);
      ctx.beginPath();
      ctx.arc(0, -r * 1.12, r * 0.14, 0, TAU);
      ctx.fill();
      break;
    }
    case "flower": {
      for (let i = 0; i < 7; i++) {
        const a = Math.PI + 0.25 + (i / 6) * (Math.PI - 0.5);
        const x = Math.cos(a) * r * 0.95;
        const y = Math.sin(a) * r * 0.95 - r * 0.05;
        ctx.fillStyle = hsl([330, 50, 200, 280, 15, 170, 300][i], 90, 70);
        for (let k = 0; k < 5; k++) {
          const b = (k / 5) * TAU + t;
          ctx.beginPath();
          ctx.arc(x + Math.cos(b) * r * 0.1, y + Math.sin(b) * r * 0.1, r * 0.09, 0, TAU);
          ctx.fill();
        }
        ctx.fillStyle = "#ffd84a";
        ctx.beginPath();
        ctx.arc(x, y, r * 0.07, 0, TAU);
        ctx.fill();
      }
      break;
    }
    case "bow": {
      ctx.translate(r * 0.45, -r * 0.85);
      ctx.rotate(0.3);
      ctx.fillStyle = "#ff3f86";
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(side * r * 0.55, -r * 0.3);
        ctx.lineTo(side * r * 0.55, r * 0.3);
        ctx.fill();
      }
      ctx.fillStyle = "#d61f66";
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.13, 0, TAU);
      ctx.fill();
      break;
    }
    case "wizard": {
      ctx.translate(0, -r * 0.75);
      ctx.fillStyle = "#5b3fd1";
      ctx.beginPath();
      ctx.moveTo(-r * 0.75, r * 0.15);
      ctx.quadraticCurveTo(0, -r * 0.4, r * 0.15, -r * 1.35);
      ctx.quadraticCurveTo(r * 0.3, -r * 0.4, r * 0.75, r * 0.15);
      ctx.fill();
      ctx.fillStyle = "#3a27a0";
      ctx.beginPath();
      ctx.ellipse(0, r * 0.15, r * 0.95, r * 0.14, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = "#ffe066";
      star(ctx, 0, -r * 0.4, r * 0.16, r * 0.07, 5);
      ctx.fill();
      break;
    }
    case "none":
    default:
      break;
  }
  ctx.restore();
}

// --- body ------------------------------------------------------------------------------

interface OutfitPaint {
  shirt: string;
  pants: string;
  shoe: string;
  detail?: (ctx: CanvasRenderingContext2D) => void;
}

function outfitPaint(id: OutfitId): OutfitPaint {
  switch (id) {
    case "racer":
      return {
        shirt: "#ff3b30",
        pants: "#ff3b30",
        shoe: "#222",
        detail: (ctx) => {
          ctx.fillStyle = "#fff";
          ctx.fillRect(-0.03, -0.47, 0.06, 0.3);
          ctx.beginPath();
          ctx.arc(0.08, -0.36, 0.045, 0, TAU);
          ctx.fill();
          ctx.fillStyle = "#ff3b30";
          ctx.font = "bold 0.06px system-ui";
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText("1", 0.08, -0.357);
        },
      };
    case "hero":
      return {
        shirt: "#2f6bff",
        pants: "#1f3fb0",
        shoe: "#ff3b30",
        detail: (ctx) => {
          ctx.fillStyle = "#ffd23a";
          ctx.beginPath();
          ctx.moveTo(0, -0.43);
          ctx.lineTo(0.08, -0.36);
          ctx.lineTo(0, -0.27);
          ctx.lineTo(-0.08, -0.36);
          ctx.fill();
          ctx.fillStyle = "#ff3b30";
          star(ctx, 0, -0.355, 0.045, 0.02, 5);
          ctx.fill();
        },
      };
    case "princess":
      return {
        shirt: "#ff7ac6",
        pants: "#ff7ac6",
        shoe: "#ffd23a",
        detail: (ctx) => {
          ctx.fillStyle = "#ffb3e0";
          ctx.beginPath();
          ctx.moveTo(-0.12, -0.3);
          ctx.lineTo(-0.24, -0.06);
          ctx.quadraticCurveTo(0, -0.02, 0.24, -0.06);
          ctx.lineTo(0.12, -0.3);
          ctx.fill();
          ctx.fillStyle = "#fff";
          for (let i = 0; i < 4; i++) {
            ctx.beginPath();
            ctx.arc(-0.15 + i * 0.1, -0.08, 0.015, 0, TAU);
            ctx.fill();
          }
        },
      };
    case "pirate":
      return {
        shirt: "#ffffff",
        pants: "#3a2a1a",
        shoe: "#2a1a10",
        detail: (ctx) => {
          ctx.fillStyle = "#e23b3b";
          for (let i = 0; i < 4; i++) ctx.fillRect(-0.17, -0.46 + i * 0.075, 0.34, 0.035);
          ctx.fillStyle = "#2a1a10";
          ctx.fillRect(-0.17, -0.22, 0.34, 0.04);
          ctx.fillStyle = "#ffd23a";
          ctx.fillRect(-0.03, -0.225, 0.06, 0.05);
        },
      };
    case "astronaut":
      return {
        shirt: "#eef2f7",
        pants: "#dfe5ee",
        shoe: "#9aa6b5",
        detail: (ctx) => {
          ctx.fillStyle = "#3b6cff";
          ctx.fillRect(-0.08, -0.42, 0.16, 0.1);
          ctx.fillStyle = "#ff4d4d";
          ctx.beginPath();
          ctx.arc(-0.04, -0.37, 0.018, 0, TAU);
          ctx.fill();
          ctx.fillStyle = "#4dff88";
          ctx.beginPath();
          ctx.arc(0.04, -0.37, 0.018, 0, TAU);
          ctx.fill();
        },
      };
    case "dino-suit":
      return {
        shirt: "#5fbf5a",
        pants: "#4aa246",
        shoe: "#2f6e2c",
        detail: (ctx) => {
          ctx.fillStyle = "#c8ef9a";
          ctx.beginPath();
          ctx.ellipse(0, -0.32, 0.1, 0.13, 0, 0, TAU);
          ctx.fill();
          ctx.fillStyle = "#f2a93b";
          for (let i = 0; i < 3; i++) {
            ctx.beginPath();
            ctx.moveTo(0.16, -0.45 + i * 0.1);
            ctx.lineTo(0.24, -0.41 + i * 0.1);
            ctx.lineTo(0.16, -0.37 + i * 0.1);
            ctx.fill();
          }
        },
      };
    case "wizard":
      return {
        shirt: "#5b3fd1",
        pants: "#5b3fd1",
        shoe: "#2a1a60",
        detail: (ctx) => {
          ctx.fillStyle = "#ffe066";
          for (const [x, y] of [[-0.08, -0.4], [0.07, -0.3], [-0.05, -0.2]] as const) {
            star(ctx, x, y, 0.03, 0.013, 5);
            ctx.fill();
          }
        },
      };
    case "tee":
    default:
      return {
        shirt: "#2fb7ff",
        pants: "#2d4a8a",
        shoe: "#ffffff",
        detail: (ctx) => {
          ctx.fillStyle = "#ffe14a";
          star(ctx, 0, -0.35, 0.06, 0.026, 5);
          ctx.fill();
        },
      };
  }
}

function drawLegs(ctx: CanvasRenderingContext2D, outfit: OutfitId, t: number, dance: number) {
  const p = outfitPaint(outfit);
  for (const side of [-1, 1]) {
    const kick = Math.sin(t * 6 + (side > 0 ? Math.PI : 0)) * 0.03 * dance;
    ctx.fillStyle = p.pants;
    ctx.beginPath();
    ctx.roundRect(side * 0.1 - 0.05, -0.2, 0.1, 0.18 - Math.max(0, kick), 0.03);
    ctx.fill();
    ctx.fillStyle = p.shoe;
    ctx.beginPath();
    ctx.ellipse(side * 0.11, -0.02 - Math.max(0, kick), 0.075, 0.04, 0, 0, TAU);
    ctx.fill();
  }
}

function drawBody(ctx: CanvasRenderingContext2D, outfit: OutfitId) {
  const p = outfitPaint(outfit);
  ctx.fillStyle = p.shirt;
  ctx.beginPath();
  if (outfit === "princess" || outfit === "wizard") {
    ctx.moveTo(-0.13, -0.48);
    ctx.lineTo(0.13, -0.48);
    ctx.lineTo(0.22, -0.13);
    ctx.lineTo(-0.22, -0.13);
    ctx.closePath();
  } else {
    ctx.roundRect(-0.17, -0.49, 0.34, 0.33, 0.08);
  }
  ctx.fill();
  p.detail?.(ctx);
}

function drawArms(ctx: CanvasRenderingContext2D, look: Look, t: number, dance: number) {
  const p = outfitPaint(look.outfit);
  const skin = look.base === "me" ? SKINS[look.skin] ?? SKINS[1] : "#f0d2b0";
  for (const side of [-1, 1]) {
    const wave = dance > 0 ? Math.sin(t * 8 + side) * 0.9 * dance : 0;
    const up = dance > 0 ? -1.9 + wave * 0.4 : 0.35;
    ctx.save();
    ctx.translate(side * 0.17, -0.44);
    ctx.rotate(side * up);
    ctx.fillStyle = p.shirt;
    ctx.beginPath();
    ctx.roundRect(-0.035, 0, 0.07, 0.17, 0.035);
    ctx.fill();
    ctx.fillStyle = skin;
    ctx.beginPath();
    ctx.arc(0, 0.19, 0.04, 0, TAU);
    ctx.fill();
    if (look.accessory === "wand" && side === 1) {
      ctx.strokeStyle = "#5a3a22";
      ctx.lineWidth = 0.014;
      ctx.beginPath();
      ctx.moveTo(0, 0.19);
      ctx.lineTo(0, 0.36);
      ctx.stroke();
      ctx.fillStyle = "#ffe066";
      star(ctx, 0, 0.38, 0.05, 0.022, 5);
      ctx.fill();
    }
    ctx.restore();
  }
}

function drawCape(ctx: CanvasRenderingContext2D, t: number, hue: number) {
  ctx.fillStyle = hsl(hue, 85, 50);
  ctx.beginPath();
  ctx.moveTo(-0.15, -0.48);
  ctx.lineTo(0.15, -0.48);
  ctx.quadraticCurveTo(0.3 + Math.sin(t * 4) * 0.04, -0.2, 0.26, -0.04);
  ctx.quadraticCurveTo(0, -0.08 + Math.sin(t * 5) * 0.02, -0.26, -0.04);
  ctx.quadraticCurveTo(-0.3 - Math.sin(t * 4) * 0.04, -0.2, -0.15, -0.48);
  ctx.fill();
}

function drawWings(ctx: CanvasRenderingContext2D, t: number) {
  const flap = 0.75 + 0.25 * Math.sin(t * 7);
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.translate(side * 0.1, -0.4);
    ctx.scale(side * flap, 1);
    const g = ctx.createLinearGradient(0, -0.2, 0.35, 0.1);
    g.addColorStop(0, "rgba(160,235,255,0.9)");
    g.addColorStop(1, "rgba(255,170,240,0.7)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(0.16, -0.08, 0.17, 0.12, -0.5, 0, TAU);
    ctx.ellipse(0.13, 0.08, 0.12, 0.08, 0.4, 0, TAU);
    ctx.fill();
    ctx.restore();
  }
}

function drawBowtie(ctx: CanvasRenderingContext2D) {
  ctx.fillStyle = "#ff2d55";
  ctx.beginPath();
  ctx.moveTo(0, -0.46);
  ctx.lineTo(-0.07, -0.5);
  ctx.lineTo(-0.07, -0.42);
  ctx.closePath();
  ctx.moveTo(0, -0.46);
  ctx.lineTo(0.07, -0.5);
  ctx.lineTo(0.07, -0.42);
  ctx.closePath();
  ctx.fill();
}

function drawMedal(ctx: CanvasRenderingContext2D, t: number) {
  ctx.strokeStyle = "#2f6bff";
  ctx.lineWidth = 0.02;
  ctx.beginPath();
  ctx.moveTo(-0.07, -0.48);
  ctx.lineTo(0, -0.33);
  ctx.lineTo(0.07, -0.48);
  ctx.stroke();
  ctx.fillStyle = "#ffc928";
  ctx.beginPath();
  ctx.arc(0, -0.3, 0.05, 0, TAU);
  ctx.fill();
  ctx.fillStyle = `rgba(255,255,255,${0.5 + 0.5 * Math.sin(t * 4)})`;
  star(ctx, 0, -0.3, 0.03, 0.013, 5);
  ctx.fill();
}

/** A small heart-burst helper games can use around a celebrating character. */
export function drawLoveBurst(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, t: number) {
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU + t;
    ctx.fillStyle = hsl(340 + i * 8, 90, 66, 0.85);
    heart(ctx, x + Math.cos(a) * r, y + Math.sin(a) * r, r * 0.18);
    ctx.fill();
  }
}
