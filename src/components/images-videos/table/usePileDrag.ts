"use client";

// Moving a pile by hand. A mouse or pen carries it to the drawer; a finger
// swipes it sideways (up and down still scrolls the page). Everything here also
// has a button, so nobody has to drag.

import { useRef, useState, type PointerEvent, type RefObject } from "react";

const SWIPE = 90, CLICK = 6;

export function usePileDrag({ drawer, onKeep, onOpen }: { drawer: RefObject<HTMLElement | null>; onKeep: (id: string, el: HTMLElement) => void; onOpen: (id: string) => void }) {
  const g = useRef<{ id: string; el: HTMLElement; x: number; y: number; touch: boolean; moved: boolean; hit: "keep" | "open" | null } | null>(null);
  const [over, setOver] = useState(false);

  const let_go = (el: HTMLElement) => {
    el.style.translate = el.style.zIndex = el.style.transition = el.style.rotate = "";
    delete el.dataset.swipe;
    setOver(false);
  };
  return {
    over,
    /** True while a pile is in somebody's hand: do not re-deal the table under them. */
    holding: () => g.current !== null,
    grip: (id: string) => ({
      onPointerDown: (e: PointerEvent<HTMLElement>) => {
        if (e.button !== 0 || !e.isPrimary) return;
        const el = e.currentTarget.closest<HTMLElement>("article")!;
        g.current = { id, el, x: e.clientX, y: e.clientY, touch: e.pointerType === "touch", moved: false, hit: null };
        e.currentTarget.setPointerCapture(e.pointerId);
      },
      onPointerMove: (e: PointerEvent<HTMLElement>) => {
        const s = g.current;
        if (!s) return;
        const dx = e.clientX - s.x, dy = e.clientY - s.y;
        if (!s.moved) {
          if (Math.hypot(dx, dy) < CLICK) return;
          if (s.touch && Math.abs(dx) < Math.abs(dy)) { g.current = null; return; }
          s.moved = true;
          s.el.style.zIndex = "9";
          s.el.style.transition = "none";
        }
        if (s.touch) {
          s.el.style.translate = `${dx}px 0`;
          s.el.style.rotate = `${dx / 24}deg`;
          s.hit = dx > SWIPE ? "keep" : dx < -SWIPE ? "open" : null;
          if (s.hit) s.el.dataset.swipe = s.hit; else delete s.el.dataset.swipe;
        } else {
          s.el.style.translate = `${dx}px ${dy}px`;
          const top = drawer.current?.getBoundingClientRect().top ?? Infinity;
          s.hit = dy > 30 && e.clientY > top ? "keep" : null;
          setOver(s.hit === "keep");
        }
      },
      onPointerUp: () => {
        const s = g.current;
        g.current = null;
        if (!s) return;
        if (!s.moved) return onOpen(s.id);
        const { el, id, hit } = s;
        if (hit === "keep") onKeep(id, el);
        else if (hit === "open") onOpen(id);
        let_go(el);
      },
      onPointerCancel: () => { const s = g.current; g.current = null; if (s) let_go(s.el); },
    }),
  };
}
