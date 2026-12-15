// A poster for any game that has none of its own yet: the game's hue as a
// glossy sky with a big star. Never shown when every painter is registered —
// it is the guard that keeps a missing file from ever blanking the shelf.

import { TAU, hsl, star } from "../fx";
import type { PosterPainter } from "./types";

export function fallbackPoster(hue: number): PosterPainter {
  return (ctx, w, h, t) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, hsl(hue, 85, 66));
    g.addColorStop(1, hsl((hue + 40) % 360, 70, 22));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    const m = Math.min(w, h);
    for (let i = 0; i < 12; i++) {
      ctx.fillStyle = `rgba(255,255,255,${0.08 + (i % 3) * 0.04})`;
      ctx.beginPath();
      ctx.arc(((i * 97) % 100) / 100 * w, ((i * 53) % 100) / 100 * h * 0.7, m * (0.03 + (i % 4) * 0.015), 0, TAU);
      ctx.fill();
    }
    ctx.save();
    ctx.translate(w / 2, h * 0.38);
    ctx.rotate(Math.sin(t) * 0.1);
    ctx.fillStyle = "#ffd23a";
    star(ctx, 0, 0, m * 0.22, m * 0.1, 5);
    ctx.fill();
    ctx.restore();
  };
}
