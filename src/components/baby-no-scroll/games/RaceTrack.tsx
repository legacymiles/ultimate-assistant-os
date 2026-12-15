"use client";

// ---------------------------------------------------------------------------
// Race to the Finish — the toddler arcade's star game.
//
// A toy car waits at the start of a winding road. The child drags it — the
// finger only has to be NEAR the road, and the car slides along the road
// under it (lib/baby-no-scroll/games/race.ts) — past stars and puddles to a
// chequered finish arch with a golden crown floating over it. Crossing the
// line hands over to the arcade's celebration: the child's own character, in
// the crown, filling the screen. Then the car is back at the start for the
// next, slightly longer and bendier road.
//
// Forgiving on purpose:
//   - grab anywhere near the car (a 110 px+ ring), not on its pixels
//   - wander off the road and the car simply waits where it is; nothing resets
//   - the first two levels also drive to wherever the road is tapped
//   - after a few idle seconds a ghost hand shows the drag
// The child drives their own character: their head pops out of the window.
// ---------------------------------------------------------------------------

import { useEffect, useRef } from "react";
import { GameCanvas, type CanvasGame, type GameEnv } from "./GameCanvas";
import type { ArcadeGameProps } from "../arcade/types";
import { at, buildTrack, placeAlong, raceLevel, raceStars, steer, type Track } from "@/lib/baby-no-scroll/games/race";
import { Particles, TAU, clamp, glow, hsl, rand, star } from "@/lib/baby-no-scroll/fx";
import { audio, cheer, note, noise, pop, say, tone } from "@/lib/baby-no-scroll/audio";
import { drawCar } from "@/lib/baby-no-scroll/cars";
import { getKid, getPhoto } from "@/lib/baby-no-scroll/kidStore";
import type { TrackId } from "@/lib/baby-no-scroll/cosmetics";
import type { AgeGroup } from "@/lib/baby-no-scroll/ages";

interface Live {
  paused: boolean;
  onWin: (stars: number) => void;
  onStruggle: () => void;
}

// --- the worlds ---------------------------------------------------------------------

interface World {
  sky: [string, string];
  ground: [string, string];
  hill: string;
  hill2: string;
  road: string;
  kerb: [string, string];
  line: string;
  deco: "flowers" | "palms" | "candy" | "pines" | "jungle" | "planets";
  rainbow?: boolean;
}

const WORLDS: Record<TrackId, World> = {
  meadow: { sky: ["#7fd3ff", "#d8f4ff"], ground: ["#8fdc5c", "#4fb33f"], hill: "#6cc950", hill2: "#58b843", road: "#5a5f6e", kerb: ["#ff4b4b", "#ffffff"], line: "#ffe066", deco: "flowers" },
  beach: { sky: ["#5ec8ff", "#ffe7b8"], ground: ["#ffe2a1", "#f3c46d"], hill: "#3fb6e8", hill2: "#7fd8f5", road: "#7a6a5a", kerb: ["#ff8a3d", "#ffffff"], line: "#ffffff", deco: "palms" },
  candy: { sky: ["#ffb8e6", "#fff0fa"], ground: ["#ffd0ec", "#ff9fd6"], hill: "#ff8acb", hill2: "#c9a7ff", road: "#9b6bd6", kerb: ["#ff5fa8", "#ffffff"], line: "#fff3a8", deco: "candy" },
  snow: { sky: ["#9fc9ff", "#eef6ff"], ground: ["#ffffff", "#dceaff"], hill: "#e8f1ff", hill2: "#c9dcf7", road: "#61708a", kerb: ["#3b82f6", "#ffffff"], line: "#ffffff", deco: "pines" },
  jungle: { sky: ["#5fd1b1", "#d6ffe9"], ground: ["#3fae5a", "#257a3c"], hill: "#2f9a4c", hill2: "#1f7a3a", road: "#6b5040", kerb: ["#ffb02e", "#3b2a1a"], line: "#ffe066", deco: "jungle" },
  space: { sky: ["#0b0630", "#2a1468"], ground: ["#1a0f45", "#0b0630"], hill: "#2b1a6e", hill2: "#3d2590", road: "#000000", kerb: ["#ff4fd8", "#4fe3ff"], line: "#ffffff", deco: "planets", rainbow: true },
};

function paintWorld(ctx: CanvasRenderingContext2D, w: number, h: number, world: World, track: Track, seed: number) {
  const r = mulberry(seed);
  const sky = ctx.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, world.sky[0]);
  sky.addColorStop(0.45, world.sky[1]);
  sky.addColorStop(0.46, world.ground[0]);
  sky.addColorStop(1, world.ground[1]);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);

  if (world.deco === "planets") {
    for (let i = 0; i < 160; i++) {
      ctx.fillStyle = `rgba(255,255,255,${0.3 + r() * 0.7})`;
      ctx.beginPath();
      ctx.arc(r() * w, r() * h, r() * 1.8 + 0.3, 0, TAU);
      ctx.fill();
    }
    for (const [px, py, pr, hue] of [[0.8, 0.14, 0.09, 20], [0.15, 0.3, 0.05, 190], [0.6, 0.62, 0.035, 300]] as const) {
      const g = ctx.createRadialGradient(px * w - pr * w * 0.3, py * h - pr * w * 0.3, 2, px * w, py * h, pr * Math.min(w, h) * 2);
      g.addColorStop(0, hsl(hue, 90, 72));
      g.addColorStop(1, hsl(hue, 70, 30));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(px * w, py * h, pr * Math.min(w, h) * 2, 0, TAU);
      ctx.fill();
    }
  } else {
    // sun
    glow(ctx, w * 0.82, h * 0.1, Math.min(w, h) * 0.22, "rgba(255,240,170,0.9)");
    ctx.fillStyle = "#fff3a6";
    ctx.beginPath();
    ctx.arc(w * 0.82, h * 0.1, Math.min(w, h) * 0.06, 0, TAU);
    ctx.fill();
  }
  // rolling hills on the horizon
  for (const [k, color] of [[0, world.hill2], [1, world.hill]] as const) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, h);
    const base = h * (0.42 + k * 0.06);
    for (let x = 0; x <= w + 40; x += 40) {
      ctx.lineTo(x, base - Math.sin(x * 0.006 + k * 2 + seed) * h * 0.05 - Math.sin(x * 0.017 + k) * h * 0.02);
    }
    ctx.lineTo(w, h);
    ctx.fill();
  }
  // ground texture: soft blobs
  for (let i = 0; i < 40; i++) {
    ctx.fillStyle = `rgba(255,255,255,${0.04 + r() * 0.05})`;
    ctx.beginPath();
    ctx.ellipse(r() * w, h * 0.5 + r() * h * 0.5, 20 + r() * 50, 6 + r() * 14, 0, 0, TAU);
    ctx.fill();
  }

  // decorations, kept off the road
  const nearRoad = (x: number, y: number) => {
    for (let i = 0; i < track.pts.length; i += 2) {
      if (Math.hypot(track.pts[i].x - x, track.pts[i].y - y) < track.half + 40) return true;
    }
    return false;
  };
  for (let i = 0; i < 34; i++) {
    const x = r() * w;
    const y = h * 0.45 + r() * h * 0.55;
    if (nearRoad(x, y)) continue;
    const s = 10 + r() * 16 + (y / h) * 12;
    decoAt(ctx, world.deco, x, y, s, r);
  }

  // --- the road ---
  const path = new Path2D();
  track.pts.forEach((p, i) => (i ? path.lineTo(p.x, p.y) : path.moveTo(p.x, p.y)));
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.strokeStyle = "rgba(0,0,0,0.18)";
  ctx.lineWidth = track.half * 2 + 26;
  ctx.save();
  ctx.translate(0, 8);
  ctx.stroke(path);
  ctx.restore();
  // kerbs: two colours dashed
  ctx.lineWidth = track.half * 2 + 18;
  ctx.strokeStyle = world.kerb[1];
  ctx.stroke(path);
  ctx.setLineDash([22, 22]);
  ctx.strokeStyle = world.kerb[0];
  ctx.stroke(path);
  ctx.setLineDash([]);
  if (world.rainbow) {
    const bands = 6;
    for (let i = 0; i < bands; i++) {
      ctx.strokeStyle = hsl(i * 50, 90, 58);
      ctx.lineWidth = track.half * 2 * (1 - i / bands);
      ctx.stroke(path);
    }
  } else {
    ctx.strokeStyle = world.road;
    ctx.lineWidth = track.half * 2;
    ctx.stroke(path);
    ctx.strokeStyle = "rgba(255,255,255,0.08)";
    ctx.lineWidth = track.half * 1.2;
    ctx.stroke(path);
    ctx.setLineDash([18, 20]);
    ctx.strokeStyle = world.line;
    ctx.lineWidth = 5;
    ctx.stroke(path);
    ctx.setLineDash([]);
  }

  // start line
  const s0 = at(track, 18);
  drawChequer(ctx, s0.p.x, s0.p.y, s0.angle, track.half * 2, 14);
}

function drawChequer(ctx: CanvasRenderingContext2D, x: number, y: number, angle: number, width: number, depth: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle + Math.PI / 2);
  const n = 8;
  const cw = width / n;
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < 2; j++) {
      ctx.fillStyle = (i + j) % 2 ? "#111" : "#fff";
      ctx.fillRect(-width / 2 + i * cw, -depth / 2 + j * (depth / 2), cw, depth / 2);
    }
  }
  ctx.restore();
}

function decoAt(ctx: CanvasRenderingContext2D, kind: World["deco"], x: number, y: number, s: number, r: () => number) {
  switch (kind) {
    case "flowers": {
      const hue = [330, 50, 200, 280, 15][Math.floor(r() * 5)];
      ctx.strokeStyle = "#3d9a37";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x, y - s);
      ctx.stroke();
      ctx.fillStyle = hsl(hue, 90, 70);
      for (let k = 0; k < 5; k++) {
        const a = (k / 5) * TAU;
        ctx.beginPath();
        ctx.arc(x + Math.cos(a) * s * 0.3, y - s + Math.sin(a) * s * 0.3, s * 0.24, 0, TAU);
        ctx.fill();
      }
      ctx.fillStyle = "#ffd84a";
      ctx.beginPath();
      ctx.arc(x, y - s, s * 0.18, 0, TAU);
      ctx.fill();
      break;
    }
    case "palms": {
      ctx.strokeStyle = "#a8743f";
      ctx.lineWidth = s * 0.25;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x + s * 0.4, y - s * 1.4, x + s * 0.2, y - s * 2.4);
      ctx.stroke();
      ctx.fillStyle = "#2fae4f";
      for (let k = 0; k < 5; k++) {
        const a = -Math.PI / 2 + (k - 2) * 0.6;
        ctx.beginPath();
        ctx.ellipse(x + s * 0.2 + Math.cos(a) * s * 0.7, y - s * 2.4 + Math.sin(a) * s * 0.35, s * 0.8, s * 0.2, a, 0, TAU);
        ctx.fill();
      }
      break;
    }
    case "candy": {
      ctx.strokeStyle = "#fff";
      ctx.lineWidth = s * 0.16;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x, y - s * 1.6);
      ctx.stroke();
      const hue = [330, 200, 50, 280][Math.floor(r() * 4)];
      ctx.fillStyle = hsl(hue, 90, 65);
      ctx.beginPath();
      ctx.arc(x, y - s * 1.8, s * 0.6, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = "rgba(255,255,255,0.8)";
      ctx.lineWidth = s * 0.12;
      ctx.beginPath();
      ctx.arc(x, y - s * 1.8, s * 0.35, 0, Math.PI * 1.5);
      ctx.stroke();
      break;
    }
    case "pines": {
      ctx.fillStyle = "#2f6e4f";
      for (let k = 0; k < 3; k++) {
        ctx.beginPath();
        ctx.moveTo(x - s * (0.8 - k * 0.2), y - k * s * 0.6);
        ctx.lineTo(x, y - s * (1 + k * 0.6));
        ctx.lineTo(x + s * (0.8 - k * 0.2), y - k * s * 0.6);
        ctx.fill();
      }
      ctx.fillStyle = "rgba(255,255,255,0.85)";
      ctx.beginPath();
      ctx.moveTo(x - s * 0.25, y - s * 1.9);
      ctx.lineTo(x, y - s * 2.2);
      ctx.lineTo(x + s * 0.25, y - s * 1.9);
      ctx.fill();
      break;
    }
    case "jungle": {
      ctx.fillStyle = r() > 0.5 ? "#1f8a3e" : "#2fae4f";
      for (let k = 0; k < 4; k++) {
        const a = -Math.PI / 2 + (k - 1.5) * 0.7;
        ctx.beginPath();
        ctx.ellipse(x + Math.cos(a) * s * 0.6, y + Math.sin(a) * s * 0.6, s * 0.75, s * 0.28, a, 0, TAU);
        ctx.fill();
      }
      break;
    }
    case "planets": {
      ctx.fillStyle = `rgba(255,255,255,${0.4 + r() * 0.5})`;
      star(ctx, x, y, s * 0.4, s * 0.16, 4);
      ctx.fill();
      break;
    }
  }
}

function mulberry(seed: number) {
  let a = seed >>> 0 || 7;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// --- engine sound -------------------------------------------------------------------

function makeEngine() {
  let osc: OscillatorNode | null = null;
  let gain: GainNode | null = null;
  return {
    set(speed: number) {
      const a = audio();
      if (!a) return;
      if (!osc) {
        osc = a.ctx.createOscillator();
        osc.type = "sawtooth";
        const lp = a.ctx.createBiquadFilter();
        lp.type = "lowpass";
        lp.frequency.value = 520;
        gain = a.ctx.createGain();
        gain.gain.value = 0;
        osc.connect(lp).connect(gain).connect(a.out);
        osc.start();
      }
      const now = a.ctx.currentTime;
      osc.frequency.setTargetAtTime(70 + speed * 150, now, 0.05);
      gain!.gain.setTargetAtTime(speed > 0.03 ? 0.05 + speed * 0.07 : 0, now, 0.08);
    },
    stop() {
      try {
        gain?.gain.setTargetAtTime(0, audio()?.ctx.currentTime ?? 0, 0.03);
        osc?.stop((audio()?.ctx.currentTime ?? 0) + 0.2);
      } catch {}
      osc = null;
    },
  };
}

function honk() {
  tone(392, { type: "square", duration: 0.16, gain: 0.08, reverb: 0.1 });
  tone(494, { type: "square", duration: 0.2, gain: 0.08, reverb: 0.1, delay: 0.17 });
}

function moo() {
  const a = audio();
  if (!a) return;
  const t = a.ctx.currentTime;
  const o = a.ctx.createOscillator();
  o.type = "sawtooth";
  o.frequency.setValueAtTime(140, t);
  o.frequency.linearRampToValueAtTime(110, t + 0.6);
  const lp = a.ctx.createBiquadFilter();
  lp.type = "lowpass";
  lp.frequency.value = 600;
  const g = a.ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(0.16, t + 0.08);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.75);
  o.connect(lp).connect(g).connect(a.out);
  o.start(t);
  o.stop(t + 0.8);
}

// --- the game -------------------------------------------------------------------------

function createRace(env: GameEnv, live: Live, level: number, age: AgeGroup): CanvasGame {
  const lvl = raceLevel(level, age);
  const kid = getKid();
  const world = WORLDS[kid.track] ?? WORLDS.meadow;
  const seed = level * 7919 + 13;
  let w = 0;
  let h = 0;
  let track: Track = buildTrack(800, 600, lvl, seed);
  let bg: HTMLCanvasElement | null = null;

  let carS = 0;
  let carV = 0;
  let target = 0;
  let odo = 0;
  let facing = 1; // 1 right, -1 left
  let grabbed: number | null = null;
  let slips = 0;
  let offRoad = false;
  let struggled = false;
  let finished = 0; // seconds since finish, 0 = racing
  let won = false;
  let idle = 0;
  let squash = 0;
  let slowFor = 0;
  let quarter = 0;
  let cowS = 0;
  let cowAway = 0; // 0 on the road → 1 hopped off
  let cowMooAt = -9;
  const pickups: { s: number; got: boolean; spin: number }[] = [];
  const puddles: number[] = [];
  const parts = new Particles(500);
  const engine = makeEngine();
  let clock = 0;

  const short = () => Math.min(w, h);
  const carLen = () => clamp(short() * 0.2, 86, 150);
  const tolPx = () => Math.max(88, short() * lvl.tolerance);
  const blockAt = () => (lvl.cow && cowAway < 1 ? cowS - carLen() * 0.75 : Infinity);

  function layout() {
    track = buildTrack(w, h, lvl, seed);
    const things = placeAlong(track.total, lvl.pickups);
    pickups.length = 0;
    for (const s of things) pickups.push({ s, got: false, spin: rand(0, TAU) });
    puddles.length = 0;
    for (const s of placeAlong(track.total, lvl.puddles, 0.3, 0.7)) puddles.push(s + track.total * 0.04);
    cowS = track.total * 0.58;
    bg = document.createElement("canvas");
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    bg.width = Math.round(w * dpr);
    bg.height = Math.round(h * dpr);
    const b = bg.getContext("2d");
    if (b) {
      b.setTransform(dpr, 0, 0, dpr, 0, 0);
      paintWorld(b, w, h, world, track, seed);
    }
  }

  function burstAt(x: number, y: number, hues: number[], count = 26) {
    parts.burst(x, y, { count: env.reduced ? 10 : count, speed: [120, 420], size: [4, 10], life: [0.6, 1.3], hues, shapes: ["star", "confetti", "dot"], gravity: 300 });
  }

  function finish() {
    if (finished) return;
    finished = 0.0001;
    engine.set(0);
    cheer(2);
    say("You did it!");
    const end = at(track, track.total).p;
    for (let i = 0; i < 4; i++) burstAt(end.x + rand(-60, 60), end.y + rand(-80, 20), [46, 0, 200, 300, 120], 40);
  }

  return {
    resize(nw, nh) {
      // Keep the car's place as a fraction when the screen rotates.
      const frac = track.total ? carS / track.total : 0;
      w = nw;
      h = nh;
      layout();
      carS = target = frac * track.total;
    },

    frame(ctx, dt, t) {
      clock = t;
      if (live.paused) dt = 0;
      if (bg) ctx.drawImage(bg, 0, 0, w, h);
      else {
        ctx.fillStyle = world.sky[1];
        ctx.fillRect(0, 0, w, h);
      }

      // --- the car follows its target along the road ---
      const block = blockAt();
      if (target > block) target = block;
      const maxV = slowFor > 0 ? 220 : 900;
      const k = 70;
      const acc = (target - carS) * k - carV * 2 * Math.sqrt(k);
      carV = clamp(carV + acc * dt, -maxV, maxV);
      const before = carS;
      carS = clamp(carS + carV * dt, 0, Math.min(track.total, block));
      const moved = carS - before;
      odo += Math.abs(moved);
      slowFor = Math.max(0, slowFor - dt);
      squash = Math.max(0, squash - dt * 3);
      const speed = clamp(Math.abs(carV) / 600, 0, 1);
      if (!finished) engine.set(grabbed !== null || Math.abs(carV) > 5 ? speed : 0);

      if (Math.abs(moved) > 0.5) idle = 0;
      else idle += dt;

      // quarters ring a rising note
      const q = Math.floor((carS / track.total) * 4);
      if (q > quarter && !finished) {
        quarter = q;
        note(4 + q * 2, { type: "triangle", duration: 0.5, gain: 0.18, reverb: 0.4 });
      }

      // pickups
      for (const pk of pickups) {
        pk.spin += dt * 3;
        if (!pk.got && Math.abs(pk.s - carS) < 26) {
          pk.got = true;
          const p = at(track, pk.s).p;
          burstAt(p.x, p.y, [46, 52, 30], 18);
          note(7 + pickups.filter((x) => x.got).length, { type: "sine", duration: 0.4, gain: 0.2, reverb: 0.4 });
        }
      }
      // puddles
      for (const ps of puddles) {
        if (Math.abs(ps - carS) < 22 && Math.abs(moved) > 0.2 && slowFor <= 0) {
          slowFor = 0.9;
          const p = at(track, ps).p;
          parts.burst(p.x, p.y, { count: 16, speed: [80, 260], size: [3, 7], life: [0.4, 0.8], hues: [200, 195], shapes: ["dot"], gravity: 500, up: 200 });
          noise(0.3, 1200, 0.12);
        }
      }
      // cow
      if (lvl.cow && cowAway < 1) {
        if (cowAway > 0) cowAway = Math.min(1, cowAway + dt * 2.2);
        else if (carS >= block - 4 && t - cowMooAt > 2.2) {
          cowMooAt = t;
          moo();
        }
      }

      // finish
      if (!finished && carS >= track.total - 8) finish();
      if (finished) {
        finished += dt;
        // roll through the arch on its own
        target = track.total;
        if (finished > 1.1 && !won) {
          won = true;
          engine.stop();
          live.onWin(raceStars(slips, pickups.length, pickups.filter((x) => x.got).length));
        }
      }

      // struggle: a lot of slipping off the road without getting far
      if (!struggled && slips >= 8 && carS < track.total * 0.5) {
        struggled = true;
        live.onStruggle();
      }

      // --- draw the dynamic world ---
      // chevrons ahead of the car
      if (!finished) {
        for (let i = 1; i <= 4; i++) {
          const s = carS + carLen() * 0.6 + i * 46;
          if (s > Math.min(track.total - 20, block)) break;
          const { p, angle } = at(track, s);
          const a = 0.18 + 0.3 * Math.max(0, Math.sin(t * 5 - i * 0.9));
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(angle);
          ctx.strokeStyle = `rgba(255,255,255,${a})`;
          ctx.lineWidth = 7;
          ctx.beginPath();
          ctx.moveTo(-10, -14);
          ctx.lineTo(6, 0);
          ctx.lineTo(-10, 14);
          ctx.stroke();
          ctx.restore();
        }
      }

      for (const ps of puddles) {
        const p = at(track, ps).p;
        ctx.fillStyle = "rgba(80,170,255,0.75)";
        ctx.beginPath();
        ctx.ellipse(p.x, p.y, track.half * 0.8, track.half * 0.42, 0, 0, TAU);
        ctx.fill();
        ctx.fillStyle = "rgba(255,255,255,0.5)";
        ctx.beginPath();
        ctx.ellipse(p.x - 8, p.y - 5, track.half * 0.3, track.half * 0.1, 0, 0, TAU);
        ctx.fill();
      }
      for (const pk of pickups) {
        if (pk.got) continue;
        const p = at(track, pk.s).p;
        const bob = Math.sin(t * 3 + pk.s) * 4;
        glow(ctx, p.x, p.y - 14 + bob, 34, "rgba(255,220,80,0.6)");
        ctx.save();
        ctx.translate(p.x, p.y - 14 + bob);
        ctx.scale(Math.cos(pk.spin), 1);
        ctx.fillStyle = "#ffd23a";
        star(ctx, 0, 0, 20, 9, 5);
        ctx.fill();
        ctx.strokeStyle = "#e7a400";
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.restore();
      }

      drawFinish(ctx, track, t, short());

      if (lvl.cow && cowAway < 1) drawCow(ctx, track, cowS, cowAway, t, short());

      // the car
      const { p, angle } = at(track, carS);
      const dx = Math.cos(angle);
      if (Math.abs(dx) > 0.25) facing = dx >= 0 ? 1 : -1;
      // Side-on toy car: tilt with the road a little, never upside-down.
      const tilt = clamp(facing > 0 ? angle : angle - Math.PI, -0.55, 0.55);
      const nt = ((tilt + Math.PI) % TAU) - Math.PI;
      const L = carLen();
      if (grabbed !== null) glow(ctx, p.x, p.y - L * 0.2, L * 0.95, "rgba(255,255,255,0.45)");
      drawCar(ctx, kid.car, {
        x: p.x,
        y: p.y + L * 0.12,
        size: L,
        tilt: clamp(nt, -0.55, 0.55),
        flip: facing < 0,
        odo,
        t,
        squash,
        speed,
        driver: { look: kid.look, photo: getPhoto() },
      });
      if (speed > 0.3 && Math.random() < speed * 0.6 && !env.reduced) {
        parts.burst(p.x - Math.cos(angle) * L * 0.5, p.y - Math.sin(angle) * L * 0.5 + L * 0.05, { count: 1, speed: [10, 40], size: [5, 10], life: [0.4, 0.7], hues: [0], shapes: ["dot"], gravity: -40 });
      }

      parts.update(dt);
      parts.draw(ctx);

      // ghost hand after a few idle seconds — shows the drag
      if (!finished && grabbed === null && idle > 4) {
        const k2 = ((t * 0.7) % 1);
        const s = carS + k2 * Math.min(220, track.total - carS);
        const hp = at(track, s).p;
        ctx.globalAlpha = Math.sin(k2 * Math.PI) * 0.9;
        drawHand(ctx, hp.x + 10, hp.y + 16, short() * 0.08);
        ctx.globalAlpha = 1;
      }
    },

    down(pt) {
      if (live.paused || finished) return;
      const { p } = at(track, carS);
      const L = carLen();
      // The cow: tap it and it hops off the road.
      if (lvl.cow && cowAway === 0) {
        const c = at(track, cowS).p;
        if (Math.hypot(pt.x - c.x, pt.y - (c.y - L * 0.2)) < L * 0.8) {
          cowAway = 0.0001;
          moo();
          pop(1.2);
          burstAt(c.x, c.y - 30, [120, 46, 200], 20);
          return;
        }
      }
      if (Math.hypot(pt.x - p.x, pt.y - (p.y - L * 0.15)) < Math.max(110, L * 1.15)) {
        grabbed = pt.id;
        squash = 1;
        honk();
        return;
      }
      if (lvl.tapAssist) {
        const s = steer(track, carS, pt, tolPx() * 1.4);
        if (s !== null && s > carS) {
          target = s;
          return;
        }
      }
      // Anything else still answers.
      parts.burst(pt.x, pt.y, { count: 8, speed: [60, 180], size: [3, 6], life: [0.4, 0.8], hues: [46, 200, 330], shapes: ["star", "dot"], gravity: 150 });
      pop(1.4);
    },

    move(pt) {
      if (grabbed !== pt.id || live.paused || finished) return;
      const s = steer(track, carS, pt, tolPx());
      if (s === null) {
        if (!offRoad) {
          offRoad = true;
          slips++;
        }
        return;
      }
      offRoad = false;
      target = s;
    },

    up(pt) {
      if (grabbed === pt.id) {
        grabbed = null;
        offRoad = false;
      }
    },

    dispose() {
      engine.stop();
    },
  };
}

function drawFinish(ctx: CanvasRenderingContext2D, track: Track, t: number, short: number) {
  const { p, angle } = at(track, track.total - 4);
  const W = track.half * 2 + 40;
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(angle + Math.PI / 2);
  // posts
  ctx.fillStyle = "#f4f4f8";
  ctx.fillRect(-W / 2 - 8, -10, 12, 16);
  ctx.fillRect(W / 2 - 4, -10, 12, 16);
  // chequered banner
  const n = 10;
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < 2; j++) {
      ctx.fillStyle = (i + j) % 2 ? "#111" : "#fff";
      ctx.fillRect(-W / 2 + (i * W) / n, -8 + j * 8, W / n, 8);
    }
  }
  ctx.restore();
  // the crown, floating and glowing
  const cs = short * 0.075;
  const cy = p.y - cs * 1.6 + Math.sin(t * 2.2) * 6;
  glow(ctx, p.x, cy, cs * 2.2, "rgba(255,215,80,0.7)");
  ctx.save();
  ctx.translate(p.x, cy);
  ctx.rotate(Math.sin(t * 1.4) * 0.12);
  const g = ctx.createLinearGradient(0, -cs, 0, cs * 0.4);
  g.addColorStop(0, "#fff3a8");
  g.addColorStop(0.5, "#ffc928");
  g.addColorStop(1, "#c98a0b");
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(-cs, cs * 0.35);
  ctx.lineTo(-cs * 1.1, -cs * 0.55);
  ctx.lineTo(-cs * 0.5, -cs * 0.1);
  ctx.lineTo(0, -cs * 0.85);
  ctx.lineTo(cs * 0.5, -cs * 0.1);
  ctx.lineTo(cs * 1.1, -cs * 0.55);
  ctx.lineTo(cs, cs * 0.35);
  ctx.closePath();
  ctx.fill();
  for (const [x, hue] of [[-0.5, 340], [0, 200], [0.5, 140]] as const) {
    ctx.fillStyle = hsl(hue, 90, 55);
    ctx.beginPath();
    ctx.arc(x * cs, cs * 0.05, cs * 0.12, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
  for (let i = 0; i < 3; i++) {
    const a = t * 2 + (i / 3) * TAU;
    ctx.fillStyle = `rgba(255,245,180,${0.5 + 0.5 * Math.sin(t * 6 + i)})`;
    star(ctx, p.x + Math.cos(a) * cs * 1.6, cy + Math.sin(a) * cs * 0.6, cs * 0.2, cs * 0.08, 4);
    ctx.fill();
  }
}

function drawCow(ctx: CanvasRenderingContext2D, track: Track, s: number, away: number, t: number, short: number) {
  const { p, angle } = at(track, s);
  const off = away * (track.half + short * 0.16);
  const nx = -Math.sin(angle);
  const ny = Math.cos(angle);
  const hop = Math.sin(away * Math.PI) * short * 0.08;
  const x = p.x + nx * off;
  const y = p.y + ny * off - hop;
  const S = short * 0.13;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(1, 1 + Math.sin(t * 3) * 0.02);
  ctx.fillStyle = "rgba(0,0,0,0.2)";
  ctx.beginPath();
  ctx.ellipse(0, 4, S * 0.7, S * 0.14, 0, 0, TAU);
  ctx.fill();
  // body
  ctx.fillStyle = "#fff";
  ctx.beginPath();
  ctx.ellipse(0, -S * 0.45, S * 0.62, S * 0.38, 0, 0, TAU);
  ctx.fill();
  ctx.fillStyle = "#2a2a2a";
  ctx.beginPath();
  ctx.ellipse(-S * 0.2, -S * 0.55, S * 0.18, S * 0.12, 0.3, 0, TAU);
  ctx.ellipse(S * 0.25, -S * 0.35, S * 0.14, S * 0.1, -0.2, 0, TAU);
  ctx.fill();
  ctx.fillStyle = "#f2f2f2";
  for (const lx of [-0.4, -0.15, 0.15, 0.4]) ctx.fillRect(lx * S - S * 0.05, -S * 0.15, S * 0.1, S * 0.17);
  // head
  ctx.fillStyle = "#fff";
  ctx.beginPath();
  ctx.ellipse(S * 0.62, -S * 0.72, S * 0.26, S * 0.24, 0, 0, TAU);
  ctx.fill();
  ctx.fillStyle = "#ffb3c1";
  ctx.beginPath();
  ctx.ellipse(S * 0.68, -S * 0.6, S * 0.17, S * 0.11, 0, 0, TAU);
  ctx.fill();
  ctx.fillStyle = "#222";
  const sleepy = away === 0;
  if (sleepy) {
    ctx.strokeStyle = "#222";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(S * 0.58, -S * 0.82, S * 0.05, 0.1 * Math.PI, 0.9 * Math.PI);
    ctx.stroke();
    // Zzz bubbles
    ctx.fillStyle = "rgba(255,255,255,0.9)";
    for (let i = 0; i < 3; i++) {
      const k = (t * 0.5 + i / 3) % 1;
      ctx.beginPath();
      ctx.arc(S * 0.8 + k * S * 0.4, -S * 1.0 - k * S * 0.6, 3 + k * 6, 0, TAU);
      ctx.fill();
    }
  } else {
    ctx.beginPath();
    ctx.arc(S * 0.58, -S * 0.82, S * 0.045, 0, TAU);
    ctx.fill();
  }
  ctx.fillStyle = "#e6c36a";
  ctx.beginPath();
  ctx.moveTo(S * 0.45, -S * 0.92);
  ctx.lineTo(S * 0.38, -S * 1.06);
  ctx.lineTo(S * 0.52, -S * 0.95);
  ctx.fill();
  ctx.restore();
}

function drawHand(ctx: CanvasRenderingContext2D, x: number, y: number, s: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = "#ffe0c7";
  ctx.strokeStyle = "rgba(0,0,0,0.25)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(-s * 0.12, -s * 0.55, s * 0.24, s * 0.6, s * 0.12);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.roundRect(-s * 0.3, -s * 0.1, s * 0.6, s * 0.5, s * 0.2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

export function RaceTrack({ age, level, onWin, onStruggle, paused }: ArcadeGameProps) {
  const live = useRef<Live>({ paused, onWin, onStruggle });
  useEffect(() => {
    live.current.paused = paused;
    live.current.onWin = onWin;
    live.current.onStruggle = onStruggle;
  }, [paused, onWin, onStruggle]);
  return (
    <div className="bns-game">
      <GameCanvas create={(env) => createRace(env, live.current, level, age)} />
    </div>
  );
}
