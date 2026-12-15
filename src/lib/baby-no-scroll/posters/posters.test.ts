// Smoke test for the original games' poster painters: each one paints on a fake
// 2D context at a card shape and a featured shape, still and mid-animation,
// without throwing — and inside the draw-call budget that lets the featured
// poster repaint every frame. (Other posters in this folder have their own tests.)

import { describe, expect, it } from "vitest";
import type { PosterPainter } from "./types";
import { paint as aquarium } from "./aquarium";
import { paint as balloons } from "./balloons";
import { paint as bubbles } from "./bubbles";
import { paint as eggs } from "./eggs";
import { paint as faces } from "./faces";
import { paint as fireworks } from "./fireworks";
import { paint as jelly } from "./jelly";
import { paint as music } from "./music";
import { paint as peekaboo } from "./peekaboo";
import { paint as race } from "./race";
import { paint as sparkle } from "./sparkle";
import { paint as zoom } from "./zoom";

const PAINTERS: Record<string, PosterPainter> = {
  balloons,
  music,
  bubbles,
  fireworks,
  jelly,
  aquarium,
  zoom,
  peekaboo,
  sparkle,
  eggs,
  faces,
  race,
};

/** Calls that put pixels on the canvas: the budget is counted in these. */
const DRAWS = new Set(["fill", "stroke", "fillRect", "strokeRect", "drawImage", "fillText", "strokeText"]);

interface Fake {
  ctx: CanvasRenderingContext2D;
  calls: string[];
  /** Every number passed to any call, to catch NaN / Infinity geometry. */
  bad: string[];
}

function fakeContext(): Fake {
  const calls: string[] = [];
  const bad: string[] = [];
  const gradient = () => ({ addColorStop: () => undefined });
  const store: Record<string | symbol, unknown> = {};
  const target = {} as Record<string | symbol, unknown>;
  const ctx = new Proxy(target, {
    get(_t, prop) {
      if (prop in store) return store[prop];
      if (prop === "createLinearGradient" || prop === "createRadialGradient" || prop === "createConicGradient") {
        return (...args: unknown[]) => {
          calls.push(String(prop));
          for (const a of args) if (typeof a === "number" && !Number.isFinite(a)) bad.push(String(prop));
          return gradient();
        };
      }
      return (...args: unknown[]) => {
        calls.push(String(prop));
        for (const a of args) if (typeof a === "number" && !Number.isFinite(a)) bad.push(String(prop));
        return undefined;
      };
    },
    set(_t, prop, value) {
      store[prop] = value;
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
  return { ctx, calls, bad };
}

const SIZES: [number, number][] = [
  [320, 400],
  [640, 360],
];
const TIMES = [0, 1.3];

describe("poster painters for the original games", () => {
  for (const [id, paint] of Object.entries(PAINTERS)) {
    for (const [w, h] of SIZES) {
      for (const t of TIMES) {
        it(`${id} paints at ${w}x${h}, t=${t}`, () => {
          const { ctx, calls, bad } = fakeContext();
          expect(() => paint(ctx, w, h, t)).not.toThrow();
          const draws = calls.filter((c) => DRAWS.has(c)).length;
          expect(draws).toBeGreaterThan(10);
          expect(draws).toBeLessThan(400);
          // No text on a poster, and no broken geometry.
          expect(calls).not.toContain("fillText");
          expect(calls).not.toContain("strokeText");
          expect(bad).toEqual([]);
          // Every save is restored, so the card painted after this one starts clean.
          expect(calls.filter((c) => c === "save").length).toBe(calls.filter((c) => c === "restore").length);
        });
      }
    }
  }
});
