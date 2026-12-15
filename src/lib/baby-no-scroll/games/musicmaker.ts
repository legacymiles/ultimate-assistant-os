// ---------------------------------------------------------------------------
// Music Maker — the rules, with no canvas and no audio in them.
//
//   - The song is a grid: 5 instrument rows x 16 steps, each cell 0 (off) or
//     1..3 (on, and from level 4 how HIGH it plays). Only the first 8 steps
//     show before level 5; the rest are kept, not thrown away, so a song
//     survives a level change.
//   - Every pitch is pentatonic and comes from a gentle melody contour per
//     column, so a child lighting random cells still gets a tune, never a
//     clash. Taller cells (level 4+) lift the note up the scale.
//   - The scheduler is the classic look-ahead: plan every step whose time
//     falls in the next ~120 ms on the AudioContext clock. Step times are
//     always previous time + one step, never "now", so the loop cannot drift
//     however late the timer that calls it wakes up. If the page was asleep
//     (tab hidden), it skips forward instead of firing a burst of old notes.
//   - The win rule: a pattern with enough lit cells (and from level 6 enough
//     different instruments) that the child changed themselves, left to loop
//     twice, cheers at most every 30 seconds.
//   - Layout is computed here too so a test can prove no cell or button ever
//     lands in the arcade's corners or under the home bubble.
// ---------------------------------------------------------------------------

export type Row = "frog" | "bird" | "bear" | "cat" | "monkey";

/** Top to bottom: drum frog, bell bird, bass bear, piano cat, shaker monkey. */
export const ROWS: readonly Row[] = ["frog", "bird", "bear", "cat", "monkey"];
export const ROW_HUE: Record<Row, number> = { frog: 128, bird: 48, bear: 24, cat: 300, monkey: 196 };
export const MAX_STEPS = 16;
export const STORAGE_KEY = "baby-no-scroll:music:v1";
export const BPM_MIN = 70;
export const BPM_MAX = 150;
export const WIN_SPACING = 30;

export type Grid = number[][];

// --- levels ---------------------------------------------------------------------

export interface MusicLevel {
  level: number;
  steps: 8 | 16;
  /** 1 = cells are on/off; 3 = tapping a lit cell makes it play higher. */
  pitches: 1 | 3;
  /** Tapping a character puts it to sleep (mutes the row). */
  sleepers: boolean;
  minLit: number;
  minRows: number;
}

export function musicLevel(level: number): MusicLevel {
  const l = Math.max(1, Math.min(10, Math.round(Number.isFinite(level) ? level : 1)));
  return {
    level: l,
    steps: l >= 5 ? 16 : 8,
    pitches: l >= 4 ? 3 : 1,
    sleepers: l >= 7,
    minLit: l >= 8 ? 10 : l >= 5 ? 8 : 6,
    minRows: l >= 8 ? 3 : l >= 6 ? 2 : 1,
  };
}

// --- the grid ---------------------------------------------------------------------

export function emptyGrid(): Grid {
  return ROWS.map(() => new Array<number>(MAX_STEPS).fill(0));
}

/** One tap on a cell: on/off, or (pitches 3) off → low → mid → high → off. */
export function toggleCell(grid: Grid, row: number, step: number, pitches: 1 | 3): Grid {
  const next = grid.map((r) => r.slice());
  const v = next[row]?.[step];
  if (v === undefined) return grid;
  next[row][step] = pitches === 1 ? (v ? 0 : 1) : (v + 1) % 4;
  return next;
}

export function litCount(grid: Grid, steps: number): number {
  let n = 0;
  for (const r of grid) for (let s = 0; s < steps; s++) if (r[s]) n++;
  return n;
}

export function rowsUsed(grid: Grid, steps: number): number {
  let n = 0;
  for (const r of grid) {
    for (let s = 0; s < steps; s++) {
      if (r[s]) {
        n++;
        break;
      }
    }
  }
  return n;
}

// --- pitch ------------------------------------------------------------------------------

/** A tune-shaped walk up and down the pentatonic, one entry per step. */
const CONTOUR = [0, 2, 4, 2, 3, 4, 2, 1, 0, 2, 4, 5, 4, 3, 1, 0];
/** Where each row's notes sit, in pentatonic steps from middle C. */
const ROW_BASE: Record<Row, number> = { frog: 0, bird: 7, bear: -8, cat: 2, monkey: 0 };

/**
 * The pentatonic step a lit cell plays. Taller cells climb two steps each.
 * The frog and monkey use it as a tuning nudge for the drum and the shaker.
 */
export function pitchStep(row: Row, step: number, value: number): number {
  const lift = Math.max(0, value - 1) * 2;
  if (row === "frog" || row === "monkey") return lift;
  const c = CONTOUR[((step % CONTOUR.length) + CONTOUR.length) % CONTOUR.length];
  return ROW_BASE[row] + (row === "bear" ? Math.floor(c / 2) : c) + lift;
}

/** C major pentatonic by step: 0 = middle C, 5 = the C above, -5 the C below. */
export function stepFreq(step: number): number {
  const PENTA = [261.63, 293.66, 329.63, 392.0, 440.0];
  const n = Math.round(step);
  return PENTA[((n % 5) + 5) % 5] * Math.pow(2, Math.floor(n / 5));
}

// --- tempo ------------------------------------------------------------------------------

/** One step is an eighth note. */
export const stepDuration = (bpm: number) => 60 / clampBpm(bpm) / 2;
export const clampBpm = (bpm: number) => Math.max(BPM_MIN, Math.min(BPM_MAX, Number.isFinite(bpm) ? bpm : 100));
/** Slider 0 (turtle) .. 1 (rabbit). */
export const bpmFromSlider = (u: number) => Math.round(BPM_MIN + Math.max(0, Math.min(1, u)) * (BPM_MAX - BPM_MIN));
export const sliderFromBpm = (bpm: number) => (clampBpm(bpm) - BPM_MIN) / (BPM_MAX - BPM_MIN);

// --- the look-ahead scheduler ---------------------------------------------------------------

export interface Clock {
  /** AudioContext time the next step should sound at. */
  nextTime: number;
  /** Index of that step, 0..steps-1. */
  nextStep: number;
}

export interface Planned {
  step: number;
  time: number;
}

/**
 * Plan every step that starts before now + lookahead. Pure: the caller
 * schedules the sounds and keeps the returned clock. A clock that has fallen
 * more than a step behind (the page slept) jumps to just after now, keeping
 * its place in the bar, rather than playing everything it missed at once.
 */
export function planSteps(
  clock: Clock,
  now: number,
  lookahead: number,
  stepDur: number,
  steps: number,
): { clock: Clock; events: Planned[] } {
  let { nextTime, nextStep } = clock;
  nextStep = ((nextStep % steps) + steps) % steps;
  if (nextTime < now - stepDur) {
    const behind = Math.ceil((now - nextTime) / stepDur);
    nextTime += behind * stepDur;
    nextStep = (nextStep + behind) % steps;
  }
  const events: Planned[] = [];
  while (nextTime < now + lookahead && events.length < 64) {
    events.push({ step: nextStep, time: nextTime });
    nextTime += stepDur;
    nextStep = (nextStep + 1) % steps;
  }
  return { clock: { nextTime, nextStep }, events };
}

// --- winning ------------------------------------------------------------------------------------

export interface WinCheck {
  lit: number;
  rows: number;
  /** Full loops heard since the last change to the pattern. */
  loops: number;
  /** Cells the child changed by hand since the last cheer (presets do not count). */
  edits: number;
  now: number;
  lastWin: number;
}

export function shouldCelebrate(lvl: MusicLevel, c: WinCheck): boolean {
  return (
    c.lit >= lvl.minLit &&
    c.rows >= lvl.minRows &&
    c.loops >= 2 &&
    c.edits >= 2 &&
    c.now - c.lastWin >= WIN_SPACING
  );
}

// --- presets ----------------------------------------------------------------------------------------

export type PresetId = "rain" | "party" | "lullaby";
export const PRESET_IDS: readonly PresetId[] = ["rain", "party", "lullaby"];

/** One string per row (frog, bird, bear, cat, monkey), 16 steps; digits are pitch heights. */
const PRESET_TEXT: Record<PresetId, { bpm: number; rows: [string, string, string, string, string] }> = {
  rain: {
    bpm: 84,
    rows: [
      "1.......1.......",
      "..1...2...1...3.",
      "1.......1.......",
      "....1.......2...",
      "1.1.1.1.1.1.1.1.",
    ],
  },
  party: {
    bpm: 132,
    rows: [
      "1...1...1...1...",
      "......2.......3.",
      "1..1..1.1..1..1.",
      "..1...1...1.2.1.",
      "..1...1...1...1.",
    ],
  },
  lullaby: {
    bpm: 72,
    rows: [
      "1...............",
      "1.....2.1.....3.",
      "1.......1.......",
      "1.2.3...1.2.1...",
      "................",
    ],
  },
};

export function presetGrid(id: PresetId): { grid: Grid; bpm: number } {
  const p = PRESET_TEXT[id];
  const grid = p.rows.map((line) => {
    const r = new Array<number>(MAX_STEPS).fill(0);
    for (let i = 0; i < MAX_STEPS; i++) {
      const ch = line[i];
      if (ch && ch !== ".") r[i] = Math.max(1, Math.min(3, Number(ch) || 1));
    }
    return r;
  });
  return { grid, bpm: p.bpm };
}

/** On/off levels see every lit cell at height 1, so a preset never shows a height they cannot make. */
export function flattenGrid(grid: Grid, pitches: 1 | 3): Grid {
  return pitches === 3 ? grid : grid.map((r) => r.map((v) => (v ? 1 : 0)));
}

// --- saving -----------------------------------------------------------------------------------------

export function serializeSong(grid: Grid, bpm: number): string {
  return JSON.stringify({ v: 1, grid, bpm: clampBpm(bpm) });
}

export function parseSong(raw: string | null): { grid: Grid; bpm: number } {
  const grid = emptyGrid();
  let bpm = 100;
  if (!raw) return { grid, bpm };
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return { grid, bpm };
  }
  if (!data || typeof data !== "object") return { grid, bpm };
  const obj = data as { grid?: unknown; bpm?: unknown };
  if (typeof obj.bpm === "number") bpm = clampBpm(obj.bpm);
  if (Array.isArray(obj.grid)) {
    for (let r = 0; r < ROWS.length; r++) {
      const row: unknown = obj.grid[r];
      if (!Array.isArray(row)) continue;
      for (let s = 0; s < MAX_STEPS; s++) {
        const v: unknown = row[s];
        if (typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= 3) grid[r][s] = v;
      }
    }
  }
  return { grid, bpm };
}

// --- layout -------------------------------------------------------------------------------------------

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface MusicLayout {
  /** 1, or 2 when 16 steps do not fit across (a phone held upright): two stacked bars of 8. */
  blocks: number;
  perBlock: number;
  charX: number;
  charW: number;
  gridX: number;
  top: number;
  rowH: number;
  cellW: number;
  blockH: number;
  blockGap: number;
  play: Rect;
  slider: Rect;
  presets: Rect[];
  clear: Rect;
}

/** Areas the arcade keeps: 110 px corners, and 180 x 96 at the top centre. */
export const CORNER = 110;
export const TOP_W = 180;
export const TOP_H = 96;
const TOP = CORNER + 4;

export function musicLayout(w: number, h: number, steps: number): MusicLayout {
  // --- controls: one row between the bottom corners if it fits, else two rows above them
  const fullW = (s: number) => 92 * s + 16 + 220 * s + 24 + 4 * 76 * s + 3 * 12;
  let s = 1;
  while (s > 0.66 && fullW(s) > w - 2 * CORNER - 16) s -= 0.02;
  const oneRow = fullW(s) <= w - 2 * CORNER - 16;
  let play: Rect;
  let slider: Rect;
  const presets: Rect[] = [];
  let clear: Rect;
  let controlsTop: number;
  if (oneRow) {
    const D = 92 * s;
    const total = fullW(s);
    let x = (w - total) / 2;
    const cy = h - 10 - D / 2;
    play = { x, y: cy - D / 2, w: D, h: D };
    x += D + 16;
    slider = { x, y: cy - 34 * s, w: 220 * s, h: 68 * s };
    x += 220 * s + 24;
    for (let i = 0; i < 3; i++) {
      presets.push({ x, y: cy - 38 * s, w: 76 * s, h: 76 * s });
      x += 76 * s + 12;
    }
    clear = { x, y: cy - 38 * s, w: 76 * s, h: 76 * s };
    controlsTop = cy - D / 2;
  } else {
    // Upright phone: the controls sit above the bottom corners.
    const k = Math.min(1, (w - 24) / 340);
    const B = 74 * k;
    const row2y = h - CORNER - 8 - B;
    const totalB = 4 * B + 3 * 12;
    let x = (w - totalB) / 2;
    for (let i = 0; i < 3; i++) {
      presets.push({ x, y: row2y, w: B, h: B });
      x += B + 12;
    }
    clear = { x, y: row2y, w: B, h: B };
    const D = 88 * k;
    const row1y = row2y - 12 - D;
    const sw = Math.min(w - 24 - D - 16, 260);
    const x1 = (w - (D + 16 + sw)) / 2;
    play = { x: x1, y: row1y, w: D, h: D };
    slider = { x: x1 + D + 16, y: row1y + D / 2 - 32 * k, w: sw, h: 64 * k };
    controlsTop = row1y;
  }

  // --- the grid
  // The grid spans the full width, so it must also stop above the bottom corners.
  const bottom = Math.min(controlsTop - 14, h - CORNER - 4);
  const charW = Math.max(52, Math.min(96, w * 0.1));
  const charX = 10 + charW / 2;
  const gridX = 10 + charW + 6;
  const avail = w - 10 - gridX;
  const blocks = steps > 8 && avail / steps < 36 ? 2 : 1;
  const perBlock = steps / blocks;
  const cellW = avail / perBlock;
  const blockGap = blocks > 1 ? 14 : 0;
  const rowsTotal = ROWS.length * blocks;
  const rowH = Math.max(18, Math.min(110, (bottom - TOP - blockGap) / rowsTotal));
  const blockH = rowH * ROWS.length;
  const used = blockH * blocks + blockGap;
  const top = TOP + Math.max(0, (bottom - TOP - used) / 2);
  return { blocks, perBlock, charX, charW, gridX, top, rowH, cellW, blockH, blockGap, play, slider, presets, clear };
}

export function cellRect(L: MusicLayout, row: number, step: number): Rect {
  const b = Math.floor(step / L.perBlock);
  const c = step % L.perBlock;
  return {
    x: L.gridX + c * L.cellW,
    y: L.top + b * (L.blockH + L.blockGap) + row * L.rowH,
    w: L.cellW,
    h: L.rowH,
  };
}

export function charRect(L: MusicLayout, row: number, block: number): Rect {
  return { x: L.charX - L.charW / 2, y: L.top + block * (L.blockH + L.blockGap) + row * L.rowH, w: L.charW, h: L.rowH };
}

/** Which cell a point is on. Generous: anywhere in the cell's slot counts. */
export function cellAt(L: MusicLayout, x: number, y: number, steps: number): { row: number; step: number } | null {
  if (x < L.gridX || x >= L.gridX + L.cellW * L.perBlock) return null;
  for (let b = 0; b < L.blocks; b++) {
    const y0 = L.top + b * (L.blockH + L.blockGap);
    if (y < y0 || y >= y0 + L.blockH) continue;
    const row = Math.floor((y - y0) / L.rowH);
    const step = b * L.perBlock + Math.floor((x - L.gridX) / L.cellW);
    if (step >= steps) return null;
    return { row, step };
  }
  return null;
}

export function charAt(L: MusicLayout, x: number, y: number): number {
  if (x < L.charX - L.charW / 2 || x > L.charX + L.charW / 2) return -1;
  for (let b = 0; b < L.blocks; b++) {
    const y0 = L.top + b * (L.blockH + L.blockGap);
    if (y >= y0 && y < y0 + L.blockH) return Math.floor((y - y0) / L.rowH);
  }
  return -1;
}

export const inRect = (r: Rect, x: number, y: number, pad = 0) =>
  x >= r.x - pad && x <= r.x + r.w + pad && y >= r.y - pad && y <= r.y + r.h + pad;
