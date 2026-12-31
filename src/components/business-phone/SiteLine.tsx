"use client";

// The home page is one phone call: a single line that runs from the first ring in
// the hero, down the page through every section, to the finished request at the end.

import { useEffect, useRef, type RefObject } from "react";
import { calm, CORAL, ends, INK, osc, syll, TEAL } from "./line";

/** Where the example call is. The demo section writes it, the line reads it on every frame. */
export interface DemoNow { p: number; touched: boolean; playing: boolean; seed: number; segs: { a: number; b: number; who: "r" | "k" }[] }
export interface LineHandle { wake: () => void }

const STEP = 2.5, FADED = "#7fa69b", COLS = [INK, CORAL, TEAL];

function run(site: HTMLElement, cv: HTMLCanvasElement, demo: RefObject<DemoNow>, onInset: (px: number) => void) {
  const g = cv.getContext("2d");
  if (!g) return { wake: () => undefined, stop: () => undefined };
  const still = calm(), $ = <T extends HTMLElement>(s: string) => site.querySelector<T>(s)!, lane = (n: string) => $(`[data-lane=${n}]`);
  let N = 0, X = new Float32Array(0), Y = X, NX = X, NY = X, A = X, K = X, P = X, C = new Uint8Array(0), keys: [number, number][] = [], total = 0, head = 0, heroEnd = 0, demoEnd = 0, demoY = 0;
  let span = [0, 0], tip = [0, 0], W = 0, vh = 0, off = 0, full = 0, tileTop = -1, tileH = 0, dpr = 1, time = 0, last = 0, awake = 0, began = 0, px = -1e4, py = -1e4, raf = 0, timer = 0, dead = false;

  function build() {
    const box = site.getBoundingClientRect(), y0 = (n: string) => { const r = lane(n).getBoundingClientRect(); return r.top + r.height / 2 - box.top; }, high = (n: string) => lane(n).offsetHeight;
    W = site.clientWidth; vh = innerHeight; full = site.offsetHeight; off = box.top + scrollY;
    if (!W || !full) return;
    const phone = W < 761, G = phone ? 11 : Math.max(24, parseFloat(getComputedStyle($(".hero .in")).paddingLeft) * 0.42), R = W - G, rad = phone ? 16 : 34;
    const card = $("#asked").getBoundingClientRect(), ct = card.top - box.top, cb = card.bottom - box.top, cl = card.left - box.left, cr = card.right - box.left, cx = (cl + cr) / 2, crad = phone ? 28 : 34;
    const y1 = y0("hero") + (phone ? -72 : high("hero") * 0.09), y2 = y0("feat"), y3 = y0("demo"), y4 = y0("uses"), y5 = y0("close"), D0 = G + rad + 6, D1 = R - rad - 6;
    span = [D0, D1]; demoY = y3; onInset(D0);
    // Corners of the route: x, y and how round the bend is.
    const V = [[-20, y1, 0], [R, y1, rad], [R, y2, rad], [G, y2, rad], [G, y3, rad], [R, y3, rad], [R, y4, rad], [G, y4, rad], [G, y5, rad], [cx, y5, Math.min(rad, 24)], [cx, ct, 0], [cr, ct, crad], [cr, cb, crad], [cl, cb, crad], [cl, ct, crad], [cx, ct, 0]];
    const raw: number[][] = [];
    V.forEach(([p, q, r], i) => {
      const a = V[i - 1], b = V[i + 1];
      if (!a || !b || !r) { raw.push([p, q]); return; }
      const da = Math.hypot(a[0] - p, a[1] - q) || 1, db = Math.hypot(b[0] - p, b[1] - q) || 1, s = [p + ((a[0] - p) / da) * r, q + ((a[1] - q) / da) * r], e = [p + ((b[0] - p) / db) * r, q + ((b[1] - q) / db) * r];
      for (let j = 0; j <= 12; j++) { const u = j / 12, w = 1 - u; raw.push([w * w * s[0] + 2 * w * u * p + u * u * e[0], w * w * s[1] + 2 * w * u * q + u * u * e[1]]); }
    });
    const xs: number[] = [], ys: number[] = []; let carry = 0;
    for (let i = 1; i < raw.length; i++) { const [a, b] = raw[i - 1], [c, d] = raw[i], l = Math.hypot(c - a, d - b); if (!l) continue; let q = carry; for (; q < l; q += STEP) { xs.push(a + ((c - a) * q) / l); ys.push(b + ((d - b) * q) / l); } carry = q - l; }
    N = xs.length; X = Float32Array.from(xs); Y = Float32Array.from(ys); NX = new Float32Array(N); NY = new Float32Array(N); A = new Float32Array(N); K = new Float32Array(N); P = new Float32Array(N).fill(-1); C = new Uint8Array(N);
    const k = phone ? 0.24 : 0.165, hA = phone ? 50 : Math.min(108, high("hero") * 0.31), nb = $("#numbers").getBoundingClientRect(), n0 = nb.top - box.top, n1 = nb.bottom - box.top, amid = phone ? 26 : high("feat") * 0.3;
    const near = (i: number, y: number) => Math.abs(Y[i] - y) < 1.5, at: Record<string, number> = {}, words = phone ? [[0.02, 0.1, 3], [0.13, 0.21, 3], [0.25, 0.6, 2], [0.63, 0.99, 1]] : [[0.1, 0.155, 3], [0.185, 0.24, 3], [0.3, 0.625, 2], [0.66, 0.985, 1]];
    let cur = 0;
    for (let i = 0; i < N; i++) {
      const a = Math.max(0, i - 1), b = Math.min(N - 1, i + 1), dx = X[b] - X[a], dy = Y[b] - Y[a], l = Math.hypot(dx, dy) || 1, s = i * STEP;
      NX[i] = -dy / l; NY[i] = dx / l; K[i] = k;
      if (near(i, y1) && X[i] < R - rad + 2) {
        const u = X[i] / (R - rad); at.h1 = i; cur = 0;
        for (const [a0, b0, who] of words) if (u >= a0 - 0.012) { cur = who === 3 ? 1 : who; if (u <= b0) { const v = (u - a0) / (b0 - a0); A[i] = who === 3 ? hA * 0.3 * ends(v) : hA * ends(v) * syll(s); if (who === 3) K[i] = k * 3; } }
      } else if (Y[i] < y2 - 2 && Math.abs(X[i] - R) < 1) { cur = 1; if (Y[i] > n0 + 120 && Y[i] < n1 - 60) { const v = ((Y[i] - n0) % 260) / 70; if (v < 1) { A[i] = (phone ? 6 : 15) * ends(v); K[i] = k * 2.2; } } }
      else if (near(i, y2)) { at.f0 ??= i; at.f1 = i; const u = (R - X[i]) / (R - G); cur = u > 0.16 ? 2 : 1; if (u > 0.2 && u < 0.9) A[i] = amid * ends((u - 0.2) / 0.7) * syll(s); }
      else if (near(i, y3)) { at.d0 ??= i; at.d1 = i; cur = 2; const q = (X[i] - D0) / (D1 - D0); if (q >= 0 && q <= 1) { P[i] = q; A[i] = phone ? 62 : high("demo") * 0.34; } }
      else if (near(i, y4)) { at.u0 ??= i; at.u1 = i; const u = (R - X[i]) / (R - G); cur = 2; if (u > 0.08 && u < 0.55) A[i] = amid * ends((u - 0.08) / 0.47) * syll(s); }
      else if (near(i, y5) && Y[i] < ct - 4) { at.c0 ??= i; const u = (X[i] - G) / (cx - G); cur = 2; if (u > 0.1 && u < 0.75) A[i] = amid * 0.8 * ends((u - 0.1) / 0.65) * (1 - u * 0.8) * syll(s); }
      else if (Y[i] > y3) cur = 2;
      if (at.c0 && !at.k0 && Y[i] >= ct - 1) at.k0 = i;
      C[i] = cur;
    }
    total = N - 1; heroEnd = at.h1 ?? 0; demoEnd = Math.min(total, (at.d1 ?? 0) + 30); tip = [cx, ct];
    // How far the line has got at each place on the page.
    const max = document.documentElement.scrollHeight - vh, w = (y: number, part: number) => y + off - vh * part;
    keys = [[0, heroEnd], [w(y2, 0.95), at.f0 ?? 0], [w(y2, 0.42), at.f1 ?? 0], [w(y3, 0.98), at.d0 ?? 0], [w(y3, 0.6), at.d1 ?? 0], [w(y4, 0.95), at.u0 ?? 0], [w(y4, 0.42), at.u1 ?? 0], [w(y5, 0.95), at.c0 ?? 0], [Math.min(max - 60, w(ct, 0.75)), at.k0 ?? total], [Math.min(max - 10, w(ct, 0.42)), total]];
    for (let i = 1; i < keys.length; i++) keys[i][0] = Math.max(keys[i][0], keys[i - 1][0] + 1);
    dpr = still ? 1 : Math.min(devicePixelRatio || 1, 1.5); tileH = still ? full : Math.min(full, vh + 600);
    cv.width = Math.round(W * dpr); cv.height = Math.round(tileH * dpr); cv.style.height = `${tileH}px`; tileTop = -1; head = still ? total : Math.min(head, total);
  }

  const target = () => { const y = scrollY; let i = 1; while (i < keys.length - 1 && y > keys[i][0]) i++; const [a, b] = keys[i - 1], [c, d] = keys[i]; return Math.max(demo.current.touched ? demoEnd : 0, b + (d - b) * Math.max(0, Math.min(1, (y - a) / (c - a)))); };
  function amp(i: number, d: DemoNow) {
    let a = A[i];
    if (P[i] >= 0) { const p = P[i], s = d.segs.find((q) => p >= q.a && p <= q.b); a *= s ? ends((p - s.a) / (s.b - s.a)) * syll(i * STEP + d.seed * 777) : 0; if (d.touched && p > d.p) a *= 0.13; else if (d.playing && d.p - p < 0.05) a *= 1.25; }
    if (a && !still) { const r = (X[i] - px) ** 2 + (Y[i] - py) ** 2; if (r < 32400) a *= 1 + 0.4 * (1 - r / 32400); }
    return a;
  }
  const colour = (i: number, d: DemoNow) => { if (P[i] < 0) return COLS[C[i]]; const p = P[i]; if (d.touched && p > d.p) return FADED; return d.segs.find((q) => p <= q.b + 0.006)?.who === "k" ? CORAL : TEAL; };

  function draw() {
    if (!g || !N) return;
    const d = demo.current, y = scrollY - off;
    if (still) tileTop = 0;
    else if (tileTop < 0 || (y < tileTop + 40 && tileTop > 0) || (y + vh > tileTop + tileH - 40 && tileTop + tileH < full)) { tileTop = Math.round(Math.max(0, Math.min(full - tileH, y - 300))); cv.style.transform = `translateY(${tileTop}px)`; }
    g.setTransform(dpr, 0, 0, dpr, 0, -tileTop * dpr); g.clearRect(0, tileTop, W, tileH); g.lineCap = g.lineJoin = "round";
    const lo = tileTop - 140, hi = tileTop + tileH + 140, H = Math.min(total, Math.floor(head)), wide = W > 760, dot = (x: number, at: number, r: number, c: string) => { g.fillStyle = c; g.beginPath(); g.arc(x, at, r, 0, 7); g.fill(); };
    for (const [lag, sc, lw, al] of [[17, 0.72, wide ? 2 : 1.4, 0.3], [0, 1, wide ? 4 : 3, 1]]) {
      let open = false, col = ""; g.lineWidth = lw; g.globalAlpha = al;
      const lift = () => { if (open) { g.stroke(); open = false; } };
      for (let i = 0; i <= H; i++) {
        if (Y[i] < lo || Y[i] > hi) { lift(); continue; }
        const a = amp(i, d);
        if (lag && a < 3) { lift(); continue; }
        const w = a ? a * sc * osc(i * STEP - lag, time, K[i]) : 0, x = X[i] + NX[i] * w, yy = Y[i] + NY[i] * w, c = colour(i, d);
        if (!open) { g.beginPath(); g.moveTo(x, yy); g.strokeStyle = col = c; open = true; }
        else { g.lineTo(x, yy); if (c !== col) { g.stroke(); g.beginPath(); g.moveTo(x, yy); g.strokeStyle = col = c; } }
      }
      lift();
    }
    g.globalAlpha = 1;
    if (H > 0 && H < total && !still && Y[H] > lo && Y[H] < hi) dot(X[H], Y[H], wide ? 8 : 6, colour(H, d));
    if (d.touched && demoY > lo && demoY < hi) dot(span[0] + (span[1] - span[0]) * d.p, demoY, wide ? 13 : 11, INK);
    if (H >= total && tip[1] > lo && tip[1] < hi) { const [x, t] = tip; dot(x, t, wide ? 22 : 19, TEAL); g.strokeStyle = "#fff"; g.lineWidth = 3.5; g.beginPath(); g.moveTo(x - 8, t); g.lineTo(x - 2, t + 6.5); g.lineTo(x + 9, t - 6); g.stroke(); }
  }
  function frame(now: number) {
    raf = 0;
    const dt = Math.min(0.05, (now - (last || now)) / 1e3); last = now;
    if (document.hidden) { last = 0; return; }
    if (!still) {
      began ||= now;
      const u = Math.min(1, (now - began) / 2400), first = u < 1 && scrollY < 80, aim = first ? heroEnd * (1 - (1 - u) ** 2.2) : target(), left = awake - now, playing = demo.current.playing;
      if (first) head = Math.max(head, aim); else if (aim > head) head += Math.max((aim - head) * Math.min(1, dt * 7), Math.min(6, aim - head));
      time += dt * (playing ? 1 : Math.max(0, Math.min(1, left / 1500)));
      if (left > 0 || playing || u < 1 || aim - head > 1) next(); else last = 0;
    }
    draw();
  }
  const next = () => { raf ||= requestAnimationFrame(frame); }, wake = () => { awake = performance.now() + 4500; next(); };
  const again = () => { if (dead) return; clearTimeout(timer); timer = window.setTimeout(() => { build(); wake(); }, 60); };
  const point = (e: PointerEvent) => { px = e.clientX; py = e.clientY + scrollY - off; wake(); }, seen = () => { if (!document.hidden) wake(); };
  const size = new ResizeObserver(again); size.observe(site);
  if (!still) { addEventListener("scroll", wake, { passive: true }); addEventListener("pointermove", point, { passive: true }); }
  addEventListener("resize", again); document.addEventListener("visibilitychange", seen); void document.fonts?.ready.then(again);
  build(); wake();
  return { wake, stop: () => { dead = true; cancelAnimationFrame(raf); clearTimeout(timer); size.disconnect(); removeEventListener("scroll", wake); removeEventListener("pointermove", point); removeEventListener("resize", again); document.removeEventListener("visibilitychange", seen); raf = -1; } };
}

/** Put it first inside a positioned box that holds the `data-lane` boxes, `#numbers` and `#asked`. */
export function CallLine({ demo, handle, onInset }: { demo: RefObject<DemoNow>; handle: RefObject<LineHandle | null>; onInset: (px: number) => void }) {
  const cv = useRef<HTMLCanvasElement>(null), inset = useRef(onInset);
  useEffect(() => { inset.current = onInset; });
  useEffect(() => { const line = run(cv.current!.parentElement!, cv.current!, demo, (px) => inset.current(px)); handle.current = line; return () => { line.stop(); handle.current = null; }; }, [demo, handle]);
  return <canvas ref={cv} className="call-line" aria-hidden="true" />;
}
