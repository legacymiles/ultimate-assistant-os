"use client";

// ---------------------------------------------------------------------------
// The depth field: every app hanging in the haze, and the trail that reveals
// what they made.
//
// This is the page's one toy, and the argument it exists to make. A paragraph
// saying "fifty finished apps" is a claim; sweeping your hand through them and
// watching the work underneath come up is proof you performed yourself.
//
// Two layers, one canvas:
//   under   a colour wash, one hue per category, painted straight onto the
//           field — the work, in colour.
//   over    a near-opaque haze on the canvas, with the pointer's recent path
//           punched out of it (`destination-out`). What you swept is clear;
//           what you did not is still weather.
//
// The memory of the path is `lib/viral-studio/trail` — the same engine behind
// the Viral Studio gallery and Cook Connect's felt, pure and already tested.
// `pushPath` fills in the gap between two frames, so a slow machine draws one
// continuous sweep rather than a row of separate dots.
//
// It degrades all the way down. `pointermove` is one event for a mouse and a
// finger, so the sweep is a drag on a phone and needs no second code path;
// with nothing swept at all the haze simply stays whole and the field reads as
// named panels in weather, which is the resting state anyway. Under
// `prefers-reduced-motion` the canvas is never mounted and the stylesheet
// leaves the colour as a tint.
// ---------------------------------------------------------------------------

import { useEffect, useRef, type CSSProperties } from "react";

import type { FrontPageApp } from "@/lib/front-page/apps";
import { ageTrail, pushPath, type TrailPoint } from "@/lib/viral-studio/trail";

/** How many panels sit at each depth, nearest first. */
const DEPTHS = [6, 10, 15] as const;

/** A hue per category, so the revealed layer reads as "kinds of work". */
const HUE: Record<string, number> = {
  AI: 28,
  Image: 320,
  Video: 350,
  Music: 268,
  Automation: 200,
  Websites: 192,
  Apps: 150,
  Utilities: 48,
};

export interface PlacedApp extends FrontPageApp {
  depth: number;
  left: number;
  top: number;
}

/**
 * Where each app hangs. Pure and exported so the layout is decided once, on
 * the server, and the panels are in the HTML of the first paint rather than
 * appearing a frame later.
 */
export function placeApps(apps: FrontPageApp[]): PlacedApp[] {
  const out: PlacedApp[] = [];
  let i = 0;
  const bands = [
    ...DEPTHS,
    Math.max(apps.length - DEPTHS.reduce((a, b) => a + b, 0), 0),
  ];
  bands.forEach((n, d) => {
    const depth = d + 1;
    const topBand = [78, 56, 33, 12][d] ?? 12;
    for (let j = 0; j < n && i < apps.length; j += 1, i += 1) {
      const left =
        ((j + 0.5) / n) * 100 + (((i * 37) % 11) - 5) * (0.9 / depth);
      out.push({
        ...apps[i],
        depth,
        left: Math.max(8, Math.min(92, left)),
        top: topBand + (((i * 53) % 9) - 4) * 0.8,
      });
    }
  });
  return out;
}

interface Props {
  placed: PlacedApp[];
  /** The app the typed words are reaching for, if any. */
  litSlug: string | null;
  onPick: (app: FrontPageApp) => void;
  children?: React.ReactNode;
  open?: boolean;
}

export default function DepthField({
  placed,
  litSlug,
  onPick,
  children,
  open = false,
}: Props) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const host = hostRef.current;
    const canvas = canvasRef.current;
    if (!host || !canvas) return;
    // Under reduced motion the canvas is never mounted and CSS leaves the
    // colour as a faint tint instead — the names, which are the actual proof,
    // are readable either way.
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let points: TrailPoint[] = [];
    let raf = 0;
    let last = performance.now();
    let dpr = 1;

    const size = () => {
      const r = host.getBoundingClientRect();
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.round(r.width * dpr));
      canvas.height = Math.max(1, Math.round(r.height * dpr));
    };
    size();
    const ro = new ResizeObserver(size);
    ro.observe(host);

    const move = (e: PointerEvent) => {
      const r = host.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) return;
      points = pushPath(
        points,
        (e.clientX - r.left) / r.width,
        (e.clientY - r.top) / r.height,
      );
    };
    host.addEventListener("pointermove", move);

    const frame = (now: number) => {
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;
      points = ageTrail(points, dt);

      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);
      // The haze itself. Matches --bone through to --dawn-3 so the canvas and
      // the page's own ground are the same weather.
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, "rgba(253,249,240,.94)");
      g.addColorStop(1, "rgba(246,204,116,.90)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);

      ctx.globalCompositeOperation = "destination-out";
      const radius = Math.min(w, h) * 0.34;
      for (const p of points) {
        const strength = 1 - p.age;
        if (strength <= 0) continue;
        const x = p.x * w;
        const y = p.y * h;
        const r = radius * (0.45 + 0.55 * strength);
        const hole = ctx.createRadialGradient(x, y, 0, x, y, r);
        hole.addColorStop(0, `rgba(0,0,0,${0.95 * strength})`);
        hole.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = hole;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalCompositeOperation = "source-over";
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      host.removeEventListener("pointermove", move);
    };
  }, []);

  return (
    <div className="field" ref={hostRef} {...(open ? { "data-open": "" } : {})}>
      <h2 className="sr">The {placed.length} apps, and what they have made</h2>
      <div className="work" aria-hidden="true">
        {placed.map((a) => (
          <span
            key={`w-${a.slug}`}
            style={
              {
                "--l": `${a.left}%`,
                "--t": `${a.top}%`,
                "--h": HUE[a.category] ?? 30,
              } as CSSProperties
            }
          />
        ))}
      </div>
      {placed.map((a) => (
        <button
          key={a.slug}
          type="button"
          className="panel"
          data-depth={a.depth}
          data-seen=""
          {...(a.slug === litSlug ? { "data-lit": "" } : {})}
          {...(litSlug && a.slug !== litSlug ? { "data-dim": "" } : {})}
          // Position goes through custom properties, not `left` and `top`
          // directly, so the stylesheet can still clamp it: an inline `left`
          // wins over any media query, and on a 390px screen a panel centred
          // at 8% hangs half of its own name off the edge.
          style={{ "--l": `${a.left}%`, "--t": `${a.top}%` } as CSSProperties}
          onClick={() => onPick(a)}
        >
          <span className="thumb" aria-hidden="true" />
          <span className="nm">{a.title}</span>
          <span className="cat">{a.category}</span>
        </button>
      ))}
      <canvas className="trailc" ref={canvasRef} aria-hidden="true" />
      <span className="sweephint mono" aria-hidden="true">
        sweep to see what they make
      </span>
      {children}
    </div>
  );
}
