/**
 * A poster painter draws one game's advertisement artwork — the big picture on
 * its arcade card — into a canvas of w x h CSS pixels (already DPR-scaled).
 * t is seconds: the featured poster animates, the others are painted at t = 0.
 * Must fill the whole rect (no transparency), leave the bottom 34% calmer and
 * darker for the title that sits over it, and never draw text.
 */
export type PosterPainter = (ctx: CanvasRenderingContext2D, w: number, h: number, t: number) => void;
