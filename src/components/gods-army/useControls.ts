"use client";

// ---------------------------------------------------------------------------
// One set of controls, two bodies.
//
// Phone: left thumb moves, right thumb aims, a fire ring and an ability ring
// under the right hand — the layout in the reference footage. Laptop: WASD,
// mouse to look, click to fire, Space for the ability.
//
// Everything lands in refs, never state: the match loop reads them each tick
// and React never hears about a joystick.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useRef, useState } from "react";
import type { Input } from "@/lib/gods-army/engine";

export interface StickView {
  active: boolean;
  /** Where the stick was planted, in px. */
  ox: number;
  oy: number;
  /** Knob offset from the origin, in px, clamped to the radius. */
  kx: number;
  ky: number;
}

export interface ControlsApi {
  input: React.RefObject<Input>;
  camYaw: React.RefObject<number>;
  /** For drawing the left stick. */
  stick: React.RefObject<StickView>;
  /** Phone layout on, so the HUD draws the rings. */
  touch: boolean;
  /** Hold-to-fire is tiring on a phone; this is on by default there. */
  autoFire: boolean;
  setAutoFire: (v: boolean) => void;
  /** Attach to the full-screen play surface. */
  bind: {
    onPointerDown: (e: React.PointerEvent) => void;
    onPointerMove: (e: React.PointerEvent) => void;
    onPointerUp: (e: React.PointerEvent) => void;
    onPointerCancel: (e: React.PointerEvent) => void;
  };
  /** Wire these to the on-screen buttons. */
  press: {
    fireDown: () => void;
    fireUp: () => void;
    ability: () => void;
  };
  /** True while the ability button should look pressed. */
  abilityFlash: React.RefObject<number>;
}

const STICK_RADIUS = 58;

export function useControls(enabled: boolean): ControlsApi {
  const input = useRef<Input>({ mx: 0, mz: 0, aim: 0, fire: false, ability: false });
  const camYaw = useRef<number>(0);
  const stick = useRef<StickView>({ active: false, ox: 0, oy: 0, kx: 0, ky: 0 });
  const abilityFlash = useRef<number>(0);

  const keys = useRef<Set<string>>(new Set());
  const movePointer = useRef<number | null>(null);
  const lookPointer = useRef<number | null>(null);
  const lookLast = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const holdingFire = useRef(false);

  const [touch, setTouch] = useState(false);
  const [autoFire, setAutoFire] = useState(false);

  useEffect(() => {
    const coarse =
      typeof window !== "undefined" &&
      (window.matchMedia?.("(pointer: coarse)").matches || "ontouchstart" in window);
    setTouch(coarse);
    setAutoFire(coarse);
  }, []);

  // --- keyboard -------------------------------------------------------------
  useEffect(() => {
    if (!enabled) return;
    const down = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      keys.current.add(k);
      if (k === " " || k === "e") {
        e.preventDefault();
        input.current.ability = true;
        abilityFlash.current = 1;
      }
      if (["w", "a", "s", "d", " "].includes(k)) e.preventDefault();
    };
    const up = (e: KeyboardEvent) => keys.current.delete(e.key.toLowerCase());
    const blur = () => keys.current.clear();
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
    };
  }, [enabled]);

  // --- the per-frame read ---------------------------------------------------
  useEffect(() => {
    if (!enabled) return;
    let raf = 0;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const k = keys.current;

      // Keyboard move, relative to where the camera is looking.
      let kx = 0;
      let kz = 0;
      if (k.has("w") || k.has("arrowup")) kz += 1;
      if (k.has("s") || k.has("arrowdown")) kz -= 1;
      if (k.has("a") || k.has("arrowleft")) kx -= 1;
      if (k.has("d") || k.has("arrowright")) kx += 1;

      if (kx || kz) {
        const yaw = camYaw.current;
        const fx = Math.sin(yaw);
        const fz = Math.cos(yaw);
        const rx = Math.cos(yaw);
        const rz = -Math.sin(yaw);
        let mx = fx * kz + rx * kx;
        let mz = fz * kz + rz * kx;
        const len = Math.hypot(mx, mz) || 1;
        mx /= len;
        mz /= len;
        input.current.mx = mx;
        input.current.mz = mz;
      } else if (!stick.current.active) {
        input.current.mx = 0;
        input.current.mz = 0;
      }

      // The left stick, when it is planted.
      if (stick.current.active) {
        const s = stick.current;
        const len = Math.hypot(s.kx, s.ky);
        if (len > 2) {
          const yaw = camYaw.current;
          const nx = s.kx / STICK_RADIUS;
          const ny = -s.ky / STICK_RADIUS;
          const fx = Math.sin(yaw);
          const fz = Math.cos(yaw);
          const rx = Math.cos(yaw);
          const rz = -Math.sin(yaw);
          let mx = fx * ny + rx * nx;
          let mz = fz * ny + rz * nx;
          const m = Math.hypot(mx, mz) || 1;
          const mag = Math.min(1, len / STICK_RADIUS);
          mx = (mx / m) * mag;
          mz = (mz / m) * mag;
          input.current.mx = mx;
          input.current.mz = mz;
        } else {
          input.current.mx = 0;
          input.current.mz = 0;
        }
      }

      input.current.aim = camYaw.current;
      input.current.fire = holdingFire.current || autoFire;
      abilityFlash.current = Math.max(0, abilityFlash.current - 0.05);
      return undefined;
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [enabled, autoFire]);

  // --- pointer --------------------------------------------------------------
  const onPointerDown = useCallback(
    (e: React.PointerEvent) => {
      if (!enabled) return;
      const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);

      if (x < rect.width * 0.45 && movePointer.current === null) {
        movePointer.current = e.pointerId;
        stick.current = { active: true, ox: x, oy: y, kx: 0, ky: 0 };
      } else if (lookPointer.current === null) {
        lookPointer.current = e.pointerId;
        lookLast.current = { x: e.clientX, y: e.clientY };
        // A mouse on the right half means fire.
        if (e.pointerType === "mouse") holdingFire.current = true;
      }
    },
    [enabled],
  );

  const onPointerMove = useCallback(
    (e: React.PointerEvent) => {
      if (!enabled) return;
      if (e.pointerId === movePointer.current) {
        const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
        const dx = e.clientX - rect.left - stick.current.ox;
        const dy = e.clientY - rect.top - stick.current.oy;
        const len = Math.hypot(dx, dy);
        const f = len > STICK_RADIUS ? STICK_RADIUS / len : 1;
        stick.current.kx = dx * f;
        stick.current.ky = dy * f;
      } else if (e.pointerId === lookPointer.current) {
        const dx = e.clientX - lookLast.current.x;
        lookLast.current = { x: e.clientX, y: e.clientY };
        camYaw.current -= dx * 0.006;
      }
    },
    [enabled],
  );

  const release = useCallback((e: React.PointerEvent) => {
    if (e.pointerId === movePointer.current) {
      movePointer.current = null;
      stick.current = { active: false, ox: 0, oy: 0, kx: 0, ky: 0 };
    }
    if (e.pointerId === lookPointer.current) {
      lookPointer.current = null;
      if (e.pointerType === "mouse") holdingFire.current = false;
    }
  }, []);

  return {
    input,
    camYaw,
    stick,
    touch,
    autoFire,
    setAutoFire,
    bind: {
      onPointerDown,
      onPointerMove,
      onPointerUp: release,
      onPointerCancel: release,
    },
    press: {
      fireDown: () => {
        holdingFire.current = true;
      },
      fireUp: () => {
        holdingFire.current = false;
      },
      ability: () => {
        input.current.ability = true;
        abilityFlash.current = 1;
      },
    },
    abilityFlash,
  };
}

/**
 * The ability flag is a one-shot: the loop clears it after the tick that saw
 * it, so holding the button does not spam the cooldown check.
 */
export function consumeAbility(input: Input): Input {
  const out = { ...input };
  input.ability = false;
  return out;
}
