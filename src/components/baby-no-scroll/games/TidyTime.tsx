"use client";

// ---------------------------------------------------------------------------
// Tidy Time — toys on a bedroom floor, bins along the bottom, and the first
// rule a child ever really understands: things that go together, go together.
//
//   - Drag a toy to its bin. What "its bin" means grows with the level: colour
//     at 1–4, shape at 5–7, kind at 8–10 (sort.ts).
//   - A wrong bin costs nothing. The bin shakes its head, the toy hops back to
//     the floor, and the game says what it is looking for again.
//   - The bins are huge, and a toy let go near one is nudged in.
//   - Nothing is timed. The round ends when the floor is clear.
//   - The child cheers the tidy-up on from the corner, with their own face.
// ---------------------------------------------------------------------------

import { useEffect, useRef } from "react";
import type { ArcadeGameProps } from "../arcade/types";
import { GameCanvas, type CanvasGame, type GameEnv, type GamePointer } from "./GameCanvas";
import { Particles, TAU, clamp, easeOutBack, glow, hsl, rand, spring, star } from "@/lib/baby-no-scroll/fx";
import { audio, cheer, noise, note, pop, say, tone } from "@/lib/baby-no-scroll/audio";
import {
  belongs,
  binsFor,
  instruction,
  sortLevel,
  starsFor,
  toysFor,
  type Bin,
  type SortLevel,
  type Toy,
  type ToyId,
} from "@/lib/baby-no-scroll/games/sort";

type Live = { current: ArcadeGameProps };

const CORNER = 110;
const TOP_SAFE = 112;

interface FloorToy extends Toy {
  x: number;
  y: number;
  /** Where it rests on the floor, so a wrong drop can hop it back. */
  homeX: number;
  homeY: number;
  rot: number;
  held: boolean;
  gone: boolean;
  /** 0→1 as it drops into a bin. */
  sinking: number;
  wobble: number;
  phase: number;
}

interface BinBox extends Bin {
  x: number;
  y: number;
  w: number;
  h: number;
  shake: number;
  glow: number;
}

function createSort(env: GameEnv, live: Live, level: number): CanvasGame {
  const L: SortLevel = sortLevel(level);
  let w = 0;
  let h = 0;
  let clock = 0;
  const motion = env.reduced ? 0.6 : 1;

  let seed = Math.floor(Math.random() * 1e6) + 1;
  const rnd = () => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return seed / 0x7fffffff;
  };
  const bins: BinBox[] = binsFor(L, rnd).map((b) => ({ ...b, x: 0, y: 0, w: 0, h: 0, shake: 0, glow: 0 }));
  const toys: FloorToy[] = toysFor(L, bins, rnd).map((t) => ({
    ...t,
    x: 0,
    y: 0,
    homeX: 0,
    homeY: 0,
    rot: rand(-0.3, 0.3),
    held: false,
    gone: false,
    sinking: 0,
    wobble: 0,
    phase: rand(0, TAU),
  }));

  const parts = new Particles(360);
  let wrong = 0;
  let tidied = 0;
  let won = false;
  let struggled = false;
  let dragging: FloorToy | null = null;
  let dragId = -1;
  let placed = false;

  const toyR = () => Math.min(w, h) * 0.075;

  function resize(nw: number, nh: number) {
    const first = w === 0;
    w = nw;
    h = nh;
    // The bins sit ABOVE the band the parent's locks live in, rather than
    // squeezing between them — that way they keep the full width of the screen
    // and stay big enough for a toddler to drop a toy into.
    const binH = clamp(h * 0.16, 104, 190);
    const binTop = h - CORNER - 10 - binH;
    const span = w - 36;
    const bw = Math.min(span / bins.length - 12, 280);
    const total = bw * bins.length + 12 * (bins.length - 1);
    bins.forEach((b, i) => {
      b.x = (w - total) / 2 + i * (bw + 12);
      b.y = binTop;
      b.w = bw;
      b.h = binH;
    });

    // Scatter the toys on the open floor above the bins.
    const top = TOP_SAFE + toyR();
    const bottom = binTop - toyR() * 1.3;
    const cols = toys.length <= 6 ? 3 : 4;
    const rows = Math.ceil(toys.length / cols);
    toys.forEach((t, i) => {
      const c = i % cols;
      const r = Math.floor(i / cols);
      const cw = (w - CORNER * 0.7) / cols;
      const chh = Math.max(toyR() * 2.1, (bottom - top) / rows);
      const x = CORNER * 0.35 + cw * (c + 0.5) + (r % 2 ? cw * 0.12 : -cw * 0.12);
      const y = top + chh * (r + 0.5);
      t.homeX = clamp(x, toyR() + 8, w - toyR() - 8);
      t.homeY = clamp(y, top, Math.max(top, bottom));
      if (first || (!t.held && t.sinking === 0)) {
        t.x = t.homeX;
        t.y = t.homeY;
      }
    });
  }

  function binUnder(x: number, y: number): BinBox | null {
    let best: BinBox | null = null;
    let bestD = Infinity;
    for (const b of bins) {
      const cx = b.x + b.w / 2;
      const inside = x >= b.x && x <= b.x + b.w && y >= b.y - b.h * 0.25;
      const d = Math.abs(x - cx);
      if (inside) return b;
      // Near enough counts, by the level's snap distance in bin widths.
      if (y > b.y - b.h * 0.7 && d < b.w * (0.5 + L.snap) && d < bestD) {
        bestD = d;
        best = b;
      }
    }
    return best;
  }

  function drop(t: FloorToy, x: number, y: number) {
    const bin = binUnder(x, y);
    if (!bin) {
      t.held = false;
      t.wobble = 0.4;
      return;
    }
    if (belongs(L, t, bin)) {
      t.held = false;
      t.gone = true;
      t.sinking = 0.0001;
      t.x = bin.x + bin.w / 2;
      bin.glow = 1;
      tidied++;
      placed = true;
      pop(1.15);
      note(Math.min(7, 2 + tidied), { type: "sine", duration: 0.22, gain: 0.12 });
      parts.burst(bin.x + bin.w / 2, bin.y, {
        count: 16,
        speed: [120, 300],
        size: [3, 7],
        life: [0.3, 0.7],
        hues: [bin.hue, bin.hue + 25, 52],
        shapes: ["star", "confetti"],
        gravity: 260,
      });
      if (tidied >= toys.length && !won) {
        won = true;
        cheer(5);
        say("All tidy! Well done!", { pitch: 1.3, rate: 1 });
        parts.burst(w / 2, h * 0.45, { count: 80, speed: [230, 620], size: [4, 11], life: [0.9, 1.8], shapes: ["confetti", "star", "heart"], gravity: 440 });
        window.setTimeout(() => live.current.onWin(starsFor(wrong)), 620);
      }
      return;
    }
    // Wrong bin: it shakes its head and the toy hops home. Nothing is lost.
    t.held = false;
    t.wobble = 0.75;
    bin.shake = 0.55;
    wrong++;
    noise(0.16, 420, 0.06);
    tone(220, { type: "triangle", duration: 0.16, gain: 0.05 });
    say(instruction(L), { pitch: 1.25, rate: 1 });
    if (wrong >= L.struggleAt && !struggled) {
      struggled = true;
      live.current.onStruggle();
    }
  }

  // --- painting ----------------------------------------------------------------

  function drawRoom(ctx: CanvasRenderingContext2D, t: number) {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, "#ffe6c7");
    g.addColorStop(0.45, "#ffd0b0");
    g.addColorStop(1, "#e0a98c");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    // Wallpaper dots.
    ctx.fillStyle = "rgba(255,255,255,0.4)";
    for (let y = TOP_SAFE * 0.4; y < h * 0.62; y += Math.min(w, h) * 0.1) {
      for (let x = 0; x < w + 40; x += Math.min(w, h) * 0.1) {
        const off = (Math.round(y / (Math.min(w, h) * 0.1)) % 2) * Math.min(w, h) * 0.05;
        ctx.beginPath();
        ctx.arc(x + off, y, Math.min(w, h) * 0.009, 0, TAU);
        ctx.fill();
      }
    }

    // Floorboards under the bins.
    const floorY = h * 0.62;
    ctx.fillStyle = "#c08a5c";
    ctx.fillRect(0, floorY, w, h - floorY);
    ctx.strokeStyle = "rgba(120,78,44,0.5)";
    ctx.lineWidth = 3;
    for (let i = 1; i < 6; i++) {
      ctx.beginPath();
      ctx.moveTo((w / 6) * i, floorY);
      ctx.lineTo((w / 6) * i + (i % 2 ? 24 : -24), h);
      ctx.stroke();
    }
    ctx.strokeStyle = "rgba(255,255,255,0.4)";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(0, floorY);
    ctx.lineTo(w, floorY);
    ctx.stroke();

    // Dust motes.
    if (!env.reduced) {
      for (let i = 0; i < 10; i++) {
        const x = ((i * 157 + t * 12) % (w + 40)) - 20;
        const y = h * (0.15 + ((i * 0.11) % 0.4)) + Math.sin(t + i) * 10;
        glow(ctx, x, y, 12, "rgba(255,255,255,0.3)");
      }
    }
  }

  /** Every toy the game can draw, in a box of radius r centred on 0,0. */
  function drawAsk(ctx: CanvasRenderingContext2D) {
    // What this round is asking for, in words, under the child's face badge —
    // the game says it aloud too, but a spoken-only instruction is a hidden one.
    const text = instruction(L);
    ctx.font = "600 23px ui-rounded, system-ui, sans-serif";
    const tw = Math.min(ctx.measureText(text).width, w - CORNER * 1.4);
    const bw = tw + 52;
    const bh = 54;
    const x = w / 2 - bw / 2;
    const y = TOP_SAFE + 8;
    ctx.fillStyle = "rgba(40,18,10,0.42)";
    ctx.beginPath();
    ctx.roundRect(x, y, bw, bh, 20);
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.28)";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = "#ffffff";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, w / 2, y + bh / 2, w - CORNER * 1.4);
  }

  function drawToy(ctx: CanvasRenderingContext2D, id: ToyId, hue: number, r: number, t: number) {
    const fill = (l = 60) => hsl(hue, 88, l);
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    switch (id) {
      case "ball": {
        const g = ctx.createRadialGradient(-r * 0.3, -r * 0.35, r * 0.1, 0, 0, r);
        g.addColorStop(0, hsl(hue, 100, 85));
        g.addColorStop(1, hsl(hue, 85, 45));
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = "rgba(255,255,255,0.85)";
        ctx.lineWidth = Math.max(2, r * 0.12);
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.55, 0.4, 2.6);
        ctx.stroke();
        break;
      }
      case "block": {
        ctx.fillStyle = fill(58);
        ctx.beginPath();
        ctx.roundRect(-r * 0.82, -r * 0.82, r * 1.64, r * 1.64, r * 0.2);
        ctx.fill();
        ctx.fillStyle = "rgba(255,255,255,0.8)";
        for (const [dx, dy] of [[-0.3, -0.3], [0.3, -0.3], [-0.3, 0.3], [0.3, 0.3]] as const) {
          ctx.beginPath();
          ctx.arc(dx * r, dy * r, r * 0.13, 0, TAU);
          ctx.fill();
        }
        break;
      }
      case "ring": {
        ctx.strokeStyle = fill(58);
        ctx.lineWidth = r * 0.42;
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.68, 0, TAU);
        ctx.stroke();
        ctx.strokeStyle = "rgba(255,255,255,0.6)";
        ctx.lineWidth = r * 0.1;
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.78, 3.5, 5);
        ctx.stroke();
        break;
      }
      case "star": {
        ctx.fillStyle = fill(62);
        star(ctx, 0, 0, r, r * 0.48, 5);
        ctx.fill();
        ctx.strokeStyle = "rgba(255,255,255,0.75)";
        ctx.lineWidth = Math.max(2, r * 0.08);
        star(ctx, 0, 0, r, r * 0.48, 5);
        ctx.stroke();
        break;
      }
      case "drum": {
        ctx.fillStyle = fill(55);
        ctx.beginPath();
        ctx.roundRect(-r * 0.7, -r * 0.4, r * 1.4, r * 0.85, r * 0.12);
        ctx.fill();
        ctx.fillStyle = "#fff4dd";
        ctx.beginPath();
        ctx.ellipse(0, -r * 0.4, r * 0.7, r * 0.2, 0, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = "rgba(255,255,255,0.7)";
        ctx.lineWidth = Math.max(2, r * 0.07);
        for (let i = 0; i < 4; i++) {
          ctx.beginPath();
          ctx.moveTo(-r * 0.7 + (i * r * 1.4) / 3, -r * 0.3);
          ctx.lineTo(-r * 0.55 + (i * r * 1.4) / 3, r * 0.4);
          ctx.stroke();
        }
        break;
      }
      case "car":
      case "bus": {
        const long = id === "bus";
        const bw = long ? r * 1.9 : r * 1.6;
        ctx.fillStyle = fill(56);
        ctx.beginPath();
        ctx.roundRect(-bw / 2, -r * 0.42, bw, r * 0.78, r * 0.2);
        ctx.fill();
        if (!long) {
          ctx.beginPath();
          ctx.roundRect(-bw * 0.26, -r * 0.78, bw * 0.55, r * 0.42, r * 0.14);
          ctx.fill();
        }
        ctx.fillStyle = "#cfe9ff";
        if (long) {
          for (let i = 0; i < 3; i++) {
            ctx.beginPath();
            ctx.roundRect(-bw * 0.38 + i * bw * 0.27, -r * 0.3, bw * 0.2, r * 0.3, r * 0.06);
            ctx.fill();
          }
        } else {
          ctx.beginPath();
          ctx.roundRect(-bw * 0.2, -r * 0.7, bw * 0.4, r * 0.3, r * 0.08);
          ctx.fill();
        }
        ctx.fillStyle = "#2a2a36";
        for (const dx of [-bw * 0.28, bw * 0.28]) {
          ctx.beginPath();
          ctx.arc(dx, r * 0.36, r * 0.2, 0, TAU);
          ctx.fill();
        }
        break;
      }
      case "boat": {
        ctx.fillStyle = fill(56);
        ctx.beginPath();
        ctx.moveTo(-r * 0.85, -r * 0.1);
        ctx.quadraticCurveTo(-r * 0.7, r * 0.5, 0, r * 0.5);
        ctx.quadraticCurveTo(r * 0.7, r * 0.5, r * 0.85, -r * 0.1);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = "#fff4dd";
        ctx.beginPath();
        ctx.moveTo(0, -r * 0.85);
        ctx.lineTo(r * 0.5, -r * 0.14);
        ctx.lineTo(0, -r * 0.14);
        ctx.closePath();
        ctx.fill();
        break;
      }
      case "duck": {
        ctx.fillStyle = "#ffd23a";
        ctx.beginPath();
        ctx.ellipse(0, r * 0.15, r * 0.8, r * 0.55, 0, 0, TAU);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(r * 0.42, -r * 0.4, r * 0.38, 0, TAU);
        ctx.fill();
        ctx.fillStyle = "#ff9a3a";
        ctx.beginPath();
        ctx.ellipse(r * 0.82, -r * 0.34, r * 0.22, r * 0.12, 0, 0, TAU);
        ctx.fill();
        ctx.fillStyle = "#2a1a10";
        ctx.beginPath();
        ctx.arc(r * 0.5, -r * 0.48, r * 0.07, 0, TAU);
        ctx.fill();
        break;
      }
      case "teddy":
      case "bunny":
      case "cat": {
        const earTall = id === "bunny";
        ctx.fillStyle = id === "teddy" ? "#c58a52" : fill(66);
        // Ears.
        for (const side of [-1, 1]) {
          ctx.beginPath();
          if (earTall) ctx.ellipse(side * r * 0.34, -r * 0.82, r * 0.17, r * 0.42, side * 0.18, 0, TAU);
          else if (id === "cat") {
            ctx.moveTo(side * r * 0.2, -r * 0.5);
            ctx.lineTo(side * r * 0.62, -r * 0.95);
            ctx.lineTo(side * r * 0.66, -r * 0.42);
            ctx.closePath();
          } else ctx.arc(side * r * 0.52, -r * 0.5, r * 0.26, 0, TAU);
          ctx.fill();
        }
        // Head.
        ctx.beginPath();
        ctx.arc(0, -r * 0.06, r * 0.62, 0, TAU);
        ctx.fill();
        // Muzzle.
        ctx.fillStyle = "rgba(255,255,255,0.85)";
        ctx.beginPath();
        ctx.ellipse(0, r * 0.16, r * 0.3, r * 0.22, 0, 0, TAU);
        ctx.fill();
        ctx.fillStyle = "#2a1a10";
        ctx.beginPath();
        ctx.arc(-r * 0.22, -r * 0.12, r * 0.08, 0, TAU);
        ctx.arc(r * 0.22, -r * 0.12, r * 0.08, 0, TAU);
        ctx.arc(0, r * 0.08, r * 0.09, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = "#2a1a10";
        ctx.lineWidth = Math.max(1.5, r * 0.05);
        ctx.beginPath();
        ctx.arc(0, r * 0.14, r * 0.14, 0.3, Math.PI - 0.3);
        ctx.stroke();
        if (id === "cat") {
          for (const side of [-1, 1]) {
            for (let i = -1; i <= 1; i++) {
              ctx.beginPath();
              ctx.moveTo(side * r * 0.26, r * 0.1 + i * r * 0.05);
              ctx.lineTo(side * r * 0.66, r * 0.05 + i * r * 0.12);
              ctx.stroke();
            }
          }
        }
        break;
      }
    }
    void t;
  }

  function drawBin(ctx: CanvasRenderingContext2D, b: BinBox, t: number) {
    const shake = b.shake > 0 ? Math.sin(b.shake * 50) * b.w * 0.03 : 0;
    ctx.save();
    ctx.translate(b.x + b.w / 2 + shake, b.y);

    if (b.glow > 0) glow(ctx, 0, b.h * 0.3, b.w * 0.9, hsl(b.hue, 95, 65, b.glow * 0.7));

    // The bin: a tub that tapers in, with a bright rim.
    const g = ctx.createLinearGradient(0, 0, 0, b.h);
    g.addColorStop(0, hsl(b.hue, 92, 62));
    g.addColorStop(1, hsl(b.hue, 85, 36));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(-b.w / 2, 0);
    ctx.lineTo(b.w / 2, 0);
    ctx.lineTo(b.w * 0.38, b.h);
    ctx.lineTo(-b.w * 0.38, b.h);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = hsl(b.hue, 95, 76);
    ctx.beginPath();
    ctx.roundRect(-b.w / 2 - 6, -14, b.w + 12, 24, 12);
    ctx.fill();
    // The dark inside, so a toy visibly goes IN.
    ctx.fillStyle = "rgba(20,10,30,0.4)";
    ctx.beginPath();
    ctx.ellipse(0, 2, b.w * 0.46, 10, 0, 0, TAU);
    ctx.fill();

    // What this bin takes: colour rounds say it with colour, the others with a
    // big drawn symbol. Never an unlabelled icon.
    const sy = b.h * 0.52;
    const sr = Math.min(b.w, b.h) * 0.26;
    if (L.by === "shape") {
      ctx.fillStyle = "rgba(255,255,255,0.92)";
      if (b.value === "round") {
        ctx.beginPath();
        ctx.arc(0, sy, sr, 0, TAU);
        ctx.fill();
      } else if (b.value === "square") {
        ctx.beginPath();
        ctx.roundRect(-sr, sy - sr, sr * 2, sr * 2, sr * 0.2);
        ctx.fill();
      } else {
        star(ctx, 0, sy, sr * 1.15, sr * 0.5, 5);
        ctx.fill();
      }
    } else if (L.by === "kind") {
      const id: ToyId = b.value === "animal" ? "teddy" : b.value === "vehicle" ? "car" : "ball";
      ctx.save();
      ctx.translate(0, sy);
      drawToy(ctx, id, 0, sr, t);
      ctx.restore();
      // Painted white-ish so it reads as a label rather than a loose toy.
      ctx.fillStyle = "rgba(255,255,255,0.22)";
      ctx.beginPath();
      ctx.arc(0, sy, sr * 1.25, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  return {
    resize,
    frame(ctx, dt, t) {
      clock += dt;

      for (const b of bins) {
        b.shake = Math.max(0, b.shake - dt);
        b.glow = Math.max(0, b.glow - dt * 1.6);
      }
      for (const tt of toys) {
        tt.wobble = Math.max(0, tt.wobble - dt);
        if (tt.sinking > 0) tt.sinking = Math.min(1.2, tt.sinking + dt * 2.6);
        if (!tt.held && tt.sinking === 0) {
          // Springs home after a wrong drop.
          const [nx] = spring(tt.x, 0, tt.homeX, dt, 110, 13);
          const [ny] = spring(tt.y, 0, tt.homeY, dt, 110, 13);
          tt.x = nx;
          tt.y = ny;
        }
      }

      parts.update(dt);

      drawRoom(ctx, t);
      drawAsk(ctx);
      for (const b of bins) drawBin(ctx, b, t);

      const r = toyR();
      for (const tt of toys) {
        if (tt.sinking >= 1.2) continue;
        const sink = tt.sinking > 0 ? Math.min(1, tt.sinking) : 0;
        const wob = tt.wobble > 0 ? Math.sin(tt.wobble * 42) * r * 0.22 : 0;
        ctx.save();
        ctx.translate(tt.x + wob, tt.y + sink * r * 1.6);
        const lift = tt.held ? 1.14 : 1;
        ctx.scale(lift * (1 - sink * 0.5), lift * (1 - sink * 0.5));
        ctx.rotate(tt.rot + Math.sin(t * 1.6 + tt.phase) * 0.05 * motion + sink * 0.6);
        ctx.globalAlpha = 1 - sink * 0.7;
        if (tt.held) {
          ctx.shadowColor = "rgba(0,0,0,0.35)";
          ctx.shadowBlur = 24;
          ctx.shadowOffsetY = 12;
        }
        drawToy(ctx, tt.id, tt.hue, r, t);
        ctx.restore();
      }

      parts.draw(ctx);

      // A hand showing the first drag, until the child makes a move.
      if (!placed && toys.length) {
        const from = toys.find((x) => !x.gone);
        const home = from ? bins.find((b) => belongs(L, from, b)) : null;
        if (from && home) {
          const k = (t * 0.5) % 1;
          const e = easeOutBack(Math.min(1, k * 1.4));
          const hx = from.x + (home.x + home.w / 2 - from.x) * e;
          const hy = from.y + (home.y - from.y) * e;
          ctx.globalAlpha = 0.5 * (1 - Math.max(0, k - 0.8) * 5);
          ctx.fillStyle = "#ffffff";
          ctx.beginPath();
          ctx.ellipse(hx, hy, 15, 21, 0.2, 0, TAU);
          ctx.fill();
          ctx.beginPath();
          ctx.roundRect(hx - 9, hy + 10, 18, 26, 9);
          ctx.fill();
          ctx.globalAlpha = 1;
        }
      }
    },
    down(p: GamePointer) {
      if (live.current.paused) return;
      audio();
      const r = toyR();
      let best: FloorToy | null = null;
      let bestD = Infinity;
      for (const tt of toys) {
        if (tt.gone) continue;
        const d = Math.hypot(tt.x - p.x, tt.y - p.y);
        if (d < r * 1.5 && d < bestD) {
          bestD = d;
          best = tt;
        }
      }
      if (!best) return;
      dragging = best;
      dragId = p.id;
      best.held = true;
      best.x = p.x;
      best.y = p.y;
      tone(560, { type: "sine", duration: 0.07, gain: 0.05 });
    },
    move(p: GamePointer) {
      if (!dragging || p.id !== dragId) return;
      dragging.x = p.x;
      dragging.y = p.y;
    },
    up(p: GamePointer) {
      if (!dragging || p.id !== dragId) return;
      const t = dragging;
      dragging = null;
      dragId = -1;
      drop(t, p.x, p.y);
    },
  };
}

export function TidyTime(props: ArcadeGameProps) {
  const live = useRef(props);
  live.current = props;
  const { level } = props;
  useEffect(() => {
    say(instruction(sortLevel(level)), { pitch: 1.28, rate: 0.98 });
  }, [level]);
  return (
    <div className="bns-game">
      <GameCanvas create={(env) => createSort(env, live, level)} />
    </div>
  );
}
