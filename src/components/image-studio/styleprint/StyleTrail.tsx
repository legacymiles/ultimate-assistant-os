"use client";

// ---------------------------------------------------------------------------
// The reveal (webgl-trail-reveal).
//
// One picture, twice: its real self, and its grade pulled out. Moving across
// it paints a trail that brings the style back, and the trail closes behind
// you a moment later. That gesture IS the app's claim in one move — a style is
// what happens to a picture — so it is the thing the gallery opens on.
//
// What makes it read as a trail and not a hover spotlight: the mask remembers
// the last three quarters of a second of path, every point ageing on its own,
// and the gap between two animation frames is filled in rather than lost (a
// 14fps machine was leaving dots 11% of the width apart). The boundary is a
// thin band of fbm jitter and RGB split, not a flame.
//
// Raw WebGL 1, one quad, one texture, no R3F: this page already pays for a
// framework and the whole effect is twenty lines of shader.
// ---------------------------------------------------------------------------

import { useEffect, useRef, useState } from "react";

import { TRAIL_N, ageTrail, coverTransform, pushPath, trailUniforms, type TrailPoint } from "@/lib/viral-studio/trail";

const VERT = `
attribute vec2 aPos;
varying vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}`;

const FRAG = `
precision highp float;
varying vec2 vUv;
uniform sampler2D uTex;
uniform vec2 uScale;
uniform vec2 uOffset;
uniform vec2 uTrail[${TRAIL_N}];
uniform float uAge[${TRAIL_N}];
uniform float uAspect;
uniform float uTime;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) { v += a * noise(p); p *= 2.0; a *= 0.5; }
  return v;
}
vec3 art(vec2 uv) { return texture2D(uTex, uOffset + clamp(uv, 0.0, 1.0) * uScale).rgb; }

/* The grade pulled out: most of the colour gone, blacks lifted off zero, the
   tonal range squeezed toward the middle. What a picture looks like before
   anyone decided anything about it. The CSS twin of this lives in
   styleprint.css as .cmp-img.is-flat — change one, change the other, or the
   no-WebGL fallback stops showing the same comparison. */
vec3 flat_(vec3 c) {
  float g = dot(c, vec3(0.299, 0.587, 0.114));
  vec3 grey = mix(c, vec3(g), 0.86);
  return clamp(grey * 0.72 + 0.085, 0.0, 1.0);
}

void main() {
  vec2 uv = vUv;

  float m = 0.0;
  for (int i = 0; i < ${TRAIL_N}; i++) {
    vec2 d = uv - uTrail[i];
    d.x *= uAspect;
    float age = uAge[i];
    /* The head is fat and the tail tapers, but not to nothing: a tail that
       loses its radius AND its weight at the same rate vanishes within two
       frames and leaves a round blob following the cursor. */
    float r = mix(0.165, 0.075, age);
    float f = 1.0 - smoothstep(r * 0.62, r, length(d));
    m = max(m, f * (1.0 - age * age * 0.88));
  }
  m = clamp(m, 0.0, 1.0);

  float edge = 4.0 * m * (1.0 - m);
  vec2 j = (vec2(fbm(uv * 38.0 + uTime), fbm(uv * 38.0 - uTime)) - 0.5) * 0.014 * edge;

  vec3 col;
  col.r = art(uv + j + vec2(0.0042, 0.0) * edge).r;
  col.g = art(uv + j).g;
  col.b = art(uv + j - vec2(0.0042, 0.0) * edge).b;

  vec3 outc = mix(flat_(art(uv)), col, smoothstep(0.0, 1.0, m));
  outc += vec3(1.0, 0.86, 0.62) * edge * 0.17;
  gl_FragColor = vec4(outc, 1.0);
}`;

function compile(gl: WebGLRenderingContext, type: number, src: string): WebGLShader | null {
  const s = gl.createShader(type);
  if (!s) return null;
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (gl.getShaderParameter(s, gl.COMPILE_STATUS)) return s;
  console.warn("[styleprint] reveal shader didn't compile:", gl.getShaderInfoLog(s));
  return null;
}

interface Props {
  /** The picture to reveal. Decorative: the caption carries the meaning. */
  src: string;
  /** Shown under the canvas, and read by anyone who cannot use a pointer. */
  caption: string;
  className?: string;
  /** Falls back to this when WebGL is missing or motion is turned down. */
  onUnsupported?: () => void;
}

/**
 * A picture that holds its own flattened version until a pointer moves over it.
 *
 * Calls `onUnsupported` and renders nothing where there is no WebGL or the
 * reader asked for less motion — the caller shows the slider instead, which is
 * the same comparison with a handle rather than a worse version of this one.
 */
export function StyleTrail({ src, caption, className, onUnsupported }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const [out, setOut] = useState(false);

  useEffect(() => {
    const el = box.current;
    if (!el) return;

    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      setOut(true);
      onUnsupported?.();
      return;
    }

    let stop = false;
    let raf = 0;
    let gl: WebGLRenderingContext | null = null;
    let canvas: HTMLCanvasElement | null = null;
    let cleanup: (() => void) | null = null;

    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onerror = () => {
      setOut(true);
      onUnsupported?.();
    };
    img.onload = () => {
      if (stop) return;
      canvas = document.createElement("canvas");
      canvas.className = "trail-canvas";
      gl = (canvas.getContext("webgl", { antialias: false, alpha: false }) ??
        canvas.getContext("experimental-webgl", { antialias: false, alpha: false })) as WebGLRenderingContext | null;
      if (!gl) {
        setOut(true);
        onUnsupported?.();
        return;
      }

      const vs = compile(gl, gl.VERTEX_SHADER, VERT);
      const fs = compile(gl, gl.FRAGMENT_SHADER, FRAG);
      const prog = gl.createProgram();
      if (!vs || !fs || !prog) {
        setOut(true);
        onUnsupported?.();
        return;
      }
      gl.attachShader(prog, vs);
      gl.attachShader(prog, fs);
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
        console.warn("[styleprint] reveal program didn't link:", gl.getProgramInfoLog(prog));
        setOut(true);
        onUnsupported?.();
        return;
      }
      gl.useProgram(prog);

      const buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
      const loc = gl.getAttribLocation(prog, "aPos");
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);

      const u = {
        scale: gl.getUniformLocation(prog, "uScale"),
        offset: gl.getUniformLocation(prog, "uOffset"),
        trail: gl.getUniformLocation(prog, "uTrail"),
        age: gl.getUniformLocation(prog, "uAge"),
        aspect: gl.getUniformLocation(prog, "uAspect"),
        time: gl.getUniformLocation(prog, "uTime"),
      };

      el.appendChild(canvas);
      let points: TrailPoint[] = [];
      let pointer: { x: number; y: number } | null = null;
      // Until someone touches it, the app shows what the control does: a slow
      // sweep across the picture, once every few seconds. The Obvious Features
      // Law applies to gestures too — a reveal nobody discovers is a reveal
      // nobody has.
      let touched = false;
      const t0 = performance.now();

      const move = (e: PointerEvent) => {
        if (!canvas) return;
        const r = canvas.getBoundingClientRect();
        pointer = { x: (e.clientX - r.left) / r.width, y: 1 - (e.clientY - r.top) / r.height };
        touched = true;
      };
      const leave = () => {
        pointer = null;
      };
      el.addEventListener("pointermove", move);
      el.addEventListener("pointerleave", leave);

      let last = performance.now();
      const frame = (now: number) => {
        if (stop || !gl || !canvas) return;
        const dt = Math.min(0.05, (now - last) / 1000);
        last = now;

        const w = Math.max(1, Math.round(canvas.clientWidth * Math.min(2, window.devicePixelRatio || 1)));
        const h = Math.max(1, Math.round(canvas.clientHeight * Math.min(2, window.devicePixelRatio || 1)));
        if (canvas.width !== w || canvas.height !== h) {
          canvas.width = w;
          canvas.height = h;
          gl.viewport(0, 0, w, h);
        }

        let at = pointer;
        if (!touched) {
          // One pass left to right across the middle, then a pause. The buffer
          // is cleared during the pause so the next pass starts clean instead
          // of joining up to where the last one stopped.
          const cycle = ((now - t0) / 1000) % 7;
          if (cycle < 2.6) at = { x: cycle / 2.6, y: 0.5 + Math.sin(cycle * 2.0) * 0.06 };
          else points = [];
        }
        // pushPath, not pushPoint: whatever the frame rate, the trail follows
        // the path the pointer took rather than the handful of places the
        // animation loop happened to look.
        if (at) points = pushPath(points, at.x, at.y);
        points = ageTrail(points, dt);
        const { pos, age } = trailUniforms(points);

        const cover = coverTransform(img.naturalWidth, img.naturalHeight, w, h);
        gl.uniform2f(u.scale, cover.scale[0], cover.scale[1]);
        gl.uniform2f(u.offset, cover.offset[0], cover.offset[1]);
        gl.uniform2fv(u.trail, pos);
        gl.uniform1fv(u.age, age);
        gl.uniform1f(u.aspect, w / Math.max(1, h));
        gl.uniform1f(u.time, (now - t0) / 1000);
        gl.drawArrays(gl.TRIANGLES, 0, 3);

        raf = requestAnimationFrame(frame);
      };
      raf = requestAnimationFrame(frame);

      cleanup = () => {
        el.removeEventListener("pointermove", move);
        el.removeEventListener("pointerleave", leave);
      };
    };
    img.src = src;

    return () => {
      stop = true;
      cancelAnimationFrame(raf);
      cleanup?.();
      if (canvas?.parentElement) canvas.parentElement.removeChild(canvas);
      gl?.getExtension("WEBGL_lose_context")?.loseContext();
    };
  }, [src, onUnsupported]);

  if (out) return null;

  return (
    <figure className={className ? `trail ${className}` : "trail"} data-standout="style-reveal" ref={box}>
      <p className="trail-hint">
        <span>Move across it</span> — the style comes back
      </p>
      <figcaption className="trail-cap">{caption}</figcaption>
    </figure>
  );
}
