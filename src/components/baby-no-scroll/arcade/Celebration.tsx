"use client";

// ---------------------------------------------------------------------------
// The celebration — the moment every arcade game builds to.
//
// The child's own character, wearing the winner's crown and their chosen
// outfit, bounces up to fill most of the screen and pulls a new funny face
// every beat (photo bobbleheads stretch, wobble and stick their tongue out).
// Fireworks launch, confetti rains, rays turn behind, the stars earned fly in
// one by one with a rising chime, and the device's own voice cheers the
// child's name. Tapping the character makes it pull another face.
//
// Then it gets out of the way on its own: the arcade remounts the game at its
// next level and the car is back on the start line, ready to go again. There
// is no "continue?" and no reason to sit through it — "Again!" skips it.
// ---------------------------------------------------------------------------

import { useEffect, useRef, useState } from "react";
import { EXPRESSIONS, drawCharacter, type Expression } from "@/lib/baby-no-scroll/character";
import { Particles, TAU, easeOutBack, glow, hsl, rand, star } from "@/lib/baby-no-scroll/fx";
import { cheer, note, pop, say, tone } from "@/lib/baby-no-scroll/audio";
import { getKid, getPhoto } from "@/lib/baby-no-scroll/kidStore";
import { callName } from "@/lib/baby-no-scroll/kid";
import { Icon } from "./bits";

export interface CelebrationProps {
  kind: "big" | "small";
  stars: number;
  /** Short lines a parent reads: "Level 3!", "New sticker!", "Unlocked: Fire Truck". */
  tags: string[];
  onDone: () => void;
}

export function Celebration({ kind, stars, tags, onDone }: CelebrationProps) {
  const ref = useRef<HTMLCanvasElement | null>(null);
  const done = useRef(onDone);
  done.current = onDone;
  const [canSkip, setCanSkip] = useState(false);
  const tapRef = useRef<(x: number, y: number) => void>(() => {});

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ctx = el.getContext("2d");
    if (!ctx) return;
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    const big = kind === "big";
    const kid = getKid();
    const parts = new Particles(big ? 900 : 300);
    let w = 0;
    let h = 0;
    const size = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      w = el.clientWidth;
      h = el.clientHeight;
      el.width = Math.round(w * dpr);
      el.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    size();
    window.addEventListener("resize", size);

    let face = 0;
    let faceAt = 0;
    let squash = 0;
    let nextRocket = 0.1;
    const rockets: { x: number; y: number; vy: number; top: number; hue: number }[] = [];
    let starsShown = 0;
    const t0 = performance.now();
    let raf = 0;
    const life = big ? 5.6 : 2.4;
    let finished = false;

    // sound
    if (big) {
      cheer(0);
      [0, 4, 7, 12, 16].forEach((s, i) => note(s, { type: "triangle", duration: 0.6, gain: 0.16, reverb: 0.5, delay: 0.15 + i * 0.11 }));
      window.setTimeout(() => say(`Hooray, ${callName(kid)}!`, { pitch: 1.35 }), 450);
    } else {
      [7, 9, 12].forEach((s, i) => note(s, { type: "sine", duration: 0.4, gain: 0.14, reverb: 0.4, delay: i * 0.08 }));
    }
    const skip = window.setTimeout(() => setCanSkip(true), big ? 1300 : 99999);

    // Where the character stands, for tap-to-make-a-face.
    const charBox = () => {
      const H = big ? Math.min(h * 0.64, w * 1.05) : Math.min(h * 0.3, 260);
      return { x: w / 2, y: big ? h * 0.95 : h + H * 0.38, H };
    };
    tapRef.current = (x, y) => {
      const b = charBox();
      if (Math.abs(x - b.x) < b.H * 0.35 && y > b.y - b.H && y < b.y) {
        face = (face + 1) % EXPRESSIONS.length;
        squash = 1;
        tone(700 + rand(0, 400), { type: "sine", duration: 0.12, gain: 0.12 });
        tone(1100, { type: "sine", duration: 0.1, gain: 0.1, delay: 0.08 });
      } else {
        parts.burst(x, y, { count: 22, hues: [46, 330, 200, 120], shapes: ["star", "confetti"], gravity: 300 });
        pop(1.2);
      }
    };

    const frame = (now: number) => {
      const t = (now - t0) / 1000;
      const dt = 1 / 60;
      ctx.clearRect(0, 0, w, h);

      if (big) {
        // rays
        const a = Math.min(1, t * 3);
        ctx.fillStyle = `rgba(30,8,70,${0.55 * a})`;
        ctx.fillRect(0, 0, w, h);
        ctx.save();
        ctx.translate(w / 2, h * 0.55);
        ctx.rotate(reduced ? 0 : t * 0.25);
        const R = Math.hypot(w, h);
        for (let i = 0; i < 16; i++) {
          ctx.fillStyle = i % 2 ? `rgba(255,214,80,${0.22 * a})` : `rgba(255,120,190,${0.16 * a})`;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.arc(0, 0, R, (i / 16) * TAU, ((i + 1) / 16) * TAU);
          ctx.fill();
        }
        ctx.restore();
        glow(ctx, w / 2, h * 0.55, Math.min(w, h) * 0.6, `rgba(255,240,180,${0.6 * a})`);

        // fireworks
        if (t > nextRocket && t < life - 1) {
          nextRocket = t + (reduced ? 0.9 : 0.32);
          rockets.push({ x: rand(w * 0.1, w * 0.9), y: h, vy: -rand(h * 1.1, h * 1.5), top: rand(h * 0.12, h * 0.42), hue: Math.floor(rand(0, 360)) });
        }
        for (let i = rockets.length - 1; i >= 0; i--) {
          const r = rockets[i];
          r.y += r.vy * dt;
          ctx.fillStyle = hsl(r.hue, 100, 75);
          ctx.beginPath();
          ctx.arc(r.x, r.y, 4, 0, TAU);
          ctx.fill();
          if (r.y <= r.top) {
            rockets.splice(i, 1);
            parts.burst(r.x, r.y, { count: reduced ? 20 : 60, speed: [160, 420], size: [3, 7], life: [0.8, 1.5], hues: [r.hue, (r.hue + 40) % 360], shapes: ["dot", "star", "ring"], gravity: 140, drag: 0.3 });
            pop(0.6 + Math.random() * 0.6);
          }
        }
      }
      // confetti rain
      if (t < life - 0.6 && Math.random() < (reduced ? 0.2 : big ? 0.9 : 0.6)) {
        parts.burst(rand(0, w), -10, { count: 2, speed: [20, 80], size: [5, 10], life: [2, 3.5], hues: [0, 46, 120, 200, 280, 330], shapes: ["confetti"], gravity: 220, drag: 0.6 });
      }

      // the character
      const b = charBox();
      const enter = easeOutBack(Math.min(1, t / (big ? 0.7 : 0.4)));
      const leave = Math.max(0, Math.min(1, (t - (life - 0.4)) / 0.4));
      if (t - faceAt > 0.75) {
        faceAt = t;
        face = (face + 1) % EXPRESSIONS.length;
      }
      squash = Math.max(0, squash - dt * 3);
      const expression: Expression = EXPRESSIONS[face];
      ctx.save();
      ctx.translate(b.x, b.y + leave * h * 0.6);
      ctx.scale(enter * (1 + squash * 0.08), enter * (1 - squash * 0.06));
      drawCharacter(ctx, { x: 0, y: 0, size: b.H, t, look: kid.look, photo: getPhoto(), expression, crown: true, dance: 1 });
      ctx.restore();

      // stars flying into place
      if (big) {
        const n = Math.max(1, Math.min(3, Math.round(stars)));
        const sr = Math.min(w, h) * 0.07;
        const y0 = h * 0.33;
        for (let i = 0; i < 3; i++) {
          const x0 = w / 2 + (i - 1) * sr * 2.6;
          ctx.fillStyle = "rgba(255,255,255,0.22)";
          star(ctx, x0, y0, sr, sr * 0.45, 5);
          ctx.fill();
          if (i < n) {
            const appear = t - 0.9 - i * 0.35;
            if (appear > 0) {
              if (starsShown <= i) {
                starsShown = i + 1;
                note(9 + i * 2, { type: "triangle", duration: 0.5, gain: 0.2, reverb: 0.5 });
                parts.burst(x0, y0, { count: 20, hues: [46, 52], shapes: ["star"], gravity: 200 });
              }
              const k = easeOutBack(Math.min(1, appear / 0.4));
              glow(ctx, x0, y0, sr * 2, "rgba(255,220,80,0.7)");
              ctx.save();
              ctx.translate(x0, y0);
              ctx.scale(k, k);
              ctx.fillStyle = "#ffd23a";
              star(ctx, 0, 0, sr, sr * 0.45, 5);
              ctx.fill();
              ctx.strokeStyle = "#e79a00";
              ctx.lineWidth = 4;
              ctx.stroke();
              ctx.restore();
            }
          }
        }
      }

      parts.update(dt);
      parts.draw(ctx);

      if (t >= life && !finished) {
        finished = true;
        done.current();
        return;
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(skip);
      window.removeEventListener("resize", size);
    };
  }, [kind, stars]);

  if (kind === "small") {
    return (
      <div className="ka-celebrate" style={{ pointerEvents: "none" }} aria-live="polite">
        <canvas ref={ref} aria-hidden />
      </div>
    );
  }

  return (
    <div
      className="ka-celebrate"
      aria-live="polite"
      onPointerDown={(e) => {
        const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
        tapRef.current(e.clientX - r.left, e.clientY - r.top);
      }}
    >
      <canvas ref={ref} aria-hidden />
      <div className="ka-celebrate-copy">
        <div className="ka-display">You did it!</div>
        {tags.length > 0 && (
          <div className="ka-celebrate-tags">
            {tags.map((t) => (
              <span key={t} className="ka-ribbon">
                <Icon name="star" size={18} />
                {t}
              </span>
            ))}
          </div>
        )}
      </div>
      {canSkip && (
        <div className="ka-celebrate-again">
          <button
            type="button"
            className="ka-btn is-go"
            data-primary
            onPointerDown={(e) => e.stopPropagation()}
            onClick={() => done.current()}
          >
            <span className="ka-go-arrow">
              <Icon name="play" />
            </span>
            Again!
          </button>
        </div>
      )}
    </div>
  );
}
