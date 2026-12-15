"use client";

// ---------------------------------------------------------------------------
// Small shared pieces of the Kids Arcade: the living backdrop, the icon set,
// a canvas that paints a poster, a canvas that paints the child's character,
// and the hold-to-go-home bubble.
// ---------------------------------------------------------------------------

import { useEffect, useRef, useState, type ReactNode } from "react";
import { TAU, hsl, star } from "@/lib/baby-no-scroll/fx";
import { drawCharacter, type Expression } from "@/lib/baby-no-scroll/character";
import type { Look } from "@/lib/baby-no-scroll/kid";
import type { PosterPainter } from "@/lib/baby-no-scroll/posters/types";

/** Run a draw function on a DPR-correct canvas, once or every frame. */
function useCanvas(draw: (ctx: CanvasRenderingContext2D, w: number, h: number, t: number) => void, animate: boolean) {
  const ref = useRef<HTMLCanvasElement | null>(null);
  const fn = useRef(draw);
  fn.current = draw;
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ctx = el.getContext("2d");
    if (!ctx) return;
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    let raf = 0;
    let w = 0;
    let h = 0;
    const t0 = performance.now();
    const size = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      w = el.clientWidth || 1;
      h = el.clientHeight || 1;
      el.width = Math.round(w * dpr);
      el.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    const paint = (now: number) => {
      try {
        fn.current(ctx, w, h, animate && !reduced ? (now - t0) / 1000 : 0);
      } catch (err) {
        console.error("[kids-arcade] paint", err);
      }
    };
    size();
    paint(t0);
    const ro = new ResizeObserver(() => {
      size();
      paint(performance.now());
    });
    ro.observe(el);
    // Only animate while on screen, so a long shelf costs nothing off screen.
    let visible = true;
    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
    });
    io.observe(el);
    if (animate && !reduced) {
      const loop = (now: number) => {
        if (visible) paint(now);
        raf = requestAnimationFrame(loop);
      };
      raf = requestAnimationFrame(loop);
    }
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
    };
  }, [animate]);
  return ref;
}

// --- living backdrop ------------------------------------------------------------------

export function Backdrop({ hue = 330, kind = "bubbles" }: { hue?: number; kind?: "bubbles" | "stars" | "confetti" }) {
  const seeds = useRef(
    Array.from({ length: 26 }, (_, i) => ({
      x: Math.random(),
      y: Math.random(),
      r: 0.02 + Math.random() * 0.06,
      s: 0.012 + Math.random() * 0.03,
      h: (i * 47) % 360,
      ph: Math.random() * TAU,
    })),
  );
  const ref = useCanvas((ctx, w, h, t) => {
    ctx.clearRect(0, 0, w, h);
    // one slow light
    const lx = w * (0.5 + Math.sin(t * 0.12) * 0.3);
    const g = ctx.createRadialGradient(lx, h * 0.2, 0, lx, h * 0.2, Math.max(w, h) * 0.7);
    g.addColorStop(0, `hsla(${hue},100%,85%,0.35)`);
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    const m = Math.min(w, h);
    for (const p of seeds.current) {
      const y = (((p.y - t * p.s) % 1) + 1) % 1;
      const x = p.x + Math.sin(t * 0.4 + p.ph) * 0.02;
      const r = p.r * m;
      if (kind === "stars") {
        ctx.fillStyle = `hsla(${(p.h + hue) % 360},100%,85%,0.5)`;
        star(ctx, x * w, y * h, r * 0.5, r * 0.2, 4);
        ctx.fill();
      } else if (kind === "confetti") {
        ctx.save();
        ctx.translate(x * w, y * h);
        ctx.rotate(t + p.ph);
        ctx.fillStyle = hsl(p.h, 90, 70, 0.5);
        ctx.fillRect(-r * 0.3, -r * 0.12, r * 0.6, r * 0.24);
        ctx.restore();
      } else {
        const b = ctx.createRadialGradient(x * w - r * 0.3, y * h - r * 0.3, r * 0.1, x * w, y * h, r);
        b.addColorStop(0, "rgba(255,255,255,0.4)");
        b.addColorStop(0.7, `hsla(${(p.h + hue) % 360},100%,80%,0.12)`);
        b.addColorStop(1, "rgba(255,255,255,0.03)");
        ctx.fillStyle = b;
        ctx.beginPath();
        ctx.arc(x * w, y * h, r, 0, TAU);
        ctx.fill();
      }
    }
  }, true);
  return (
    <>
      <canvas ref={ref} className="ka-backdrop" aria-hidden />
      <div className="ka-grain" aria-hidden />
    </>
  );
}

// --- poster and character canvases -----------------------------------------------------

export function PosterCanvas({ paint, animate = false }: { paint: PosterPainter; animate?: boolean }) {
  const ref = useCanvas((ctx, w, h, t) => paint(ctx, w, h, t), animate);
  return <canvas ref={ref} className="ka-poster-canvas" aria-hidden />;
}

export function CharacterCanvas({
  look,
  photo,
  expression,
  crown,
  headOnly,
  dance = 0,
  animate = true,
  className,
  style,
}: {
  look: Look;
  photo?: CanvasImageSource | null;
  expression?: Expression;
  crown?: boolean;
  headOnly?: boolean;
  dance?: number;
  animate?: boolean;
  className?: string;
  style?: React.CSSProperties;
}) {
  const ref = useCanvas((ctx, w, h, t) => {
    ctx.clearRect(0, 0, w, h);
    if (headOnly) {
      const size = Math.min(w, h) * 1.7;
      drawCharacter(ctx, { x: w / 2, y: h / 2 + size * 0.02, size, t, look, photo, expression, crown, headOnly: true });
    } else {
      const size = Math.min(h * 0.92, w * 1.4);
      drawCharacter(ctx, { x: w / 2, y: h * 0.97, size, t, look, photo, expression, crown, dance });
    }
  }, animate);
  return <canvas ref={ref} className={className} style={style} aria-hidden />;
}

// --- icons (drawn, never emoji) --------------------------------------------------------

type IconName = "play" | "home" | "shirt" | "sticker" | "star" | "lock" | "camera" | "gear" | "close" | "check" | "photo" | "car" | "back" | "trash";

export function Icon({ name, size = 26 }: { name: IconName; size?: number }) {
  const p = { width: size, height: size, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2.4, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true };
  switch (name) {
    case "play":
      return <svg {...p}><path d="M8 5.5v13l10.5-6.5z" fill="currentColor" /></svg>;
    case "home":
      return <svg {...p}><path d="M3.5 11.5 12 4l8.5 7.5" /><path d="M6 10v9.5h12V10" /><path d="M10 19.5v-5h4v5" /></svg>;
    case "shirt":
      return <svg {...p}><path d="M8 4 4 6.5l2 4 2-1V20h8V9.5l2 1 2-4L16 4c-.5 1.5-2 2.5-4 2.5S8.5 5.5 8 4z" /></svg>;
    case "sticker":
      return <svg {...p}><path d="M5 4h14v9l-6 7H5z" /><path d="M13 20v-5a2 2 0 0 1 2-2h4" /><circle cx="9.5" cy="9.5" r="1.3" fill="currentColor" /><path d="M8.5 13.5c1.5 1.3 3.5 1.3 5 0" /></svg>;
    case "star":
      return <svg {...p}><path d="m12 3 2.7 5.6 6.1.8-4.5 4.2 1.1 6.1L12 16.8 6.6 19.7l1.1-6.1L3.2 9.4l6.1-.8z" fill="currentColor" /></svg>;
    case "lock":
      return <svg {...p}><rect x="5" y="10.5" width="14" height="10" rx="2.5" /><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" /></svg>;
    case "camera":
      return <svg {...p}><path d="M4 8h3l2-2.5h6L17 8h3v11H4z" /><circle cx="12" cy="13.5" r="3.5" /></svg>;
    case "gear":
      return <svg {...p}><circle cx="12" cy="12" r="3.2" /><path d="M12 2.8v2.4M12 18.8v2.4M2.8 12h2.4M18.8 12h2.4M5.5 5.5l1.7 1.7M16.8 16.8l1.7 1.7M5.5 18.5l1.7-1.7M16.8 7.2l1.7-1.7" /></svg>;
    case "close":
      return <svg {...p}><path d="M6 6l12 12M18 6 6 18" /></svg>;
    case "check":
      return <svg {...p}><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>;
    case "photo":
      return <svg {...p}><rect x="3.5" y="5" width="17" height="14" rx="3" /><circle cx="9" cy="10" r="1.8" /><path d="m4 17 5-4.5 4 3.5 3-2.5 4 3.5" /></svg>;
    case "car":
      return <svg {...p}><path d="M3.5 15v-3l2-4.5h10l3 4.5h2v3z" /><circle cx="7.5" cy="16" r="2" fill="currentColor" /><circle cx="16.5" cy="16" r="2" fill="currentColor" /></svg>;
    case "back":
      return <svg {...p}><path d="M15 5 8 12l7 7" /></svg>;
    case "trash":
      return <svg {...p}><path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13" /></svg>;
  }
}

// --- hold to go home ----------------------------------------------------------------------

/**
 * A child must HOLD this for a full second to leave a game for the library.
 * A slapping hand never holds still that long, and leaving a game is all it
 * does — the app itself stays locked behind the parent's key.
 */
export function HomeBubble({ onHome, label = "Hold for games" }: { onHome: () => void; label?: string }) {
  const [held, setHeld] = useState(0);
  const timer = useRef<number | null>(null);
  const done = useRef<number | null>(null);
  const start = useRef(0);
  const HOLD = 1000;

  // The ring is drawn on animation frames, but the hold itself is a plain
  // timer: a busy or throttled page drops frames, and that must not make the
  // way home longer than a second.
  const stop = () => {
    if (timer.current) cancelAnimationFrame(timer.current);
    if (done.current) window.clearTimeout(done.current);
    timer.current = null;
    done.current = null;
    setHeld(0);
  };
  const tick = () => {
    setHeld(Math.min(1, (performance.now() - start.current) / HOLD));
    timer.current = requestAnimationFrame(tick);
  };
  const begin = () => {
    stop();
    start.current = performance.now();
    timer.current = requestAnimationFrame(tick);
    done.current = window.setTimeout(() => {
      stop();
      onHome();
    }, HOLD);
  };
  useEffect(() => stop, []);

  const C = 2 * Math.PI * 22;
  return (
    <button
      type="button"
      className="ka-home"
      aria-label="Hold to go back to the games"
      onPointerDown={(e) => {
        e.preventDefault();
        try { (e.target as Element).setPointerCapture?.(e.pointerId); } catch {}
        begin();
      }}
      onPointerUp={stop}
      onPointerCancel={stop}
      onPointerLeave={stop}
      onContextMenu={(e) => e.preventDefault()}
    >
      <svg className="ring" width="48" height="48" viewBox="0 0 48 48">
        <circle cx="24" cy="24" r="22" fill="none" stroke="#ffd23a" strokeWidth="4" strokeDasharray={C} strokeDashoffset={C * (1 - held)} transform="rotate(-90 24 24)" strokeLinecap="round" />
      </svg>
      <span className="ka-home-icon">
        <Icon name="home" />
      </span>
      {label}
    </button>
  );
}

export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <div className="ka-sheet-back" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <section className="ka-sheet" role="dialog" aria-label={title}>
        <h2 className="ka-display ka-h2" style={{ paddingRight: 70 }}>
          {title}
        </h2>
        <button type="button" className="ka-btn is-glass ka-close" onClick={onClose} aria-label="Close" title="Close">
          <Icon name="close" />
        </button>
        {children}
      </section>
    </div>
  );
}
