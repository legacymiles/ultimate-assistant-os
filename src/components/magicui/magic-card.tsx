"use client";

// Magic UI's Magic Card (https://magicui.design/r/magic-card.json, MIT), ported
// from its registry source. Changes, all for this repo rather than taste:
//   - className joined with tailwind-merge directly (the hub has no `cn`),
//     the same change border-beam.tsx needed.
//   - the registry's shadcn theme tokens (`var(--color-background)`,
//     `bg-background`, `var(--color-border)`) are not defined here, so the
//     surface and the resting border are props with CSS-variable defaults
//     (`--mc-surface`, `--mc-border`). A caller that sets neither still gets a
//     visible card instead of a transparent one.
//   - the spotlight holds still under `prefers-reduced-motion`, like the beam.
//   - extra props are spread onto the root, so a caller can mark it with
//     `data-component` for the design check.
// Everything else — the two modes, the spring-tracked orb, the pointer-out and
// visibility resets — is the registry's own behaviour.

import React, { useCallback, useEffect, useRef } from "react";
import { motion, useMotionTemplate, useMotionValue, useReducedMotion, useSpring } from "motion/react";
import { twMerge } from "tailwind-merge";

interface MagicCardBaseProps {
  children?: React.ReactNode;
  className?: string;
  gradientSize?: number;
  gradientFrom?: string;
  gradientTo?: string;
  /** The card's own surface. Defaults to `--mc-surface`. */
  surface?: string;
  /** The border where the pointer is not. Defaults to `--mc-border`. */
  restingBorder?: string;
  /**
   * `data-*` attributes pass through to the root. Only these: the root is a
   * motion.div, whose drag and animation handlers collide with the DOM ones of
   * the same name, so forwarding every div prop is not safe here.
   */
  [data: `data-${string}`]: string | undefined;
}

interface MagicCardGradientProps extends MagicCardBaseProps {
  mode?: "gradient";
  gradientColor?: string;
  gradientOpacity?: number;
  glowFrom?: never;
  glowTo?: never;
  glowAngle?: never;
  glowSize?: never;
  glowBlur?: never;
  glowOpacity?: never;
}

interface MagicCardOrbProps extends MagicCardBaseProps {
  mode: "orb";
  glowFrom?: string;
  glowTo?: string;
  glowAngle?: number;
  glowSize?: number;
  glowBlur?: number;
  glowOpacity?: number;
  gradientColor?: never;
  gradientOpacity?: never;
}

type MagicCardProps = MagicCardGradientProps | MagicCardOrbProps;
type ResetReason = "enter" | "leave" | "global" | "init";

/**
 * The union is for callers — it stops `gradientColor` and `glowFrom` being
 * passed together. Inside, the `never` fields make the union impossible to
 * destructure or compare against, so the props are read through one widened
 * shape. Same values, same behaviour; only the view of them is flattened.
 */
type AnyMagicCardProps = MagicCardBaseProps & {
  mode?: "gradient" | "orb";
  gradientColor?: string;
  gradientOpacity?: number;
  glowFrom?: string;
  glowTo?: string;
  glowAngle?: number;
  glowSize?: number;
  glowBlur?: number;
  glowOpacity?: number;
};

function isOrbMode(props: MagicCardProps): props is MagicCardOrbProps {
  return props.mode === "orb";
}

export function MagicCard(props: MagicCardProps) {
  const {
    children,
    className,
    gradientSize = 200,
    gradientColor = "#262626",
    gradientOpacity = 0.8,
    gradientFrom = "#9E7AFF",
    gradientTo = "#FE8BBB",
    mode = "gradient",
    surface = "var(--mc-surface, #141028)",
    restingBorder = "var(--mc-border, rgba(255,255,255,.12))",
    // Pulled out so they are never spread onto the DOM node.
    glowFrom: _glowFrom,
    glowTo: _glowTo,
    glowAngle: _glowAngle,
    glowSize: _glowSize,
    glowBlur: _glowBlur,
    glowOpacity: _glowOpacity,
    ...rest
  } = props as AnyMagicCardProps;

  const glowFrom = isOrbMode(props) ? props.glowFrom ?? "#ee4f27" : "#ee4f27";
  const glowTo = isOrbMode(props) ? props.glowTo ?? "#6b21ef" : "#6b21ef";
  const glowAngle = isOrbMode(props) ? props.glowAngle ?? 90 : 90;
  const glowSize = isOrbMode(props) ? props.glowSize ?? 420 : 420;
  const glowBlur = isOrbMode(props) ? props.glowBlur ?? 60 : 60;
  const glowOpacity = isOrbMode(props) ? props.glowOpacity ?? 0.9 : 0.9;

  const still = useReducedMotion();

  const mouseX = useMotionValue(-gradientSize);
  const mouseY = useMotionValue(-gradientSize);

  const orbX = useSpring(mouseX, { stiffness: 250, damping: 30, mass: 0.6 });
  const orbY = useSpring(mouseY, { stiffness: 250, damping: 30, mass: 0.6 });
  const orbVisible = useSpring(0, { stiffness: 300, damping: 35 });

  const modeRef = useRef(mode);
  const glowOpacityRef = useRef(glowOpacity);
  const gradientSizeRef = useRef(gradientSize);

  useEffect(() => {
    modeRef.current = mode;
  }, [mode]);
  useEffect(() => {
    glowOpacityRef.current = glowOpacity;
  }, [glowOpacity]);
  useEffect(() => {
    gradientSizeRef.current = gradientSize;
  }, [gradientSize]);

  const reset = useCallback(
    (reason: ResetReason = "leave") => {
      if (modeRef.current === "orb") {
        orbVisible.set(reason === "enter" ? glowOpacityRef.current : 0);
        return;
      }
      const off = -gradientSizeRef.current;
      mouseX.set(off);
      mouseY.set(off);
    },
    [mouseX, mouseY, orbVisible],
  );

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (still) return;
      const rect = e.currentTarget.getBoundingClientRect();
      mouseX.set(e.clientX - rect.left);
      mouseY.set(e.clientY - rect.top);
    },
    [mouseX, mouseY, still],
  );

  useEffect(() => {
    reset("init");
  }, [reset]);

  useEffect(() => {
    const handleGlobalPointerOut = (e: PointerEvent) => {
      if (!e.relatedTarget) reset("global");
    };
    const handleBlur = () => reset("global");
    const handleVisibility = () => {
      if (document.visibilityState !== "visible") reset("global");
    };
    window.addEventListener("pointerout", handleGlobalPointerOut);
    window.addEventListener("blur", handleBlur);
    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      window.removeEventListener("pointerout", handleGlobalPointerOut);
      window.removeEventListener("blur", handleBlur);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [reset]);

  const border = useMotionTemplate`
          linear-gradient(${surface} 0 0) padding-box,
          radial-gradient(${gradientSize}px circle at ${mouseX}px ${mouseY}px,
            ${gradientFrom},
            ${gradientTo},
            ${restingBorder} 100%
          ) border-box
        `;
  const spot = useMotionTemplate`
              radial-gradient(${gradientSize}px circle at ${mouseX}px ${mouseY}px,
                ${gradientColor},
                transparent 100%
              )
            `;

  return (
    <motion.div
      {...(rest as Record<`data-${string}`, string | undefined>)}
      className={twMerge("group relative isolate overflow-hidden rounded-[inherit] border border-transparent", className)}
      onPointerMove={handlePointerMove}
      onPointerLeave={() => reset("leave")}
      onPointerEnter={() => reset("enter")}
      style={{ background: border }}
    >
      <div className="absolute inset-px z-20 rounded-[inherit]" style={{ background: surface }} />

      {mode === "gradient" && (
        <motion.div
          suppressHydrationWarning
          className="pointer-events-none absolute inset-px z-30 rounded-[inherit] opacity-0 transition-opacity duration-300 group-hover:opacity-100"
          style={{ background: spot, opacity: gradientOpacity }}
        />
      )}

      {mode === "orb" && (
        <motion.div
          suppressHydrationWarning
          aria-hidden="true"
          className="pointer-events-none absolute z-30 mix-blend-screen"
          style={{
            width: glowSize,
            height: glowSize,
            x: orbX,
            y: orbY,
            translateX: "-50%",
            translateY: "-50%",
            borderRadius: 9999,
            filter: `blur(${glowBlur}px)`,
            opacity: orbVisible,
            background: `linear-gradient(${glowAngle}deg, ${glowFrom}, ${glowTo})`,
            willChange: "transform, opacity",
          }}
        />
      )}
      <div className="relative z-40">{children}</div>
    </motion.div>
  );
}
