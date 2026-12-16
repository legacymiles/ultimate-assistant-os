"use client";

// ---------------------------------------------------------------------------
// One set of controls, two bodies — played like a console third-person shooter.
//
// Laptop: click the arena to grab the mouse (pointer lock), then the mouse
// turns you left/right and looks up/down, left button fires, right button
// aims over the shoulder. WASD moves relative to where you look, Shift
// sprints, C crouches, Space jumps (and climbs anything in reach), R reloads,
// E/Q the ability, arrow keys turn and walk. Esc hands the mouse back.
//
// Phone: left thumb moves (push to the rim to sprint), a right-thumb drag
// turns and looks without firing, and the fire / jump / crouch / ability
// rings sit under the right hand — the layout in the reference footage.
//
// Everything lands in refs, never state: the match loop reads them each tick
// and React never hears about a joystick. The one piece of state is whether
// the mouse is captured, because the "click to play" veil depends on it.
//
// The scene is right-handed (BabylonArena sets it), so with yaw 0 looking
// down +z, screen-right is -x: right = (-cos yaw, sin yaw), and turning right
// makes yaw SMALLER. The first build used (cos, -sin) and had A and D swapped.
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

/**
 * Where the crosshair really points, written by the renderer every frame: the
 * heading and climb from YOUR muzzle to the first thing under the crosshair.
 * Over the shoulder the camera sits off to the side of the gun, so without this
 * a shot leaves the barrel parallel to the camera and lands beside the target.
 */
export interface AimFix {
  yaw: number;
  pitch: number;
  /** performance.now() when written; stale after 120 ms. */
  at: number;
}

export interface ControlsApi {
  input: React.RefObject<Input>;
  /** The renderer writes the crosshair's true aim here. */
  aimFix: React.RefObject<AimFix>;
  /** Weapon slot asked for (the HUD's panel and number keys write it). */
  swap: (slot?: number) => void;
  camYaw: React.RefObject<number>;
  /** Look up (+) / down (-), radians. The camera orbits with it. */
  camPitch: React.RefObject<number>;
  /** 0..1, eased: how far into the over-the-shoulder aim the camera is. */
  aimBlend: React.RefObject<number>;
  /** For drawing the left stick. */
  stick: React.RefObject<StickView>;
  /** Phone layout on, so the HUD draws the rings. */
  touch: boolean;
  /** Mouse captured (laptop). False shows the "click to play" veil. */
  locked: boolean;
  /** Pointer lock refused (an embed, a headless test): drag to look instead. */
  dragLook: boolean;
  /** Hold-to-fire is tiring on a phone; this is on by default there. */
  autoFire: boolean;
  setAutoFire: (v: boolean) => void;
  /** Crouch is a toggle on C and on the phone button; the HUD lights it. */
  crouched: React.RefObject<boolean>;
  /** Attach to the full-screen play surface. */
  bind: {
    onPointerDown: (e: React.PointerEvent) => void;
    onPointerMove: (e: React.PointerEvent) => void;
    onPointerUp: (e: React.PointerEvent) => void;
    onPointerCancel: (e: React.PointerEvent) => void;
    onContextMenu: (e: React.MouseEvent) => void;
  };
  /** Ask for the mouse — the veil's button calls this. */
  capture: () => void;
  /** Wire these to the on-screen buttons. */
  press: {
    fireDown: () => void;
    fireUp: () => void;
    ability: () => void;
    jump: () => void;
    crouch: () => void;
    reload: () => void;
    /** Phone: hold to aim down the sights. */
    aimDown: () => void;
    aimUp: () => void;
  };
  /** True while the ability button should look pressed. */
  abilityFlash: React.RefObject<number>;
}

const STICK_RADIUS = 58;
/** Mouse: radians per pixel. Aiming down the sight slows it, like every shooter. */
const MOUSE_SENS = 0.0024;
const AIM_SENS = 0.55;
/** Phone drag-look, radians per CSS pixel. */
const TOUCH_SENS = 0.0065;
/** Arrow keys turn at this rate, radians a second. */
const KEY_TURN = 2.6;
export const PITCH_MIN = -0.55;
export const PITCH_MAX = 0.7;

const clampPitch = (p: number) => Math.max(PITCH_MIN, Math.min(PITCH_MAX, p));

/** Camera-relative move: forward along yaw, right is screen-right. */
export function moveFromView(yaw: number, forward: number, right: number): { mx: number; mz: number } {
  const fx = Math.sin(yaw);
  const fz = Math.cos(yaw);
  const rx = -Math.cos(yaw);
  const rz = Math.sin(yaw);
  return { mx: fx * forward + rx * right, mz: fz * forward + rz * right };
}

/**
 * Is the keyboard currently somebody's to type into? Covers inputs, textareas
 * and anything marked editable, so one check serves every field the game grows.
 */
function typingNow(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el || !el.tagName) return false;
  const tag = el.tagName.toLowerCase();
  return tag === "input" || tag === "textarea" || tag === "select" || el.isContentEditable === true;
}

export function useControls(enabled: boolean): ControlsApi {
  const input = useRef<Input>({ mx: 0, mz: 0, aim: 0, fire: false, ability: false, pitch: 0 });
  const aimFix = useRef<AimFix>({ yaw: 0, pitch: 0, at: 0 });
  /** Which slot is out as far as the controls know, for "swap" with no slot named. */
  const slotOut = useRef(0);
  const camYaw = useRef<number>(0);
  const camPitch = useRef<number>(0);
  const aimBlend = useRef<number>(0);
  const stick = useRef<StickView>({ active: false, ox: 0, oy: 0, kx: 0, ky: 0 });
  const abilityFlash = useRef<number>(0);
  const crouched = useRef(false);

  const keys = useRef<Set<string>>(new Set());
  const movePointer = useRef<number | null>(null);
  const lookPointer = useRef<number | null>(null);
  const lookLast = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const holdingFire = useRef(false);
  const holdingAim = useRef(false);
  const surface = useRef<HTMLElement | null>(null);
  const dragging = useRef(false);

  const [touch, setTouch] = useState(false);
  const [autoFire, setAutoFire] = useState(false);
  const [locked, setLocked] = useState(false);
  const [dragLook, setDragLook] = useState(false);

  useEffect(() => {
    const coarse =
      typeof window !== "undefined" &&
      (window.matchMedia?.("(pointer: coarse)").matches || "ontouchstart" in window);
    setTouch(coarse);
    setAutoFire(coarse);
  }, []);

  const look = useCallback((dx: number, dy: number, sens: number) => {
    const k = sens * (1 - (1 - AIM_SENS) * aimBlend.current);
    // Mouse right turns right, which is a smaller yaw in this scene.
    camYaw.current -= dx * k;
    camPitch.current = clampPitch(camPitch.current - dy * k);
  }, []);

  // --- pointer lock ---------------------------------------------------------
  const capture = useCallback(() => {
    const el = surface.current ?? (document.querySelector(".ga-surface") as HTMLElement | null);
    if (!el) return;
    surface.current = el;
    try {
      const p = el.requestPointerLock?.() as unknown;
      // Chrome returns a promise; a refusal (iframe sandbox, headless) means
      // drag-to-look, never a game you cannot turn in.
      if (p && typeof (p as Promise<void>).catch === "function") {
        (p as Promise<void>).catch(() => setDragLook(true));
      } else if (!el.requestPointerLock) {
        setDragLook(true);
      }
    } catch {
      setDragLook(true);
    }
  }, []);

  useEffect(() => {
    if (!enabled) return;
    const change = () => {
      const on = document.pointerLockElement != null && document.pointerLockElement === surface.current;
      setLocked(on);
      if (!on) {
        holdingFire.current = false;
        holdingAim.current = false;
      }
    };
    const error = () => setDragLook(true);
    const move = (e: MouseEvent) => {
      if (document.pointerLockElement && document.pointerLockElement === surface.current) {
        look(e.movementX, e.movementY, MOUSE_SENS);
      }
    };
    const down = (e: MouseEvent) => {
      if (!(document.pointerLockElement && document.pointerLockElement === surface.current)) return;
      if (e.button === 0) holdingFire.current = true;
      if (e.button === 2) holdingAim.current = true;
    };
    const up = (e: MouseEvent) => {
      if (e.button === 0) holdingFire.current = false;
      if (e.button === 2) holdingAim.current = false;
    };
    document.addEventListener("pointerlockchange", change);
    document.addEventListener("pointerlockerror", error);
    document.addEventListener("mousemove", move);
    document.addEventListener("mousedown", down);
    document.addEventListener("mouseup", up);
    return () => {
      document.removeEventListener("pointerlockchange", change);
      document.removeEventListener("pointerlockerror", error);
      document.removeEventListener("mousemove", move);
      document.removeEventListener("mousedown", down);
      document.removeEventListener("mouseup", up);
      if (document.pointerLockElement && document.pointerLockElement === surface.current) {
        document.exitPointerLock?.();
      }
    };
  }, [enabled, look]);

  // --- keyboard -------------------------------------------------------------
  useEffect(() => {
    if (!enabled) return;
    const down = (e: KeyboardEvent) => {
      // While a field has the keyboard — the chat line, a room code — every key
      // belongs to it. Without this, typing "push" fires the ability, swaps the
      // weapon and walks you into a wall, and the letters never reach the box.
      if (typingNow(e.target)) return;
      const k = e.key.toLowerCase();
      keys.current.add(k);
      if ((k === "e" || k === "q") && !e.repeat) {
        e.preventDefault();
        input.current.ability = true;
        abilityFlash.current = 1;
      }
      if (k === " " && !e.repeat) {
        e.preventDefault();
        input.current.jump = true;
      }
      if (k === "c" && !e.repeat) {
        crouched.current = !crouched.current;
      }
      if (k === "r" && !e.repeat) input.current.reload = true;
      if ((k === "1" || k === "2") && !e.repeat) {
        slotOut.current = k === "1" ? 0 : 1;
        input.current.slot = slotOut.current;
      }
      if (k === "x" && !e.repeat) {
        slotOut.current = 1 - slotOut.current;
        input.current.slot = slotOut.current;
      }
      if (["w", "a", "s", "d", " ", "arrowup", "arrowdown", "arrowleft", "arrowright"].includes(k)) e.preventDefault();
    };
    // The key-up still clears, even from a field: a key held as the field opened
    // must not stay down forever.
    const up = (e: KeyboardEvent) => keys.current.delete(e.key.toLowerCase());
    const blur = () => {
      keys.current.clear();
      holdingFire.current = false;
      holdingAim.current = false;
    };
    // The mouse wheel flips between primary and sidearm, like every shooter.
    let wheelAt = 0;
    const wheel = (e: WheelEvent) => {
      if (!document.pointerLockElement) return;
      const now = performance.now();
      if (now - wheelAt < 180 || Math.abs(e.deltaY) < 4) return;
      wheelAt = now;
      slotOut.current = 1 - slotOut.current;
      input.current.slot = slotOut.current;
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    window.addEventListener("wheel", wheel, { passive: true });
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
      window.removeEventListener("wheel", wheel);
    };
  }, [enabled]);

  // --- the per-frame read ---------------------------------------------------
  useEffect(() => {
    if (!enabled) return;
    let raf = 0;
    let last = performance.now();
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const now = performance.now();
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const k = keys.current;

      // Arrow keys turn the body like a pad's right stick; W/S and the up/down
      // arrows walk; A/D strafe.
      if (k.has("arrowleft")) camYaw.current += KEY_TURN * dt;
      if (k.has("arrowright")) camYaw.current -= KEY_TURN * dt;

      let fwd = 0;
      let right = 0;
      if (k.has("w") || k.has("arrowup")) fwd += 1;
      if (k.has("s") || k.has("arrowdown")) fwd -= 1;
      if (k.has("d")) right += 1;
      if (k.has("a")) right -= 1;

      let sprint = k.has("shift");
      if (fwd || right) {
        const len = Math.hypot(fwd, right) || 1;
        const m = moveFromView(camYaw.current, fwd / len, right / len);
        input.current.mx = m.mx;
        input.current.mz = m.mz;
      } else if (stick.current.active) {
        const s = stick.current;
        const len = Math.hypot(s.kx, s.ky);
        if (len > 4) {
          const mag = Math.min(1, len / STICK_RADIUS);
          const m = moveFromView(camYaw.current, (-s.ky / len) * mag, (s.kx / len) * mag);
          input.current.mx = m.mx;
          input.current.mz = m.mz;
          // Stick pushed hard to the rim, mostly forward: sprint, like a pad.
          if (mag > 0.94 && -s.ky / len > 0.6) sprint = true;
        } else {
          input.current.mx = 0;
          input.current.mz = 0;
        }
      } else {
        input.current.mx = 0;
        input.current.mz = 0;
      }

      // Aiming eases the camera onto the shoulder; sprinting drops the aim.
      const aimWanted = holdingAim.current && !sprint ? 1 : 0;
      aimBlend.current += (aimWanted - aimBlend.current) * (1 - Math.pow(0.0001, dt));
      if (Math.abs(aimWanted - aimBlend.current) < 0.002) aimBlend.current = aimWanted;

      // Shots go where the crosshair is: the renderer's fix when it is fresh,
      // the camera's own heading when it is not (loading, dead, no renderer).
      const fix = aimFix.current;
      if (now - fix.at < 120) {
        input.current.aim = fix.yaw;
        input.current.pitch = fix.pitch;
      } else {
        input.current.aim = camYaw.current;
        input.current.pitch = camPitch.current;
      }
      input.current.ads = aimWanted === 1;
      input.current.sprint = sprint && !holdingAim.current;
      input.current.crouch = crouched.current;
      input.current.fire = holdingFire.current || autoFire;
      // Sprinting out of a crouch stands you up, like every console shooter.
      if (input.current.sprint && (fwd > 0 || stick.current.active)) crouched.current = false;
      abilityFlash.current = Math.max(0, abilityFlash.current - 0.05);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [enabled, autoFire]);

  // --- pointer (touch sticks, mouse capture, drag-look fallback) -----------
  const onPointerDown = useCallback(
    (e: React.PointerEvent) => {
      if (!enabled) return;
      const el = e.currentTarget as HTMLElement;
      surface.current = el;

      if (e.pointerType === "mouse") {
        const isLocked = document.pointerLockElement === el;
        if (!isLocked && !dragLook) {
          // The first click only grabs the mouse; it never fires a shot.
          capture();
          return;
        }
        if (dragLook) {
          // Fallback: drag to look; left still fires, right still aims.
          dragging.current = true;
          lookLast.current = { x: e.clientX, y: e.clientY };
          el.setPointerCapture?.(e.pointerId);
          if (e.button === 0) holdingFire.current = true;
          if (e.button === 2) holdingAim.current = true;
        }
        return;
      }

      const rect = el.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      el.setPointerCapture?.(e.pointerId);
      if (x < rect.width * 0.45 && movePointer.current === null) {
        movePointer.current = e.pointerId;
        stick.current = { active: true, ox: x, oy: y, kx: 0, ky: 0 };
      } else if (lookPointer.current === null) {
        // Right thumb: look only. Firing is the fire ring's job.
        lookPointer.current = e.pointerId;
        lookLast.current = { x: e.clientX, y: e.clientY };
      }
    },
    [enabled, dragLook, capture],
  );

  const onPointerMove = useCallback(
    (e: React.PointerEvent) => {
      if (!enabled) return;
      if (e.pointerType === "mouse") {
        if (dragLook && dragging.current) {
          look(e.clientX - lookLast.current.x, e.clientY - lookLast.current.y, MOUSE_SENS * 1.6);
          lookLast.current = { x: e.clientX, y: e.clientY };
        }
        return;
      }
      if (e.pointerId === movePointer.current) {
        const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
        const dx = e.clientX - rect.left - stick.current.ox;
        const dy = e.clientY - rect.top - stick.current.oy;
        const len = Math.hypot(dx, dy);
        const f = len > STICK_RADIUS ? STICK_RADIUS / len : 1;
        stick.current.kx = dx * f;
        stick.current.ky = dy * f;
      } else if (e.pointerId === lookPointer.current) {
        look(e.clientX - lookLast.current.x, e.clientY - lookLast.current.y, TOUCH_SENS);
        lookLast.current = { x: e.clientX, y: e.clientY };
      }
    },
    [enabled, dragLook, look],
  );

  const release = useCallback((e: React.PointerEvent) => {
    if (e.pointerType === "mouse") {
      if (dragging.current) {
        dragging.current = false;
        holdingFire.current = false;
        holdingAim.current = false;
      }
      return;
    }
    if (e.pointerId === movePointer.current) {
      movePointer.current = null;
      stick.current = { active: false, ox: 0, oy: 0, kx: 0, ky: 0 };
    }
    if (e.pointerId === lookPointer.current) lookPointer.current = null;
  }, []);

  const swap = useCallback((slot?: number) => {
    slotOut.current = slot ?? 1 - slotOut.current;
    input.current.slot = slotOut.current;
  }, []);

  // A new match starts on the primary.
  useEffect(() => {
    if (enabled) slotOut.current = 0;
  }, [enabled]);

  return {
    input,
    aimFix,
    swap,
    camYaw,
    camPitch,
    aimBlend,
    stick,
    touch,
    locked,
    dragLook,
    autoFire,
    setAutoFire,
    crouched,
    capture,
    bind: {
      onPointerDown,
      onPointerMove,
      onPointerUp: release,
      onPointerCancel: release,
      onContextMenu: (e) => e.preventDefault(),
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
      jump: () => {
        input.current.jump = true;
      },
      crouch: () => {
        crouched.current = !crouched.current;
      },
      reload: () => {
        input.current.reload = true;
      },
      aimDown: () => {
        holdingAim.current = true;
      },
      aimUp: () => {
        holdingAim.current = false;
      },
    },
    abilityFlash,
  };
}

/**
 * The one-shots (ability, jump, reload) are cleared after the tick that saw
 * them, so holding a button does not spam the cooldown check.
 */
export function consumeAbility(input: Input): Input {
  const out = { ...input };
  input.ability = false;
  input.jump = false;
  input.reload = false;
  input.slot = undefined;
  return out;
}
