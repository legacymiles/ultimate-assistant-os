"use client";

// ---------------------------------------------------------------------------
// Space Blasters — the child flies a rocket with their own face in the window,
// and pops smiling bubbles floating down out of a nebula.
//
// This is the shooting game the owner asked for for 3–6 year olds, and every
// decision in it is about keeping that word harmless:
//
//   - The targets are BUBBLES with happy faces. They giggle and burst into
//     confetti. Nothing is an enemy, nothing shoots back, nothing is damaged,
//     and the round can only ever end in a win.
//   - Steering is the whole interface: drag anywhere and the rocket slides to
//     the finger on a spring. The rocket fires on its own, because a small
//     hand cannot aim and press at the same time.
//   - The goal is a row of empty bubble slots across the top. Every pop flies
//     up into the next slot and is counted out loud, so a child who cannot
//     read can see exactly how close they are.
//   - A bubble that drifts off the bottom costs nothing. It is a "missed" only
//     for the star score.
//   - Help arrives on its own: a ghost hand shows the drag before the first
//     touch, and after six quiet seconds the nearest bubble gets a ring.
//
// Levels (blast.ts): more bubbles, faster, smaller, drifting sideways from 3;
// golden stars worth three from 2; big ones that split in two from 4; tough
// ones with a shell that cracks first from 6.
// ---------------------------------------------------------------------------

import { useEffect, useRef } from "react";
import type { ArcadeGameProps } from "../arcade/types";
import { GameCanvas, type CanvasGame, type GameEnv, type GamePointer } from "./GameCanvas";
import {
  Particles,
  TAU,
  clamp,
  drawTwinkles,
  easeOutBack,
  glow,
  hsl,
  makeTwinkles,
  rand,
  spring,
  star,
  type Twinkle,
} from "@/lib/baby-no-scroll/fx";
import { audio, cheer, noise, note, pop, say, tone } from "@/lib/baby-no-scroll/audio";
import { drawCharacter } from "@/lib/baby-no-scroll/character";
import { getKid, getPhoto } from "@/lib/baby-no-scroll/kidStore";
import {
  blastLevel,
  hits,
  hitsNeeded,
  nextBubble,
  radiusOf,
  rocketX,
  slotLayout,
  splitOffsets,
  starsFor,
  worth,
  type BlastLevel,
  type BubbleKind,
} from "@/lib/baby-no-scroll/games/blast";

type Live = { current: ArcadeGameProps };

/** The corners the parent's lock may sit in, and the top strip the badge uses. */
const CORNER = 110;
const TOP_SAFE = 112;

interface Bubble {
  kind: BubbleKind;
  x: number;
  y: number;
  r: number;
  vx: number;
  hue: number;
  /** Hits taken so far. */
  hit: number;
  /** 0→1 as it blows up into existence. */
  grow: number;
  phase: number;
  /** Seconds of the wobble left after a bolt that did not pop it. */
  shake: number;
  /** One of four drawn faces. */
  face: number;
}

interface Bolt {
  x: number;
  y: number;
  vy: number;
  hue: number;
  born: number;
}

interface Flyer {
  sx: number;
  sy: number;
  t: number;
  slot: number;
  hue: number;
}

function createBlast(env: GameEnv, live: Live, age: string, level: number): CanvasGame {
  const L: BlastLevel = blastLevel(level);
  let w = 0;
  let h = 0;
  let clock = 0;

  const bubbles: Bubble[] = [];
  const bolts: Bolt[] = [];
  const flyers: Flyer[] = [];
  const parts = new Particles(620);
  let twinkles: Twinkle[] = [];
  const motion = env.reduced ? 0.55 : 1;

  // The rocket.
  let rx = 0;
  let rxTarget = 0;
  let rxVel = 0;
  let tilt = 0;
  let tiltVel = 0;
  let thrust = 0;

  let popped = 0;
  let missed = 0;
  let nextSpawn = 0.5;
  let nextFire = 0.4;
  let touched = false;
  let lastPopAt = 0;
  let won = false;
  let struggled = false;
  let flash = 0;
  let hintRing = 0;

  const rocketW = () => clamp(Math.min(w, h) * 0.2, 64, 150);
  const rocketY = () => h - CORNER * 0.55;
  const boltR = () => Math.max(3, Math.min(w, h) * 0.012);

  function resize(nw: number, nh: number) {
    const first = w === 0;
    w = nw;
    h = nh;
    twinkles = makeTwinkles(w, h, env.reduced ? 0.00006 : 0.00016);
    if (first) {
      rx = w / 2;
      rxTarget = w / 2;
    } else {
      rxTarget = rocketX(rxTarget, w, rocketW(), CORNER);
      rx = rocketX(rx, w, rocketW(), CORNER);
    }
  }

  // --- bubbles --------------------------------------------------------------------

  function spawn() {
    if (bubbles.length >= L.maxOnScreen) return;
    const kind = nextBubble(L, Math.random());
    const r = radiusOf(kind, L, w, h);
    // Level 1 drops them down the middle third, so a child who has not worked
    // out the steering yet still pops the first one.
    const span = L.level === 1 ? 0.34 : 0.86;
    const x = w * (0.5 - span / 2) + Math.random() * w * span;
    bubbles.push({
      kind,
      x: clamp(x, r + 6, w - r - 6),
      y: TOP_SAFE + r * 0.2 - r * 1.6,
      r,
      vx: L.drift === 0 ? 0 : rand(-1, 1) * L.drift * w,
      hue: kind === "star" ? 46 : kind === "tough" ? 196 : [330, 12, 142, 200, 268, 305][Math.floor(Math.random() * 6)],
      hit: 0,
      grow: 0,
      phase: rand(0, TAU),
      shake: 0,
      face: Math.floor(Math.random() * 4),
    });
  }

  function fire() {
    const bw = rocketW();
    bolts.push({
      x: rx,
      y: rocketY() - bw * 0.52,
      vy: -h * 1.45,
      hue: 185 + Math.sin(clock * 3) * 25,
      born: clock,
    });
    thrust = 1;
    tone(620 + Math.sin(clock * 5) * 60, { type: "triangle", duration: 0.07, gain: 0.05, attack: 0.004 });
  }

  function burst(b: Bubble) {
    parts.burst(b.x, b.y, {
      count: b.kind === "big" ? 34 : 22,
      speed: [130, 420],
      size: [3, 8],
      life: [0.45, 0.95],
      hues: [b.hue, b.hue + 30, 50],
      shapes: b.kind === "star" ? ["star", "confetti"] : ["confetti", "dot", "ring"],
      gravity: 160,
    });
  }

  function popBubble(b: Bubble, i: number) {
    burst(b);
    bubbles.splice(i, 1);
    const gained = worth(b.kind);
    const before = popped;
    popped = Math.min(L.goal, popped + gained);
    lastPopAt = clock;
    flash = 0.5;

    for (let s = before; s < popped; s++) {
      flyers.push({ sx: b.x, sy: b.y, t: 0, slot: s, hue: b.hue });
    }

    if (b.kind === "star") {
      cheer(3);
      say("Super star!", { pitch: 1.35, rate: 1 });
    } else {
      pop(b.kind === "big" ? 0.85 : 1.15);
      noise(0.1, 1400, 0.05, "highpass");
    }
    // Counting out loud is the whole point of the slot row.
    if (popped <= 10 && gained === 1) say(String(popped), { pitch: 1.3, rate: 1.05 });

    if (b.kind === "big") {
      for (const o of splitOffsets(b.r)) {
        const r = radiusOf("plain", L, w, h) * 0.9;
        bubbles.push({
          kind: "plain",
          x: clamp(b.x + o.dx, r + 6, w - r - 6),
          y: b.y + o.dy,
          r,
          vx: o.vx * Math.max(40, L.drift * w),
          hue: b.hue,
          hit: 0,
          grow: 0.45,
          phase: rand(0, TAU),
          shake: 0,
          face: Math.floor(Math.random() * 4),
        });
      }
      note(2, { type: "square", duration: 0.18, gain: 0.07 });
    }

    if (popped >= L.goal && !won) {
      won = true;
      const stars = starsFor(missed, L.goal);
      cheer(5);
      parts.burst(w / 2, h * 0.4, {
        count: 70,
        speed: [220, 620],
        size: [4, 11],
        life: [0.9, 1.8],
        shapes: ["confetti", "star", "heart"],
        gravity: 420,
      });
      window.setTimeout(() => live.current.onWin(stars), 520);
    }
  }

  // --- drawing --------------------------------------------------------------------

  function drawSky(ctx: CanvasRenderingContext2D, t: number) {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, "#06061f");
    g.addColorStop(0.45, "#1a1050");
    g.addColorStop(0.8, "#3a1465");
    g.addColorStop(1, "#5b1a52");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    // Two slow nebula clouds, so the sky is not a flat fill behind the glass.
    if (!env.reduced) {
      for (let i = 0; i < 2; i++) {
        const cx = w * (0.3 + 0.45 * i) + Math.sin(t * 0.14 + i * 2) * w * 0.07;
        const cy = h * (0.3 + 0.22 * i) + Math.cos(t * 0.11 + i) * h * 0.04;
        glow(ctx, cx, cy, Math.max(w, h) * 0.42, i ? "rgba(255,110,190,0.14)" : "rgba(90,180,255,0.16)");
      }
    }
    drawTwinkles(ctx, twinkles, t, 0.85);

    if (flash > 0) {
      ctx.fillStyle = `rgba(190,230,255,${flash * 0.18})`;
      ctx.fillRect(0, 0, w, h);
    }
  }

  function drawSlots(ctx: CanvasRenderingContext2D, t: number) {
    const { x0, step, r } = slotLayout(L.goal, w, CORNER);
    // Clear of the child's face badge, which owns the top-centre strip.
    const y = TOP_SAFE + 20;
    // A dark pill behind the row, so the goal reads over any part of the sky.
    ctx.fillStyle = "rgba(8,6,24,0.45)";
    ctx.beginPath();
    ctx.roundRect(x0 - step / 2, y - r * 1.5, step * L.goal, r * 3, r * 1.5);
    ctx.fill();
    for (let i = 0; i < L.goal; i++) {
      const x = x0 + step * i;
      const filled = i < popped;
      const justNow = filled && clock - lastPopAt < 0.4 && i === popped - 1;
      const k = justNow ? 1 + easeOutBack(clamp((clock - lastPopAt) / 0.4, 0, 1)) * 0.25 : 1;
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(k, k);
      if (filled) {
        glow(ctx, 0, 0, r * 2.6, "rgba(255,220,120,0.6)");
        const gg = ctx.createRadialGradient(-r * 0.3, -r * 0.3, r * 0.1, 0, 0, r);
        gg.addColorStop(0, "#fffbe0");
        gg.addColorStop(1, "#ffcc3a");
        ctx.fillStyle = gg;
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, TAU);
        ctx.fill();
      } else {
        ctx.strokeStyle = "rgba(255,255,255,0.6)";
        ctx.lineWidth = Math.max(2.5, r * 0.24);
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.82, 0, TAU);
        ctx.stroke();
      }
      ctx.restore();
    }
    void t;
  }

  function bubbleFace(ctx: CanvasRenderingContext2D, b: Bubble, t: number) {
    const r = b.r;
    const eye = r * 0.12;
    const blink = Math.sin(t * 1.3 + b.phase * 3) > 0.985 ? 0.12 : 1;
    ctx.fillStyle = "rgba(40,16,60,0.78)";
    ctx.save();
    ctx.translate(0, -r * 0.1);
    ctx.beginPath();
    ctx.ellipse(-r * 0.26, 0, eye, eye * blink, 0, 0, TAU);
    ctx.ellipse(r * 0.26, 0, eye, eye * blink, 0, 0, TAU);
    ctx.fill();
    ctx.restore();
    ctx.strokeStyle = "rgba(40,16,60,0.72)";
    ctx.lineWidth = Math.max(2, r * 0.07);
    ctx.lineCap = "round";
    ctx.beginPath();
    if (b.face === 0) ctx.arc(0, r * 0.08, r * 0.3, 0.25, Math.PI - 0.25);
    else if (b.face === 1) ctx.arc(0, r * 0.2, r * 0.22, 0, TAU);
    else if (b.face === 2) {
      ctx.moveTo(-r * 0.2, r * 0.22);
      ctx.quadraticCurveTo(0, r * 0.42, r * 0.2, r * 0.22);
    } else ctx.arc(0, r * 0.1, r * 0.26, 0.5, Math.PI - 0.5);
    ctx.stroke();
  }

  function drawBubble(ctx: CanvasRenderingContext2D, b: Bubble, t: number) {
    const s = easeOutBack(clamp(b.grow, 0, 1));
    const r = b.r * Math.max(0.05, s);
    const wob = b.shake > 0 ? Math.sin(b.shake * 48) * r * 0.1 : 0;
    ctx.save();
    ctx.translate(b.x + wob, b.y);
    ctx.scale(r / b.r, r / b.r);
    const squash = 1 + Math.sin(t * 2.4 + b.phase) * 0.04 * motion;
    ctx.scale(1 / squash, squash);

    glow(ctx, 0, 0, b.r * 1.9, hsl(b.hue, 95, 65, 0.4));

    if (b.kind === "star") {
      const g = ctx.createRadialGradient(-b.r * 0.3, -b.r * 0.35, b.r * 0.1, 0, 0, b.r * 1.05);
      g.addColorStop(0, "#fffbe0");
      g.addColorStop(0.45, "#ffd84a");
      g.addColorStop(1, "#e08c0e");
      ctx.fillStyle = g;
      ctx.lineJoin = "round";
      star(ctx, 0, 0, b.r, b.r * 0.52, 5);
      ctx.fill();
      ctx.strokeStyle = "rgba(255,255,255,0.85)";
      ctx.lineWidth = Math.max(2, b.r * 0.06);
      ctx.stroke();
    } else {
      const g = ctx.createRadialGradient(-b.r * 0.35, -b.r * 0.42, b.r * 0.05, 0, 0, b.r * 1.08);
      g.addColorStop(0, hsl(b.hue, 100, 88, 0.95));
      g.addColorStop(0.5, hsl(b.hue, 92, 64, 0.82));
      g.addColorStop(1, hsl(b.hue, 85, 42, 0.86));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, b.r, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = hsl(b.hue + 25, 100, 84, 0.55);
      ctx.lineWidth = Math.max(1.5, b.r * 0.05);
      ctx.stroke();
    }

    // A tough bubble wears a crystal shell that cracks off, never armour.
    if (b.kind === "tough" && b.hit < hitsNeeded(b.kind, L)) {
      ctx.strokeStyle = "rgba(220,245,255,0.9)";
      ctx.lineWidth = Math.max(3, b.r * 0.12);
      ctx.beginPath();
      ctx.arc(0, 0, b.r * 1.08, 0, TAU);
      ctx.stroke();
      const cracks = b.hit;
      ctx.lineWidth = Math.max(2, b.r * 0.06);
      for (let i = 0; i < cracks; i++) {
        const a = (i / Math.max(1, cracks)) * TAU + b.phase;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * b.r * 0.4, Math.sin(a) * b.r * 0.4);
        ctx.lineTo(Math.cos(a + 0.4) * b.r * 1.08, Math.sin(a + 0.4) * b.r * 1.08);
        ctx.stroke();
      }
    }

    bubbleFace(ctx, b, t);

    // Highlight last, so it reads as glass.
    ctx.fillStyle = "rgba(255,255,255,0.8)";
    ctx.beginPath();
    ctx.ellipse(-b.r * 0.4, -b.r * 0.46, b.r * 0.16, b.r * 0.24, -0.5, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  function drawRocket(ctx: CanvasRenderingContext2D, t: number) {
    const bw = rocketW();
    const y = rocketY();
    const kid = getKid();
    ctx.save();
    ctx.translate(rx, y);
    ctx.rotate(tilt);

    // Flame, under everything.
    const fl = bw * (0.42 + thrust * 0.3 + Math.sin(t * 28) * 0.06);
    const fg = ctx.createLinearGradient(0, bw * 0.3, 0, bw * 0.3 + fl);
    fg.addColorStop(0, "rgba(255,255,255,0.95)");
    fg.addColorStop(0.3, "rgba(255,200,60,0.9)");
    fg.addColorStop(1, "rgba(255,70,40,0)");
    ctx.fillStyle = fg;
    ctx.beginPath();
    ctx.moveTo(-bw * 0.17, bw * 0.3);
    ctx.quadraticCurveTo(0, bw * 0.3 + fl * 1.1, bw * 0.17, bw * 0.3);
    ctx.closePath();
    ctx.fill();
    glow(ctx, 0, bw * 0.42, bw * 0.6, "rgba(255,170,60,0.5)");

    // Fins.
    ctx.fillStyle = "#ff4d6d";
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(side * bw * 0.2, bw * 0.02);
      ctx.quadraticCurveTo(side * bw * 0.52, bw * 0.2, side * bw * 0.3, bw * 0.32);
      ctx.lineTo(side * bw * 0.18, bw * 0.28);
      ctx.closePath();
      ctx.fill();
    }

    // Body.
    const bg = ctx.createLinearGradient(-bw * 0.28, 0, bw * 0.28, 0);
    bg.addColorStop(0, "#9fb2d8");
    bg.addColorStop(0.35, "#ffffff");
    bg.addColorStop(1, "#8294bd");
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.moveTo(0, -bw * 0.62);
    ctx.quadraticCurveTo(bw * 0.3, -bw * 0.2, bw * 0.26, bw * 0.3);
    ctx.lineTo(-bw * 0.26, bw * 0.3);
    ctx.quadraticCurveTo(-bw * 0.3, -bw * 0.2, 0, -bw * 0.62);
    ctx.closePath();
    ctx.fill();

    // The window, with the child in it — their own face, always on screen.
    const wy = -bw * 0.11;
    const wr = bw * 0.19;
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, wy, wr, 0, TAU);
    ctx.fillStyle = "#0a1030";
    ctx.fill();
    ctx.clip();
    drawCharacter(ctx, {
      x: 0,
      y: wy + wr * 0.08,
      size: wr * 4.2,
      t,
      look: { ...kid.look, hat: "none" },
      photo: getPhoto(),
      expression: "laugh",
      headOnly: true,
    });
    ctx.restore();
    ctx.strokeStyle = "#cfe4ff";
    ctx.lineWidth = Math.max(2.5, bw * 0.045);
    ctx.beginPath();
    ctx.arc(0, wy, wr, 0, TAU);
    ctx.stroke();
    ctx.strokeStyle = "rgba(255,255,255,0.75)";
    ctx.lineWidth = Math.max(1.5, bw * 0.022);
    ctx.beginPath();
    ctx.arc(0, wy, wr * 0.78, Math.PI * 1.1, Math.PI * 1.6);
    ctx.stroke();

    // Nose cone.
    ctx.fillStyle = "#ff4d6d";
    ctx.beginPath();
    ctx.moveTo(0, -bw * 0.63);
    ctx.quadraticCurveTo(bw * 0.17, -bw * 0.4, bw * 0.1, -bw * 0.33);
    ctx.lineTo(-bw * 0.1, -bw * 0.33);
    ctx.quadraticCurveTo(-bw * 0.17, -bw * 0.4, 0, -bw * 0.63);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawBolts(ctx: CanvasRenderingContext2D) {
    const r = boltR();
    for (const b of bolts) {
      glow(ctx, b.x, b.y, r * 5, hsl(b.hue, 100, 70, 0.75));
      const g = ctx.createLinearGradient(0, b.y - r * 3.2, 0, b.y + r * 1.4);
      g.addColorStop(0, "rgba(255,255,255,0)");
      g.addColorStop(0.55, hsl(b.hue, 100, 86));
      g.addColorStop(1, "#ffffff");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(b.x, b.y - r, r * 0.85, r * 2.6, 0, 0, TAU);
      ctx.fill();
    }
  }

  function drawFlyers(ctx: CanvasRenderingContext2D) {
    const { x0, step, r } = slotLayout(L.goal, w, CORNER);
    // Clear of the child's face badge, which owns the top-centre strip.
    const y = TOP_SAFE + 20;
    for (const f of flyers) {
      const k = clamp(f.t / 0.5, 0, 1);
      const e = k * k * (3 - 2 * k);
      const x = f.sx + (x0 + step * f.slot - f.sx) * e;
      const yy = f.sy + (y - f.sy) * e;
      glow(ctx, x, yy, r * 2.4 * (1 - e * 0.4), "rgba(255,225,130,0.8)");
      ctx.fillStyle = "#fff3b8";
      ctx.beginPath();
      ctx.arc(x, yy, r * (1.3 - e * 0.3), 0, TAU);
      ctx.fill();
    }
  }

  function drawHints(ctx: CanvasRenderingContext2D, t: number) {
    // Before the first touch: a hand sliding along the bottom.
    if (!touched) {
      const k = (t * 0.55) % 1;
      const hx = w * (0.3 + 0.4 * Math.sin(k * TAU));
      const hy = rocketY() - rocketW() * 0.1;
      ctx.globalAlpha = 0.5 + 0.2 * Math.sin(t * 4);
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.ellipse(hx, hy, 15, 21, 0.2, 0, TAU);
      ctx.fill();
      ctx.beginPath();
      ctx.roundRect(hx - 9, hy + 10, 18, 26, 9);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    // Quiet for a while: ring the lowest bubble so the eye goes there.
    if (hintRing > 0 && bubbles.length) {
      let low = bubbles[0];
      for (const b of bubbles) if (b.y > low.y) low = b;
      ctx.strokeStyle = `rgba(255,255,255,${0.35 + 0.3 * Math.sin(t * 6)})`;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(low.x, low.y, low.r * 1.45, 0, TAU);
      ctx.stroke();
    }
  }

  // --- the loop --------------------------------------------------------------------

  return {
    resize,
    frame(ctx, dt, t) {
      clock += dt;
      const paused = live.current.paused;
      flash = Math.max(0, flash - dt * 2.2);
      thrust = Math.max(0, thrust - dt * 3.5);

      if (!paused) {
        // Spawning.
        nextSpawn -= dt;
        if (nextSpawn <= 0) {
          spawn();
          nextSpawn = L.spawnEvery * rand(0.8, 1.25);
        }
        // Firing.
        nextFire -= dt;
        if (nextFire <= 0 && !won) {
          fire();
          nextFire = L.fireEvery;
        }
      }

      // The rocket follows the finger.
      [rx, rxVel] = spring(rx, rxVel, rxTarget, dt, 170, 15);
      const lean = clamp((rxTarget - rx) / Math.max(1, w * 0.18), -1, 1) * 0.3;
      [tilt, tiltVel] = spring(tilt, tiltVel, lean, dt, 120, 14);

      for (let i = bubbles.length - 1; i >= 0; i--) {
        const b = bubbles[i];
        b.grow = Math.min(1, b.grow + dt * 3.4);
        b.shake = Math.max(0, b.shake - dt);
        if (!paused) {
          b.y += h * L.fallSpeed * dt;
          b.x += b.vx * dt;
          if (b.x < b.r + 4) {
            b.x = b.r + 4;
            b.vx = Math.abs(b.vx);
          }
          if (b.x > w - b.r - 4) {
            b.x = w - b.r - 4;
            b.vx = -Math.abs(b.vx);
          }
        }
        if (b.y - b.r > h + 20) {
          bubbles.splice(i, 1);
          missed++;
          if (missed >= L.struggleAt && !struggled && !won) {
            struggled = true;
            live.current.onStruggle();
          }
        }
      }

      const br = boltR();
      for (let i = bolts.length - 1; i >= 0; i--) {
        const bo = bolts[i];
        if (!paused) bo.y += bo.vy * dt;
        if (bo.y < -40) {
          bolts.splice(i, 1);
          continue;
        }
        let gone = false;
        for (let j = bubbles.length - 1; j >= 0 && !gone; j--) {
          const b = bubbles[j];
          if (b.grow < 0.35) continue;
          if (!hits(bo, b, br)) continue;
          gone = true;
          bolts.splice(i, 1);
          b.hit++;
          if (b.hit >= hitsNeeded(b.kind, L)) popBubble(b, j);
          else {
            b.shake = 0.22;
            parts.burst(bo.x, bo.y, { count: 8, speed: [90, 240], size: [2, 5], life: [0.2, 0.45], hues: [196, 200], shapes: ["dot"], gravity: 60 });
            tone(880, { type: "square", duration: 0.08, gain: 0.05 });
          }
        }
      }

      for (let i = flyers.length - 1; i >= 0; i--) {
        flyers[i].t += dt;
        if (flyers[i].t > 0.55) flyers.splice(i, 1);
      }

      hintRing = !won && clock - Math.max(lastPopAt, 1.5) > 6 ? 1 : 0;

      parts.update(dt);

      drawSky(ctx, t);
      for (const b of bubbles) drawBubble(ctx, b, t);
      drawSlots(ctx, t);
      drawBolts(ctx);
      drawRocket(ctx, t);
      parts.draw(ctx);
      drawFlyers(ctx);
      drawHints(ctx, t);
    },
    down(p: GamePointer) {
      if (live.current.paused) return;
      touched = true;
      audio();
      rxTarget = rocketX(p.x, w, rocketW(), CORNER);
    },
    move(p: GamePointer) {
      if (live.current.paused) return;
      touched = true;
      rxTarget = rocketX(p.x, w, rocketW(), CORNER);
    },
  };
}

export function SpaceBlasters(props: ArcadeGameProps) {
  const live = useRef(props);
  live.current = props;
  const { age, level } = props;
  useEffect(() => {
    say("Pop the bubbles!", { pitch: 1.3, rate: 0.95 });
  }, []);
  return (
    <div className="bns-game">
      <GameCanvas create={(env) => createBlast(env, live, age, level)} />
    </div>
  );
}
