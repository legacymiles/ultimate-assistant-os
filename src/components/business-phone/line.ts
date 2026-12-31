// The voice line: one drawn line that carries every call on the site. Coral is
// the caller, teal is the receptionist, ink is quiet. Plain canvas, no React.

export const INK = "#15180e", CORAL = "#ff4d36", TEAL = "#006a5e";
export const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** A voice, as a function of distance along the line. */
export const syll = (s: number) => 0.3 + 0.7 * Math.abs(Math.sin(s * 0.0193 + 1.1) * Math.cos(s * 0.0071 + 0.4));
export const osc = (s: number, t: number, k: number) => 0.62 * Math.sin(s * k - t * 2.6) + 0.3 * Math.sin(s * k * 1.71 + t * 1.7) + 0.16 * Math.sin(s * k * 2.6 - t * 3.4);
export const ends = (u: number) => Math.min(1, Math.sin(Math.PI * Math.min(1, Math.max(0, u))) * 2.2);
/** A word-shaped burst between a and b. */
export const burst = (u: number, a: number, b: number) => (u < a || u > b ? 0 : ends((u - a) / (b - a)));

/** Sizes the canvas to its box and hands back a clean context, or null when it has no size yet. */
export function fit(cv: HTMLCanvasElement, w: number, h: number, max = 1.5) {
  if (!w || !h) return null;
  const d = Math.min(devicePixelRatio || 1, max), W = Math.round(w * d), H = Math.round(h * d);
  if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
  const g = cv.getContext("2d");
  if (!g) return null;
  g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, w, h); g.lineCap = g.lineJoin = "round";
  return g;
}

/** What the line is doing at u (0 to 1): how loud, which colour, and whether it is ringing. */
export interface Stroke { a: number; c: string; q?: boolean }
export interface TraceOptions {
  at: (u: number, w: number) => Stroke;
  over?: (g: CanvasRenderingContext2D, w: number, h: number, t: number) => void;
  tall?: boolean; k?: number; lw?: number;
}
export interface Trace { wake: (ms?: number) => void; stop: () => void }

/** A line whose shape the page decides. It moves for a moment when woken, then rests. */
export function trace(cv: HTMLCanvasElement, read: () => TraceOptions): Trace {
  const el = cv.parentElement!, still = calm();
  let raf = 0, time = 0, last = 0, awake = 0;
  const kick = () => { raf ||= requestAnimationFrame(paint); };
  function paint(now: number) {
    raf = 0;
    const o = read(), W = el.clientWidth, H = el.clientHeight, g = fit(cv, W, H);
    if (!g) return;
    const dt = last ? Math.min(0.05, (now - last) / 1e3) : 0; last = now;
    if (!still) time += dt;
    const w = o.tall ? H : W, h = o.tall ? W : H, k = o.k || (W < 761 ? 0.24 : 0.165);
    for (const [lag, sc, lw, al] of [[17, 0.72, 2, 0.28], [0, 1, o.lw || (W < 761 ? 3 : 4), 1]]) {
      g.lineWidth = lw; g.globalAlpha = al; let col = "";
      for (let x = 0; x <= w; x += 2) {
        const s = o.at(x / w, w), y = h / 2 + (s.a ? h * 0.43 * s.a * (s.q ? 0.62 : syll(x * 1.9)) * sc * osc(x - lag, time, s.q ? k * 2.6 : k) : 0), px = o.tall ? y : x, py = o.tall ? x : y;
        if (s.c !== col) { if (col) { g.lineTo(px, py); g.stroke(); } g.beginPath(); g.moveTo(px, py); g.strokeStyle = col = s.c; } else g.lineTo(px, py);
      }
      if (col) g.stroke();
    }
    g.globalAlpha = 1; o.over?.(g, w, h, time);
    if (!still && !document.hidden && now < awake) kick(); else last = 0;
  }
  const size = new ResizeObserver(kick); size.observe(el);
  const wake = (ms = 1800) => { awake = Math.max(awake, performance.now() + ms); kick(); };
  const see = new IntersectionObserver(([e]) => { if (e.isIntersecting) wake(2600); }); see.observe(el);
  return { wake, stop: () => { cancelAnimationFrame(raf); size.disconnect(); see.disconnect(); } };
}

/** "r:.12-.46 k:.54-.88": who speaks where. r receptionist, k caller, x ringing, p a person on your side. */
export function drawVoice(cv: HTMLCanvasElement, spec: string): () => void {
  const segs = spec.trim().split(/\s+/).map((x) => { const [k, r] = x.split(":"), [a, b] = r.split("-").map(Number); return { k, a, b }; });
  const el = cv.parentElement!, still = calm();
  let raf = 0, head = still ? 1 : 0, time = 0, last = 0, seen = false, awake = 0;
  const kick = () => { raf ||= requestAnimationFrame(paint); };
  const wake = () => { awake = performance.now() + 2600; last = 0; kick(); };
  function paint(now: number) {
    raf = 0;
    const w = el.clientWidth, h = el.clientHeight, g = fit(cv, w, h);
    if (!g) return;
    const dt = last ? Math.min(0.05, (now - last) / 1e3) : 0; last = now;
    if (!still) { time += dt * Math.min(1, Math.max(0, (awake - now) / 1200)); if (seen) head = Math.min(1, head + dt * 0.62); }
    const k = w < 761 ? 0.24 : 0.165, end = w * head;
    for (const [lag, sc, lw, al] of [[17, 0.72, w < 761 ? 1.4 : 2, 0.3], [0, 1, w < 761 ? 3 : 4, 1]]) {
      g.lineWidth = lw; g.globalAlpha = al; let col = "";
      for (let x = 0; x <= end; x += 2) {
        const u = x / w, s = segs.find((q) => u >= q.a && u <= q.b), prev = [...segs].reverse().find((q) => u >= q.a);
        const c = ({ r: TEAL, k: CORAL, x: CORAL } as Record<string, string>)[prev?.k ?? ""] || INK;
        const a = s ? h * 0.42 * ends((u - s.a) / (s.b - s.a)) * (s.k === "x" ? 0.35 : syll(x * 1.9)) : 0, y = h / 2 + a * sc * osc(x - lag, time, s?.k === "x" ? k * 3 : k);
        if (c !== col) { if (col) { g.lineTo(x, y); g.stroke(); } g.beginPath(); g.moveTo(x, y); g.strokeStyle = col = c; } else g.lineTo(x, y);
      }
      if (col) g.stroke();
    }
    g.globalAlpha = 1;
    if (head < 1 && seen) { g.beginPath(); g.arc(end, h / 2, 7, 0, 7); g.fillStyle = CORAL; g.fill(); }
    if (!still && !document.hidden && ((seen && head < 1) || now < awake)) kick(); else last = 0;
  }
  const see = new IntersectionObserver(([e]) => { if (e.isIntersecting) { seen = true; wake(); } }, { threshold: 0.2 }); see.observe(el);
  const size = new ResizeObserver(kick); size.observe(el);
  const scroll = () => { if (seen) wake(); };
  addEventListener("scroll", scroll, { passive: true });
  return () => { cancelAnimationFrame(raf); see.disconnect(); size.disconnect(); removeEventListener("scroll", scroll); };
}
