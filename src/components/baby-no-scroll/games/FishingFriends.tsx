"use client";

// ---------------------------------------------------------------------------
// Fishing Friends — the child sits in a little boat with their own face, drops
// a hook into the sea and the fish come to it.
//
//   - Drag anywhere to let the line down; lift the finger to reel in. There is
//     no aiming and no timing: the nearest fish swims TO the hook, slowly
//     enough to watch (fishing.ts: biter).
//   - Nothing is hurt. Every fish is counted, kissed and splashed back into the
//     sea out of the boat, which the game shows.
//   - A fish on the hook never gets away.
//   - Babies get three enormous fish and a hook that reaches half the screen.
//     By level 10 there are small quick ones, a rainbow worth two, and an old
//     boot that is purely a joke.
// ---------------------------------------------------------------------------

import { useEffect, useRef } from "react";
import type { ArcadeGameProps } from "../arcade/types";
import { GameCanvas, type CanvasGame, type GameEnv, type GamePointer } from "./GameCanvas";
import { Particles, TAU, clamp, easeOutBack, glow, hsl, rand, spring } from "@/lib/baby-no-scroll/fx";
import { audio, cheer, noise, note, pop, say, tone } from "@/lib/baby-no-scroll/audio";
import { drawCharacter } from "@/lib/baby-no-scroll/character";
import { getKid, getPhoto } from "@/lib/baby-no-scroll/kidStore";
import {
  biter,
  fishingLevel,
  hookDepth,
  nextCatch,
  starsFor,
  waterLine,
  worth,
  type CatchKind,
  type FishingLevel,
} from "@/lib/baby-no-scroll/games/fishing";

type Live = { current: ArcadeGameProps };

const CORNER = 110;
const TOP_SAFE = 112;

interface Swimmer {
  kind: CatchKind;
  x: number;
  y: number;
  /** -1 facing left, 1 facing right. */
  dir: number;
  r: number;
  hue: number;
  phase: number;
  hooked: boolean;
  /** 0→1 as it is lifted out and flies into the boat. */
  landing: number;
  /** Where it started its flight to the boat. */
  fx: number;
  fy: number;
}

function createFishing(env: GameEnv, live: Live, level: number): CanvasGame {
  const L: FishingLevel = fishingLevel(level);
  let w = 0;
  let h = 0;
  let clock = 0;
  const motion = env.reduced ? 0.6 : 1;

  const school: Swimmer[] = [];
  const parts = new Particles(380);
  let landed = 0;
  let won = false;
  let struggled = false;
  let touched = false;
  let lastLand = 0;

  // The hook.
  let hookY = 0;
  let hookTarget = 0;
  let hookVel = 0;
  let down = false;
  let hooked: Swimmer | null = null;

  const boatX = () => w * 0.5;
  const boatY = () => waterLine(h);
  const hookX = () => boatX() + Math.min(w, h) * 0.13;
  const fishR = () => Math.min(w, h) * L.size;

  function resize(nw: number, nh: number) {
    const first = w === 0;
    w = nw;
    h = nh;
    if (first) {
      hookY = boatY() + 20;
      hookTarget = hookY;
      for (let i = 0; i < L.school; i++) spawn(true);
    }
  }

  function spawn(spread = false) {
    const kind = nextCatch(L, Math.random());
    const r = fishR() * (kind === "boot" ? 0.9 : kind === "crab" ? 0.8 : 1);
    const dir = Math.random() < 0.5 ? -1 : 1;
    const top = waterLine(h) + r * 1.4;
    const bottom = h - CORNER * 0.5 - r;
    school.push({
      kind,
      x: spread ? rand(r, w - r) : dir > 0 ? -r * 1.5 : w + r * 1.5,
      y: kind === "crab" ? bottom : rand(top, Math.max(top + 1, bottom)),
      dir,
      r,
      hue: kind === "rainbow" ? 300 : kind === "boot" ? 28 : kind === "crab" ? 8 : [12, 38, 180, 200, 330][Math.floor(Math.random() * 5)],
      phase: rand(0, TAU),
      hooked: false,
      landing: 0,
      fx: 0,
      fy: 0,
    });
  }

  function reelIn() {
    if (!hooked) return;
    const f = hooked;
    hooked = null;
    f.hooked = true;
    f.landing = 0.0001;
    f.fx = f.x;
    f.fy = f.y;
    const gain = worth(f.kind);
    if (gain > 0) {
      landed = Math.min(L.goal, landed + gain);
      lastLand = clock;
      if (landed <= 10) say(String(landed), { pitch: 1.3, rate: 1.05 });
      if (f.kind === "rainbow") cheer(4);
      else pop(1.2);
    } else {
      // The boot: a laugh, never a loss.
      say("A boot! Ha ha!", { pitch: 1.3, rate: 1.05 });
      noise(0.2, 400, 0.07);
    }
    parts.burst(f.x, f.y, { count: 16, speed: [100, 280], size: [3, 7], life: [0.3, 0.7], hues: [195, 200, 185], shapes: ["ring", "dot"], gravity: 320 });

    if (landed >= L.goal && !won) {
      won = true;
      const stars = starsFor(clock, L.goal);
      cheer(5);
      parts.burst(boatX(), boatY(), { count: 70, speed: [220, 600], size: [4, 10], life: [0.9, 1.7], shapes: ["confetti", "star", "heart"], gravity: 420 });
      window.setTimeout(() => live.current.onWin(stars), 700);
    }
  }

  // --- painting ----------------------------------------------------------------

  function drawSea(ctx: CanvasRenderingContext2D, t: number) {
    const wl = waterLine(h);
    const sky = ctx.createLinearGradient(0, 0, 0, wl);
    sky.addColorStop(0, "#9ae0ff");
    sky.addColorStop(0.6, "#ffd9a8");
    sky.addColorStop(1, "#ffb98a");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, wl);
    glow(ctx, w * 0.2, wl * 0.4, Math.min(w, h) * 0.3, "rgba(255,240,180,0.7)");

    // Clouds.
    ctx.fillStyle = "rgba(255,255,255,0.75)";
    for (let i = 0; i < 3; i++) {
      const cx = ((i * 0.4 + t * 0.01) % 1.3 - 0.15) * w;
      const cy = wl * (0.2 + i * 0.16);
      const s = Math.min(w, h) * (0.06 + i * 0.012);
      ctx.beginPath();
      ctx.arc(cx, cy, s, 0, TAU);
      ctx.arc(cx + s * 0.9, cy + s * 0.1, s * 0.75, 0, TAU);
      ctx.arc(cx - s * 0.85, cy + s * 0.15, s * 0.65, 0, TAU);
      ctx.fill();
    }

    const sea = ctx.createLinearGradient(0, wl, 0, h);
    sea.addColorStop(0, "#2aa6cf");
    sea.addColorStop(0.45, "#0f6fa8");
    sea.addColorStop(1, "#063f6e");
    ctx.fillStyle = sea;
    ctx.fillRect(0, wl, w, h - wl);

    // Sun rays under the water.
    if (!env.reduced) {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      for (let i = 0; i < 5; i++) {
        const x = w * (0.1 + i * 0.2) + Math.sin(t * 0.4 + i) * w * 0.03;
        ctx.fillStyle = "rgba(190,240,255,0.06)";
        ctx.beginPath();
        ctx.moveTo(x - w * 0.03, wl);
        ctx.lineTo(x + w * 0.03, wl);
        ctx.lineTo(x + w * 0.1, h);
        ctx.lineTo(x - w * 0.1, h);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }

    // Surface: a wobbly bright line.
    ctx.strokeStyle = "rgba(255,255,255,0.8)";
    ctx.lineWidth = 5;
    ctx.beginPath();
    for (let x = 0; x <= w; x += 10) {
      const y = wl + Math.sin(x * 0.03 + t * 2 * motion) * 4;
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    // Sea floor and weed.
    ctx.fillStyle = "#c9a86a";
    ctx.beginPath();
    ctx.moveTo(0, h);
    for (let x = 0; x <= w; x += 20) ctx.lineTo(x, h - CORNER * 0.28 - Math.sin(x * 0.02) * 10);
    ctx.lineTo(w, h);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "#2f9b52";
    ctx.lineWidth = Math.max(4, Math.min(w, h) * 0.012);
    ctx.lineCap = "round";
    for (let i = 0; i < 6; i++) {
      const x = w * (0.08 + i * 0.17);
      ctx.beginPath();
      ctx.moveTo(x, h - CORNER * 0.28);
      ctx.quadraticCurveTo(x + Math.sin(t * 1.4 + i) * 18, h - CORNER * 0.28 - 40, x + Math.sin(t * 1.4 + i) * 26, h - CORNER * 0.28 - 78);
      ctx.stroke();
    }
  }

  function drawBucket(ctx: CanvasRenderingContext2D) {
    // The goal row: one empty fish outline per catch needed, on the boat's sail.
    const n = L.goal;
    // Under the child's face badge, which owns the top-centre strip, on a pill
    // so the row reads against a bright sky.
    const y = TOP_SAFE + 22;
    const span = Math.min(w - CORNER * 1.4, n * Math.min(w, h) * 0.082);
    const step = span / n;
    const x0 = w / 2 - span / 2 + step / 2;
    ctx.fillStyle = "rgba(8,34,54,0.4)";
    ctx.beginPath();
    ctx.roundRect(w / 2 - span / 2 - 14, y - step * 0.42, span + 28, step * 0.84, step * 0.42);
    ctx.fill();
    for (let i = 0; i < n; i++) {
      const x = x0 + step * i;
      const r = step * 0.3;
      const full = i < landed;
      const justNow = full && clock - lastLand < 0.4 && i === landed - 1;
      const k = justNow ? 1 + easeOutBack(clamp((clock - lastLand) / 0.4, 0, 1)) * 0.3 : 1;
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(k, k);
      ctx.beginPath();
      ctx.ellipse(0, 0, r, r * 0.66, 0, 0, TAU);
      ctx.moveTo(r * 0.8, 0);
      ctx.lineTo(r * 1.45, -r * 0.45);
      ctx.lineTo(r * 1.45, r * 0.45);
      ctx.closePath();
      if (full) {
        ctx.fillStyle = "#ffd23a";
        ctx.fill();
      } else {
        ctx.strokeStyle = "rgba(255,255,255,0.5)";
        ctx.lineWidth = Math.max(2, r * 0.22);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  function drawFish(ctx: CanvasRenderingContext2D, f: Swimmer, t: number) {
    let x = f.x;
    let y = f.y;
    let s = 1;
    if (f.landing > 0) {
      const k = clamp(f.landing, 0, 1);
      const e = k * k * (3 - 2 * k);
      x = f.fx + (boatX() - f.fx) * e;
      y = f.fy + (boatY() - Math.min(w, h) * 0.1 - f.fy) * e - Math.sin(e * Math.PI) * h * 0.1;
      s = 1 - e * 0.35;
    }
    const r = f.r * s;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(f.dir, 1);
    ctx.rotate(Math.sin(t * 3 + f.phase) * 0.1 * motion);

    if (f.kind === "boot") {
      ctx.fillStyle = "#5b4028";
      ctx.beginPath();
      ctx.roundRect(-r * 0.4, -r * 0.8, r * 0.7, r * 1.3, r * 0.15);
      ctx.roundRect(-r * 0.4, r * 0.1, r * 1.3, r * 0.42, r * 0.18);
      ctx.fill();
      ctx.fillStyle = "#3a2819";
      ctx.fillRect(-r * 0.42, r * 0.44, r * 1.35, r * 0.14);
    } else if (f.kind === "crab") {
      ctx.fillStyle = hsl(f.hue, 85, 55);
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 0.8, r * 0.58, 0, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = hsl(f.hue, 85, 48);
      ctx.lineWidth = Math.max(3, r * 0.12);
      ctx.lineCap = "round";
      for (const side of [-1, 1]) {
        for (let i = 0; i < 3; i++) {
          ctx.beginPath();
          ctx.moveTo(side * r * 0.5, r * 0.1 + i * r * 0.16);
          ctx.lineTo(side * r * (0.95 + i * 0.05), r * 0.45 + Math.sin(t * 6 + i) * r * 0.08);
          ctx.stroke();
        }
        // Claw.
        ctx.beginPath();
        ctx.moveTo(side * r * 0.6, -r * 0.3);
        ctx.lineTo(side * r * 1.0, -r * 0.6);
        ctx.stroke();
        ctx.fillStyle = hsl(f.hue, 85, 60);
        ctx.beginPath();
        ctx.ellipse(side * r * 1.1, -r * 0.68, r * 0.2, r * 0.14, side * 0.5, 0, TAU);
        ctx.fill();
      }
      ctx.fillStyle = "#fff";
      ctx.beginPath();
      ctx.arc(-r * 0.22, -r * 0.3, r * 0.14, 0, TAU);
      ctx.arc(r * 0.22, -r * 0.3, r * 0.14, 0, TAU);
      ctx.fill();
      ctx.fillStyle = "#20101a";
      ctx.beginPath();
      ctx.arc(-r * 0.22, -r * 0.3, r * 0.07, 0, TAU);
      ctx.arc(r * 0.22, -r * 0.3, r * 0.07, 0, TAU);
      ctx.fill();
    } else {
      // Tail.
      ctx.fillStyle = f.kind === "rainbow" ? hsl((t * 60) % 360, 90, 62) : hsl(f.hue, 90, 52);
      const flap = Math.sin(t * 9 + f.phase) * 0.3;
      ctx.beginPath();
      ctx.moveTo(-r * 0.6, 0);
      ctx.lineTo(-r * 1.25, -r * 0.5 + flap * r * 0.2);
      ctx.lineTo(-r * 1.25, r * 0.5 + flap * r * 0.2);
      ctx.closePath();
      ctx.fill();
      // Body.
      let body: CanvasGradient;
      if (f.kind === "rainbow") {
        body = ctx.createLinearGradient(-r, 0, r, 0);
        for (let i = 0; i <= 5; i++) body.addColorStop(i / 5, hsl((i * 60 + t * 50) % 360, 92, 62));
      } else {
        body = ctx.createRadialGradient(-r * 0.2, -r * 0.3, r * 0.1, 0, 0, r);
        body.addColorStop(0, hsl(f.hue, 100, 82));
        body.addColorStop(1, hsl(f.hue, 88, 46));
      }
      ctx.fillStyle = body;
      ctx.beginPath();
      ctx.ellipse(0, 0, r, r * 0.68, 0, 0, TAU);
      ctx.fill();
      // Fin.
      ctx.fillStyle = hsl(f.hue, 90, 72, 0.9);
      ctx.beginPath();
      ctx.moveTo(-r * 0.1, -r * 0.6);
      ctx.quadraticCurveTo(r * 0.1, -r * 1.05, r * 0.35, -r * 0.52);
      ctx.closePath();
      ctx.fill();
      // Eye and smile.
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(r * 0.42, -r * 0.16, r * 0.2, 0, TAU);
      ctx.fill();
      ctx.fillStyle = "#20101a";
      ctx.beginPath();
      ctx.arc(r * 0.47, -r * 0.16, r * 0.1, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = "rgba(30,16,26,0.7)";
      ctx.lineWidth = Math.max(1.5, r * 0.06);
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.arc(r * 0.55, r * 0.1, r * 0.2, -0.5, 0.9);
      ctx.stroke();
      if (f.kind === "rainbow") {
        for (let i = 0; i < 4; i++) {
          const a = t * 2 + (i / 4) * TAU;
          glow(ctx, Math.cos(a) * r * 1.3, Math.sin(a) * r * 1.1, r * 0.2, "rgba(255,255,255,0.8)");
        }
      }
    }
    ctx.restore();
  }

  function drawBoatAndLine(ctx: CanvasRenderingContext2D, t: number) {
    const bx = boatX();
    const by = boatY();
    const S = Math.min(w, h) * 0.3;
    const bob = Math.sin(t * 1.5 * motion) * S * 0.02;

    // The line and hook, drawn first so the boat sits on top.
    const hx = hookX();
    ctx.strokeStyle = "rgba(255,255,255,0.85)";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(hx, by + bob - S * 0.2);
    ctx.quadraticCurveTo(hx + Math.sin(t * 2) * 8, (by + hookY) / 2, hx, hookY);
    ctx.stroke();
    // Hook.
    ctx.strokeStyle = "#e8eef6";
    ctx.lineWidth = Math.max(3, S * 0.022);
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.arc(hx, hookY, S * 0.045, -Math.PI * 0.5, Math.PI * 0.75);
    ctx.stroke();
    glow(ctx, hx, hookY, S * 0.09, "rgba(255,255,255,0.45)");
    // A red bead, so a child can see the hook against the blue.
    ctx.fillStyle = "#ff4d6d";
    ctx.beginPath();
    ctx.arc(hx, hookY - S * 0.055, S * 0.022, 0, TAU);
    ctx.fill();

    ctx.save();
    ctx.translate(bx, by + bob);
    ctx.rotate(Math.sin(t * 1.1 * motion) * 0.03);

    // Hull.
    const hull = ctx.createLinearGradient(0, -S * 0.08, 0, S * 0.2);
    hull.addColorStop(0, "#ff8f6b");
    hull.addColorStop(1, "#c14a30");
    ctx.fillStyle = hull;
    ctx.beginPath();
    ctx.moveTo(-S * 0.5, -S * 0.08);
    ctx.quadraticCurveTo(-S * 0.42, S * 0.2, 0, S * 0.2);
    ctx.quadraticCurveTo(S * 0.42, S * 0.2, S * 0.5, -S * 0.08);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.55)";
    ctx.fillRect(-S * 0.46, -S * 0.08, S * 0.92, S * 0.045);

    // Mast and a little flag.
    ctx.strokeStyle = "#8a5a2a";
    ctx.lineWidth = Math.max(3, S * 0.03);
    ctx.beginPath();
    ctx.moveTo(S * 0.2, -S * 0.08);
    ctx.lineTo(S * 0.2, -S * 0.42);
    ctx.stroke();
    ctx.fillStyle = "#ffd23a";
    ctx.beginPath();
    ctx.moveTo(S * 0.2, -S * 0.42);
    ctx.lineTo(S * 0.38, -S * 0.35);
    ctx.lineTo(S * 0.2, -S * 0.28);
    ctx.closePath();
    ctx.fill();

    // The child, in the boat, with their own face.
    const kid = getKid();
    drawCharacter(ctx, {
      x: -S * 0.1,
      y: -S * 0.06,
      size: S * 0.52,
      t,
      look: kid.look,
      photo: getPhoto(),
      expression: hooked ? "wow" : "happy",
      dance: 0.2,
    });
    ctx.restore();
  }

  function drawHint(ctx: CanvasRenderingContext2D, t: number) {
    if (touched) return;
    const x = hookX();
    const k = (t * 0.5) % 1;
    const y = boatY() + 40 + k * h * 0.26;
    ctx.globalAlpha = 0.5 + 0.2 * Math.sin(t * 5);
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.ellipse(x + 34, y, 15, 21, 0.2, 0, TAU);
    ctx.fill();
    ctx.beginPath();
    ctx.roundRect(x + 25, y + 10, 18, 26, 9);
    ctx.fill();
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(x + 34, y + 44);
    ctx.lineTo(x + 34, y + 68);
    ctx.moveTo(x + 24, y + 58);
    ctx.lineTo(x + 34, y + 70);
    ctx.lineTo(x + 44, y + 58);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  return {
    resize,
    frame(ctx, dt, t) {
      clock += dt;
      const paused = live.current.paused;

      // The hook springs toward wherever the finger last was.
      [hookY, hookVel] = spring(hookY, hookVel, down ? hookTarget : boatY() + 24, dt, 150, 16);

      if (!paused) {
        const reachPx = h * L.reach;
        if (down && !hooked) {
          const i = biter({ x: hookX(), y: hookY }, school, reachPx);
          if (i >= 0) {
            const f = school[i];
            // It swims over on its own and takes the hook.
            const dx = hookX() - f.x;
            const dy = hookY - f.y;
            const d = Math.hypot(dx, dy);
            if (d < f.r * 0.7) {
              hooked = f;
              f.hooked = true;
              tone(760, { type: "sine", duration: 0.12, gain: 0.07 });
              note(5, { type: "triangle", duration: 0.18, gain: 0.1 });
            } else {
              const v = L.bite * w * dt;
              f.x += (dx / d) * v;
              f.y += (dy / d) * v;
              f.dir = dx > 0 ? 1 : -1;
            }
          }
        }
        if (hooked) {
          hooked.x = hookX();
          hooked.y = hookY + hooked.r * 0.2;
        }

        for (let i = school.length - 1; i >= 0; i--) {
          const f = school[i];
          if (f.landing > 0) {
            f.landing += dt * 1.6;
            if (f.landing >= 1.3) {
              school.splice(i, 1);
              // Splashed back into the sea, the moment it is counted.
              parts.burst(boatX(), boatY() + 10, { count: 12, speed: [90, 240], size: [3, 7], life: [0.3, 0.6], hues: [195, 200], shapes: ["ring", "dot"], gravity: 500 });
              if (!won) spawn();
            }
            continue;
          }
          if (f.hooked) continue;
          if (f.kind === "crab") {
            f.x += f.dir * L.swim * w * 0.5 * dt;
            f.y = h - CORNER * 0.5 - f.r;
          } else {
            f.x += f.dir * L.swim * w * dt;
            f.y += Math.sin(clock * 1.3 + f.phase) * h * 0.02 * dt * 10;
            const top = waterLine(h) + f.r * 1.3;
            const bottom = h - CORNER * 0.5 - f.r;
            f.y = clamp(f.y, top, Math.max(top + 1, bottom));
          }
          if (f.x < -f.r * 2.2 || f.x > w + f.r * 2.2) {
            school.splice(i, 1);
            if (!won) spawn();
          }
        }

        if (!won && landed === 0 && clock > L.struggleAfter && !struggled) {
          struggled = true;
          live.current.onStruggle();
        }
      }

      parts.update(dt);

      drawSea(ctx, t);
      for (const f of school) if (f.landing === 0) drawFish(ctx, f, t);
      drawBoatAndLine(ctx, t);
      for (const f of school) if (f.landing > 0) drawFish(ctx, f, t);
      parts.draw(ctx);
      drawBucket(ctx);
      drawHint(ctx, t);
    },
    down(p: GamePointer) {
      if (live.current.paused) return;
      touched = true;
      audio();
      down = true;
      hookTarget = hookDepth(p.y, h, CORNER);
    },
    move(p: GamePointer) {
      if (live.current.paused) return;
      down = true;
      hookTarget = hookDepth(p.y, h, CORNER);
    },
    up() {
      down = false;
      reelIn();
    },
  };
}

export function FishingFriends(props: ArcadeGameProps) {
  const live = useRef(props);
  live.current = props;
  const { level } = props;
  useEffect(() => {
    say("Drag down to fish!", { pitch: 1.3, rate: 0.95 });
  }, []);
  return (
    <div className="bns-game">
      <GameCanvas create={(env) => createFishing(env, live, level)} />
    </div>
  );
}
