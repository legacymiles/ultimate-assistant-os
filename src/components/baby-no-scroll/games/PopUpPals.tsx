"use client";

// ---------------------------------------------------------------------------
// Pop-Up Pals — animals pop out of burrows in a meadow and wait to be tapped.
//
//   - For a BABY (0–1) nothing ever ducks away: popup.ts gives them
//     `stay: Infinity`, so an animal stays up until it is touched. Every tap
//     anywhere near it counts, and a wrong tap is impossible to make.
//   - For a toddler it becomes a find-the-animal game: the game names one
//     ("Find the frog!"), and only ever names one that is actually on screen.
//     A wrong tap costs nothing but a giggle.
//   - Taps are 1.5× generous (popup.ts: tapped), the burrows avoid both lock
//     corners and the badge strip, and nothing is on a timer a child can lose.
// ---------------------------------------------------------------------------

import { useEffect, useRef } from "react";
import type { ArcadeGameProps } from "../arcade/types";
import { GameCanvas, type CanvasGame, type GameEnv, type GamePointer } from "./GameCanvas";
import { Particles, TAU, clamp, easeOutBack, glow, hsl, rand, star } from "@/lib/baby-no-scroll/fx";
import { audio, cheer, noise, note, pop, say, tone } from "@/lib/baby-no-scroll/audio";
import {
  PAL_NAME,
  askFor,
  castFor,
  holeGrid,
  popupLevel,
  starsFor,
  tapped,
  type PalId,
  type PopupLevel,
} from "@/lib/baby-no-scroll/games/popup";

type Live = { current: ArcadeGameProps };

const CORNER = 110;
const TOP_SAFE = 112;

interface Hole {
  x: number;
  y: number;
  r: number;
  /** The animal in it, or null while empty. */
  pal: PalId | null;
  /** 0 underground → 1 fully up. */
  up: number;
  /** Seconds it has been fully up. */
  held: number;
  /** Counting down while it ducks back. */
  going: boolean;
  bonk: number;
  hue: number;
}

function createPopup(env: GameEnv, live: Live, level: number, baby: boolean): CanvasGame {
  const L: PopupLevel = popupLevel(level, baby);
  let w = 0;
  let h = 0;
  let clock = 0;
  const motion = env.reduced ? 0.6 : 1;

  let seed = Math.floor(Math.random() * 1e6) + 1;
  const rnd = () => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return seed / 0x7fffffff;
  };
  const cast = castFor(L, rnd);
  let holes: Hole[] = [];
  const parts = new Particles(340);

  let caught = 0;
  let wrong = 0;
  let won = false;
  let struggled = false;
  let touched = false;
  let asked: PalId | null = null;
  let askedAt = 0;
  let spawnIn = 0.4;

  function resize(nw: number, nh: number) {
    const first = w === 0;
    w = nw;
    h = nh;
    const grid = holeGrid(L.holes, w, h, CORNER, TOP_SAFE);
    if (first) {
      holes = grid.map((g, i) => ({ ...g, pal: null, up: 0, held: 0, going: false, bonk: 0, hue: [95, 120, 150][i % 3] }));
    } else {
      grid.forEach((g, i) => {
        if (!holes[i]) return;
        holes[i].x = g.x;
        holes[i].y = g.y;
        holes[i].r = g.r;
      });
    }
  }

  function upCount() {
    return holes.filter((hl) => hl.pal && !hl.going).length;
  }

  function reask() {
    if (baby) return;
    const up = holes.filter((hl) => hl.pal && !hl.going).map((hl) => hl.pal as PalId);
    if (!up.length) return;
    const next = askFor(up, cast, rnd);
    if (next === asked && up.length > 1) return;
    asked = next;
    askedAt = clock;
    say(`Find the ${PAL_NAME[next]}!`, { pitch: 1.3, rate: 0.95 });
  }

  function popOne() {
    const empty = holes.filter((hl) => !hl.pal);
    if (!empty.length) return;
    const hl = empty[Math.floor(rnd() * empty.length)];
    hl.pal = cast[Math.floor(rnd() * cast.length)];
    hl.up = 0.0001;
    hl.held = 0;
    hl.going = false;
    tone(380 + rnd() * 160, { type: "sine", duration: 0.12, gain: 0.05 });
    if (!asked) reask();
  }

  function hit(hl: Hole) {
    const palName = hl.pal ? PAL_NAME[hl.pal] : "";
    const right = baby || !asked || hl.pal === asked;

    if (!right) {
      // A wrong animal: it waves and says its own name. Nothing is lost.
      wrong++;
      hl.bonk = 0.5;
      noise(0.12, 500, 0.05);
      say(`That's the ${palName}!`, { pitch: 1.3, rate: 1.05 });
      window.setTimeout(() => {
        if (asked) say(`Find the ${PAL_NAME[asked]}!`, { pitch: 1.3, rate: 0.95 });
      }, 900);
      if (wrong >= L.struggleAt && !struggled && !won) {
        struggled = true;
        live.current.onStruggle();
      }
      return;
    }

    caught++;
    hl.bonk = 0.5;
    hl.going = true;
    pop(1.25);
    note(Math.min(7, 2 + caught), { type: "sine", duration: 0.22, gain: 0.12 });
    if (caught <= 10) say(String(caught), { pitch: 1.35, rate: 1.1 });
    parts.burst(hl.x, hl.y - hl.r * 0.7, {
      count: 20,
      speed: [140, 340],
      size: [3, 8],
      life: [0.35, 0.8],
      hues: [52, 95, 320],
      shapes: ["star", "heart", "confetti"],
      gravity: 300,
    });
    asked = null;

    if (caught >= L.goal && !won) {
      won = true;
      cheer(5);
      say("You found them all!", { pitch: 1.3, rate: 1 });
      parts.burst(w / 2, h * 0.45, { count: 80, speed: [240, 640], size: [4, 11], life: [0.9, 1.8], shapes: ["confetti", "star", "heart"], gravity: 440 });
      window.setTimeout(() => live.current.onWin(starsFor(wrong)), 640);
    }
  }

  // --- painting ----------------------------------------------------------------

  function drawMeadow(ctx: CanvasRenderingContext2D, t: number) {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, "#9fe0ff");
    g.addColorStop(0.3, "#cdf0b8");
    g.addColorStop(1, "#5fb860");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    glow(ctx, w * 0.84, h * 0.1, Math.min(w, h) * 0.34, "rgba(255,245,180,0.7)");

    // Grass tufts and flowers, swaying.
    ctx.strokeStyle = "rgba(60,140,60,0.5)";
    ctx.lineCap = "round";
    ctx.lineWidth = Math.max(3, Math.min(w, h) * 0.008);
    for (let i = 0; i < 26; i++) {
      const x = ((i * 97.3) % (w + 40)) - 20;
      const y = h * (0.35 + ((i * 0.09) % 0.6));
      const sway = Math.sin(t * 1.4 * motion + i) * 7;
      ctx.beginPath();
      ctx.moveTo(x, y + 18);
      ctx.quadraticCurveTo(x + sway, y + 4, x + sway * 1.6, y - 14);
      ctx.stroke();
    }
    for (let i = 0; i < 9; i++) {
      const x = ((i * 173.7) % (w + 30)) - 15;
      const y = h * (0.4 + ((i * 0.13) % 0.55));
      const hue = [330, 52, 280, 12][i % 4];
      const sway = Math.sin(t * 1.2 + i) * 4;
      ctx.fillStyle = hsl(hue, 85, 68);
      for (let p = 0; p < 5; p++) {
        const a = (p / 5) * TAU;
        ctx.beginPath();
        ctx.arc(x + sway + Math.cos(a) * 7, y + Math.sin(a) * 7, 5, 0, TAU);
        ctx.fill();
      }
      ctx.fillStyle = "#ffd23a";
      ctx.beginPath();
      ctx.arc(x + sway, y, 4.5, 0, TAU);
      ctx.fill();
    }
  }

  function drawPal(ctx: CanvasRenderingContext2D, id: PalId, r: number, t: number, wave: number) {
    const body = (hue: number, l = 62) => hsl(hue, 80, l);
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    const face = (eyeY: number, mouthY: number, mr = r * 0.2) => {
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(-r * 0.26, eyeY, r * 0.17, 0, TAU);
      ctx.arc(r * 0.26, eyeY, r * 0.17, 0, TAU);
      ctx.fill();
      ctx.fillStyle = "#231726";
      const look = Math.sin(t * 1.4) * r * 0.04;
      ctx.beginPath();
      ctx.arc(-r * 0.26 + look, eyeY, r * 0.09, 0, TAU);
      ctx.arc(r * 0.26 + look, eyeY, r * 0.09, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = "#231726";
      ctx.lineWidth = Math.max(2, r * 0.06);
      ctx.beginPath();
      ctx.arc(0, mouthY, mr, 0.25, Math.PI - 0.25);
      ctx.stroke();
    };

    switch (id) {
      case "bunny": {
        ctx.fillStyle = "#f6ecdf";
        for (const side of [-1, 1]) {
          ctx.save();
          ctx.rotate(side * (0.16 + wave * 0.1));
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
        face(-r * 0.12, r * 0.14);
        ctx.fillStyle = "#ffa5bd";
        ctx.beginPath();
        ctx.arc(0, r * 0.03, r * 0.08, 0, TAU);
        ctx.fill();
        break;
      }
      case "mole": {
        ctx.fillStyle = "#8a7a8f";
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.7, 0, TAU);
        ctx.fill();
        ctx.fillStyle = "#ffb0c4";
        ctx.beginPath();
        ctx.ellipse(0, r * 0.14, r * 0.26, r * 0.19, 0, 0, TAU);
        ctx.fill();
        face(-r * 0.2, r * 0.42, r * 0.12);
        break;
      }
      case "frog": {
        ctx.fillStyle = body(110, 56);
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
        break;
      }
      case "duck": {
        ctx.fillStyle = "#ffd23a";
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.68, 0, TAU);
        ctx.fill();
        ctx.fillStyle = "#ff9a3a";
        ctx.beginPath();
        ctx.ellipse(0, r * 0.26, r * 0.32, r * 0.16, 0, 0, TAU);
        ctx.fill();
        face(-r * 0.16, r * 0.26, r * 0.01);
        break;
      }
      case "kitten": {
        ctx.fillStyle = body(28, 64);
        for (const side of [-1, 1]) {
          ctx.beginPath();
          ctx.moveTo(side * r * 0.22, -r * 0.56);
          ctx.lineTo(side * r * 0.66, -r * 1.02);
          ctx.lineTo(side * r * 0.72, -r * 0.44);
          ctx.closePath();
          ctx.fill();
        }
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.68, 0, TAU);
        ctx.fill();
        face(-r * 0.14, r * 0.18);
        ctx.strokeStyle = "rgba(40,25,20,0.6)";
        ctx.lineWidth = Math.max(1.5, r * 0.04);
        for (const side of [-1, 1]) {
          for (let i = -1; i <= 1; i++) {
            ctx.beginPath();
            ctx.moveTo(side * r * 0.3, r * 0.14 + i * r * 0.07);
            ctx.lineTo(side * r * 0.86, r * 0.08 + i * r * 0.16);
            ctx.stroke();
          }
        }
        break;
      }
      case "puppy": {
        ctx.fillStyle = body(32, 56);
        for (const side of [-1, 1]) {
          ctx.save();
          ctx.rotate(side * wave * 0.2);
          ctx.beginPath();
          ctx.ellipse(side * r * 0.62, -r * 0.1, r * 0.2, r * 0.42, side * 0.3, 0, TAU);
          ctx.fill();
          ctx.restore();
        }
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.68, 0, TAU);
        ctx.fill();
        ctx.fillStyle = "rgba(255,255,255,0.85)";
        ctx.beginPath();
        ctx.ellipse(0, r * 0.22, r * 0.3, r * 0.22, 0, 0, TAU);
        ctx.fill();
        face(-r * 0.16, r * 0.26, r * 0.14);
        ctx.fillStyle = "#231726";
        ctx.beginPath();
        ctx.arc(0, r * 0.12, r * 0.1, 0, TAU);
        ctx.fill();
        break;
      }
      case "chick": {
        // A fluffy chick: round, yellow, with a little beak and two feet.
        ctx.fillStyle = "#ffd84a";
        ctx.beginPath();
        ctx.ellipse(0, 0, r * 0.66, r * 0.7, 0, 0, TAU);
        ctx.fill();
        // A tuft on top, wobbling.
        ctx.strokeStyle = "#ffc21f";
        ctx.lineWidth = Math.max(3, r * 0.1);
        ctx.beginPath();
        ctx.moveTo(0, -r * 0.66);
        ctx.quadraticCurveTo(r * 0.12 + wave * r * 0.1, -r * 0.92, -r * 0.04, -r * 1.02);
        ctx.stroke();
        // Wings.
        ctx.fillStyle = "#ffc21f";
        for (const side of [-1, 1]) {
          ctx.save();
          ctx.rotate(side * wave * 0.22);
          ctx.beginPath();
          ctx.ellipse(side * r * 0.6, r * 0.08, r * 0.18, r * 0.34, side * 0.3, 0, TAU);
          ctx.fill();
          ctx.restore();
        }
        face(-r * 0.16, r * 0.3, r * 0.01);
        ctx.fillStyle = "#ff9a3a";
        ctx.beginPath();
        ctx.moveTo(-r * 0.14, r * 0.14);
        ctx.lineTo(r * 0.14, r * 0.14);
        ctx.lineTo(0, r * 0.34);
        ctx.closePath();
        ctx.fill();
        break;
      }
      case "hedgehog": {
        // Spines first, so the face sits in front of them.
        ctx.fillStyle = "#6d5340";
        ctx.beginPath();
        for (let i = 0; i <= 14; i++) {
          const a = Math.PI + (i / 14) * Math.PI;
          const long = i % 2 === 0 ? 1.02 : 0.86;
          ctx.lineTo(Math.cos(a) * r * long, Math.sin(a) * r * long * 0.95);
        }
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = body(28, 72);
        ctx.beginPath();
        ctx.ellipse(0, r * 0.12, r * 0.6, r * 0.52, 0, 0, TAU);
        ctx.fill();
        face(-r * 0.02, r * 0.4, r * 0.12);
        ctx.fillStyle = "#231726";
        ctx.beginPath();
        ctx.arc(0, r * 0.3, r * 0.1, 0, TAU);
        ctx.fill();
        break;
      }
    }
  }

  function drawHole(ctx: CanvasRenderingContext2D, hl: Hole, t: number) {
    const r = hl.r;
    // The burrow: a dark oval with a grassy rim, so the hole reads as a hole.
    ctx.fillStyle = "rgba(70,45,25,0.95)";
    ctx.beginPath();
    ctx.ellipse(hl.x, hl.y, r, r * 0.42, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = "rgba(25,14,8,0.85)";
    ctx.beginPath();
    ctx.ellipse(hl.x, hl.y - r * 0.03, r * 0.86, r * 0.32, 0, 0, TAU);
    ctx.fill();

    if (hl.pal && hl.up > 0) {
      const k = clamp(hl.up, 0, 1);
      const rise = easeOutBack(k) * r * 1.05;
      const bonk = hl.bonk > 0 ? 1 + Math.sin(hl.bonk * 26) * 0.12 : 1;
      ctx.save();
      // Clipped to above the burrow mouth, so it comes OUT of the hole.
      ctx.beginPath();
      ctx.rect(hl.x - r * 1.6, 0, r * 3.2, hl.y + r * 0.1);
      ctx.clip();
      ctx.translate(hl.x, hl.y - rise);
      ctx.scale(bonk, 1 / bonk);
      const wave = Math.sin(t * 4 + hl.x) * 0.5 + (hl.bonk > 0 ? 1 : 0);
      drawPal(ctx, hl.pal, r * 0.78, t, wave);
      ctx.restore();

      // The one being asked for gets a ring, after a few quiet seconds — a hint,
      // never the answer straight away.
      if (!baby && asked && hl.pal === asked && clock - askedAt > 6) {
        ctx.strokeStyle = `rgba(255,214,58,${0.4 + 0.3 * Math.sin(t * 5)})`;
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.arc(hl.x, hl.y - rise, r * 1.1, 0, TAU);
        ctx.stroke();
      }
    }

    // The grassy rim, in front, so the animal is behind it at the bottom.
    ctx.strokeStyle = "#4fa84f";
    ctx.lineWidth = Math.max(5, r * 0.16);
    ctx.beginPath();
    ctx.ellipse(hl.x, hl.y, r, r * 0.42, 0, 0, TAU);
    ctx.stroke();
  }

  function drawAsk(ctx: CanvasRenderingContext2D, t: number) {
    // What to look for, as a picture of the animal plus its NAME in words —
    // never an unlabelled icon.
    if (baby || !asked) return;
    // Sized to the words, not a guess — "Find the hedgehog" ran off the edge of
    // a phone when the bar was a fixed fraction of the screen.
    const label = `Find the ${PAL_NAME[asked]}`;
    ctx.font = "600 25px ui-rounded, system-ui, sans-serif";
    const bh = 78;
    const textW = Math.min(ctx.measureText(label).width, w - 150);
    const bw = Math.min(w - 24, textW + bh + 40);
    const x = w / 2 - bw / 2;
    const y = TOP_SAFE + 6;
    ctx.fillStyle = "rgba(10,20,14,0.42)";
    ctx.beginPath();
    ctx.roundRect(x, y, bw, bh, 26);
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.3)";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.save();
    ctx.translate(x + bh * 0.52, y + bh / 2);
    drawPal(ctx, asked, bh * 0.3, t, 0);
    ctx.restore();
    ctx.fillStyle = "#ffffff";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText(label, x + bh * 0.96, y + bh / 2, w - 150);
  }

  function drawScore(ctx: CanvasRenderingContext2D) {
    // Stars across the bottom, one per animal still to find.
    const n = L.goal;
    // Between the two corner locks, never under one.
    const span = Math.max(80, Math.min(w - CORNER * 2.2, n * 44));
    const step = span / n;
    const y = h - CORNER * 0.26;
    for (let i = 0; i < n; i++) {
      const cx = w / 2 - span / 2 + step * (i + 0.5);
      ctx.fillStyle = i < caught ? "#ffd23a" : "rgba(255,255,255,0.3)";
      star(ctx, cx, y, step * 0.3, step * 0.14, 5);
      ctx.fill();
    }
  }

  function drawHint(ctx: CanvasRenderingContext2D, t: number) {
    if (touched) return;
    const target = holes.find((hl) => hl.pal && hl.up > 0.7);
    if (!target) return;
    const x = target.x + target.r * 0.7;
    const y = target.y - target.r * 1.1 + Math.abs(Math.sin(t * 2)) * 14;
    ctx.globalAlpha = 0.55 + 0.2 * Math.sin(t * 5);
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.ellipse(x, y, 15, 21, 0.2, 0, TAU);
    ctx.fill();
    ctx.beginPath();
    ctx.roundRect(x - 9, y + 10, 18, 26, 9);
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  return {
    resize,
    frame(ctx, dt, t) {
      clock += dt;
      const paused = live.current.paused;

      if (!paused && !won) {
        spawnIn -= dt;
        if (spawnIn <= 0 && upCount() < L.upAtOnce) {
          popOne();
          spawnIn = L.rest;
        }
        for (const hl of holes) {
          hl.bonk = Math.max(0, hl.bonk - dt);
          if (!hl.pal) continue;
          if (hl.going) {
            hl.up -= dt * 3.4;
            if (hl.up <= 0) {
              hl.up = 0;
              hl.pal = null;
              hl.going = false;
            }
            continue;
          }
          if (hl.up < 1) {
            hl.up = Math.min(1, hl.up + dt * 3.2);
          } else {
            hl.held += dt;
            // Babies: stay is Infinity, so this never fires.
            if (hl.held > L.stay) {
              hl.going = true;
              if (asked === hl.pal) asked = null;
            }
          }
        }
        if (!asked && upCount() > 0) reask();
      }

      parts.update(dt);

      drawMeadow(ctx, t);
      // Back rows first, so a nearer burrow covers a farther animal's feet.
      const order = [...holes].sort((a, b) => a.y - b.y);
      for (const hl of order) drawHole(ctx, hl, t);
      parts.draw(ctx);
      drawAsk(ctx, t);
      drawScore(ctx);
      drawHint(ctx, t);
    },
    down(p: GamePointer) {
      if (live.current.paused || won) return;
      touched = true;
      audio();
      let best: Hole | null = null;
      let bestD = Infinity;
      for (const hl of holes) {
        if (!hl.pal || hl.going) continue;
        if (!tapped(p, hl, hl.up)) continue;
        const d = Math.hypot(hl.x - p.x, hl.y - hl.r * 0.9 - p.y);
        if (d < bestD) {
          bestD = d;
          best = hl;
        }
      }
      if (best) hit(best);
      else parts.burst(p.x, p.y, { count: 5, speed: [50, 140], size: [2, 5], life: [0.2, 0.4], hues: [95, 120], shapes: ["dot"], gravity: 260 });
    },
  };
}

export function PopUpPals(props: ArcadeGameProps) {
  const live = useRef(props);
  live.current = props;
  const { level, age } = props;
  const baby = age === "baby";
  useEffect(() => {
    say(baby ? "Tap the animals!" : "Find the animal!", { pitch: 1.3, rate: 0.95 });
  }, [baby]);
  return (
    <div className="bns-game">
      <GameCanvas create={(env) => createPopup(env, live, level, baby)} />
    </div>
  );
}
