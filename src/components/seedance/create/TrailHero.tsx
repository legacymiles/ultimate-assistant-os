"use client";

// ---------------------------------------------------------------------------
// The Create page's signature: a storyboard sketch, and under it the finished,
// graded frame. Wherever the pointer goes it leaves a TRAIL — a path with
// memory, not a spotlight — and the film develops through it, edged by a thin
// scan band (fbm jitter + RGB split), then eases closed a moment after the
// pointer stops. (Skill: webgl-trail-reveal.)
//
// The two pictures are pixel-aligned: the sketch was drawn FROM the frame.
// When the owner's own video is ready it replaces both, so the hero ends on
// what they made.
//
// One rAF loop, paused off-screen and in a hidden tab. Reduced motion or no
// WebGL → the finished frame, still. An idle sweep plays when nobody is moving
// so the effect explains itself on first sight; any real input takes over.
// ---------------------------------------------------------------------------

import { useEffect, useRef, useState } from "react";

const N = 24;
const HOLD = 0.9;

const VS = `attribute vec2 p; varying vec2 uv; void main(){ uv = p*0.5+0.5; uv.y = 1.0-uv.y; gl_Position = vec4(p,0.,1.); }`;
const FS = `precision highp float; varying vec2 uv;
uniform sampler2D uBase, uReveal; uniform vec2 uTrailPos[${N}]; uniform float uTrailAge[${N}];
uniform float uAspect, uTime; uniform vec2 uCover; uniform float uLift;
float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
float fbm(vec2 p){ float v=0., a=.5; for(int i=0;i<4;i++){ v+=a*n(p); p*=2.; a*=.5; } return v; }
vec2 cover(vec2 u){ return (u-0.5)*uCover+0.5; }
float trail(vec2 u){ float m=0.; for(int i=0;i<${N};i++){ vec2 d=u-uTrailPos[i]; d.x*=uAspect; float age=uTrailAge[i];
  float r=mix(0.14,0.035,age); float f=1.-smoothstep(r*0.35,r,length(d)); m=max(m,f*(1.-age)); } return clamp(m,0.,1.); }
void main(){
  float m = trail(uv);
  float edge = 4.*m*(1.-m);
  vec2 jit = (vec2(fbm(uv*40.+uTime), fbm(uv*40.-uTime))-.5)*.006*edge;
  vec2 cu = cover(uv);
  vec3 base = texture2D(uBase, cu).rgb*uLift;
  vec3 r = vec3(texture2D(uReveal, cu+jit+vec2(.003,0.)*edge).r, texture2D(uReveal, cu+jit).g, texture2D(uReveal, cu+jit-vec2(.003,0.)*edge).b);
  vec3 col = mix(base, r, smoothstep(0.,1.,m));
  col += vec3(1.,.55,.2)*edge*.3;
  gl_FragColor = vec4(col,1.);
}`;

export function TrailHero({ base, reveal, video, label }: { base: string; reveal: string; video?: string | null; label: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [mode, setMode] = useState<"gl" | "still">("gl");

  useEffect(() => {
    const cv = canvas.current;
    if (!cv || video) return;
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const gl = still ? null : cv.getContext("webgl", { antialias: false, premultipliedAlpha: false });
    if (!gl) {
      setMode("still");
      return;
    }
    const sh = (t: number, s: string) => {
      const o = gl.createShader(t)!;
      gl.shaderSource(o, s);
      gl.compileShader(o);
      return o;
    };
    const pr = gl.createProgram()!;
    gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS));
    gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS));
    gl.linkProgram(pr);
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) {
      setMode("still");
      return;
    }
    gl.useProgram(pr);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(pr, "p");
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const U = (n: string) => gl.getUniformLocation(pr, n);

    let imgAspect = 1.75;
    let alive = true;
    const tex = (unit: number, src: string) =>
      new Promise<void>((res, rej) => {
        const im = new Image();
        im.onload = () => {
          imgAspect = im.width / im.height;
          const t = gl.createTexture();
          gl.activeTexture(gl.TEXTURE0 + unit);
          gl.bindTexture(gl.TEXTURE_2D, t);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, im);
          res();
        };
        im.onerror = () => rej(new Error(src));
        im.src = src;
      });

    const pos = new Float32Array(N * 2).fill(-9);
    const age = new Float32Array(N).fill(1);
    let head = 0;
    let target: [number, number] | null = null;
    let smooth: [number, number] | null = null;
    let lastInput = 0;
    let last = performance.now();
    let visible = true;
    let raf = 0;

    const onMove = (e: PointerEvent) => {
      const r = cv.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width;
      const y = (e.clientY - r.top) / r.height;
      if (x < -0.1 || x > 1.1 || y < -0.1 || y > 1.1) return;
      target = [x, y];
      lastInput = performance.now();
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting && !document.hidden;
      if (visible && !raf) raf = requestAnimationFrame(loop);
    });
    io.observe(cv);
    const onVis = () => {
      visible = !document.hidden;
      if (visible && !raf) raf = requestAnimationFrame(loop);
    };
    document.addEventListener("visibilitychange", onVis);

    const size = () => {
      const d = Math.min(window.devicePixelRatio, 1.5);
      cv.width = Math.round(cv.clientWidth * d);
      cv.height = Math.round(cv.clientHeight * d);
      gl.viewport(0, 0, cv.width, cv.height);
    };
    const ro = new ResizeObserver(size);
    ro.observe(cv);
    size();

    function loop(t: number) {
      raf = 0;
      if (!alive || !visible || !gl) return;
      const dt = Math.min(0.05, (t - last) / 1000);
      last = t;
      // Idle: a slow figure-eight across the frame until someone moves.
      if (t - lastInput > 4000) {
        const s = t / 1000;
        target = [0.5 + 0.32 * Math.sin(s * 1.3), 0.5 + 0.2 * Math.sin(s * 2.6)];
      }
      if (target) {
        if (!smooth) smooth = [target[0], target[1]];
        smooth[0] += (target[0] - smooth[0]) * 0.35;
        smooth[1] += (target[1] - smooth[1]) * 0.35;
        const p = head === 0 ? N - 1 : head - 1;
        const dx = smooth[0] - pos[p * 2];
        const dy = smooth[1] - pos[p * 2 + 1];
        if (dx * dx + dy * dy > 0.00012) {
          pos[head * 2] = smooth[0];
          pos[head * 2 + 1] = smooth[1];
          age[head] = 0;
          head = (head + 1) % N;
        }
      }
      for (let i = 0; i < N; i++) age[i] = Math.min(1, age[i] + dt / HOLD);
      const va = cv!.clientWidth / Math.max(1, cv!.clientHeight);
      gl.uniform1f(U("uAspect"), va);
      gl.uniform2f(U("uCover"), va > imgAspect ? 1 : va / imgAspect, va > imgAspect ? imgAspect / va : 1);
      gl.uniform2fv(U("uTrailPos"), pos);
      gl.uniform1fv(U("uTrailAge"), age);
      gl.uniform1f(U("uTime"), t / 1000);
      gl.uniform1f(U("uLift"), 1.9);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      raf = requestAnimationFrame(loop);
    }

    Promise.all([tex(0, base), tex(1, reveal)])
      .then(() => {
        gl.uniform1i(U("uBase"), 0);
        gl.uniform1i(U("uReveal"), 1);
        raf = requestAnimationFrame(loop);
      })
      .catch(() => setMode("still"));

    return () => {
      alive = false;
      cancelAnimationFrame(raf);
      window.removeEventListener("pointermove", onMove);
      document.removeEventListener("visibilitychange", onVis);
      io.disconnect();
      ro.disconnect();
    };
  }, [base, reveal, video]);

  if (video) {
    return <video className="mvc-hero-media" src={video} controls autoPlay playsInline aria-label="Your music video" />;
  }
  return (
    <>
      {mode === "still" ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img className="mvc-hero-media" src={reveal} alt={label} />
      ) : (
        <canvas ref={canvas} className="mvc-hero-media" role="img" aria-label={label} />
      )}
    </>
  );
}
