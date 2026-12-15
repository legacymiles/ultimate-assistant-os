// ---------------------------------------------------------------------------
// The toy cars, drawn side-on like a toy on the carpet, with the child's own
// character driving — their head pops out of the window. Shared by every game
// with a car in it.
//
// Units: the car is 1 long, origin between the wheels on the ground, facing
// right (+x). drawCar() scales to `size` px long at (x, y).
// ---------------------------------------------------------------------------

import { TAU, hsl, star } from "./fx";
import { drawCharacter } from "./character";
import type { Look } from "./kid";
import type { CarId } from "./cosmetics";

export interface DrawCarOptions {
  x: number;
  y: number;
  /** Length in px. */
  size: number;
  /** Tilt in radians (clamped by the caller). */
  tilt?: number;
  /** Face left instead of right. */
  flip?: boolean;
  /** Distance travelled, px — turns the wheels. */
  odo?: number;
  t: number;
  /** Squash on landing / honk, 0..1. */
  squash?: number;
  driver?: { look: Look; photo?: CanvasImageSource | null } | null;
  /** 0..1 how fast — exhaust puffs and the rocket's flame. */
  speed?: number;
}

interface Body {
  color: string;
  dark: string;
  wheel: number; // radius in car units
  ride: number; // body bottom height
  height: number;
}

function bodyOf(id: CarId): Body {
  switch (id) {
    case "bubble-car":
      return { color: "#3fc5ff", dark: "#1d8fc7", wheel: 0.13, ride: 0.12, height: 0.36 };
    case "fire-truck":
      return { color: "#ff3b30", dark: "#b8241b", wheel: 0.13, ride: 0.13, height: 0.4 };
    case "taxi":
      return { color: "#ffcf2e", dark: "#d39d00", wheel: 0.12, ride: 0.11, height: 0.34 };
    case "police":
      return { color: "#f4f6fb", dark: "#1f3fb0", wheel: 0.12, ride: 0.11, height: 0.34 };
    case "ice-cream":
      return { color: "#ffb3dd", dark: "#e46aaa", wheel: 0.12, ride: 0.13, height: 0.44 };
    case "monster":
      return { color: "#5fd35a", dark: "#2f8f2c", wheel: 0.22, ride: 0.3, height: 0.32 };
    case "rocket":
      return { color: "#8a5cff", dark: "#5a2fd0", wheel: 0.11, ride: 0.12, height: 0.3 };
    case "red-racer":
    default:
      return { color: "#ff3b4a", dark: "#b81f2c", wheel: 0.12, ride: 0.09, height: 0.26 };
  }
}

export function drawCar(ctx: CanvasRenderingContext2D, id: CarId, o: DrawCarOptions): void {
  const b = bodyOf(id);
  const sq = o.squash ?? 0;
  ctx.save();
  ctx.translate(o.x, o.y);
  ctx.rotate(o.tilt ?? 0);
  ctx.scale((o.flip ? -1 : 1) * o.size * (1 + sq * 0.08), o.size * (1 - sq * 0.1));
  ctx.lineJoin = "round";
  ctx.lineCap = "round";

  // shadow
  ctx.fillStyle = "rgba(0,0,0,0.22)";
  ctx.beginPath();
  ctx.ellipse(0, 0.015, 0.52, 0.05, 0, 0, TAU);
  ctx.fill();

  // exhaust / flame
  const speed = o.speed ?? 0;
  if (id === "rocket") {
    const fl = 0.12 + speed * 0.3 + Math.sin(o.t * 40) * 0.03;
    const g = ctx.createLinearGradient(-0.5, 0, -0.5 - fl, 0);
    g.addColorStop(0, "#fff6a0");
    g.addColorStop(0.5, "#ff9a2e");
    g.addColorStop(1, "rgba(255,60,40,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(-0.48, -b.ride - 0.05);
    ctx.lineTo(-0.5 - fl, -b.ride - 0.12);
    ctx.lineTo(-0.48, -b.ride - 0.2);
    ctx.fill();
  }

  const top = -b.ride - b.height;
  // --- driver (behind the body, in the window) ---
  const winX = id === "fire-truck" ? 0.24 : id === "ice-cream" ? 0.22 : 0.02;
  if (o.driver) {
    drawCharacter(ctx, {
      x: winX,
      y: top + 0.02,
      size: 0.62,
      t: o.t,
      look: o.driver.look,
      photo: o.driver.photo,
      headOnly: true,
      expression: speed > 0.6 ? "wow" : "happy",
    });
  }

  // --- body ---
  ctx.fillStyle = b.color;
  ctx.strokeStyle = b.dark;
  ctx.lineWidth = 0.02;
  ctx.beginPath();
  switch (id) {
    case "bubble-car":
      ctx.moveTo(-0.46, -b.ride);
      ctx.quadraticCurveTo(-0.5, top + 0.05, -0.2, top + 0.08);
      ctx.lineTo(0.3, top + 0.08);
      ctx.quadraticCurveTo(0.52, top + 0.1, 0.5, -b.ride);
      break;
    case "fire-truck":
    case "ice-cream":
      ctx.moveTo(-0.5, -b.ride);
      ctx.lineTo(-0.5, top);
      ctx.lineTo(0.08, top);
      ctx.lineTo(0.12, top + 0.05);
      ctx.lineTo(0.4, top + 0.08);
      ctx.quadraticCurveTo(0.52, top + 0.12, 0.52, -b.ride);
      break;
    default:
      ctx.moveTo(-0.5, -b.ride);
      ctx.quadraticCurveTo(-0.52, top + 0.12, -0.32, top + 0.1);
      ctx.lineTo(0.18, top + 0.1);
      ctx.quadraticCurveTo(0.5, top + 0.12, 0.52, -b.ride - 0.02);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // window glass over the driver's chest — the head pokes up above it
  ctx.fillStyle = "rgba(190,235,255,0.55)";
  ctx.beginPath();
  ctx.roundRect(winX - 0.15, top + 0.1, 0.3, 0.05, 0.02);
  ctx.fill();
  // gloss
  ctx.fillStyle = "rgba(255,255,255,0.35)";
  ctx.beginPath();
  ctx.ellipse(-0.18, -b.ride - b.height * 0.55, 0.18, 0.03, 0, 0, TAU);
  ctx.fill();

  // --- details per car ---
  switch (id) {
    case "red-racer":
      ctx.fillStyle = "#fff";
      ctx.beginPath();
      ctx.arc(-0.22, -b.ride - 0.09, 0.065, 0, TAU);
      ctx.fill();
      ctx.fillStyle = b.dark;
      ctx.font = "bold 0.09px system-ui";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("1", -0.22, -b.ride - 0.085);
      ctx.fillStyle = "#222";
      ctx.fillRect(-0.56, top + 0.02, 0.12, 0.035);
      ctx.fillRect(-0.53, top + 0.04, 0.03, 0.08);
      break;
    case "fire-truck":
      ctx.fillStyle = "#d0d4da";
      for (let i = 0; i < 5; i++) ctx.fillRect(-0.46 + i * 0.1, top - 0.06, 0.02, 0.06);
      ctx.fillRect(-0.48, top - 0.07, 0.5, 0.02);
      ctx.fillStyle = Math.sin(o.t * 12) > 0 ? "#2f7bff" : "#ff3b30";
      ctx.beginPath();
      ctx.roundRect(0.18, top + 0.02, 0.1, 0.05, 0.02);
      ctx.fill();
      break;
    case "taxi":
      ctx.fillStyle = "#222";
      for (let i = 0; i < 8; i++) if (i % 2 === 0) ctx.fillRect(-0.44 + i * 0.1, -b.ride - 0.1, 0.1, 0.035);
      ctx.fillStyle = "#fff";
      ctx.beginPath();
      ctx.roundRect(-0.12, top + 0.02, 0.2, 0.07, 0.02);
      ctx.fill();
      break;
    case "police":
      ctx.fillStyle = "#1f3fb0";
      ctx.fillRect(-0.5, -b.ride - 0.13, 1.0, 0.06);
      ctx.fillStyle = Math.sin(o.t * 14) > 0 ? "#ff2d2d" : "#2f7bff";
      ctx.beginPath();
      ctx.roundRect(-0.25, top + 0.03, 0.12, 0.06, 0.02);
      ctx.fill();
      break;
    case "ice-cream": {
      ctx.fillStyle = "#e9b36b";
      ctx.beginPath();
      ctx.moveTo(-0.28, top);
      ctx.lineTo(-0.2, top - 0.2);
      ctx.lineTo(-0.12, top);
      ctx.fill();
      ctx.fillStyle = "#fff1f8";
      ctx.beginPath();
      ctx.arc(-0.2, top - 0.22, 0.085, 0, TAU);
      ctx.fill();
      ctx.fillStyle = "#ff7ab8";
      ctx.beginPath();
      ctx.arc(-0.2, top - 0.29, 0.06, 0, TAU);
      ctx.fill();
      ctx.fillStyle = "#fff";
      for (let i = 0; i < 4; i++) {
        ctx.beginPath();
        ctx.arc(-0.42 + i * 0.12, -b.ride - 0.08, 0.025, 0, TAU);
        ctx.fill();
      }
      break;
    }
    case "monster":
      ctx.fillStyle = "#1c1c1c";
      ctx.fillRect(-0.32, -b.ride, 0.64, 0.05);
      ctx.fillStyle = "#ffd23a";
      star(ctx, -0.2, -b.ride - 0.15, 0.06, 0.025, 5);
      ctx.fill();
      break;
    case "rocket":
      ctx.fillStyle = "#ffe066";
      ctx.beginPath();
      ctx.moveTo(-0.1, top + 0.1);
      ctx.lineTo(-0.3, top - 0.08);
      ctx.lineTo(-0.36, top + 0.1);
      ctx.fill();
      ctx.fillStyle = hsl((o.t * 200) % 360, 90, 70);
      ctx.beginPath();
      ctx.arc(0.36, -b.ride - 0.12, 0.035, 0, TAU);
      ctx.fill();
      break;
    case "bubble-car":
      ctx.fillStyle = "#fff";
      ctx.beginPath();
      ctx.arc(0.42, -b.ride - 0.1, 0.03, 0, TAU);
      ctx.fill();
      break;
  }
  // headlight
  ctx.fillStyle = "#fff6b0";
  ctx.beginPath();
  ctx.arc(0.49, -b.ride - 0.08, 0.025, 0, TAU);
  ctx.fill();

  // --- wheels ---
  const spin = (o.odo ?? 0) / (o.size * b.wheel * 2 * Math.PI) * TAU;
  for (const wx of [-0.3, 0.3]) {
    ctx.save();
    ctx.translate(wx, -b.wheel);
    ctx.fillStyle = "#1b1b22";
    ctx.beginPath();
    ctx.arc(0, 0, b.wheel, 0, TAU);
    ctx.fill();
    ctx.fillStyle = "#d9dde6";
    ctx.beginPath();
    ctx.arc(0, 0, b.wheel * 0.5, 0, TAU);
    ctx.fill();
    ctx.rotate(spin);
    ctx.strokeStyle = "#8b93a3";
    ctx.lineWidth = 0.02;
    for (let i = 0; i < 3; i++) {
      ctx.rotate(TAU / 3);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(b.wheel * 0.48, 0);
      ctx.stroke();
    }
    ctx.restore();
  }
  ctx.restore();
}
