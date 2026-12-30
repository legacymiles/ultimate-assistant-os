"use client";

// The print you can turn over. Leans with the pointer (3d-card), flips on the
// button, and the side facing away can't be reached by keyboard or reader.

import { useRef, type CSSProperties, type ReactNode } from "react";
import type { FileDetail } from "@/lib/images-videos/types";
import { Pic } from "../shell/parts";

export function Flip({ file, over, children }: { file: FileDetail; over: boolean; children: ReactNode }) {
  const lean = useRef<HTMLDivElement>(null);
  const move = (e: React.PointerEvent) => {
    if (e.pointerType !== "mouse" || !lean.current) return;
    const r = e.currentTarget.getBoundingClientRect();
    lean.current.style.setProperty("--ry", `${((e.clientX - r.left) / r.width - 0.5) * 9}deg`);
    lean.current.style.setProperty("--rx", `${(0.5 - (e.clientY - r.top) / r.height) * 9}deg`);
  };
  const rest = () => { lean.current?.style.setProperty("--ry", "0deg"); lean.current?.style.setProperty("--rx", "0deg"); };
  return (
    <div className="flip" onPointerMove={move} onPointerLeave={rest} style={{ "--r": file.width && file.height ? `${file.width}/${file.height}` : "1" } as CSSProperties}>
      <div className="tilt" ref={lean}>
        <div className={`card${over ? " b" : ""}`}>
          <div className="face" inert={over}>
            <Pic file={file} />
            <span>{file.caption}</span>
          </div>
          <div className="face back2" inert={!over}><b>{file.caption}</b>{children}</div>
        </div>
      </div>
    </div>
  );
}
