// ---------------------------------------------------------------------------
// God's Army: ground-floor pathfinding for the bots.
//
// A walkable grid per map (one cell a metre), built once, and A* across it.
// Low cover a fighter can vault counts as walkable; a slab overhead (catwalk,
// upper floor, tunnel roof) does not block the ground under it. Upper floors
// are not on this grid: bots reach them by the map's stairs (bots.ts).
// ---------------------------------------------------------------------------

import { BARRIER_H, baseOf, type GameMap } from "./maps";

const CELL = 1;
/** Clearance kept from walls: a little under a fighter's radius so doors fit. */
const CLEAR = 0.6;

interface Grid {
  n: number;
  half: number;
  open: Uint8Array;
}

const grids = new Map<string, Grid>();

function gridFor(map: GameMap): Grid {
  const hit = grids.get(map.id);
  if (hit) return hit;
  const half = map.size / 2;
  const n = Math.ceil(map.size / CELL);
  const open = new Uint8Array(n * n);
  const solid = map.blocks.filter((b) => b.h > BARRIER_H + 0.05 && baseOf(b) < 2.2);
  for (let j = 0; j < n; j += 1) {
    for (let i = 0; i < n; i += 1) {
      const x = -half + (i + 0.5) * CELL;
      const z = -half + (j + 0.5) * CELL;
      let ok = Math.abs(x) < half - 1 && Math.abs(z) < half - 1;
      for (let k = 0; ok && k < solid.length; k += 1) {
        const b = solid[k];
        if (Math.abs(x - b.x) < b.w / 2 + CLEAR && Math.abs(z - b.z) < b.d / 2 + CLEAR) ok = false;
      }
      open[j * n + i] = ok ? 1 : 0;
    }
  }
  const g = { n, half, open };
  grids.set(map.id, g);
  return g;
}

const cellOf = (g: Grid, x: number, z: number) => ({
  i: Math.max(0, Math.min(g.n - 1, Math.floor((x + g.half) / CELL))),
  j: Math.max(0, Math.min(g.n - 1, Math.floor((z + g.half) / CELL))),
});
const centre = (g: Grid, i: number, j: number) => ({ x: -g.half + (i + 0.5) * CELL, z: -g.half + (j + 0.5) * CELL });

/** The open cell nearest (i, j). */
function snap(g: Grid, i: number, j: number): { i: number; j: number } | null {
  if (g.open[j * g.n + i]) return { i, j };
  for (let r = 1; r < 8; r += 1) {
    for (let dj = -r; dj <= r; dj += 1) {
      for (let di = -r; di <= r; di += 1) {
        if (Math.max(Math.abs(di), Math.abs(dj)) !== r) continue;
        const ii = i + di;
        const jj = j + dj;
        if (ii < 0 || jj < 0 || ii >= g.n || jj >= g.n) continue;
        if (g.open[jj * g.n + ii]) return { i: ii, j: jj };
      }
    }
  }
  return null;
}

/**
 * The nearest standable spot to `p` on the ground floor, or null when the
 * whole neighbourhood is solid. Respawn pads are placed with this so a pad
 * written by hand never lands inside a shelf, a tree or a wall.
 */
export function navSnap(map: GameMap, p: { x: number; z: number }): { x: number; z: number } | null {
  const g = gridFor(map);
  const c = cellOf(g, p.x, p.z);
  const s = snap(g, c.i, c.j);
  return s ? centre(g, s.i, s.j) : null;
}

/** Is the straight line from a to b open the whole way (sampled every half cell)? */
export function clearLine(map: GameMap, a: { x: number; z: number }, b: { x: number; z: number }): boolean {
  const g = gridFor(map);
  const d = Math.hypot(b.x - a.x, b.z - a.z);
  const steps = Math.max(1, Math.ceil(d / (CELL * 0.5)));
  for (let s = 0; s <= steps; s += 1) {
    const t = s / steps;
    const c = cellOf(g, a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t);
    if (!g.open[c.j * g.n + c.i]) return false;
  }
  return true;
}

/** A* from `from` to `to` on the ground floor. Points are cell centres; null if there is no way. */
export function navPath(map: GameMap, from: { x: number; z: number }, to: { x: number; z: number }): { x: number; z: number }[] | null {
  const g = gridFor(map);
  const s0 = cellOf(g, from.x, from.z);
  const t0 = cellOf(g, to.x, to.z);
  const s = snap(g, s0.i, s0.j);
  const t = snap(g, t0.i, t0.j);
  if (!s || !t) return null;
  const N = g.n * g.n;
  const start = s.j * g.n + s.i;
  const goal = t.j * g.n + t.i;
  const gScore = new Float32Array(N).fill(Infinity);
  const came = new Int32Array(N).fill(-1);
  const closed = new Uint8Array(N);
  // A small binary heap of [f, index].
  const heap: number[] = [];
  const hf = new Float32Array(N);
  const push = (idx: number, f: number) => {
    hf[idx] = f;
    heap.push(idx);
    let k = heap.length - 1;
    while (k > 0) {
      const p = (k - 1) >> 1;
      if (hf[heap[p]] <= hf[heap[k]]) break;
      [heap[p], heap[k]] = [heap[k], heap[p]];
      k = p;
    }
  };
  const pop = (): number => {
    const top = heap[0];
    const last = heap.pop()!;
    if (heap.length) {
      heap[0] = last;
      let k = 0;
      for (;;) {
        const l = k * 2 + 1;
        const r = l + 1;
        let m = k;
        if (l < heap.length && hf[heap[l]] < hf[heap[m]]) m = l;
        if (r < heap.length && hf[heap[r]] < hf[heap[m]]) m = r;
        if (m === k) break;
        [heap[m], heap[k]] = [heap[k], heap[m]];
        k = m;
      }
    }
    return top;
  };
  const h = (idx: number) => {
    const i = idx % g.n;
    const j = (idx / g.n) | 0;
    const dx = Math.abs(i - t.i);
    const dz = Math.abs(j - t.j);
    return Math.max(dx, dz) + 0.414 * Math.min(dx, dz);
  };
  gScore[start] = 0;
  push(start, h(start));
  while (heap.length) {
    const cur = pop();
    if (cur === goal) break;
    if (closed[cur]) continue;
    closed[cur] = 1;
    const ci = cur % g.n;
    const cj = (cur / g.n) | 0;
    for (let dj = -1; dj <= 1; dj += 1) {
      for (let di = -1; di <= 1; di += 1) {
        if (!di && !dj) continue;
        const ni = ci + di;
        const nj = cj + dj;
        if (ni < 0 || nj < 0 || ni >= g.n || nj >= g.n) continue;
        const nIdx = nj * g.n + ni;
        if (!g.open[nIdx] || closed[nIdx]) continue;
        // No cutting a corner between two walls.
        if (di && dj && (!g.open[cj * g.n + ni] || !g.open[nj * g.n + ci])) continue;
        const cost = gScore[cur] + (di && dj ? 1.414 : 1);
        if (cost < gScore[nIdx]) {
          gScore[nIdx] = cost;
          came[nIdx] = cur;
          push(nIdx, cost + h(nIdx));
        }
      }
    }
  }
  if (came[goal] === -1 && goal !== start) return null;
  const out: { x: number; z: number }[] = [];
  for (let k = goal; k !== -1; k = came[k]) {
    out.push(centre(g, k % g.n, (k / g.n) | 0));
    if (k === start) break;
  }
  out.reverse();
  return out;
}

interface Route {
  key: number;
  at: number;
  path: { x: number; z: number }[];
  i: number;
}
const routes = new Map<string, Route>();

/**
 * Where a bot standing at `pos` should walk next to reach `goal`: a point a
 * few metres along the path, as far ahead as it can see in a straight line.
 * Replans when the goal moves to another cell, or every three seconds.
 */
export function navStep(map: GameMap, id: string, pos: { x: number; z: number }, goal: { x: number; z: number }, t: number): { x: number; z: number } {
  if (clearLine(map, pos, goal)) return goal;
  const g = gridFor(map);
  const gc = cellOf(g, goal.x, goal.z);
  const key = gc.j * g.n + gc.i;
  let r = routes.get(id);
  if (!r || r.key !== key || t - r.at > 3 || t < r.at) {
    const path = navPath(map, pos, goal);
    if (!path) return goal;
    r = { key, at: t, path, i: 0 };
    routes.set(id, r);
  }
  // Drop the points already behind us.
  while (r.i < r.path.length - 1 && Math.hypot(r.path[r.i].x - pos.x, r.path[r.i].z - pos.z) < 1.3) r.i += 1;
  // Wandered off the path (knocked back, slid): plan again next call.
  if (Math.hypot(r.path[r.i].x - pos.x, r.path[r.i].z - pos.z) > 6) r.at = -Infinity;
  // Look ahead to the farthest point still in a straight, open line.
  let best = r.path[r.i];
  for (let k = r.i + 1; k < Math.min(r.path.length, r.i + 8); k += 1) {
    if (clearLine(map, pos, r.path[k])) best = r.path[k];
    else break;
  }
  return best;
}
