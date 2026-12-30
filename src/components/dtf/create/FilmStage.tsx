"use client";

// The film sheet (direction 1's signature): the artwork on transparent DTF film
// over the same artwork pressed on the shirt colour. Drag the corner — or use
// the arrow keys on it, or the Peel button — and the film lifts off so you can
// see what the press will put on the shirt.

import { useCallback, useEffect, useRef, useState } from "react";
import { clipPath, peel } from "@/lib/dtf/create/peel";

export function FilmStage({
  src,
  shirt,
  shirtLabel,
  ratio,
  drawing,
  empty,
  onPeeled,
}: {
  src: string | null;
  shirt: string;
  shirtLabel: string;
  ratio: number;
  drawing: string | null;
  empty: React.ReactNode;
  onPeeled?: () => void;
}) {
  const [amount, setAmount] = useState(0);
  const [touched, setTouched] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);
  const told = useRef(false);

  useEffect(() => {
    setAmount(0);
  }, [src]);

  useEffect(() => {
    if (amount > 0.6 && !told.current) {
      told.current = true;
      onPeeled?.();
    }
  }, [amount, onPeeled]);

  const fromPointer = useCallback((x: number, y: number) => {
    const r = box.current?.getBoundingClientRect();
    if (!r) return;
    const nx = Math.max(0, Math.min(1, (x - r.left) / r.width));
    const ny = Math.max(0, Math.min(1, (y - r.top) / r.height));
    // The handle sits on the diagonal at (c/2, c/2); c = 2 − 2p.
    const c = nx + ny;
    setAmount(Math.max(0, Math.min(1, 1 - c / 2)));
  }, []);

  const g = peel(amount);
  const ar = `${Math.round(ratio * 1000)}/1000`;
  return (
    <div
      ref={box}
      className="stage"
      style={{ ["--ar" as string]: ar }}
      onPointerMove={(e) => dragging.current && fromPointer(e.clientX, e.clientY)}
      onPointerUp={() => (dragging.current = false)}
      onPointerCancel={() => (dragging.current = false)}
    >
      <div className="layer base" style={{ ["--shirt" as string]: shirt }}>
        {src && <img src={src} alt="" draggable={false} />}
        <span className="tag">on {shirtLabel}</span>
      </div>
      <div className="layer film" style={{ clipPath: clipPath(g.film) }}>
        <span className="edge">DTF FILM · 300 DPI · TRANSPARENT</span>
        {src ? <img src={src} alt="Your artwork on transparent DTF film" draggable={false} /> : !drawing && <div className="empty-film">{empty}</div>}
      </div>
      {g.flap.length > 0 && (
        <div className="flapwrap" aria-hidden>
          <div className="flap" style={{ clipPath: clipPath(g.flap) }} />
        </div>
      )}
      {src && (
        <>
          <button
            className="handle"
            role="slider"
            aria-label="Peel the film off the shirt"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(amount * 100)}
            style={{ left: `${g.handle[0] * 100}%`, top: `${g.handle[1] * 100}%` }}
            onPointerDown={(e) => {
              dragging.current = true;
              setTouched(true);
              (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
            }}
            onPointerMove={(e) => dragging.current && fromPointer(e.clientX, e.clientY)}
            onKeyDown={(e) => {
              if (["ArrowLeft", "ArrowUp"].includes(e.key)) setAmount((a) => Math.min(1, a + 0.1));
              else if (["ArrowRight", "ArrowDown"].includes(e.key)) setAmount((a) => Math.max(0, a - 0.1));
              else if (e.key === "Home") setAmount(0);
              else if (e.key === "End") setAmount(1);
              else return;
              setTouched(true);
              e.preventDefault();
            }}
            onDoubleClick={() => setAmount((a) => (a > 0.5 ? 0 : 1))}
          >
            PEEL
          </button>
          {!touched && <span className="hint">drag the corner to peel →</span>}
        </>
      )}
      {drawing && (
        <div className="drawing" role="status">
          <div>
            {drawing}
            <div className="bar">
              <i />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
