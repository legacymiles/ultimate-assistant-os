"use client";

/**
 * The empty state, which is a real film.
 *
 * An app whose whole claim is "a song becomes a world" cannot open on an
 * empty dark box — a blind review of the first screen said exactly that:
 * nothing in any frame showed a film, a ball or a world, and the idea was
 * legible only from the copy. So the opening screen runs the engine on one of
 * the bench's own synthetic songs: the same choreographer, solver, camera and
 * effects a real upload gets, just with no audio to play. It is the app
 * arguing for itself with its own output, and nothing about it is faked.
 */
import { useEffect, useMemo, useRef, useState } from "react";

import { reportCaught } from "@/lib/site-errors/client";
import { benchSong } from "@/lib/motion-lab/bench";
import { defaultBrief } from "@/lib/motion-lab/choreograph";
import { buildFilm } from "@/lib/motion-lab/film";
import type { MotionPlayer } from "@/lib/motion-lab/player";
import type { StyleBlend } from "@/lib/motion-lab/types";

export function DemoStage({ style }: { style?: StyleBlend | null }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const player = useRef<MotionPlayer | null>(null);
  const [failed, setFailed] = useState(false);

  // One of the eight bench songs, picked per visit so the opening screen is
  // not the same picture every time.
  const film = useMemo(() => {
    try {
      const ids = ["edm", "hip-hop", "orchestral", "rock"] as const;
      const id = ids[Math.floor(Math.random() * ids.length)];
      const a = benchSong(id, 7);
      // Wear one of the ten looks the rail is advertising. The default brief
      // picks by genre and can land on something muted; the opening frame
      // should show the art direction the copy claims.
      return buildFilm(a, {
        ...defaultBrief(a, 7),
        // A look the owner picked before dropping a song in wins: the pick has
        // to change the picture in front of them, or it did not happen.
        style: style ?? { a: "neon-geometry", b: "cosmic-journey", mix: 0.35 },
        aspect: "16:9",
      });
    } catch (e) {
      reportCaught(e, "motion-lab/demo-plan");
      return null;
    }
  }, [style]);

  useEffect(() => {
    if (!canvas.current || !film) return;
    // Honour the visitor's setting: no looping film for someone who asked
    // the machine to stop moving things.
    const still = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
    let dead = false;
    let raf = 0;
    void (async () => {
      try {
        const { MotionPlayer } = await import("@/lib/motion-lab/player");
        if (dead || !canvas.current) return;
        // A phone pays for this in frames it would rather spend on scrolling:
        // measured at 56 fps on a throttled mid-range device before the demo
        // and 24 after. Half the buffer and a 20 fps ceiling buy most of that
        // back, and nobody can see the difference in a looping backdrop.
        const small = window.innerWidth < 900;
        const minFrameMs = small ? 50 : 1000 / 30;
        player.current = new MotionPlayer({
          canvas: canvas.current,
          width: small ? 480 : 960,
          height: small ? 270 : 540,
          quality: "low",
        });
        player.current.setFilm(film);
        if (still) {
          player.current.render(film.durationSec * 0.3);
          return;
        }
        const t0 = performance.now();
        let last = 0;
        const tick = (now: number) => {
          if (dead || !player.current) return;
          if (now - last >= minFrameMs) {
            last = now;
            player.current.render(((now - t0) / 1000) % film.durationSec);
          }
          raf = requestAnimationFrame(tick);
        };
        raf = requestAnimationFrame(tick);
      } catch (e) {
        if (dead) return;
        reportCaught(e, "motion-lab/demo");
        // No WebGL here is not a dead end: the copy and the drop zone are the
        // point of this screen, and they do not need a renderer.
        setFailed(true);
      }
    })();
    return () => {
      dead = true;
      cancelAnimationFrame(raf);
      player.current?.dispose();
      player.current = null;
    };
  }, [film]);

  if (!film || failed) return null;
  return <canvas ref={canvas} className="ml-stage__canvas ml-stage__demo" aria-hidden="true" />;
}
