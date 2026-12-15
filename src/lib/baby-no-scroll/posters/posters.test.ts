// Smoke test for EVERY poster painter the arcade ships: each one paints on a
// fake 2D context at a card shape and a featured shape, still and mid-animation,
// without throwing — and inside the draw-call budget that lets the featured
// poster repaint every frame. A poster that is registered in index.ts but has no
// painter here fails the last test in this file, so a new game cannot ship an
// untested poster.

import { afterAll, beforeAll, describe, expect, it } from "vitest";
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
import { paint as blast } from "./blast";
import { paint as catcher } from "./catcher";
import { paint as city } from "./city";
import { paint as colorlab } from "./colorlab";
import { paint as count } from "./count";
import { paint as dash } from "./dash";
import { paint as fishing } from "./fishing";
import { paint as memory } from "./memory";
import { paint as messages } from "./messages";
import { paint as musicmaker } from "./musicmaker";
import { paint as popup } from "./popup";
import { paint as puzzle } from "./puzzle";
import { paint as rescue } from "./rescue";
import { paint as shapes } from "./shapes";
import { paint as sort } from "./sort";
import { paint as tower } from "./tower";
import { paint as turbo } from "./turbo";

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
  rescue,
  shapes,
  memory,
  count,
  messages,
  turbo,
  catcher,
  puzzle,
  colorlab,
  city,
  musicmaker,
  blast,
  dash,
  fishing,
  sort,
  tower,
  popup,
};

/** Calls that put pixels on the canvas: the budget is counted in these. */
const DRAWS = new Set(["fill", "stroke", "fillRect", "strokeRect", "drawImage", "fillText", "strokeText"]);

interface Fake {
  ctx: CanvasRenderingContext2D;
  calls: string[];
  /** Every number passed to any call, to catch NaN / Infinity geometry. */
  bad: string[];
}

/** A Path2D stand-in: the painters only build and hand one back to the context. */
class FakePath2D {
  moveTo() {}
  lineTo() {}
  arc() {}
  ellipse() {}
  rect() {}
  roundRect() {}
  quadraticCurveTo() {}
  bezierCurveTo() {}
  closePath() {}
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

/**
 * Posters that paint the child's own character with drawCharacter. It is a far
 * heavier drawing than a hand-painted scene, and it writes the "1" on a
 * birthday shirt — text that belongs to the character, not a title over the
 * artwork. Those two allowances are the only difference in what is checked.
 */
const WITH_CHARACTER = new Set(["turbo", "catcher"]);

const SIZES: [number, number][] = [
  [320, 400],
  [640, 360],
];
const TIMES = [0, 1.3];

describe("every poster painter", () => {
  const realPath2D = (globalThis as { Path2D?: unknown }).Path2D;
  beforeAll(() => {
    (globalThis as { Path2D?: unknown }).Path2D = FakePath2D;
  });
  afterAll(() => {
    (globalThis as { Path2D?: unknown }).Path2D = realPath2D;
  });

  for (const [id, paint] of Object.entries(PAINTERS)) {
    for (const [w, h] of SIZES) {
      for (const t of TIMES) {
        it(`${id} paints at ${w}x${h}, t=${t}`, () => {
          const { ctx, calls, bad } = fakeContext();
          expect(() => paint(ctx, w, h, t)).not.toThrow();
          const draws = calls.filter((c) => DRAWS.has(c)).length;
          expect(draws).toBeGreaterThan(10);
          expect(draws).toBeLessThan(WITH_CHARACTER.has(id) ? 900 : 400);
          // The shelf paints the title over the poster, so the poster paints no
          // words of its own.
          if (!WITH_CHARACTER.has(id)) {
            expect(calls).not.toContain("fillText");
            expect(calls).not.toContain("strokeText");
          }
          expect(bad).toEqual([]);
          // Every save is restored, so the card painted after this one starts clean.
          expect(calls.filter((c) => c === "save").length).toBe(calls.filter((c) => c === "restore").length);
        });
      }
    }
  }
});

describe("poster coverage", () => {
  it("smoke-tests every poster the arcade registers", async () => {
    // posterFor falls back to a plain painted card for an unregistered game, so
    // a real poster that nobody tested would slip through silently otherwise.
    const { ARCADE } = await import("../ages");
    const index = await import("./index");
    const registered = ARCADE.filter((g) => {
      // A registered painter is not the fallback: the fallback closes over a hue,
      // so its own identity differs for each hue it is asked for.
      const a = index.posterFor(g.id);
      const b = index.posterFor(g.id);
      return a === b;
    }).map((g) => g.id as string);
    const tested = Object.keys(PAINTERS);
    expect(registered.filter((id) => !tested.includes(id))).toEqual([]);
  });
});
