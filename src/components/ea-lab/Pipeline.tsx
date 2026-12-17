"use client";

// The road an EA travels, drawn: drop folder → terminal → report → rated →
// forward test, with a beam running along the leg that is actually moving.
//
// It is not decoration. The single most common question on this bench is
// "where did my file get to", and before this the only answer was a queue
// count in the corner.

import { useRef } from "react";
import { AnimatedBeam } from "@/components/ui/animated-beam";

export interface Leg {
  label: string;
  /** Lit when this stage has something in it. */
  active: boolean;
}

export function Pipeline({ legs }: { legs: Leg[] }) {
  const container = useRef<HTMLDivElement>(null);
  const nodes = useRef<(HTMLDivElement | null)[]>([]);

  return (
    <div className="hidden shrink-0 px-4 pb-4 md:block">
      {/* One glass rail rather than loose pills: on the picked look every
          surface is the same material, and unframed chips read as leftovers. */}
      <div ref={container} data-component="@magicui/animated-beam" className="ea-glass relative rounded-[14px] px-[18px] py-4">
        <div className="mb-3.5 font-mono text-[15px] font-semibold uppercase tracking-[0.17em] text-[var(--ea-faint)]">
          Where a file gets to
        </div>
        <div className="flex items-center">
      {legs.map((leg, i) => (
        <div key={leg.label} className="flex min-w-0 flex-1 items-center last:flex-none">
          <div
            ref={(el) => { nodes.current[i] = el; }}
            className={`z-10 flex shrink-0 items-center gap-2 whitespace-nowrap pr-3 text-[15px] ${
              leg.active ? "font-semibold text-[var(--ea-cyan)]" : "text-ink-muted"
            }`}
          >
            <span
              aria-hidden
              className={`h-[9px] w-[9px] rounded-full ${
                leg.active
                  ? "bg-[var(--ea-cyan)] shadow-[0_0_10px_var(--ea-cyan)]"
                  : "bg-transparent ring-1 ring-[var(--ea-line)]"
              }`}
            />
            {leg.label}
          </div>
          {i < legs.length - 1 && (
            <div
              className="mr-3 h-px min-w-[18px] flex-1"
              style={{ background: "rgba(170,150,255,.28)" }}
              aria-hidden
            />
          )}
        </div>
      ))}

      {/* One beam per leg whose BOTH ends are live — a beam into a dead stage
          would animate work that is not happening. */}
      {legs.map((leg, i) =>
        i < legs.length - 1 && leg.active && legs[i + 1].active ? (
          <AnimatedBeam
            key={`beam-${leg.label}`}
            containerRef={container}
            fromRef={{ current: nodes.current[i] }}
            toRef={{ current: nodes.current[i + 1] }}
            curvature={0}
            duration={3}
            pathOpacity={0}
            gradientStartColor="#39E3FF"
            gradientStopColor="#8B6BFF"
          />
        ) : null,
      )}
        </div>
      </div>
    </div>
  );
}
