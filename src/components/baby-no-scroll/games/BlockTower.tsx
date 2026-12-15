"use client";

// ---------------------------------------------------------------------------
// Block Tower — a block swings across the top on a crane. Tap anywhere and it
// drops onto the tower. Reach the clouds and the round is won.
//
//   - ONE control, one decision: when. That is the whole game, and it is the
//     purest timing game a two-year-old can play.
//   - A block can never miss. Dropped clean off the side it still lands,
//     trimmed to a sliver, and the tower goes on (tower.ts: land).
//   - A near-perfect landing KEEPS the block's full width, so a child who is
//     getting good actually undoes earlier wobbles.
//   - Nothing collapses, nothing falls down, there is no timer.
//   - The child rides the top of the tower with their own face, going up with
//     it, which is the reward made visible.
// ---------------------------------------------------------------------------

import { useEffect, useRef } from "react";
import type { ArcadeGameProps } from "../arcade/types";
import { GameCanvas, type CanvasGame, type GameEnv } from "./GameCanvas";
import { Particles, TAU, clamp, easeOutBack, glow, hsl, rand, spring, star } from "@/lib/baby-no-scroll/fx";
import { audio, cheer, noise, note, pop, say, tone } from "@/lib/baby-no-scroll/audio";
import { drawCharacter } from "@/lib/baby-no-scroll/character";
import { getKid, getPhoto } from "@/lib/baby-no-scroll/kidStore";
import { craneX, land, rescueWidth, starsFor, towerLevel, type Block, type TowerLevel } from "@/lib/baby-no-scroll/games/tower";

type Live = { current: ArcadeGameProps };

const CORNER = 110;
const TOP_SAFE = 112;

interface Stacked extends Block {
  hue: number;
  /** Seconds since it landed, for the squash. */
  age: number;
  perfect: boolean;
}

interface Offcut extends Block {
  y: number;
  vy: number;
  vr: number;
  rot: number;
  hue: number;
}

function createTower(env: GameEnv, live: Live, level: number): CanvasGame {
  const L: TowerLevel = towerLevel(level);
  let w = 0;
  let h = 0;
  let clock = 0;
  const motion = env.reduced ? 0.6 : 1;

  const stack: Stacked[] = [];
  const offcuts: Offcut[] = [];
  const parts = new Particles(340);

  /** The block on the crane: null while one is falling. */
  let swinging: { w: number; hue: number } | null = null;
  let falling: { x: number; w: number; hue: number; y: number; from: number; to: number; t: number } | null = null;
  let craneT = 0;
  let perfects = 0;
  let bad = 0;
  let won = false;
  let struggled = false;
  let touched = false;
  // How far the view has scrolled up as the tower grows.
  let camera = 0;
  let cameraVel = 0;

  const blockH = () => clamp(h * 0.055, 34, 70);
  const baseY = () => h - CORNER * 0.45;
  const startPx = () => w * L.startWidth;
  /** Screen y of the top of block number i (0 = the foundation). */
  const topOf = (i: number) => baseY() - blockH() * (i + 1) + camera;

  function resize(nw: number, nh: number) {
    const first = w === 0;
    w = nw;
    h = nh;
    if (first) {
      stack.push({ x: w / 2, w: startPx(), hue: 200, age: 9, perfect: true });
      swinging = { w: startPx(), hue: nextHue() };
    }
  }

  function nextHue(): number {
    return [330, 12, 42, 140, 190, 265, 300][stack.length % 7];
  }

  function dropBlock() {
    if (!swinging || falling || won) return;
    const x = craneX(craneT, w, swinging.w, L);
    const targetTop = topOf(stack.length - 1);
    falling = { x, w: swinging.w, hue: swinging.hue, y: TOP_SAFE + blockH(), from: TOP_SAFE + blockH(), to: targetTop - blockH(), t: 0 };
    swinging = null;
    tone(300, { type: "sine", duration: 0.1, gain: 0.05 });
  }

  function settle() {
    if (!falling) return;
    const below = stack[stack.length - 1];
    const r = land({ x: falling.x, w: falling.w }, below, L);
    const hue = falling.hue;

    if (r.offcut) {
      offcuts.push({ ...r.offcut, y: falling.to, vy: -40, vr: rand(-6, 6), rot: 0, hue });
    }

    stack.push({ ...r.block, hue, age: 0, perfect: r.kind === "perfect" });

    if (r.kind === "perfect") {
      perfects++;
      pop(1.3);
      note(Math.min(7, 2 + perfects), { type: "triangle", duration: 0.24, gain: 0.13 });
      cheer(Math.min(4, perfects));
      parts.burst(r.block.x, falling.to, {
        count: 22,
        speed: [140, 340],
        size: [3, 8],
        life: [0.35, 0.8],
        hues: [52, hue, 46],
        shapes: ["star", "confetti"],
        gravity: 240,
      });
      if (perfects % 3 === 0) say("Perfect!", { pitch: 1.35, rate: 1.05 });
    } else {
      noise(0.14, 320, 0.07);
      note(1, { type: "sine", duration: 0.18, gain: 0.08 });
      if (r.kind === "sliver") {
        bad++;
        if (bad >= L.struggleAt && !struggled && !won) {
          struggled = true;
          live.current.onStruggle();
        }
      }
    }

    falling = null;

    if (stack.length - 1 >= L.goal && !won) {
      won = true;
      cheer(5);
      say("You reached the clouds!", { pitch: 1.3, rate: 1 });
      parts.burst(w / 2, h * 0.4, { count: 80, speed: [240, 640], size: [4, 11], life: [0.9, 1.8], shapes: ["confetti", "star", "heart"], gravity: 440 });
      window.setTimeout(() => live.current.onWin(starsFor(perfects, L.goal)), 640);
      return;
    }

    // The next block: rescued a little if the tower has got too thin.
    const nextW = rescueWidth(r.block.w, startPx(), L);
    swinging = { w: Math.max(14, nextW), hue: nextHue() };
  }

  // --- painting ----------------------------------------------------------------

  function drawSky(ctx: CanvasRenderingContext2D, t: number) {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, "#5fc5ff");
    g.addColorStop(0.55, "#a5e4ff");
    g.addColorStop(1, "#ffe9b8");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    glow(ctx, w * 0.82, h * 0.14, Math.min(w, h) * 0.38, "rgba(255,245,180,0.75)");

    // Clouds drift, and scroll with the camera so height reads.
    ctx.fillStyle = "rgba(255,255,255,0.82)";
    for (let i = 0; i < 5; i++) {
      const cx = ((i * 0.27 + t * 0.012) % 1.3 - 0.15) * w;
      const cy = (h * (0.12 + i * 0.14) + camera * 0.5) % (h * 1.2) - h * 0.1;
      const s = Math.min(w, h) * (0.05 + (i % 3) * 0.013);
      ctx.beginPath();
      ctx.arc(cx, cy, s, 0, TAU);
      ctx.arc(cx + s * 0.9, cy + s * 0.12, s * 0.74, 0, TAU);
      ctx.arc(cx - s * 0.84, cy + s * 0.16, s * 0.64, 0, TAU);
      ctx.fill();
    }

    // Ground.
    const gy = baseY() + camera;
    if (gy < h + 40) {
      ctx.fillStyle = "#6fc46a";
      ctx.fillRect(0, gy, w, h - gy + 40);
      ctx.fillStyle = "rgba(255,255,255,0.35)";
      ctx.fillRect(0, gy, w, 5);
    }
  }

  function drawGoalLine(ctx: CanvasRenderingContext2D, t: number) {
    // The cloud line the tower is reaching for, drawn where the last block goes.
    const y = topOf(L.goal - 1);
    if (y < -80 || y > h + 80) return;
    ctx.save();
    ctx.setLineDash([16, 12]);
    ctx.strokeStyle = "rgba(255,255,255,0.85)";
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
    ctx.restore();
    // A little flag on it.
    ctx.fillStyle = "#ffd23a";
    star(ctx, w - CORNER * 0.55, y, 18 + Math.sin(t * 3) * 2, 8, 5);
    ctx.fill();
  }

  function paintBlock(ctx: CanvasRenderingContext2D, x: number, y: number, bw: number, bh: number, hue: number, perfect: boolean) {
    const g = ctx.createLinearGradient(0, y - bh, 0, y);
    g.addColorStop(0, hsl(hue, 92, 70));
    g.addColorStop(1, hsl(hue, 85, 46));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.roundRect(x - bw / 2, y - bh, bw, bh, Math.min(bh * 0.28, bw * 0.3));
    ctx.fill();
    // Top light edge: the blocks read as solid, stacked things.
    ctx.fillStyle = "rgba(255,255,255,0.45)";
    ctx.beginPath();
    ctx.roundRect(x - bw / 2 + 3, y - bh + 2, Math.max(2, bw - 6), Math.max(2, bh * 0.2), bh * 0.1);
    ctx.fill();
    if (perfect && bw > 26) {
      ctx.fillStyle = "rgba(255,255,255,0.9)";
      star(ctx, x, y - bh / 2, bh * 0.22, bh * 0.1, 5);
      ctx.fill();
    }
  }

  function drawStack(ctx: CanvasRenderingContext2D, t: number) {
    const bh = blockH();
    for (let i = 0; i < stack.length; i++) {
      const b = stack[i];
      const y = topOf(i);
      if (y < -bh * 2 || y > h + bh * 2) continue;
      const squash = b.age < 0.3 ? 1 - (0.3 - b.age) * 0.5 : 1;
      ctx.save();
      ctx.translate(b.x, y);
      ctx.scale(1 / squash, squash);
      ctx.translate(-b.x, -y);
      paintBlock(ctx, b.x, y, b.w, bh, b.hue, b.perfect);
      ctx.restore();
    }
    void t;
  }

  function drawCrane(ctx: CanvasRenderingContext2D, t: number) {
    if (!swinging) return;
    const bh = blockH();
    const x = craneX(craneT, w, swinging.w, L);
    const y = TOP_SAFE + bh;
    // The rail and the hook.
    ctx.strokeStyle = "rgba(60,40,20,0.55)";
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(0, TOP_SAFE * 0.46);
    ctx.lineTo(w, TOP_SAFE * 0.46);
    ctx.stroke();
    ctx.strokeStyle = "#5b4028";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(x, TOP_SAFE * 0.46);
    ctx.lineTo(x, y - bh);
    ctx.stroke();
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(Math.sin(t * 2.4 * motion) * 0.03);
    ctx.translate(-x, -y);
    paintBlock(ctx, x, y, swinging.w, bh, swinging.hue, false);
    ctx.restore();
    glow(ctx, x, y - bh / 2, swinging.w * 0.7, hsl(swinging.hue, 95, 70, 0.3));
  }

  function drawFalling(ctx: CanvasRenderingContext2D) {
    if (!falling) return;
    const bh = blockH();
    paintBlock(ctx, falling.x, falling.y, falling.w, bh, falling.hue, false);
    // A guide line down to the tower, so a child can see where it will land.
    ctx.save();
    ctx.setLineDash([6, 8]);
    ctx.strokeStyle = "rgba(255,255,255,0.5)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(falling.x, falling.y);
    ctx.lineTo(falling.x, falling.to);
    ctx.stroke();
    ctx.restore();
  }

  function drawClimber(ctx: CanvasRenderingContext2D, t: number) {
    const bh = blockH();
    const top = stack[stack.length - 1];
    const y = topOf(stack.length - 1) - bh;
    if (y < -120 || y > h + 60) return;
    const kid = getKid();
    const S = Math.min(bh * 3.2, Math.min(w, h) * 0.2);
    drawCharacter(ctx, {
      x: top.x,
      y: y + 2,
      size: S,
      t,
      look: kid.look,
      photo: getPhoto(),
      expression: won ? "laugh" : falling ? "wow" : "happy",
      dance: won ? 0.9 : 0.25,
      crown: won,
    });
  }

  function drawHint(ctx: CanvasRenderingContext2D, t: number) {
    if (touched || !swinging) return;
    const x = craneX(craneT, w, swinging.w, L);
    const y = TOP_SAFE + blockH() * 2.4;
    ctx.globalAlpha = 0.55 + 0.2 * Math.sin(t * 5);
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.ellipse(x, y, 15, 21, 0.2, 0, TAU);
    ctx.fill();
    ctx.beginPath();
    ctx.roundRect(x - 9, y + 10, 18, 26, 9);
    ctx.fill();
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(x, y + 44);
    ctx.lineTo(x, y + 66);
    ctx.moveTo(x - 10, y + 56);
    ctx.lineTo(x, y + 68);
    ctx.lineTo(x + 10, y + 56);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  return {
    resize,
    frame(ctx, dt, t) {
      clock += dt;
      const paused = live.current.paused;
      if (!paused) craneT += dt;

      for (const b of stack) b.age += dt;

      if (falling && !paused) {
        falling.t += dt / L.fallTime;
        const k = Math.min(1, falling.t);
        falling.y = falling.from + (falling.to - falling.from) * (k * k);
        if (k >= 1) settle();
      }

      for (let i = offcuts.length - 1; i >= 0; i--) {
        const o = offcuts[i];
        o.vy += 1600 * dt;
        o.y += o.vy * dt;
        o.rot += o.vr * dt;
        if (o.y > h + 200) offcuts.splice(i, 1);
      }

      // The camera follows the tower up, keeping the top in the upper third —
      // and never below zero, so a short tower stays sitting on the grass.
      // (topOf already adds camera, so the target is worked out without it.)
      const rawTop = baseY() - blockH() * stack.length;
      const want = Math.max(0, h * 0.42 - rawTop);
      [camera, cameraVel] = spring(camera, cameraVel, want, dt, 90, 15);

      parts.update(dt);

      drawSky(ctx, t);
      drawGoalLine(ctx, t);
      drawStack(ctx, t);
      const bh = blockH();
      for (const o of offcuts) {
        ctx.save();
        ctx.translate(o.x, o.y);
        ctx.rotate(o.rot);
        ctx.globalAlpha = 0.9;
        paintBlock(ctx, 0, 0, o.w, bh, o.hue, false);
        ctx.restore();
      }
      drawClimber(ctx, t);
      drawFalling(ctx);
      drawCrane(ctx, t);
      parts.draw(ctx);
      drawHint(ctx, t);
      void easeOutBack;
    },
    down() {
      if (live.current.paused) return;
      touched = true;
      audio();
      dropBlock();
    },
  };
}

export function BlockTower(props: ArcadeGameProps) {
  const live = useRef(props);
  live.current = props;
  const { level } = props;
  useEffect(() => {
    say("Tap to drop the block!", { pitch: 1.3, rate: 0.95 });
  }, []);
  return (
    <div className="bns-game">
      <GameCanvas create={(env) => createTower(env, live, level)} />
    </div>
  );
}
