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
    <div ref={container} className="relative hidden shrink-0 items-center gap-0 px-4 pb-3 md:flex">
      {legs.map((leg, i) => (
        <div key={leg.label} className="flex min-w-0 flex-1 items-center last:flex-none">
          <div
            ref={(el) => { nodes.current[i] = el; }}
            className={`z-10 shrink-0 whitespace-nowrap rounded-full border px-3.5 py-1.5 text-[12.5px] transition ${
              leg.active
                ? "border-teal-400/45 bg-teal-400/12 text-ink"
                : "border-line bg-white/[0.03] text-ink-muted"
            }`}
          >
            {leg.label}
          </div>
          {i < legs.length - 1 && <div className="h-px min-w-[18px] flex-1 bg-line-soft" aria-hidden />}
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
            gradientStartColor="#2dd4bf"
            gradientStopColor="#5b8cff"
          />
        ) : null,
      )}
    </div>
  );
}
