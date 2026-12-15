"use client";

// ---------------------------------------------------------------------------
// Dino Dash — the child, with their own face, rides a dinosaur through a jungle
// and jumps everything in the way.
//
//   - ONE control: tap anywhere to jump. No steering, no second button, no way
//     to go backwards. That is the only shape of running game a two-year-old
//     can actually play.
//   - Hitting a log never ends anything. The dino stumbles, slows for three
//     quarters of a second and carries on. Every round reaches the flag.
//   - The jump is forgiving at both ends (dash.ts: COYOTE and JUMP_BUFFER), so
//     a tap a little early or a little late still clears the log.
//   - A progress vine across the top shows how far there is to go, with the
//     flag at the end of it, so a child can see the finish coming.
//
// Levels (dash.ts): longer and faster, more logs, two in a row from 5, and
// arcs of coins over the obstacles from 3.
// ---------------------------------------------------------------------------

import { useEffect, useRef } from "react";
import type { ArcadeGameProps } from "../arcade/types";
import { GameCanvas, type CanvasGame, type GameEnv } from "./GameCanvas";
import { Particles, TAU, clamp, glow, hsl, star } from "@/lib/baby-no-scroll/fx";
import { audio, cheer, noise, note, say, tone } from "@/lib/baby-no-scroll/audio";
import { drawCharacter } from "@/lib/baby-no-scroll/character";
import { getKid, getPhoto } from "@/lib/baby-no-scroll/kidStore";
import {
  COYOTE,
  JUMP_BUFFER,
  STUMBLE_SPEED,
  STUMBLE_TIME,
  clears,
  coinPlan,
  dashLevel,
  hurdlePlan,
  jumpArc,
  starsFor,
  type DashLevel,
  type Hurdle,
} from "@/lib/baby-no-scroll/games/dash";

type Live = { current: ArcadeGameProps };

const CORNER = 110;
const TOP_SAFE = 112;

interface Obstacle {
  at: number;
  kind: Hurdle;
  twin: boolean;
  done: boolean;
}

interface Coin {
  at: number;
  lift: number;
  got: boolean;
}

function createDash(env: GameEnv, live: Live, level: number): CanvasGame {
  const L: DashLevel = dashLevel(level);
  let w = 0;
  let h = 0;
  let clock = 0;
  const motion = env.reduced ? 0.6 : 1;

  // One seeded source, so a level plays the same if it is remounted mid-round.
  let seed = Math.floor(Math.random() * 1e6) + 1;
  const rnd = () => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return seed / 0x7fffffff;
  };
  const obstacles: Obstacle[] = hurdlePlan(L, rnd).map((hdl) => ({ ...hdl, done: false }));
  const coins: Coin[] = coinPlan(L, obstacles, rnd).map((c) => ({ ...c, got: false }));
  const totalCoins = coins.length;

  const parts = new Particles(400);
  let travelled = 0;
  let jumpT = -9;
  let airborne = 0;
  let lastGround = 0;
  let buffered = -9;
  let stumbleT = -9;
  let stumbles = 0;
  let got = 0;
  let won = false;
  let struggled = false;
  let touched = false;

  const runnerX = () => w * 0.3;
  const groundY = () => h * 0.78;
  const runnerH = () => clamp(Math.min(w, h) * 0.3, 92, 210);

  function resize(nw: number, nh: number) {
    w = nw;
    h = nh;
  }

  function jump() {
    const grounded = airborne <= 0 || clock - lastGround <= COYOTE;
    if (!grounded) {
      buffered = clock;
      return;
    }
    jumpT = clock;
    airborne = L.jumpTime;
    note(6, { type: "sine", duration: 0.2, gain: 0.1 });
    tone(520, { type: "triangle", duration: 0.14, gain: 0.06 });
    parts.burst(runnerX(), groundY(), { count: 10, speed: [80, 220], size: [3, 7], life: [0.25, 0.5], hues: [38, 28], shapes: ["dot"], gravity: 500 });
  }

  const height = () => (airborne > 0 ? jumpArc(clock - jumpT, L.jumpTime) : 0);
  const speedNow = () => L.speed * (clock - stumbleT < STUMBLE_TIME ? STUMBLE_SPEED : 1);

  // --- painting ----------------------------------------------------------------

  function drawJungle(ctx: CanvasRenderingContext2D, t: number) {
    const g = ctx.createLinearGradient(0, 0, 0, groundY());
    g.addColorStop(0, "#1b5a6e");
    g.addColorStop(0.5, "#2f8f86");
    g.addColorStop(1, "#8fd07a");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, groundY());

    // Sun.
    glow(ctx, w * 0.78, h * 0.16, Math.min(w, h) * 0.42, "rgba(255,240,170,0.5)");

    // Three layers of hills and trees, each scrolling at its own rate.
    const layers: [number, string, number][] = [
      [0.12, "#1f6b63", 0.14],
      [0.3, "#1a5a50", 0.09],
      [0.6, "#12463f", 0.055],
    ];
    for (const [rate, col, size] of layers) {
      const off = (travelled * rate * w) % (w * 0.5);
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.moveTo(0, groundY());
      for (let x = -w * 0.5; x <= w * 1.2; x += w * 0.08) {
        const xx = x - off;
        ctx.lineTo(xx, groundY() - h * size * (0.6 + 0.4 * Math.sin(x * 0.011 + rate * 9)));
      }
      ctx.lineTo(w * 1.2, groundY());
      ctx.closePath();
      ctx.fill();
    }

    // Leaves drifting across.
    if (!env.reduced) {
      for (let i = 0; i < 7; i++) {
        const x = ((i * 137 + t * 40 * (1 + (i % 3) * 0.4)) % (w + 80)) - 40;
        const y = h * (0.12 + ((i * 0.13) % 0.5)) + Math.sin(t * 1.4 + i) * 16;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(t * 1.2 + i);
        ctx.fillStyle = hsl(95 + i * 8, 70, 58, 0.55);
        ctx.beginPath();
        ctx.ellipse(0, 0, 13, 6, 0, 0, TAU);
        ctx.fill();
        ctx.restore();
      }
    }

    // The path.
    const pg = ctx.createLinearGradient(0, groundY(), 0, h);
    pg.addColorStop(0, "#caa06a");
    pg.addColorStop(0.3, "#a87e4c");
    pg.addColorStop(1, "#6b4a28");
    ctx.fillStyle = pg;
    ctx.fillRect(0, groundY(), w, h - groundY());
    ctx.strokeStyle = "rgba(255,255,255,0.3)";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(0, groundY());
    ctx.lineTo(w, groundY());
    ctx.stroke();
    // Pebbles that scroll, so speed is legible.
    ctx.fillStyle = "rgba(60,38,18,0.35)";
    for (let i = 0; i < 26; i++) {
      const x = ((i * 83.7 - travelled * w) % (w + 60) + w + 60) % (w + 60) - 30;
      const y = groundY() + ((i * 47) % Math.max(20, h - groundY() - 14)) + 8;
      ctx.beginPath();
      ctx.ellipse(x, y, 7 + (i % 3) * 3, 3 + (i % 2), 0, 0, TAU);
      ctx.fill();
    }
  }

  const screenX = (at: number) => runnerX() + (at - travelled) * w;

  function drawObstacle(ctx: CanvasRenderingContext2D, o: Obstacle, t: number) {
    const x = screenX(o.at);
    if (x < -200 || x > w + 200) return;
    const s = Math.min(w, h) * 0.1;
    const y = groundY();
    const draw = (cx: number) => {
      if (o.kind === "log") {
        ctx.save();
        ctx.translate(cx, y - s * 0.34);
        const lg = ctx.createLinearGradient(0, -s * 0.34, 0, s * 0.34);
        lg.addColorStop(0, "#b4793f");
        lg.addColorStop(1, "#6d4420");
        ctx.fillStyle = lg;
        ctx.beginPath();
        ctx.roundRect(-s * 0.72, -s * 0.34, s * 1.44, s * 0.68, s * 0.3);
        ctx.fill();
        ctx.fillStyle = "#d9a86a";
        ctx.beginPath();
        ctx.ellipse(s * 0.72, 0, s * 0.16, s * 0.34, 0, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = "#8a5a2a";
        ctx.lineWidth = Math.max(2, s * 0.045);
        ctx.beginPath();
        ctx.ellipse(s * 0.72, 0, s * 0.09, s * 0.19, 0, 0, TAU);
        ctx.stroke();
        ctx.restore();
      } else if (o.kind === "rock") {
        ctx.save();
        ctx.translate(cx, y);
        const rg = ctx.createLinearGradient(0, -s * 0.7, 0, 0);
        rg.addColorStop(0, "#b8c2cf");
        rg.addColorStop(1, "#6d7a8c");
        ctx.fillStyle = rg;
        ctx.beginPath();
        ctx.moveTo(-s * 0.6, 0);
        ctx.lineTo(-s * 0.36, -s * 0.52);
        ctx.lineTo(s * 0.06, -s * 0.68);
        ctx.lineTo(s * 0.52, -s * 0.4);
        ctx.lineTo(s * 0.62, 0);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = "rgba(255,255,255,0.3)";
        ctx.beginPath();
        ctx.moveTo(-s * 0.3, -s * 0.46);
        ctx.lineTo(s * 0.04, -s * 0.6);
        ctx.lineTo(-s * 0.06, -s * 0.34);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      } else {
        // A puddle: shallow, splashy, and plainly not dangerous.
        ctx.save();
        ctx.translate(cx, y + s * 0.06);
        ctx.fillStyle = "rgba(90,180,220,0.75)";
        ctx.beginPath();
        ctx.ellipse(0, 0, s * 0.8, s * 0.2, 0, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = "rgba(255,255,255,0.65)";
        ctx.lineWidth = Math.max(2, s * 0.04);
        ctx.beginPath();
        ctx.ellipse(0, -s * 0.02, s * 0.5 + Math.sin(t * 3) * s * 0.05, s * 0.1, 0, 0, TAU);
        ctx.stroke();
        ctx.restore();
      }
    };
    draw(x);
    if (o.twin) draw(x + Math.min(w, h) * 0.17);
  }

  function drawCoin(ctx: CanvasRenderingContext2D, c: Coin, t: number) {
    if (c.got) return;
    const x = screenX(c.at);
    if (x < -60 || x > w + 60) return;
    const y = groundY() - runnerH() * (0.32 + c.lift * 0.75);
    const r = Math.min(w, h) * 0.035;
    const spin = Math.abs(Math.cos(t * 3 + c.at * 7));
    glow(ctx, x, y, r * 2.2, "rgba(255,220,110,0.6)");
    const g = ctx.createRadialGradient(x - r * 0.3, y - r * 0.3, r * 0.1, x, y, r);
    g.addColorStop(0, "#fffbe0");
    g.addColorStop(0.5, "#ffd84a");
    g.addColorStop(1, "#d98c0e");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(x, y, Math.max(1.5, r * spin), r, 0, 0, TAU);
    ctx.fill();
    if (spin > 0.5) {
      ctx.fillStyle = "rgba(255,255,255,0.85)";
      star(ctx, x, y, r * 0.42 * spin, r * 0.18 * spin, 5);
      ctx.fill();
    }
  }

  function drawDino(ctx: CanvasRenderingContext2D, t: number) {
    const S = runnerH();
    const x = runnerX();
    const lift = height() * h * L.jumpHeight;
    const y = groundY() - lift;
    const stumbling = clock - stumbleT < STUMBLE_TIME;
    const bob = airborne > 0 ? 0 : Math.abs(Math.sin(t * 9 * motion)) * S * 0.035;

    // Shadow shrinks as they climb, so height reads at a glance.
    ctx.fillStyle = `rgba(0,0,0,${0.3 - height() * 0.18})`;
    ctx.beginPath();
    ctx.ellipse(x, groundY() + 4, S * 0.32 * (1 - height() * 0.35), S * 0.055, 0, 0, TAU);
    ctx.fill();

    ctx.save();
    ctx.translate(x, y - bob);
    if (airborne > 0) ctx.rotate(-0.12 + height() * 0.1);
    if (stumbling) ctx.rotate(Math.sin((clock - stumbleT) * 40) * 0.07);

    // Tail.
    ctx.fillStyle = "#4bbf6a";
    ctx.beginPath();
    ctx.moveTo(-S * 0.26, -S * 0.3);
    ctx.quadraticCurveTo(-S * 0.75, -S * 0.3 + Math.sin(t * 7) * S * 0.05, -S * 0.78, -S * 0.08);
    ctx.quadraticCurveTo(-S * 0.6, -S * 0.2, -S * 0.26, -S * 0.16);
    ctx.closePath();
    ctx.fill();

    // Legs, running.
    ctx.strokeStyle = "#3aa85a";
    ctx.lineCap = "round";
    ctx.lineWidth = S * 0.09;
    for (const side of [0, 1]) {
      const ph = t * 11 * motion + side * Math.PI;
      const swing = airborne > 0 ? (side ? 0.3 : -0.2) : Math.sin(ph) * 0.42;
      ctx.beginPath();
      ctx.moveTo(-S * 0.04 + side * S * 0.16, -S * 0.2);
      ctx.lineTo(-S * 0.04 + side * S * 0.16 + swing * S * 0.3, -S * 0.02);
      ctx.stroke();
    }

    // Body.
    const bg = ctx.createLinearGradient(0, -S * 0.6, 0, 0);
    bg.addColorStop(0, "#6fe08c");
    bg.addColorStop(1, "#2f9b52");
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.ellipse(0, -S * 0.3, S * 0.34, S * 0.24, 0, 0, TAU);
    ctx.fill();

    // Back plates.
    ctx.fillStyle = "#ffd23a";
    for (let i = 0; i < 4; i++) {
      const px = -S * 0.2 + i * S * 0.14;
      ctx.beginPath();
      ctx.moveTo(px - S * 0.05, -S * 0.46);
      ctx.lineTo(px, -S * 0.6);
      ctx.lineTo(px + S * 0.05, -S * 0.46);
      ctx.closePath();
      ctx.fill();
    }

    // Neck and head.
    ctx.strokeStyle = "#4bbf6a";
    ctx.lineWidth = S * 0.17;
    ctx.beginPath();
    ctx.moveTo(S * 0.18, -S * 0.36);
    ctx.quadraticCurveTo(S * 0.36, -S * 0.5, S * 0.4, -S * 0.6);
    ctx.stroke();
    ctx.fillStyle = "#5fd47c";
    ctx.beginPath();
    ctx.ellipse(S * 0.46, -S * 0.64, S * 0.16, S * 0.12, 0.2, 0, TAU);
    ctx.fill();
    ctx.fillStyle = "#1d3b24";
    ctx.beginPath();
    ctx.arc(S * 0.5, -S * 0.68, S * 0.024, 0, TAU);
    ctx.fill();

    // The child on its back — their own face, on screen the whole run.
    const kid = getKid();
    drawCharacter(ctx, {
      x: -S * 0.02,
      y: -S * 0.44,
      size: S * 0.62,
      t,
      look: kid.look,
      photo: getPhoto(),
      expression: stumbling ? "wow" : airborne > 0 ? "laugh" : "happy",
      dance: airborne > 0 ? 0.5 : 0.2,
    });
    ctx.restore();
  }

  function drawVine(ctx: CanvasRenderingContext2D, t: number) {
    // The progress vine, between the two top corners, clear of the child's face
    // badge, which owns the top-centre strip.
    const y = TOP_SAFE + 20;
    const x0 = CORNER * 0.4;
    const x1 = w - CORNER * 0.4;
    ctx.strokeStyle = "rgba(255,255,255,0.3)";
    ctx.lineWidth = 10;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(x0, y);
    ctx.lineTo(x1, y);
    ctx.stroke();
    const k = clamp(travelled / L.distance, 0, 1);
    ctx.strokeStyle = "#8fe06a";
    ctx.beginPath();
    ctx.moveTo(x0, y);
    ctx.lineTo(x0 + (x1 - x0) * k, y);
    ctx.stroke();
    // The flag at the end.
    ctx.fillStyle = "#ff4d6d";
    ctx.beginPath();
    ctx.moveTo(x1, y - 20);
    ctx.lineTo(x1 + 20, y - 13);
    ctx.lineTo(x1, y - 6);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(x1, y - 22);
    ctx.lineTo(x1, y + 4);
    ctx.stroke();
    // The runner's dot.
    glow(ctx, x0 + (x1 - x0) * k, y, 16, "rgba(255,230,120,0.8)");
    ctx.fillStyle = "#fff6c8";
    ctx.beginPath();
    ctx.arc(x0 + (x1 - x0) * k, y, 7 + Math.sin(t * 4) * 1.2, 0, TAU);
    ctx.fill();
  }

  function drawFinish(ctx: CanvasRenderingContext2D) {
    const x = screenX(L.distance);
    if (x > w + 100) return;
    const S = Math.min(w, h) * 0.3;
    ctx.strokeStyle = "#f6f1e0";
    ctx.lineWidth = Math.max(5, S * 0.05);
    ctx.beginPath();
    ctx.moveTo(x, groundY());
    ctx.lineTo(x, groundY() - S);
    ctx.stroke();
    // Chequered flag.
    const fw = S * 0.5;
    const fh = S * 0.3;
    const cell = fw / 4;
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 4; c++) {
        ctx.fillStyle = (r + c) % 2 ? "#ffffff" : "#20202a";
        ctx.fillRect(x + c * cell, groundY() - S + r * (fh / 3), cell, fh / 3);
      }
    }
  }

  function drawHint(ctx: CanvasRenderingContext2D, t: number) {
    if (touched) return;
    const x = runnerX() + runnerH() * 0.5;
    const y = groundY() - runnerH() * 1.1 - Math.abs(Math.sin(t * 2)) * 30;
    ctx.globalAlpha = 0.55 + 0.2 * Math.sin(t * 5);
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.ellipse(x, y, 15, 21, 0.2, 0, TAU);
    ctx.fill();
    ctx.beginPath();
    ctx.roundRect(x - 9, y + 10, 18, 26, 9);
    ctx.fill();
    // An up arrow, so "tap" reads as "jump".
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(x, y - 34);
    ctx.lineTo(x, y - 60);
    ctx.moveTo(x - 10, y - 50);
    ctx.lineTo(x, y - 62);
    ctx.lineTo(x + 10, y - 50);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  return {
    resize,
    frame(ctx, dt, t) {
      clock += dt;
      const paused = live.current.paused;

      if (!paused && !won) {
        travelled += speedNow() * dt;

        if (airborne > 0) {
          airborne -= dt;
          if (airborne <= 0) {
            airborne = 0;
            lastGround = clock;
            parts.burst(runnerX(), groundY(), { count: 8, speed: [60, 180], size: [3, 6], life: [0.2, 0.4], hues: [38], shapes: ["dot"], gravity: 500 });
            if (clock - buffered <= JUMP_BUFFER) {
              buffered = -9;
              jump();
            }
          }
        } else lastGround = clock;

        const hgt = height();
        const reach = Math.min(w, h) * 0.1;

        for (const o of obstacles) {
          if (o.done) continue;
          const ox = screenX(o.at);
          const span = o.twin ? reach * 1.9 : reach * 0.78;
          if (ox - span > runnerX() + reach * 0.4) continue;
          if (ox + span < runnerX() - reach * 0.4) {
            o.done = true;
            continue;
          }
          if (!clears(hgt)) {
            o.done = true;
            stumbleT = clock;
            stumbles++;
            noise(0.22, 500, 0.08);
            say("Oops!", { pitch: 1.3, rate: 1.1 });
            parts.burst(runnerX(), groundY() - reach * 0.3, { count: 18, speed: [120, 320], size: [3, 8], life: [0.3, 0.7], hues: [38, 28, 50], shapes: ["dot", "confetti"], gravity: 600 });
            if (stumbles >= L.struggleAt && !struggled) {
              struggled = true;
              live.current.onStruggle();
            }
          }
        }

        for (const c of coins) {
          if (c.got) continue;
          const cx = screenX(c.at);
          if (Math.abs(cx - runnerX()) > reach * 0.7) continue;
          const cy = groundY() - runnerH() * (0.32 + c.lift * 0.75);
          const ry = groundY() - hgt * h * L.jumpHeight - runnerH() * 0.45;
          if (Math.abs(cy - ry) > runnerH() * 0.55) continue;
          c.got = true;
          got++;
          note(Math.min(7, 3 + (got % 5)), { type: "sine", duration: 0.2, gain: 0.12 });
          parts.burst(cx, cy, { count: 12, speed: [100, 260], size: [2, 6], life: [0.3, 0.6], hues: [52, 46], shapes: ["star", "dot"], gravity: 200 });
        }

        if (travelled >= L.distance) {
          won = true;
          const stars = starsFor(stumbles, got, totalCoins);
          cheer(5);
          say("You made it!", { pitch: 1.3, rate: 1 });
          parts.burst(w / 2, h * 0.45, { count: 80, speed: [240, 640], size: [4, 11], life: [0.9, 1.8], shapes: ["confetti", "star", "heart"], gravity: 440 });
          window.setTimeout(() => live.current.onWin(stars), 560);
        }
      }

      parts.update(dt);

      drawJungle(ctx, t);
      drawFinish(ctx);
      for (const o of obstacles) drawObstacle(ctx, o, t);
      for (const c of coins) drawCoin(ctx, c, t);
      drawDino(ctx, t);
      parts.draw(ctx);
      drawVine(ctx, t);
      drawHint(ctx, t);
    },
    down() {
      if (live.current.paused || won) return;
      touched = true;
      audio();
      jump();
    },
    // No steering: the whole game is the tap.
  };
}

export function DinoDash(props: ArcadeGameProps) {
  const live = useRef(props);
  live.current = props;
  const { level } = props;
  useEffect(() => {
    say("Tap to jump!", { pitch: 1.3, rate: 0.95 });
  }, []);
  return (
    <div className="bns-game">
      <GameCanvas create={(env) => createDash(env, live, level)} />
    </div>
  );
}
